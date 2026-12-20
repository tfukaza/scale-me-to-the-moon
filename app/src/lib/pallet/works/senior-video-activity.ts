import type { MediaJob } from '../../factory/media-jobs';
import type { Trace } from '../../factory/workload';
import type { RequestSlip } from '../../game/resources/order';
import type { TrafficStay, TrafficView } from '../../game/traffic';
import type { DispatchBuild } from './dispatch-evidence';
import type { Slip } from './fleet-model';
import type { Mark } from './types';

/** The gateway pad in the senior video deck. */
const balancerPad = 7;

interface Crossing {
	departed: number;
	arrived: number;
}
interface Interval {
	arrive: number;
	lost: boolean;
	start: number;
	end: number;
	input?: Crossing;
	reply?: Crossing;
}
export interface Build {
	trace: Trace;
	store?: Trace;
	facts: DispatchBuild;
}

export interface Activity {
	/** The load balancer between the dock and the apps, when installed. */
	balance?: Interval;
	app?: Interval;
	stream?: Interval;
	primary?: Interval;
	broker?: Interval;
	object?: Interval;
}

// Traffic recycles its entries. Keep the measured crossings separate from
// the service interval: a parcel may arrive well before a CPU is available.
function interval(traffic: TrafficView, stay?: TrafficStay, interrupted = false): Interval | undefined {
	if (!stay || stay.rejected || (stay.lost && !interrupted)) return;
	const crossing = (reply: boolean): Crossing | undefined => {
		// Return legs use the same cable endpoints in reverse.
		const leg = traffic.legs.findLast((l) => l.id === stay.id && l.to === stay.node && l.reply === reply);
		if (leg && !leg.lost) return { departed: leg.t0, arrived: leg.t1 };
	};
	return { arrive: stay.arrive, lost: stay.lost, start: stay.start, end: stay.end, input: crossing(false), reply: crossing(true) };
}

/** Both inline and background builds occupy S3 before their write commits. */
function recordWrite(s: Slip, t: Trace, object: Interval, request?: RequestSlip, inlineHost?: number) {
	const label = 'Model ' + t.key;
	if (object.start <= s.duration) {
		const write = s.mark(object.start, 4, 'wait', t.key, label + ' · S3 writing', undefined, object.end);
		if (object.input) Object.assign(write, { from: inlineHost }, object.input);
		write.product = 'encoded';
		write.deliveryId = t.id;
		write.request = request;
		write.order = request?.order;
		write.stage = 'Held';
		write.waitingFor = 'write';
	}
	if (object.end <= s.duration && !object.lost) {
		const commit = s.mark(object.end, 4, 'write', t.key, label + ' · S3 stored');
		commit.product = 'encoded';
		commit.deliveryId = t.id;
		commit.request = request;
		commit.order = request?.order;
	}
}

export class ArchiveActivity {
	private readonly seen = new WeakMap<Trace, Activity>();
	readonly builds = new Map<number, Build>();
	constructor(
		private readonly traffic?: TrafficView,
		private readonly queued = false,
		private readonly spare?: string,
	) {}

	// Match the installed node, including failover. The two apps can run
	// identical code while drawing different crews and losing power separately.
	appPad(t: Trace) {
		return this.spare && t.steps.some((step) => step.kind === 'app' && step.node === this.spare) ? 6 : 1;
	}

	get hasSpare() { return this.spare !== undefined; }

	/** Draw the measured crossings through the load balancer (pad 7):
	 * a forward decision on the way in and a return on the way out. The
	 * customer's receipt still lands at the dock, arriving from the gate. */
	gateway(s: Slip, t: Trace, host: number, deliveryId: number) {
		const { balance, app } = this.get(t);
		if (!balance) return;
		const forwardAt = app?.input?.departed ?? balance.end;
		const forward = s.mark(forwardAt, balancerPad, 'copy', t.key, 'Load balancer · forward to ' + (host === 6 ? 'Server platform 2' : 'Server platform'), 0);
		forward.gate = 'forward';
		forward.deliveryId = deliveryId;
		if (balance.input) forward.departed = balance.input.departed;
		if (balance.reply) {
			const back = s.mark(balance.reply.arrived, balancerPad, 'reply', t.key, 'Load balancer · return to Crews', host);
			back.gate = 'return';
			back.departed = balance.reply.departed;
			back.deliveryId = deliveryId;
		}
		return balancerPad;
	}

	observe(t: Trace) {
		if (!this.traffic) return;
		const visits: Activity = {};
		for (const { kind, node } of t.steps) {
			if (kind !== 'app' && kind !== 'broker' && kind !== 'object'
				&& kind !== 'stream' && kind !== 'primary' && kind !== 'balance') continue;
			const stay = this.traffic.stays.findLast((s) => s.id === t.id && s.node === node);
			visits[kind] = interval(this.traffic, stay, kind === 'app');
		}
		this.seen.set(t, visits);
	}

	get(t: Trace): Activity {
		return this.seen.get(t) ?? {};
	}

	// Capture the worker's separate trace by its parent delivery, even when
	// the return is lost or two submissions share a key and timestamp.
	begin(trace: Trace) {
		if (trace.op !== 'upload') return;
		this.builds.set(trace.id, {
			trace, facts: { index: this.builds.size, key: trace.key, queued: this.queued, sent: trace.start },
		});
	}

	pickup(job: MediaJob, slot: number, at: number) {
		const build = this.builds.get(job.id);
		if (!build || !job.trace) return;
		build.store = job.trace;
		build.facts.slot = slot;
		build.facts.pickup = at;
	}

	// The broker and encoder see every accepted build. Keep the upload's id
	// through pickup even if another submission asks for the very same model.
	recordJob(s: Slip, background: Slip, build: Build, sample?: Mark) {
		const { trace: upload, store, facts } = build;
		const request = sample?.request;
		const { broker, app } = this.get(upload);
		const { object } = this.get(store ?? upload);
		const label = 'Model ' + upload.key;
		const node = upload.steps.find((step) => step.kind === 'app');
		const host = this.appPad(upload);
		const inline = !facts.queued;
		if (app && node && app.arrive < app.start) {
			const wait = s.mark(app.arrive, host, 'wait', upload.key, label + ' · waiting for ' + node.name, undefined, app.start);
			wait.deliveryId = upload.id;
		}
		const gate = this.get(upload).balance ? this.gateway(s, upload, host, upload.id) : undefined;
		if (app && node && facts.started !== undefined) {
			const text = node.name + (inline ? ' building inline · ' : ' handling ') + label;
			const work = s.mark(app.start, host, 'work', upload.key, text, undefined, app.end);
			if (inline) work.localWorkKind = 'ffmpeg';
			work.deliveryId = upload.id;
			work.request = request;
			work.order = request?.order;
			if (app.input) Object.assign(work, { from: gate ?? 0 }, app.input);
		}
		// Acknowledgements animate their own return paths. Only the sampled
		// final customer receipt belongs on the inspection timeline.
		const acknowledge = (hop: Crossing, from: number, to: number, receipt?: Mark) => {
			const reply =
				receipt ?? background.mark(hop.arrived, to, 'reply', upload.key, label + ' · Acknowledged');
			// A gateway between the app and dock adds another measured
			// crossing. Never land the crew's receipt at the gateway.
			Object.assign(reply, { departed: hop.departed, arrived: reply.at, from, deliveryId: upload.id });
			if (!receipt) reply.completesService = true;
		};
		if (app?.reply && upload.ok) acknowledge(app.reply, gate ?? host, 0, sample);
		if (inline) {
			if (object?.reply && object.reply.arrived <= s.duration) acknowledge(object.reply, 4, host);
			if (object) recordWrite(s, upload, object, request, host);
			return;
		}
		const { accepted, pickup } = facts;
		if (accepted === undefined) return;
		if (broker?.reply && broker.reply.arrived <= s.duration) acknowledge(broker.reply, 3, host);
		const hold = s.mark(
			accepted,
			3,
			'wait',
			upload.key,
			label + ' · RabbitMQ accepted',
			undefined,
			pickup ?? s.duration,
		);
		hold.deliveryId = upload.id;
		if (broker?.input) Object.assign(hold, { from: host }, broker.input);
		if (pickup === undefined) return;
		const work = s.mark(
			pickup,
			4,
			'work',
			upload.key,
			'FFmpeg started ' + label + ' ' + Math.round(pickup - upload.start) + ' ms after submission.',
			3,
			store?.start,
		);
		work.deliveryId = upload.id;
		work.workerSlot = facts.slot;
		// A free encoder claims the delivery directly. No earlier transit
		// exists, even if a waiting job is picked up at the same instant.
		work.departed = pickup;
		work.request = request;
		work.order = request?.order;
		work.stage = 'Processing';
		if (object) recordWrite(s, upload, object, request);
	}

	// Freeze open requests at the same cutoff as the factory. A booked end
	// belongs to the machine's reservation, not to the list of completions.
	close(cutoff: number) {
		const jobs: Build[] = [];
		let encoding = 0, storing = 0;
		const seen = (at?: number) => at !== undefined && at <= cutoff ? at : undefined;
		for (const build of this.builds.values()) {
			const { trace, store, facts } = build;
			if (trace.finishedAt === undefined) this.observe(trace);
			if (store && store.finishedAt === undefined) this.observe(store);
			const app = this.get(trace).app;
			const node = trace.steps.find(s => s.kind === 'app');
			if (node) facts.app = this.appPad(trace);
			facts.arrived = app?.arrive ?? (node?.rejected ? trace.finishedAt : undefined);
			if (app && app.start < app.end) {
				facts.started = seen(app.start);
				if (!app.lost) facts.processed = seen(app.end);
			}
			facts.accepted = trace.enqueuedAt;
			facts.encoded = facts.queued ? seen(store?.start) : facts.processed;
			const object = this.get(store ?? trace).object;
			if (object) {
				facts.writing = seen(object.start);
				if (!object.lost) facts.saved = seen(object.end);
			}
			if (trace.ok) facts.receipt = trace.finishedAt;
			else facts.failed = trace.finishedAt;
			if (store?.ok) facts.confirmed = store.finishedAt;
			if (store && !store.ok) facts.failed ??= store.finishedAt;
			const pending = facts.accepted !== undefined && store?.finishedAt === undefined;
			if (trace.finishedAt === undefined || pending) facts.closed = cutoff;
			// A reservation can begin after close. Only an admitted write
			// already in service has a measurable amount of work left.
			if (facts.closed !== undefined && object && !object.lost && facts.writing !== undefined &&
				object.end > cutoff && Number.isFinite(object.end))
				facts.writeRemainingMs = object.end - cutoff;
			if (trace.ok && pending) {
				jobs.push(build);
				if (facts.pickup === undefined) continue;
				if (facts.encoded === undefined) encoding++;
				else storing++;
			}
		}
		jobs.sort((a, b) => a.facts.accepted! - b.facts.accepted!);
		return { jobs, encoding, storing, queued: jobs.length - encoding - storing };
	}
}
