import { messageHopMs } from '../../game/traffic';
import type { ReplayScale } from '../../game/pace';
import { arrival, departure } from './replay-pace';
import type { Mark, Receipt } from './types';

/** The journal selects examples. A machine may record additional transfers
 * from the same run. A sampled mark can be referenced by both endpoints. */
export function trafficMarks(receipt: Receipt): readonly Mark[] {
	const logs = new Set<readonly Mark[]>();
	for (const fitting of receipt.fitted ?? []) if (fitting.activity) logs.add(fitting.activity);
	if (!logs.size) return receipt.marks;
	const marks = new Set(receipt.marks);
	for (const log of logs) for (const m of log)
		if (m.from !== undefined || m.cutFrom !== undefined) marks.add(m);
	// Journal order is also the stable route order for the installed cables.
	return [...marks];
}

type Hue = 'fault' | 'reply' | 'urgent' | 'job' | 'request';

/** An admission decision belongs to the receiving station. A rejection
 * already on the way back, by contrast, leaves its sender as a fault. */
function emitted(m: Mark): Hue {
	if (m.op === 'reply') return m.stage === 'Blocked' ? 'fault' : 'reply';
	if (m.op === 'drop' && m.stage !== 'Incoming' && m.bufferFull !== 'intake') return 'fault';
	if (m.urgent) return 'urgent';
	return m.lane !== undefined ? 'job' : 'request';
}

export interface Flight {
	readonly mark: Mark;
	readonly start: number;
	readonly end: number;
	readonly cable: number;
	readonly reverse: boolean;
	readonly emitted: Hue;
	readonly refusedAt?: number;
	hue: Hue;
	/** A refusal and a normal reply are traveling the same strand together. */
	mixed: boolean;
	readonly landed: number;
	readonly hold: number;
	readonly trail: number;
	/** Normalized position on the existing fiber pulse strip, including the fading receiving tip. */
	elapsed: number;
	strength: number;
}

/** Fiber length never enters playback time. Seek by departure, including
 * recorded arrivals well before service and zero-time local handoffs.
 * Only the receiving glow can persist after arrival. */
export class FlightTrace {
	readonly legs: Flight[] = [];
	readonly visible: Flight[] = [];
	readonly cuts = new Map<number, Mark[]>();
	/** Light two strands only where traffic actually crosses in flight. */
	readonly duplex = new Set<number>();
	private time = -Infinity;
	private next = 0;

	constructor(
		marks: readonly Mark[],
		private readonly pace: ReplayScale,
	) {
		for (const m of marks) {
			const { from, pad } = m;
			if (m.cutFrom !== undefined) {
				const key = Math.min(m.cutFrom, pad) * 10 + Math.max(m.cutFrom, pad);
				if (!this.cuts.has(key)) this.cuts.set(key, []);
				this.cuts.get(key)!.push(m);
				continue;
			}
			if (from === undefined || from === pad) continue;
			const start = departure(m),
				end = arrival(m);
			const landed = pace.screenAt(end);
			const crossing = landed - pace.screenAt(start);
			const hue = emitted(m);
			this.legs.push({
				mark: m,
				start,
				end,
				cable: Math.min(from, pad) * 10 + Math.max(from, pad),
				reverse: from > pad,
				emitted: hue,
				refusedAt: m.op === 'drop' && hue !== 'fault' ? m.at : undefined,
				hue,
				mixed: false,
				landed,
				hold: start === end ? 320 : 210,
				trail: Math.max(0, 1 - crossing / 180),
				elapsed: 0,
				strength: 0,
			});
		}
		this.legs.sort(
			(a, b) =>
				a.start - b.start || a.end - b.end || a.cable - b.cable || Number(a.reverse) - Number(b.reverse),
		);
		// Keep the optical paths fixed from plug to plug, including on rewind.
		// Touching intervals and fading receiving lights aren't concurrent flights.
		const ends = new Map<number, number>();
		for (const f of this.legs) {
			if (f.start === f.end) continue;
			const lane = 2 * f.cable + Number(f.reverse);
			if ((ends.get(lane ^ 1) ?? 0) > f.start) this.duplex.add(f.cable);
			ends.set(lane, Math.max(f.mark.cutAt ?? f.end, ends.get(lane) ?? 0));
		}
	}

	disconnected(key: number, now: number) {
		const cuts = this.cuts.get(key);
		if (cuts) for (const cut of cuts) if (cut.at <= now && now < (cut.until ?? Infinity)) return true;
		return false;
	}

	seek(now: number) {
		if (now < this.time) {
			this.next = 0;
			this.visible.length = 0;
		}
		this.time = now;
		const screen = this.pace.screenAt(now);
		while (this.next < this.legs.length && this.legs[this.next].start <= now) {
			const f = this.legs[this.next++];
			if (screen >= f.landed + f.hold) continue;
			// Identical simultaneous waves share one optical path. Retain
			// every parcel in legs for the workers and the inspector.
			const prior = this.visible[this.visible.length - 1];
			if (
				prior &&
				prior.start === f.start &&
				prior.end === f.end &&
				prior.mark.cutAt === f.mark.cutAt &&
				prior.cable === f.cable &&
				prior.reverse === f.reverse
			) {
				if (prior.emitted === f.emitted && prior.refusedAt === f.refusedAt) continue;
				// Only known return signals can combine. An intake rejection
				// is still an ordinary incoming pulse until actual contact.
				if (
					(prior.emitted === 'reply' && f.emitted === 'fault') ||
					(prior.emitted === 'fault' && f.emitted === 'reply')
				) {
					prior.mixed = true;
					continue;
				}
			}
			f.mixed = false;
			this.visible.push(f);
		}
		let size = 0;
		for (const f of this.visible) {
			if (f.mark.cutAt !== undefined && now >= f.mark.cutAt) continue;
			const fade = Math.max(0, (screen - f.landed) / f.hold);
			if (fade >= 1) continue;
			f.hue = f.refusedAt !== undefined && now >= f.refusedAt ? 'fault' : f.emitted;
			f.elapsed =
				now >= f.end ? messageHopMs + fade * 6 : messageHopMs * ((now - f.start) / (f.end - f.start));
			f.strength = f.trail * (1 - fade);
			this.visible[size++] = f;
		}
		this.visible.length = size;
	}
}
