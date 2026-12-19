import kitLight from './part-light.json';
import { messageHopMs } from '../../game/traffic';
import type { ReplayScale } from '../../game/pace';
import { filmMasterLight, filmReelLight, pipeLight, rowLight } from './grid-cargo';
import { cableKey } from './cable-key';
import { arrival, departure } from './replay-pace';
import { burstMs, lossHoldMs } from './packet-burst';
import type { Mark, Receipt } from './types';

/** The journal selects examples. A machine may record additional transfers
 * from the same run. A sampled mark can be referenced by both endpoints. */
export function trafficMarks(receipt: Receipt): readonly Mark[] {
	const logs = new Set<readonly Mark[]>();
	for (const fitting of receipt.fitted ?? []) {
		if (fitting.activity) logs.add(fitting.activity);
		if (fitting.admissions?.events.length) logs.add(fitting.admissions.events);
	}
	if (!logs.size) return receipt.marks;
	const marks = new Set(receipt.marks);
	for (const log of logs) for (const m of log)
		if (m.from !== undefined || m.cutFrom !== undefined || m.loss || m.bufferFull) marks.add(m);
	// Journal order is also the stable route order for the installed cables.
	return [...marks];
}

// Nose cone, fins, nozzle, capsule, tank and solar array follow the
// same order as the carrier inserts. An address alone has no part light.
function payloadLight(m: Mark, part?: number) {
	if (m.tableReturn?.kind === 'row') return rowLight(m.tableReturn.cargo);
	if (m.tableReturn?.kind === 'receipt' || m.stage === 'Save receipt') return '#60ffd1';
	if (m.cargo && (m.op === 'write' || m.op === 'reply' || m.waitingFor === 'write' || m.loss))
		return pipeLight(m.cargo);
	if (m.op === 'read' || m.op === 'drop') return;
	if (m.op === 'reply' && m.product === 'rendered' && m.slip?.complete) return filmMasterLight;
	if (m.op === 'write' && m.product === 'encoded' && m.request?.rendition?.media === 'film') return filmMasterLight;
	if (m.op === 'work' && (m.attempt?.product ?? m.product) === 'rendered') return filmReelLight(m.request ?? m.inFlight);
	const insert = m.kitPart ?? part;
	if (insert !== undefined && m.version !== undefined) return kitLight[insert];
	if (m.parcel) return rowLight(m.parcel.kind);
}

type Hue = 'fault' | 'reply' | 'urgent' | 'job' | 'request';

/** An admission decision belongs to the receiving station. A rejection
 * already on the way back, by contrast, leaves its sender as a fault. */
function emitted(m: Mark): Hue {
	if (m.returnOf !== undefined) return 'reply';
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
	readonly light?: string;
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
	readonly mark: Mark;
	readonly refused?: Mark['bufferFull'];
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

/** One change at one physical contact. Sharing a spark does not make two
 * failed operations the same packet. The label stays longer than the spark. */
interface LossStep {
	readonly impact: PacketImpact;
	count: number;
	until: number;
}

function losses(marks: readonly Mark[], pace: ReplayScale) {
	const events: PacketImpact[] = [];
	for (const m of marks) {
		if (!m.loss) {
			// A full rack ejects at the receiving mouth. Keep the incoming
			// flight intact and count the refusal once, even without fiber.
			if (m.bufferFull) events.push({
				mark: m, at: m.at, screen: pace.screenAt(m.at), pad: m.pad, reverse: false, age: 0, refused: m.bufferFull,
			});
			continue;
		}
		const { at, from, to, kind, departed, due } = m.loss;
		const inFlight = departed !== undefined && due !== undefined && due > departed;
		const cable = to !== undefined && (kind === 'link' || inFlight) ? cableKey(from, to) : undefined;
		const pad = kind === 'unsent' || kind === 'refused' ? from : kind === 'offline' && to !== undefined ? to : m.pad;
		events.push({
			mark: m, at, screen: pace.screenAt(at), pad, cable, reverse: to !== undefined && from > to,
			progress: kind !== 'link' && inFlight ? (at - departed) / (due - departed) : undefined,
			output: m.routeFault?.pad === pad ? m.routeFault.output : undefined,
			age: 0,
		});
	}
	// A timeout can journal a lost packet long after the cable failed.
	// Store the count as of each loss, never the final size of a wave.
	events.sort((a, b) => a.at - b.at);
	const latest = new Map<string, LossStep>();
	const busy = new Map<string, number>();
	const bursts: PacketImpact[] = [];
	const counts: LossStep[] = [];
	for (const impact of events) {
		const { at, screen, pad, output, cable, reverse, progress } = impact;
		// A split has two sparking tips on one broken fiber. Both
		// directions add to the same total at the center of the cut.
		const site = cable === undefined ? 'pad/' + pad + '/' + output
			: 'wire/' + cable + '/' + (progress === undefined ? 'cut' : reverse + '/' + progress);
		const tip = cable !== undefined && progress === undefined ? site + '/' + reverse : site;
		if ((busy.get(tip) ?? -Infinity) <= screen) {
			bursts.push(impact);
			busy.set(tip, screen + burstMs);
		}
		const prior = latest.get(site);
		if (prior && prior.impact.at === at) {
			prior.count++;
			continue;
		}
		const count = prior && screen < prior.impact.screen + lossHoldMs ? prior.count + 1 : 1;
		if (prior) prior.until = at;
		const step = { impact, count, until: Infinity };
		latest.set(site, step);
		counts.push(step);
	}
	return { bursts, counts };
}

/** Fiber length never enters playback time. Seek by departure, including
 * recorded arrivals well before service and zero-time local handoffs.
 * Only the receiving glow can persist after arrival. */
export class FlightTrace {
	readonly legs: Flight[] = [];
	readonly visible: Flight[] = [];
	readonly impacts: PacketImpact[] = [];
	readonly losses: Readonly<LossStep>[] = [];
	private readonly strikes: PacketImpact[];
	private readonly lossSteps: LossStep[];
	private nextStrike = 0;
	private nextLoss = 0;
	readonly cuts = new Map<number, Mark[]>();
	/** Light two strands only where traffic actually crosses in flight. */
	readonly duplex = new Set<number>();
	private time = -Infinity;
	private next = 0;

	constructor(
		marks: readonly Mark[],
		private readonly pace: ReplayScale,
		maxHold = Infinity,
		returnedParts?: ReadonlyMap<Mark, number>,
	) {
		const { bursts, counts } = losses(marks, pace);
		this.strikes = bursts;
		this.lossSteps = counts;
		for (const m of marks) {
			// A station can report an operator outcome about another pad.
			// Only an actual transfer lights the fiber between them.
			if (m.notice) continue;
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
				// A confirmed save returns a receipt, even when the stored
				// part also appears in the customer's inspection.
				light: payloadLight(m, returnedParts?.get(m)),
				refusedAt: m.op === 'drop' && !m.loss && hue !== 'fault' ? m.at : undefined,
				hue,
				mixed: false,
				landed,
				hold: Math.min(maxHold, start === end ? 320 : 210),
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
			const opposite = 2 * f.cable + Number(!f.reverse);
			if ((ends.get(opposite) ?? 0) > f.start) this.duplex.add(f.cable);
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
			this.nextLoss = 0;
			this.nextStrike = 0;
			this.visible.length = 0;
		}
		this.time = now;
		const screen = this.pace.screenAt(now);
		while (this.nextLoss < this.lossSteps.length && this.lossSteps[this.nextLoss].impact.screen + lossHoldMs <= screen)
			this.nextLoss++;
		this.losses.length = 0;
		for (let i = this.nextLoss; i < this.lossSteps.length && this.lossSteps[i].impact.at <= now; i++) {
			const step = this.lossSteps[i];
			if (now < step.until) this.losses.push(step);
		}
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
				if (prior.emitted === f.emitted && prior.light === f.light && prior.refusedAt === f.refusedAt) continue;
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
