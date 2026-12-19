import { FlightTrace } from './flight-trace';
import type { JobTrace, JobTrack, JobWork } from './job-trace';
import { arrival, departure } from './replay-pace';
import { ReplaySegments } from './replay-segments';
import type { Mark } from './types';

/** One submission, including its observer and every delivery attempt.
 * Reserve time for each pickup to clear the broker before its own
 * worker rises. Other observers' polls never change the camera speed. */
class JobPace extends ReplaySegments {
	constructor(track: JobTrack, jobs: JobTrace) {
		super();
		const stops = new Set<number>();
		const legs = new Set<number>();
		const retries = new Set<number>();
		for (const work of track.log.work) {
			if (work.phase !== 'backoff') continue;
			const release = jobs.nextRetryEvent(work, work.from);
			if (release < work.until) {
				stops.add(release);
				retries.add(work.until);
			}
		}
		for (const point of track.steps) stops.add(point.at);
		for (const m of track.marks) {
			if (m.from === undefined) continue;
			const start = departure(m), end = arrival(m);
			stops.add(start);
			stops.add(end);
			if (start < end) legs.add(end);
		}
		const budget = Math.max(90, Math.min(950, 18000 / stops.size));
		for (const at of [...stops].sort((a, b) => a - b))
			this.segment(at, retries.has(at) ? 620 : legs.has(at) ? 320 : budget, 80);
	}
}

export class JobRoute {
	readonly scale;
	readonly flight;
	readonly from;
	readonly until;
	constructor(readonly track: JobTrack, jobs: JobTrace) {
		this.scale = new JobPace(track, jobs);
		this.flight = new FlightTrace(track.marks, this.scale, 100);
		this.from = track.log.request.at;
		// A permanently lost delivery can still receive later status
		// replies. Stop at the loss, leaving those replies on Next GET.
		const stop = track.steps.find(s => s.event.kind === 'stop' && s.event.failed &&
			s.work?.interrupted && s.work.interrupted.retryAt === undefined);
		this.until = (stop ?? track.steps.at(-1))?.at ?? this.from;
	}
}

/** Compare the same customer's work after a refit. The remote attempt
 * may have become a series of local CPU batches, or vice versa. */
export function refitJob(before: JobTrack, after: JobTrack, now: number, chosen?: Mark): { at: number; mark?: Mark } {
	const point = before.at(now, chosen);
	if (!point) return { at: now };
	const work = point.work ?? before.active(now);
	const updated = after.log.work;
	if (work && now >= work.from && now < work.until) {
		// A refusal uses a worker slot but consumes no attempt. Count it
		// separately so a shorter backoff sequence still matches real work.
		const same = (other: JobWork) => work.processor === other.processor && work.step === other.step;
		let attempt = 0, refusals = 0;
		for (const prev of before.log.work) {
			if (work === prev) break;
			if (!same(prev)) continue;
			if (prev.phase === 'backoff') refusals++;
			else {
				attempt++;
				refusals = 0;
			}
		}
		const next = updated.find(w => {
			if (!same(w)) return false;
			if (w.phase !== 'backoff') return attempt-- === 0;
			return !attempt && work.phase === 'backoff' && refusals-- === 0;
		}) ?? updated.find(w => w.processor !== work.processor && w.mark.kitPart === work.mark.kitPart);
		if (next) {
			// Several beds can receive different checks at once. Carry the
			// actual attempt through the refit, including its outbound hop.
			const pickup = work.processor === 'worker' && now < work.mark.at;
			return { at: pickup ? next.from : next.mark.at, mark: next.mark };
		}
	}
	if (point.event.kind === 'saved' || point.event.kind === 'issued') {
		const matched = after.log.events.find(e => e.kind === point.event.kind);
		return { at: matched?.at ?? now, mark: matched?.mark };
	}
	return { at: Math.min(now, after.steps.at(-1)?.at ?? now) };
}
