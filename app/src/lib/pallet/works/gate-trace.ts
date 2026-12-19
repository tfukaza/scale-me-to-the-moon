import { messageHopMs } from '../../game/traffic';
import { arrival, departure } from './replay-pace';
import type { Mark } from './types';

interface Passage {
	readonly mark: Mark;
	readonly end: number;
	readonly until: number;
	readonly signalUntil: number;
	readonly stop: boolean;
	readonly reverse: boolean;
}

// The well and the jacket form one rendered route within the measured
// crossing. Use the same share at every camera scale.
export const gateRelease = 0.42;

export function releasedFiber(progress: number, release = gateRelease) {
	return (progress - release) / (1 - release);
}

function handoff(at: number, mark: Mark) {
	// A second delivery of the same part can cross at the very same instant.
	return at + '/' + (mark.deliveryId ?? 'key' + mark.key);
}

// The valve has no queue or service clock. Match its recorded decisions to
// the outgoing crossings once. A return uses the same bed as its server.
// If a burst fills both inspection windows, leave the oldest loads in view
// until their own crossings end. No other crossing waits for the display.
export class GateTrace {
	private readonly beds: Passage[][] = [[], []];
	private readonly leads = new WeakSet<Mark>();
	private time = -Infinity;
	private readonly cursors = [0, 0];
	readonly visible: (Passage | undefined)[] = [undefined, undefined];
	readonly indicators = [0, 0];

	constructor(pad: number, marks: readonly Mark[]) {
		const outgoing = new Map<string, Mark>();
		const servers = new Set<number>();
		for (const m of marks) {
			const from = m.loss?.from ?? m.from;
			const to = m.loss?.to ?? m.pad;
			if (from === pad && to !== pad && !m.notice)
				outgoing.set(handoff(m.loss?.departed ?? departure(m), m), m);
			if (m.pad === pad && m.gate === 'return' && m.from !== undefined) servers.add(m.from);
		}
		const decisions: Mark[] = [];
		for (const m of marks) {
			if (m.pad !== pad || !m.gate || m.cutAt !== undefined || m.cutFrom !== undefined) continue;
			decisions.push(m);
			if (m.gate !== 'forward' && m.gate !== 'split') continue;
			const hop = outgoing.get(handoff(m.at, m));
			if (hop) servers.add(hop.loss?.to ?? hop.pad);
		}
		const ports = new Map([...servers].sort((a, b) => a - b).map((server, i) => [server, i % 2]));
		const free = [-Infinity, -Infinity];
		for (const mark of decisions) {
			const hop = outgoing.get(handoff(mark.at, mark));
			const reverse = mark.gate === 'return';
			const stop = mark.gate === 'refuse' || mark.gate === 'unwired';
			const server = reverse ? mark.from : hop?.loss?.to ?? hop?.pad;
			let lane = server === undefined || stop ? 0 : ports.get(server) ?? 0;
			if (free[lane] > mark.at && free[1 - lane] < free[lane]) lane = 1 - lane;
			// A local rejection can lack a sampled return. Keep the existing
			// mechanical rebound, without asserting a delivery on a cable.
			const arrivalAt = hop ? hop.loss?.due ?? arrival(hop) : mark.at + messageHopMs;
			const linked = !!hop && arrivalAt > mark.at;
			const end = linked ? mark.at + (arrivalAt - mark.at) * gateRelease : arrivalAt;
			// A cut interrupts the same path that an unbroken flight takes.
			const cut = hop?.loss?.at ?? hop?.cutAt ?? Infinity;
			const until = Math.min(end, cut);
			if (until <= mark.at) continue;
			if (hop && linked) this.leads.add(hop);
			this.beds[lane].push({ mark, end, until, stop, reverse, signalUntil: Math.min(arrivalAt, cut) });
			free[lane] = Math.max(free[lane], until);
			if (mark.gate === 'split') {
				this.beds[1 - lane].push({ mark, end, until, stop: true, reverse: false, signalUntil: until });
				free[1 - lane] = Math.max(free[1 - lane], until);
			}
		}
	}

	hasLead(mark: Mark) {
		return this.leads.has(mark);
	}

	seek(now: number) {
		for (let i = 0; i < this.beds.length; i++) {
			const list = this.beds[i];
			// Overlapping passages can finish out of order.
			let j = now < this.time ? 0 : this.cursors[i];
			while (j < list.length && list[j].until <= now) j++;
			this.cursors[i] = j;
			this.visible[i] = j < list.length && list[j].mark.at <= now ? list[j] : undefined;
			// Keep the signal seated after its carrier drops through the well.
			// Only the part of the crossing recorded on the jacket can hold it.
			const prior = list[j - 1];
			const route = this.visible[i] ?? (prior && now < prior.signalUntil ? prior : undefined);
			this.indicators[i] = !route ? 0 : route.stop ? 1 : route.reverse ? 3 : 2;
		}
		this.time = now;
	}
}
