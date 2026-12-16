import { messageHopMs } from '../../game/traffic';
import type { ReplayScale } from '../../game/pace';
import { arrival, departure } from './replay-pace';
import { burstMs } from './packet-burst';
import type { Mark, Receipt } from './types';

/** The journal selects examples. A machine may record additional transfers
 * from the same run. A sampled mark can be referenced by both endpoints. */
export function trafficMarks(receipt: Receipt): readonly Mark[] {
	const logs = new Set<readonly Mark[]>();
	for (const fitting of receipt.fitted ?? []) if (fitting.activity) logs.add(fitting.activity);
	if (!logs.size) return receipt.marks;
	const marks = new Set(receipt.marks);
	for (const log of logs) for (const m of log)
		if (m.from !== undefined || m.cutFrom !== undefined || m.loss) marks.add(m);
	// Journal order is also the stable route order for the installed cables.
	return [...marks];
}

type Hue = 'fault' | 'reply' | 'urgent' | 'job' | 'request';

/** An admission decision belongs to the receiving station. A rejection
 * already on the way back, by contrast, leaves its sender as a fault. */
function emitted(m: Mark): Hue {
	if (m.op === 'reply') return m.stage === 'Blocked' ? 'fault' : 'reply';
	// A lost copy/confirmation is journalled back at the writer. It never
	// broadcast its eventual failure on the outbound strand.
	if (m.loss) return m.loss.departed !== undefined && m.loss.to === m.pad ? 'reply' : 'request';
	if (m.op === 'drop' && m.stage !== 'Incoming' && m.bufferFull !== 'intake') return 'fault';
	if (m.urgent) return 'urgent';
	return m.lane !== undefined ? 'job' : 'request';
}

export interface Flight {
	readonly mark: Mark;
	readonly start: number;
	readonly end: number;
	readonly stopped?: number;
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

export interface PacketImpact {
	readonly at: number;
	readonly screen: number;
	readonly pad: number;
	readonly output?: number;
	readonly cable?: number;
	readonly reverse: boolean;
	/** A cut tip on a severed jacket, or the head on an intact one. */
	readonly progress?: number;
	age: number;
}

const cableKey = (a: number, b: number) => Math.min(a, b) * 10 + Math.max(a, b);

/** Many requests can die at the same contact. Merge the visual strike
 * there only, keeping every original outcome and both directions. */
function strikes(marks: readonly Mark[], pace: ReplayScale) {
	const events: PacketImpact[] = [];
	for (const m of marks) {
		if (!m.loss) continue;
		const { at, from, to, kind, departed, due } = m.loss;
		const inFlight = departed !== undefined && due !== undefined && due > departed;
		const cable = to !== undefined && (kind === 'link' || inFlight) ? cableKey(from, to) : undefined;
		const pad = kind === 'unsent' ? from : kind === 'offline' && to !== undefined ? to : m.pad;
		events.push({
			at, screen: pace.screenAt(at), pad, cable, reverse: to !== undefined && from > to,
			progress: kind !== 'link' && inFlight ? (at - departed) / (due - departed) : undefined,
			output: m.routeFault?.pad === pad ? m.routeFault.output : undefined,
			age: 0,
		});
	}
	events.sort((a, b) => a.at - b.at);
	const busy = new Map<string, number>();
	return events.filter((e) => {
		const site = e.cable === undefined ? 'pad/' + e.pad + '/' + e.output : 'wire/' + e.cable + '/' + e.reverse;
		if ((busy.get(site) ?? -Infinity) > e.screen) return false;
		busy.set(site, e.screen + burstMs);
		return true;
	});
}

/** Fiber length never enters playback time. Seek by departure, including
 * recorded arrivals well before service and zero-time local handoffs.
 * Only the receiving glow can persist after arrival. */
export class FlightTrace {
	readonly legs: Flight[] = [];
	readonly visible: Flight[] = [];
	readonly impacts: PacketImpact[] = [];
	private readonly strikes: PacketImpact[];
	private nextStrike = 0;
	readonly cuts = new Map<number, Mark[]>();
	/** Light two strands only where traffic actually crosses in flight. */
	readonly duplex = new Set<number>();
	private time = -Infinity;
	private next = 0;

	constructor(
		marks: readonly Mark[],
		private readonly pace: ReplayScale,
	) {
		this.strikes = strikes(marks, pace);
		for (const m of marks) {
			if (m.cutFrom !== undefined) {
				const key = cableKey(m.cutFrom, m.pad);
				if (!this.cuts.has(key)) this.cuts.set(key, []);
				this.cuts.get(key)!.push(m);
				continue;
			}
			const crossingLoss = m.loss?.departed === undefined ? undefined : m.loss;
			const from = crossingLoss?.from ?? m.from, pad = crossingLoss?.to ?? m.pad;
			if (from === undefined || from === pad) continue;
			const start = crossingLoss?.departed ?? departure(m),
				end = crossingLoss?.due ?? arrival(m);
			const landed = pace.screenAt(end);
			const crossing = landed - pace.screenAt(start);
			const hue = emitted(m);
			this.legs.push({
				mark: m,
				start,
				end,
				stopped: m.loss?.at ?? m.cutAt,
				cable: cableKey(from, pad),
				reverse: from > pad,
				emitted: hue,
				refusedAt: m.op === 'drop' && !m.loss && hue !== 'fault' ? m.at : undefined,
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
			ends.set(lane, Math.max(f.stopped ?? f.end, ends.get(lane) ?? 0));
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
			this.nextStrike = 0;
			this.visible.length = 0;
		}
		this.time = now;
		const screen = this.pace.screenAt(now);
		while (this.nextStrike < this.strikes.length && this.strikes[this.nextStrike].screen + burstMs <= screen)
			this.nextStrike++;
		this.impacts.length = 0;
		for (let i = this.nextStrike; i < this.strikes.length && this.strikes[i].at <= now; i++) {
			const strike = this.strikes[i];
			strike.age = screen - strike.screen;
			this.impacts.push(strike);
		}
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
				prior.stopped === f.stopped &&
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
			if (f.stopped !== undefined && now >= f.stopped) continue;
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
