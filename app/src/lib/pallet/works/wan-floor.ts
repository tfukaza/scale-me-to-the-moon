import { cablePulse } from '../../factory/cable-pulse';
import type { ReplayScale } from '../../game/pace';
import { stamp } from '../cargo';
import { flightTint } from './flight-light';
import type { Flight, FlightTrace } from './flight-trace';
import { groundOffset } from '$lib/render/workshop-camera';
import frames from './wan.json';

export const wanArt = '/machines/pallet-wan.png';

interface Outage {
	readonly at: number;
	until: number;
	resume?: number;
}

export class WanCircuit {
	private readonly outages: Outage[] = [];
	mode: 'open' | 'ready' | 'fault';
	gap: number;

	constructor(readonly pad: number, private readonly connected: boolean, flights: FlightTrace) {
		this.mode = connected ? 'ready' : 'open';
		this.gap = connected ? 0 : frames.isolationSteps;
		const cuts: Outage[] = [];
		for (const path of flights.cuts.values()) for (const cut of path) {
			const until = cut.until ?? Infinity;
			if ((cut.pad === pad || cut.cutFrom === pad) && until > cut.at) cuts.push({ at: cut.at, until });
		}
		cuts.sort((a, b) => a.at - b.at);
		for (const cut of cuts) {
			const previous = this.outages.at(-1);
			if (previous && cut.at <= previous.until) previous.until = Math.max(previous.until, cut.until);
			else this.outages.push(cut);
		}
		let next = 0;
		for (const outage of this.outages) {
			while (next < flights.legs.length) {
				const f = flights.legs[next];
				if (f.mark.from === pad && f.start >= outage.until && f.start < Math.min(f.stopped ?? Infinity, f.end)) {
					outage.resume = f.start;
					break;
				}
				next++;
			}
		}
	}

	seek(now: number, pace: ReplayScale, reduced: boolean) {
		if (!this.connected) return;
		let lo = 0, hi = this.outages.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (this.outages[mid].at <= now) lo = mid + 1;
			else hi = mid;
		}
		const cut = this.outages[lo - 1];
		const opening = !!cut && now < cut.until;
		this.mode = opening ? 'fault' : 'ready';
		if (!cut || (!opening && reduced)) {
			this.gap = 0;
			return;
		}
		// Faults stop the optical signal immediately. A spring pulls the
		// contacts apart. On recovery the first recorded launch can shorten
		// the closing stroke so a pulse never crosses an open guide.
		const edge = pace.screenAt(opening ? cut.at : cut.until);
		const duration = opening ? 95 : Math.min(165, cut.resume === undefined ? Infinity : pace.screenAt(cut.resume) - edge);
		const elapsed = pace.screenAt(now) - edge;
		const t = reduced || duration <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / duration));
		const eased = t * t * (3 - 2 * t);
		this.gap = Math.round(frames.isolationSteps * (opening ? eased : 1 - eased));
	}
}

// Incoming legs serialize at the contact bank. Only the outgoing leg
// lights the guide, and it stops on the same timestamp as its jacket.
function wanPosition(pad: number, f: Flight, now: number) {
	if (now < f.start || now >= (f.stopped ?? f.end) || now >= f.end) return -1;
	if (f.mark.pad === pad) return 0;
	if (f.mark.from !== pad) return -1;
	return (now - f.start) / (f.end - f.start);
}

const guides = frames.guideSamples.map(row => row.map(([x, y]) => ({ x, y, thin: true })));

export function wanFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	circuit: WanCircuit, traffic: FlightTrace, now: number, pace: ReplayScale, reduced: boolean,
) {
	const pad = circuit.pad;
	const live = traffic.visible.some(f => wanPosition(pad, f, now) >= 0);
	circuit.seek(now, pace, reduced);
	const housing = frames[circuit.mode];
	let sending = 0, receiving = 0;
	const ink = c.fillStyle;
	stamp(c, sheet, x, y, housing.case);
	stamp(c, sheet, x, y, frames.guides[circuit.gap]);
	if (circuit.mode === 'ready' && live) {
		c.save();
		c.translate(x, y - groundOffset);
		for (const f of traffic.visible) {
			const t = wanPosition(pad, f, now);
			if (t < 0) continue;
			const reply = f.mark.op === 'reply';
			const incoming = f.mark.pad === pad;
			const bars = incoming && !reduced ? 1 + Math.floor(4 * (now - f.start) / (f.end - f.start)) : 5;
			if (reply) receiving = Math.max(receiving, bars);
			else sending = Math.max(sending, bars);
			if (incoming) continue;
			const path = guides[Number(reply)];
			const head = Math.round((reduced ? 0.5 : t) * (path.length - 1));
			cablePulse(c, path, head, false, flightTint(f, traffic.duplex.has(f.cable)), 'follow');
		}
		c.restore();
	}
	stamp(c, sheet, x, y, housing.front);
	for (let i = 0; i < 2; i++) {
		const bars = i ? receiving : sending;
		c.fillStyle = i ? '#8acbe8' : '#9cddbf';
		for (let j = 0; j < bars; j++) {
			const [u, v] = frames.barPixels[i][j];
			c.fillRect(x + u - 1, y - groundOffset + v, 3, 1);
		}
	}
	c.fillStyle = ink;
}
