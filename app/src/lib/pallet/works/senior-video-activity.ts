import { transcodeMs } from '../../factory/media-jobs';
import type { Trace } from '../../factory/workload';
import type { RequestSlip } from '../../game/resources/order';
import type { TrafficStay, TrafficView } from '../../game/traffic';
import type { Slip } from './fleet-model';
import type { Mark } from './types';

interface Crossing {
	departed: number;
	arrived: number;
}
interface Interval {
	start: number;
	end: number;
	input?: Crossing;
	reply?: Crossing;
}
export interface Activity {
	app?: Interval;
	broker?: Interval;
	encoder?: Interval;
	object?: Interval;
}

// Traffic recycles its entries. Keep the measured crossings separate from
// the service interval: a parcel may arrive well before a CPU is available.
function interval(traffic: TrafficView, stay?: TrafficStay): Interval | undefined {
	if (!stay || stay.rejected || stay.lost) return;
	const crossing = (reply: boolean): Crossing | undefined => {
		// Return legs use the same cable endpoints in reverse.
		const leg = traffic.legs.findLast((l) => l.id === stay.id && l.to === stay.node && l.reply === reply);
		if (leg && !leg.lost) return { departed: leg.t0, arrived: leg.t1 };
	};
	return { start: stay.start, end: stay.end, input: crossing(false), reply: crossing(true) };
}

/** Both inline and background builds occupy S3 before their write commits. */
function recordWrite(s: Slip, t: Trace, object: Interval, request?: RequestSlip, inlineHost?: number) {
	const label = 'Model ' + t.key;
	if (object.start <= s.duration) {
		const write = s.mark(object.start, 4, 'wait', t.key, label + ' · S3 writing', undefined, object.end);
		if (inlineHost === undefined) Object.assign(write, object.input);
		write.product = 'encoded';
		write.deliveryId = t.id;
		write.request = request;
		write.order = request?.order;
		write.stage = 'Held';
		write.waitingFor = 'write';
	}
	if (object.end <= s.duration) {
		const commit = s.mark(object.end, 4, 'write', t.key, label + ' · S3 stored');
		if (inlineHost !== undefined && object.input) Object.assign(commit, { from: inlineHost }, object.input);
		commit.product = 'encoded';
		commit.deliveryId = t.id;
	}
}

export class ArchiveActivity {
	private readonly seen = new WeakMap<Trace, Activity>();
	private readonly finished = new Set<number>();
	constructor(
		private readonly traffic?: TrafficView,
		private readonly encoder?: string,
		private readonly spare?: string,
	) {}

	// Match the installed node, including failover. The two apps can run
	// identical code while drawing different crews and losing power separately.
	appPad(t: Trace) {
		return this.spare && t.steps.some((step) => step.kind === 'app' && step.node === this.spare) ? 6 : 1;
	}

	get hasSpare() { return this.spare !== undefined; }

	observe(t: Trace) {
		if (!this.traffic) return;
		if (t.op === 'store') this.finished.add(t.id);
		const visits: Activity = {};
		for (const { kind, node } of t.steps) {
			if (kind !== 'app' && kind !== 'broker' && kind !== 'encoder' && kind !== 'object') continue;
			const stay = this.traffic.stays.findLast((s) => s.id === t.id && s.node === node);
			visits[kind] = interval(this.traffic, stay);
		}
		this.seen.set(t, visits);
	}

	get(t: Trace): Activity {
		return this.seen.get(t) ?? {};
	}

	// The broker and encoder see every accepted build. Keep the upload's id
	// through pickup even if another submission asks for the very same model.
	recordJob(journal: Slip, background: Slip, upload: Trace, store?: Trace, sample?: Mark) {
		const s = sample ? journal : background;
		const request = sample?.request;
		const { broker, app } = this.get(upload);
		const { encoder, object } = this.get(store ?? upload);
		const label = 'Model ' + upload.key;
		const node = upload.steps.find((step) => step.kind === 'app');
		const host = this.appPad(upload);
		const inline = upload.steps.at(-1)?.kind === 'object';
		if (app && node) {
			const text = node.name + (inline ? ' built inline · ' : ' handled ') + label;
			const work = s.mark(app.start, host, 'work', upload.key, text, undefined, app.end);
			if (inline) work.localWorkKind = 'ffmpeg';
			work.deliveryId = upload.id;
			if (app.input) Object.assign(work, { from: 0 }, app.input);
		}
		// Acknowledgements animate their own return paths. Only the sampled
		// final customer receipt belongs on the inspection timeline.
		const acknowledge = (hop: Crossing, from: number, to: number, receipt?: Mark) => {
			const reply =
				receipt ?? background.mark(hop.arrived, to, 'reply', upload.key, label + ' · Acknowledged');
			Object.assign(reply, hop, { from, deliveryId: upload.id });
			if (!receipt) reply.completesService = true;
		};
		if (app?.reply) acknowledge(app.reply, host, 0, sample);
		if (inline) {
			if (object?.reply) acknowledge(object.reply, 4, host);
			if (object) recordWrite(s, upload, object, request, host);
			return;
		}
		if (broker?.reply) acknowledge(broker.reply, 3, host);
		const pickup = encoder?.start ?? (store && store.start - transcodeMs(store.sizeMB ?? 0));
		const accepted = broker?.end ?? Math.min(upload.start + upload.ms, pickup ?? s.duration);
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
			encoder?.end ?? store?.start,
		);
		work.deliveryId = upload.id;
		// A free encoder claims the delivery directly. No earlier transit
		// exists, even if a waiting job is picked up at the same instant.
		work.departed = pickup;
		work.request = request;
		work.order = request?.order;
		work.stage = 'Processing';
		if (object) recordWrite(s, upload, object, request);
	}

	// The worker allocates a new trace id on pickup, before the store trace
	// can be observed. Match open worker stays in dispatch order to the
	// earliest outstanding admission of that key on this single FIFO.
	close(outstanding: Iterable<Trace>) {
		const jobs = Array.from(outstanding).sort(
			(a, b) => (this.get(a).broker?.end ?? a.start) - (this.get(b).broker?.end ?? b.start),
		);
		let encoding = 0,
			storing = 0;
		if (this.traffic && this.encoder) {
			const { stays, now } = this.traffic;
			for (const stay of stays) {
				if (stay.node !== this.encoder || this.finished.has(stay.id) || stay.lost || stay.rejected) continue;
				const t = jobs.find((t) => t.key === stay.key && !this.get(t).encoder);
				if (!t) continue;
				const activity = this.get(t);
				activity.encoder = interval(this.traffic, stay);
				if (stay.end > now) encoding++;
				else {
					storing++;
					activity.object = interval(
						this.traffic,
						stays.findLast((s) => s.id === stay.id && s.node !== this.encoder),
					);
				}
			}
		}
		return { jobs, encoding, storing, queued: jobs.length - encoding - storing };
	}
}
