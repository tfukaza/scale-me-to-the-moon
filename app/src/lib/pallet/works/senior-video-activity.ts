import { transcodeMs } from '../../factory/media-jobs';
import type { Trace } from '../../factory/workload';
import type { RequestSlip } from '../../game/resources/order';
import type { TrafficStay, TrafficView } from '../../game/traffic';
import type { Slip } from './fleet-model';

interface Interval {
	start: number;
	end: number;
}
export interface Activity {
	app?: Interval;
	broker?: Interval;
	encoder?: Interval;
	object?: Interval;
}

// Traffic recycles stays. Keep only the measured start and end of each operation.
function interval(stay?: TrafficStay): Interval | undefined {
	if (stay && !stay.rejected && !stay.lost) return { start: stay.start, end: stay.end };
}

/** Both inline and background builds occupy S3 before their write commits. */
export function recordWrite(s: Slip, t: Trace, object: Interval, request?: RequestSlip, inline = false) {
	const label = 'Model ' + t.key;
	if (object.start <= s.duration) {
		const write = s.mark(object.start, 4, 'wait', t.key, label + ' · S3 writing', undefined, object.end);
		write.deliveryId = t.id;
		write.request = request;
		write.order = request?.order;
		write.stage = 'Held';
		write.waitingFor = 'write';
	}
	if (object.end <= s.duration) {
		const commit = s.mark(object.end, 4, 'write', t.key, label + ' · S3 stored', inline ? 1 : undefined);
		commit.deliveryId = t.id;
	}
}

export class ArchiveActivity {
	private readonly seen = new WeakMap<Trace, Activity>();
	private readonly finished = new Set<number>();
	constructor(
		private readonly traffic?: TrafficView,
		private readonly encoder?: string,
	) {}

	observe(t: Trace) {
		if (!this.traffic) return;
		if (t.op === 'store') this.finished.add(t.id);
		const visits: Activity = {};
		for (const { kind, node } of t.steps) {
			if (kind !== 'app' && kind !== 'broker' && kind !== 'encoder' && kind !== 'object') continue;
			const stay = this.traffic.stays.findLast((s) => s.id === t.id && s.node === node);
			visits[kind] = interval(stay);
		}
		this.seen.set(t, visits);
	}

	get(t: Trace): Activity {
		return this.seen.get(t) ?? {};
	}

	// The broker and encoder see every accepted build. Keep the upload's id
	// through pickup even if another submission asks for the very same model.
	recordJob(s: Slip, upload: Trace, store?: Trace, request?: RequestSlip) {
		const { broker } = this.get(upload);
		const { encoder, object } = this.get(store ?? upload);
		const pickup = encoder?.start ?? (store && store.start - transcodeMs(store.sizeMB ?? 0));
		const label = 'Model ' + upload.key;
		const accepted = broker?.end ?? Math.min(upload.start + upload.ms, pickup ?? s.duration);
		const hold = s.mark(
			accepted,
			3,
			'wait',
			upload.key,
			label + ' · RabbitMQ accepted',
			1,
			pickup ?? s.duration,
		);
		hold.deliveryId = upload.id;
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
				activity.encoder = interval(stay);
				if (stay.end > now) encoding++;
				else {
					storing++;
					activity.object = interval(stays.findLast((s) => s.id === stay.id && s.node !== this.encoder));
				}
			}
		}
		return { jobs, encoding, storing, queued: jobs.length - encoding - storing };
	}
}
