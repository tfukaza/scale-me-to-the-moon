import type { MediaJob } from '../../factory/media-jobs';
import type { BatchJournal } from '../../game/resources/batch-journal';
import { videoMetrics as m } from '../../campaign/video-acts';
import { serviceFocus, type Trace } from '../../factory/workload';
import { piece, requestSlip, type Piece } from '../../game/resources/order';
import type { Supply } from '../../game/resources/packing-slip';
import type { TrafficView } from '../../game/traffic';
import { Slip } from './fleet-model';
import { jobStamp } from './job-stamp';
import { pack } from './fleet-orders';
import { ArchiveActivity, type Activity, type Build } from './senior-video-activity';
import type { ArchiveCard } from './senior-video-line';
import type { Application, Mark } from './types';

export const lostAfterReceipt = 'Lost after receipt';

const origin = (t: Trace) => t.origin ?? t.start;
// A rounded duration is for display. Both cameras must use the actual
// final reply, which can be on the other side of the integer millisecond.
export const traceEnd = (t: Trace) => t.finishedAt ?? t.start + t.ms;
const elapsed = (t: Trace) => Math.round(traceEnd(t) - origin(t));
const source = (t: Trace) => t.steps.at(-1)?.kind;
const pad: Partial<Record<NonNullable<Trace['steps'][number]['kind']>, number>> = {
	client: 0,
	edge: 0,
	app: 1,
	balance: 7,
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
// Admission can refuse a *predicted* wait before the deadline expires.
export function archiveFailure(t: Trace) {
	return t.failure?.replace('video ', 'model ')
		.replace('timed out waiting for the row lock', 'would time out waiting for the row lock') ?? 'No reply.';
}

function shipment(s: Slip, t: Trace, card: Application<ArchiveCard>, visitTimes: Activity, host: number, upload?: Trace, activity?: ArchiveActivity) {
	const at = origin(t),
		key = t.key,
		finish = Math.min(s.duration, traceEnd(t));
	const kind = source(t);
	const station = kind === 'app' ? host : kind ? (pad[kind] ?? 0) : 0;
	const via: Supply =
		kind === 'edge' || kind === 'cache' ? 'cache' : kind === 'replica' ? 'secondary' : 'primary';
	const label = 'Model ' + key;
	const read = t.op === 'page' || t.op === 'segment';
	const stamp = t.op === 'view';
	const stored = t.op === 'store';
	const early = t.op === 'upload' && kind === 'broker';
	const build = t.op === 'upload';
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
	// A stamp receipt identifies the same model on either route. The
	// printed legend describes what the measured reply actually confirms.
	const got: readonly Piece[] = !t.ok ? []
		: read ? [piece(t.op === 'page' ? 0 : 3, key, t.op === 'page' ? t.version : 1, via)]
		: stamp ? [{ ...piece(5, key), stamp: kind === 'stream' ? 'Queued' : 'Completed' }]
		: wanted;
	const path = t.steps.slice(1).map(describeVisit).join(' → ');
	const reason = archiveFailure(t);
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
		mark.deliveryId = upload?.id ?? t.id;
		return mark;
	};
	// Through the load balancer when one is installed: the app is fed by
	// the gate, and replies cross back through it to the dock.
	const gate = visitTimes.balance && !stored && !build ? activity?.gateway(s, t, host, upload?.id ?? t.id) : undefined;
	if (!stored) {
		const send = record(at, 0, read ? 'read' : 'write', key, request.operation + ' ' + request.object + ' · ' + label);
		send.request = request;
		send.order = request.order;
		// Cache misses can have multiple return legs. The final two timed
		// handoffs identify the real origin reply and the route home.
		const app = t.steps.find((x) => x.kind === 'app');
		if (!build && cpu && cpu.arrive < cpu.start) {
			record(cpu.arrive, host, 'wait', key, label + ' · waiting for ' + app?.name, undefined, cpu.start);
		}
		if (app?.rejected) {
			record(finish, host, 'drop', key, app.name + ' refused ' + label, 0);
		} else if (app && !build && (!cpu || cpu.start < cpu.end)) {
			const hop = t.replies?.find((reply) => reply.from === app.name);
			const handled = record(
				cpu?.start ?? (hop ? Math.min(finish, hop.at) : finish),
				host,
				'work',
				key,
				app.name + ' handled ' + label,
				gate ?? 0,
				cpu?.end,
			);
			if (read) handled.waitingFor = 'read';
			if (cpu?.input) Object.assign(handled, cpu.input);
		}
	}
	if (read && station === 4 && object) {
		const fetch = record(object.end, 4, 'read', key, label + ' · S3 read', host);
		if (object.input) Object.assign(fetch, object.input);
	} else if (station > 1 && station !== host && !stored && !build) {
		const hop = t.replies?.findLast((reply) => reply.from === t.steps.at(-1)?.name);
		const commit = stamp && t.ok ? (visitTimes.stream ?? visitTimes.primary) : undefined;
		const visit = record(
			commit?.end ?? (hop ? Math.min(finish, hop.at) : finish),
			station,
			t.ok ? (read ? 'read' : 'write') : 'drop',
			key,
			commit ? label + (kind === 'stream' ? ' · Stamp logged' : ' · Counter updated') : text,
			host,
		);
		if (commit?.input) Object.assign(visit, commit.input);
	}
	const reply = record(
		finish,
		stored ? 4 : 0,
		!t.ok ? 'drop' : stored && !object ? 'write' : 'reply',
		key,
		text,
		stored || !station || t.op === 'upload' ? undefined : gate ?? host,
	);
	if (stored && object) reply.completesService = true;
	if (stamp || early) reply.contents = 'receipts';
	if (stamp && t.ok)
		reply.deliverySummary = label + (kind === 'stream' ? ' · Log receipt in ' : ' · Count confirmed in ') + duration;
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

/** Distinguish a missing submission reply from work promised by a receipt. */
function heldAtClose(s: Slip, card: Application<ArchiveCard>, { trace, facts }: Build, reply: Mark | undefined, counts: string) {
	const label = 'Model ' + trace.key;
	const waiting = facts.accepted !== undefined && facts.pickup === undefined;
	const pad = waiting ? 3 : facts.pickup !== undefined || facts.encoded !== undefined ? 4 : facts.app ?? 0;
	const summary = trace.ok ? counts : 'No build receipt by close';
	const mark = s.mark(s.duration, pad, 'work', trace.key, label + ' · ' + summary);
	mark.completesService = true;
	mark.deliveryId = trace.id;
	mark.diagnosis = { pad, summary };
	const request = reply?.request ?? requestSlip(trace.start, 'Create', 'Package', label, card.raw.map(id => piece(id, trace.key)));
	if (!reply) {
		const send = s.mark(trace.start, 0, 'write', trace.key, 'Create Package · ' + label);
		send.deliveryId = trace.id;
		send.request = request;
		send.order = request.order;
	}
	pack(mark, request, request.order.actual, [], 'Held');
	if (trace.ok) attachReceipt(mark, reply);
	return mark;
}

// Retain all finite build offers, even if close comes before a reply.
// High-volume lookup and stamp lanes keep only representative trips.
export class ArchiveOrders {
	constructor(readonly batches?: BatchJournal) {}
	private activity = new ArchiveActivity();
	follow(traffic: TrafficView | undefined, queued: boolean, spare?: string) {
		this.activity = new ArchiveActivity(traffic, queued, spare);
	}
	readonly workloadStarted = (t: Trace) => this.activity.begin(t);
	readonly workloadPickup = (job: MediaJob, slot: number, at: number) => this.activity.pickup(job, slot, at);

	private readonly marks = new Map<number, Mark[]>();
	bind(marks: readonly Mark[]) {
		for (const mark of marks) {
			if (mark.deliveryId === undefined) continue;
			const ticket = this.marks.get(mark.deliveryId);
			if (ticket) ticket.push(mark);
			else this.marks.set(mark.deliveryId, [mark]);
		}
	}
	private readonly first = new Map<string, Trace>();
	private readonly worst = new Map<string, Trace>();
	private readonly failed = new Map<string, Trace>();
	private readonly samples = new Map<string, Trace>();
	// The original scorecard combines failed submissions and failed background
	// stores. Split the latter out before sampling so every receipt is counted.
	private lost = 0;
	metrics(totals: Readonly<Record<string, number>>): Record<string, number> {
		return { ...totals, [lostAfterReceipt]: this.lost };
	}
	/** Keep the receipt and the worker's later delivery on the same ticket.
	 * Use the existing bounded samples for high-rate lookups and stamps. */
	dispatchSamples(op: NonNullable<Trace['op']>) {
		const examples = new Set<Trace>();
		if (op === 'upload') for (const b of this.activity.builds.values()) examples.add(b.trace);
		for (const t of this.samples.values()) if (t.op === op) examples.add(t);
		for (const t of [this.first.get(op), this.worst.get(op), this.failed.get(op)]) if (t) examples.add(t);
		return [...examples].sort((a, b) => a.start - b.start).map(trace => {
			const input = this.activity.get(trace);
			const build = this.activity.builds.get(trace.id);
			const host = this.activity.appPad(trace);
			let heldBy: number | undefined;
			const cpu = input.app;
			if (cpu && cpu.arrive < cpu.start) {
				for (const { facts, trace: owner } of this.activity.builds.values()) {
					if (facts.app === host && facts.started !== undefined && facts.started <= cpu.arrive &&
						(facts.processed ?? facts.failed ?? facts.closed ?? 0) > cpu.arrive) {
						heldBy = owner.id;
						break;
					}
				}
			}
			return { trace, build: build?.facts, store: build?.store, input, host, heldBy, marks: this.marks.get(trace.id)?.sort((a, b) => a.at - b.at) ?? [] };
		});
	}
	readonly observe = (t: Trace) => {
		const op = t.op;
		if (!op) return;
		const job = op === 'upload' || op === 'store';
		if (job) this.activity.observe(t);
		if (!t.ok) {
			if (op === 'store') this.lost++;
			if (!this.failed.has(op)) {
				if (!job) this.activity.observe(t);
				this.failed.set(op, t);
			}
			return;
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
	describe(s: Slip, card: Application<ArchiveCard>, r: Readonly<Record<string, number>>) {
		const { jobs, queued, encoding, storing } = this.activity.close(s.duration);
		const pending = jobs[0];
		const stored = this.first.get('store');
		const traces = new Set([...this.samples.values(), ...this.worst.values(), ...this.failed.values()]);
		// Active workers and the head of the queue make useful close-ups.
		// Remaining tickets still have physical activity and exact receipts
		// without filling the inspection timeline with the entire rush.
		let waiting = 0;
		for (const build of jobs) {
			if (build.facts.pickup === undefined && waiting++ >= 4) continue;
			traces.add(build.trace);
		}
		const outcomes = new Map<Trace, Mark>();
		const box = (t?: Trace) => t && outcomes.get(t);
		const background = new Slip(s.duration);
		const record = (journal: Slip, t: Trace, upload?: Trace) => {
			const mark = shipment(journal, t, card, this.activity.get(t), this.activity.appPad(t), upload, this.activity);
			outcomes.set(t, mark);
			return mark;
		};
		for (const t of traces) {
			if (t.op === 'upload' || t.op === 'store') continue;
			if (t.op === 'count') {
				// The store changes at commit. Confirmation travels back later.
				// A lost acknowledgement cannot erase a committed batch.
				const posting = this.batches?.postings.find(p => p.id === t.id);
				const at = posting?.at ?? Math.min(s.duration, traceEnd(t));
				const note = posting
					? posting.count + ' stamps counted · oldest stamp ' + Math.round(at - origin(t)) + ' ms.'
					: 'Batch unconfirmed.';
				const counted = s.mark(at, 5, posting ? 'work' : 'drop', t.id, note);
				counted.completesService = true;
				counted.deliveryId = t.id;
				outcomes.set(t, counted);
			} else record(s, t);
		}
		for (const cut of card.load.drill ?? []) {
			const host = cut.site === 'Site A' ? 1 : this.activity.hasSpare ? 6 : undefined;
			const start = cut.from * 1000, end = cut.until * 1000;
			if (host !== undefined) s.mark(start, host, 'off', 0, cut.site + ' lost power. Requests already inside may fail.', undefined, end);
			else s.mark(start, 0, 'work', 0, cut.site + ' lost power.');
			s.mark(end, host ?? 0, 'work', 0, cut.site + ' back online.').completesService = true;
		}
		const counts = [queued + ' queued', encoding + ' FFmpeg', storing + ' S3'].join(' · ');
		let awaiting: Mark | undefined, held: Mark | undefined;
		for (const build of this.activity.builds.values()) {
			const { trace, store, facts } = build;
			const sample = traces.has(trace) || (store && traces.has(store)) || (!awaiting && trace.finishedAt === undefined);
			const journal = sample ? s : background;
			const reply = trace.finishedAt !== undefined ? record(journal, trace, trace) : undefined;
			let close: Mark | undefined;
			if (facts.closed !== undefined) {
				close = heldAtClose(journal, card, build, reply, counts);
				if (build === pending) held = close;
				if (!reply) awaiting ??= close;
			}
			this.activity.recordJob(journal, background, build, reply ?? close);
			if (store?.finishedAt === undefined) continue;
			const mark = record(journal, store, trace);
			if (trace.ok) attachReceipt(mark, reply);
			if (!store.ok || facts.accepted === undefined || facts.pickup === undefined) continue;
			const wait = facts.pickup - facts.accepted;
			if (wait > (store.finishedAt - trace.start) / 2) {
				mark.diagnosis = {
					pad: 4,
					summary: '#' + trace.key + ' · ' + Math.round(wait / 10) / 100 + ' s waiting for FFmpeg',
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
		if (held) {
			s.focus.set(m.uploadsProcessing, held);
			s.focus.set(m.uploadsStored, held);
			if (!stored) s.focus.set(m.readyP95, held);
		} else if (awaiting && !this.failed.has('upload')) s.focus.set(m.uploadsStored, awaiting);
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
		// A ready-package comparison needs the actual completed order.
		// An early queue receipt is not evidence that storage succeeded.
		const first = this.first.get('upload');
		const ready = stored ?? (first && source(first) === 'object' ? first : undefined);
		const proof = card.load.targets.some(target => target.metric === m.uploadsStored) ? box(ready) : undefined;
		const example = proof ?? box(review) ?? box(stored) ?? box(this.first.get('page')) ?? held ?? awaiting;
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
			if (card.load.classes.some((c) => c.op === 'view')) {
				const totals = this.batches?.at(s.duration);
				status.push(totals?.connected
					? totals.logged + ' stamps logged · ' + totals.counted + ' counted at close'
					: r[m.viewsCounted] + ' stamps counted');
			}
			status.push('$' + r[m.egress] + '/hr S3 transfers.');
			s.review = { box: example, note: status.join(' · ') };
		}
		return background.receipt([], {}).marks;
	}
}
