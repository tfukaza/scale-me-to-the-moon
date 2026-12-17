import { videoMetrics as m } from '../../campaign/video-acts';
import { serviceFocus, type Trace } from '../../factory/workload';
import { piece, requestSlip } from '../../game/resources/order';
import type { Supply } from '../../game/resources/packing-slip';
import type { TrafficView } from '../../game/traffic';
import { Slip } from './fleet-model';
import { jobStamp } from './job-stamp';
import { pack } from './fleet-orders';
import { ArchiveActivity, type Activity } from './senior-video-activity';
import type { ArchiveCard } from './senior-video-line';
import type { Mark } from './types';

export const lostAfterReceipt = 'Lost after receipt';

const origin = (t: Trace) => t.origin ?? t.start;
const end = (t: Trace) => t.start + t.ms;
const elapsed = (t: Trace) => Math.round(end(t) - origin(t));
const source = (t: Trace) => t.steps.at(-1)?.kind;
const pad: Partial<Record<NonNullable<Trace['steps'][number]['kind']>, number>> = {
	client: 0,
	edge: 0,
	app: 1,
	balance: 0,
	primary: 2,
	replica: 2,
	cache: 2,
	broker: 3,
	encoder: 4,
	object: 4,
	stream: 5,
	olap: 5,
};
type Visit = Trace['steps'][number];
const visitName = (step: Visit) => (step.kind === 'replica' ? 'Replica B' : step.name);
function describeVisit(step: Visit) {
	if (step.rejected) return visitName(step) + ' (refused)';
	return visitName(step) + (step.wait ? ' (' + Math.round(step.wait) + ' ms waiting)' : '');
}
function shipment(s: Slip, t: Trace, card: ArchiveCard, visitTimes: Activity, host: number, upload?: Trace) {
	const at = origin(t),
		key = t.key,
		finish = Math.min(s.duration, end(t));
	const kind = source(t);
	const station = kind === 'app' ? host : kind ? (pad[kind] ?? 0) : 0;
	const via: Supply =
		kind === 'edge' || kind === 'cache' ? 'cache' : kind === 'replica' ? 'secondary' : 'primary';
	const label = 'Model ' + key;
	const read = t.op === 'page' || t.op === 'segment';
	const stamp = t.op === 'view';
	const stored = t.op === 'store';
	const early = t.op === 'upload' && kind === 'broker';
	const accepted = t.op === 'upload' && t.ok;
	const raw = card.raw.map((id) => piece(id, key));
	const input = read ? [] : stamp ? [piece(5, key)] : raw;
	const request = requestSlip(
		at,
		read ? 'Read' : 'Create',
		stamp ? 'Receipt' : t.op === 'page' ? 'Blueprint' : 'Package',
		label,
		input,
	);
	const wanted = read
		? [piece(t.op === 'page' ? 0 : 3, key, t.op === 'page' ? t.expected : 1)]
		: early
			? [jobStamp(key, 'Queued')]
			: input;
	const got = !t.ok
		? []
		: read
			? [piece(t.op === 'page' ? 0 : 3, key, t.op === 'page' ? t.version : 1, via)]
			: wanted;
	const path = t.steps.slice(1).map(describeVisit).join(' → ');
	// Admission refused the predicted wait. Keep the raw engine journal
	// intact, and describe the decision at the time it was made.
	const reason =
		t.failure
			?.replace('video ', 'model ')
			.replace('timed out waiting for the row lock', 'would time out waiting for the row lock') ??
		'No reply.';
	const message = !t.ok
		? (stored ? 'Lost after receipt. ' : t.op === 'upload' ? 'No build receipt. ' : '') + reason
		: early
			? 'Receipt issued. Build still due.'
			: stamp
				? kind === 'stream'
					? 'Receipt logged. Count pending.'
					: 'Counter committed.'
				: stored
					? 'Stored in S3.'
					: read
						? 'Copy delivered.'
						: 'Built inline and stored.';
	const duration = elapsed(t) + ' ms';
	const text = label + ' · ' + message + ' ' + duration + (path ? ' · ' + path : '');
	const { app: cpu, object } = visitTimes;
	const record = (...args: Parameters<Slip['mark']>) => {
		const mark = s.mark(...args);
		if (upload) mark.deliveryId = upload.id;
		return mark;
	};
	if (!stored) {
		record(at, 0, read ? 'read' : 'write', key, request.operation + ' ' + request.object + ' · ' + label);
		// Cache misses can have multiple return legs. The final two timed
		// handoffs identify the real origin reply and the route home.
		const app = t.steps.find((x) => x.kind === 'app');
		if (app?.rejected) {
			record(finish, host, 'drop', key, app.name + ' refused ' + label, 0);
		} else if (app && !accepted) {
			const hop = t.replies?.find((reply) => reply.from === app.name);
			const handled = record(
				cpu?.start ?? (hop ? Math.min(finish, hop.at) : finish),
				host,
				'work',
				key,
				app.name + ' handled ' + label,
				0,
				cpu?.end,
			);
			if (read) handled.waitingFor = 'read';
			if (cpu?.input) Object.assign(handled, cpu.input);
		}
	}
	if (read && station === 4 && object) {
		const fetch = record(object.end, 4, 'read', key, label + ' · S3 read', host);
		if (object.input) Object.assign(fetch, object.input);
	} else if (station > 1 && station !== host && !stored && !accepted) {
		const hop = t.replies?.findLast((reply) => reply.from === t.steps.at(-1)?.name);
		record(
			hop ? Math.min(finish, hop.at) : finish,
			station,
			t.ok ? (read ? 'read' : 'write') : 'drop',
			key,
			text,
			host,
		);
	}
	const reply = record(
		finish,
		stored ? 4 : 0,
		!t.ok ? 'drop' : stored && !object ? 'write' : 'reply',
		key,
		text,
		stored || !station || t.op === 'upload' ? undefined : host,
	);
	if (stored && object) reply.completesService = true;
	if (stamp || early) reply.contents = 'receipts';
	// The customer still receives the reply at the dock. Point the player
	// to its own service history, not the last machine to finish another job.
	const visit = serviceFocus(t);
	const where = visit?.kind === 'app' ? host : visit?.kind && pad[visit.kind];
	if (visit && where !== undefined && !t.ok) {
		reply.diagnosis = { pad: where, summary: message };
	} else if (visit && where !== undefined && read) {
		reply.diagnosis = {
			pad: where,
			summary:
				label + ' · ' + duration + ' · ' + visitName(visit) + ' queue ' + Math.round(visit.wait) + ' ms',
		};
	}
	return pack(
		reply,
		request,
		wanted,
		got,
		!t.ok ? 'Blocked' : early ? 'Queued' : stamp ? 'Ledger' : stored || !read ? 'Stored' : 'Result',
	);
}

function attachReceipt(mark: Mark, receipt?: Mark) {
	if (!receipt?.request || !receipt.order || receipt.at > mark.at) return;
	mark.request = receipt.request;
	mark.input = {
		label: 'Receipt',
		text: receipt.request.address + ' · Receipt after ' + Math.round(receipt.at - receipt.request.at) + ' ms',
		order: receipt.order,
	};
}

// Sample bounded examples for the player. The full factory scorecard is produced
// independently from every completed trace. At most one build enters per ms on
// this board, so its original submission time survives the worker's new trace ID.
export class ArchiveOrders {
	private activity = new ArchiveActivity();
	follow(traffic?: TrafficView, encoder?: string, spare?: string) {
		this.activity = new ArchiveActivity(traffic, encoder, spare);
	}
	private readonly first = new Map<string, Trace>();
	private readonly worst = new Map<string, Trace>();
	private readonly failed = new Map<string, Trace>();
	private readonly outstanding = new Map<number, Trace>();
	private readonly receipts = new Map<number, Trace>();
	private readonly stores = new Map<number, Trace>();
	private readonly samples = new Map<string, Trace>();
	// The original scorecard combines failed submissions and failed background
	// stores. Split the latter out before sampling so every receipt is counted.
	private lost = 0;
	metrics(totals: Readonly<Record<string, number>>): Record<string, number> {
		return { ...totals, [lostAfterReceipt]: this.lost };
	}
	readonly observe = (t: Trace) => {
		const op = t.op;
		if (!op) return;
		if (op === 'store' && t.origin !== undefined) {
			this.outstanding.delete(t.origin);
			this.stores.set(t.origin, t);
		}
		if (op === 'upload' || op === 'store') this.activity.observe(t);
		if (!t.ok) {
			if (op === 'store') this.lost++;
			if (!this.failed.has(op)) this.failed.set(op, t);
			return;
		}
		if (op === 'upload') {
			if (source(t) === 'broker') this.outstanding.set(t.start, t);
			this.receipts.set(t.start, t);
		}
		if (!this.first.has(op)) this.first.set(op, t);
		const worst = this.worst.get(op);
		const slow = !worst || elapsed(t) > elapsed(worst);
		if (slow) this.worst.set(op, t);
		const slot = op + '/' + source(t) + '/' + Math.floor(t.start / 4000);
		if ((op === 'segment' || op === 'page' || op === 'view') && (slow || !this.samples.has(slot)))
			this.activity.observe(t);
		if (!this.samples.has(slot)) this.samples.set(slot, t);
	};
	describe(s: Slip, card: ArchiveCard, r: Readonly<Record<string, number>>) {
		const { jobs, queued, encoding, storing } = this.activity.close(this.outstanding.values());
		const pending = jobs[0];
		const stored = this.first.get('store');
		const traces = new Set([...this.samples.values(), ...this.worst.values(), ...this.failed.values()]);
		// Show active workers plus a short queue. Keep both sides of
		// every sampled job, even when storage falls in another time bucket.
		let waiting = 0;
		for (const t of jobs) {
			if (!this.activity.get(t).encoder && waiting++ >= 4) continue;
			traces.add(t);
		}
		for (const t of traces) {
			const paired =
				t.op === 'store'
					? this.receipts.get(origin(t))
					: t.op === 'upload'
						? this.stores.get(t.start)
						: undefined;
			if (paired) traces.add(paired);
		}
		const outcomes = new Map<Trace, Mark>();
		for (const t of traces) {
			if (t.op === 'count') {
				const note =
					(t.batch ?? 0) +
					' receipts · ' +
					(t.ok ? 'ClickHouse counted the batch' : 'Batch lost') +
					' · oldest stamp ' +
					elapsed(t) +
					' ms.';
				outcomes.set(t, s.mark(Math.min(s.duration, end(t)), 5, t.ok ? 'write' : 'drop', t.id, note));
			} else {
				const upload = t.op === 'upload' ? t : t.op === 'store' ? this.receipts.get(origin(t)) : undefined;
				outcomes.set(t, shipment(s, t, card, this.activity.get(t), this.activity.appPad(t), upload));
			}
		}
		for (const cut of card.load.drill ?? []) {
			const host = cut.site === 'Site A' ? 1 : this.activity.hasSpare ? 6 : undefined;
			const start = cut.from * 1000, end = cut.until * 1000;
			if (host !== undefined) s.mark(start, host, 'off', 0, cut.site + ' lost power. Requests already inside may fail.', undefined, end);
			else s.mark(start, 0, 'work', 0, cut.site + ' lost power.');
			s.mark(end, host ?? 0, 'work', 0, cut.site + ' back online.').completesService = true;
		}
		const box = (t?: Trace) => t && outcomes.get(t);
		// One job produces at most seven machine events. Only examples enter
		// the customer's replay, keeping the timeline and the stops unchanged.
		const background = new Slip(s.duration);
		for (const [at, upload] of this.receipts) {
			this.activity.recordJob(s, background, upload, this.stores.get(at), box(upload));
		}
		for (const [t, mark] of outcomes) {
			if (t.op !== 'store') continue;
			const upload = this.receipts.get(origin(t));
			if (!upload) continue;
			attachReceipt(mark, box(upload));
			// Attribute the example to slot contention only when the measured
			// wait in RabbitMQ outweighs the rest of this delivery combined.
			const { broker } = this.activity.get(upload);
			const { encoder } = this.activity.get(t);
			if (!t.ok || !broker || !encoder) continue;
			const wait = encoder.start - broker.end;
			if (wait > (end(t) - upload.start) / 2) {
				mark.diagnosis = {
					pad: 4,
					summary: '#' + t.key + ' · ' + Math.round(wait / 10) / 100 + ' s waiting for FFmpeg',
				};
				mark.text += ' · ' + Math.round(wait) + ' ms in RabbitMQ';
			}
		}
		const focus = (metric: string, t?: Trace) => {
			const chosen = box(t);
			if (chosen) s.focus.set(metric, chosen);
		};
		const lag = (op: string) => this.worst.get(op) ?? this.failed.get(op);
		for (const metric of [m.pageP95, m.pageP99]) focus(metric, lag('page'));
		for (const metric of [m.segmentP95, m.segmentP99]) focus(metric, lag('segment'));
		focus(m.uploadP95, lag('upload'));
		focus(m.uploadsFailed, this.failed.get('upload') ?? this.failed.get('store'));
		focus(m.uploadsStored, this.failed.get('store') ?? this.failed.get('upload') ?? lag('upload'));
		focus(lostAfterReceipt, this.failed.get('store'));
		focus(m.failed, this.failed.get('view') ?? this.failed.values().next().value);
		// Some writes can fail during a cut while the log has many accepted
		// stamps. Follow an accepted one when no batch ever consumed it.
		const stamp = this.first.get('view');
		const count =
			this.worst.get('count') ??
			this.failed.get('count') ??
			(stamp && source(stamp) === 'stream' && !r[m.viewsCounted] ? stamp : undefined) ??
			this.failed.get('view') ??
			stamp;
		focus(m.countDelay, count);
		// An acknowledged stamp without a consumed batch is not a slow
		// response. Let the player follow the unfinished work to the log.
		const logged = box(count);
		if (logged && count?.ok && count.op === 'view' && source(count) === 'stream' && !r[m.viewsCounted])
			logged.diagnosis = { pad: 5, summary: 'Stamp logged · No batch counted' };
		focus(m.readyP95, lag('store') ?? lag('upload'));
		if (pending) {
			const t = box(pending)!;
			const { encoder } = this.activity.get(pending);
			const where = !encoder ? 'RabbitMQ' : encoder.end > s.duration ? 'FFmpeg' : 'S3';
			const counts = [queued + ' queued', encoding + ' FFmpeg', storing + ' S3'].join(' · ');
			const pad = encoder ? 4 : 3;
			const mark = s.mark(
				s.duration,
				pad,
				'work',
				pending.key,
				'Model ' + pending.key + ' · ' + where + ' at close · ' + counts,
			);
			mark.completesService = true;
			mark.deliveryId = pending.id;
			mark.diagnosis = { pad, summary: counts };
			pack(mark, t.request!, t.request!.order.actual, [], 'Held');
			attachReceipt(mark, t);
			s.focus.set(m.uploadsProcessing, mark);
			s.focus.set(m.uploadsStored, mark);
			if (!stored) s.focus.set(m.readyP95, mark);
		}
		const bill = s.mark(
			s.duration,
			4,
			'work',
			0,
			'$' +
				r[m.lease] +
				'/hr for machines + $' +
				r[m.egress] +
				'/hr for S3 transfers. Total $' +
				r[m.cost] +
				'/hr.',
		);
		s.focus.set(m.cost, bill);
		s.focus.set(m.monthly, bill);
		const review =
			card.review === 'replica'
				? Array.from(traces).find((t) => t.ok && source(t) === 'replica')
				: card.review === 'segment'
					? Array.from(traces).find((t) => t.ok && source(t) === 'edge')
					: this.first.get(card.review);
		const example = box(review) ?? box(stored) ?? box(this.first.get('page'));
		if (example) {
			const waiting = r[m.uploadsAwaitingReceipt];
			const working = r[m.uploadsProcessing];
			const lost = r[lostAfterReceipt];
			const refused = r[m.uploadsFailed] - lost;
			const ready = r[m.uploadsStored];
			const offered = ready + working + waiting + refused + lost;
			const status = [ready + '/' + offered + ' builds ready'];
			if (waiting) status.push(waiting + ' awaiting receipt');
			if (working) status.push(working + ' unfinished after receipt');
			if (refused) status.push(refused + ' failed before receipt');
			if (lost) status.push(lost + ' lost after receipt');
			if (card.load.classes.some((c) => c.op === 'view')) status.push(r[m.viewsCounted] + ' stamps counted');
			status.push('$' + r[m.egress] + '/hr S3 transfers.');
			s.review = { box: example, note: status.join(' · ') };
		}
		return background.receipt([], {}).marks;
	}
}
