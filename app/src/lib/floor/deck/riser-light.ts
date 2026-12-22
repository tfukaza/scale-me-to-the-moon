import type { Grid, Trace } from '../../game/resources/module-grid';
import type { TrafficLeg } from '../../game/traffic';
import { cablePulse } from '../cable/cable-pulse';
import { flightLight } from './flight-light';

// The exposed glass between the two crimps, bottom to top. Its local origin is the lower
// cell's centre. The four views of pallet-support.js expose slightly different faces.
const glass = [[16, -3], [-17, -3], [-15, -21], [14, -21]].map(([x, y]) =>
	Array.from({ length: 14 }, (_, i) => ({ x, y: y - i })));

const sweepMs = 1.6, fadeMs = 1.4;

/** A jack lights only at a measured departure or arrival. The same packet may visit several
 * Queries. Each reply belongs to the Send jack, even when its tray rises on a different tile. */
export function riserCell(grid: Grid, trace: Trace, leg: TrafficLeg, query: boolean) {
	if (!trace.storey || (trace.packet ?? trace.id) !== leg.id) return;
	if (leg.lost && query === leg.reply) return;
	if (!query) {
		const index = trace.intake ?? trace.steps[0]?.index;
		if (index === undefined || grid[index]?.kind !== 'ethernet') return;
		if (leg.reply ? trace.at <= leg.t0 : trace.at === leg.t1) return index;
		return;
	}
	for (const step of trace.steps) {
		if (grid[step.index]?.kind !== 'query') continue;
		if (leg.reply ? step.call?.returned === leg.t1 : (step.call?.depart ?? step.depart ?? step.worked) === leg.t0) return step.index;
	}
}

interface Flash {
	index: number;
	storey: number;
	up: boolean;
	color: string;
	age: number;
}

// Only the real handoff lights the branch. The deck is assigned when the incoming packet
// lands. The outgoing branch flashes as the packet leaves, with no extra simulated hop.
export class RiserLights {
	private readonly trays = new Map<number, Trace>();
	private readonly flashes: Flash[] = [];
	private count = 0;

	sample(host: string, grid: Grid, storeys: number, traces: readonly Trace[], legs: readonly TrafficLeg[], now: number) {
		this.count = 0;
		this.trays.clear();
		for (const trace of traces) {
			if (!trace.storey || trace.storey >= storeys || trace.at > now) continue;
			this.trays.set(trace.packet ?? trace.id, trace);
		}
		for (const leg of legs) {
			const query = leg.from === host;
			if (!query && leg.to !== host) continue;
			const up = query === leg.reply;
			const age = now - (up ? leg.t1 : leg.t0);
			if (age < 0 || age >= sweepMs + fadeMs) continue;
			const trace = this.trays.get(leg.id);
			if (!trace?.storey) continue;
			const index = riserCell(grid, trace, leg, query);
			if (index === undefined) continue;
			const color = flightLight(leg), storey = trace.storey;
			const f = this.flashes[this.count++];
			if (!f) this.flashes.push({ index, storey, up, color, age });
			else {
				f.index = index;
				f.storey = storey;
				f.up = up;
				f.color = color;
				f.age = age;
			}
		}
		return this;
	}

	paint(ctx: CanvasRenderingContext2D, index: number, outward: number, bay: number, x: number, y: number, still: boolean) {
		for (let i = 0; i < this.count; i++) {
			const f = this.flashes[i];
			if (f.index !== index || bay >= f.storey) continue;
			const order = f.up ? bay : f.storey - 1 - bay;
			const progress = still ? 1 : f.age / sweepMs * f.storey - order;
			if (progress < 0) continue;
			const lane = glass[outward], front = Math.round(Math.min(1, progress) * (lane.length - 1));
			ctx.save();
			ctx.translate(x, y);
			cablePulse(ctx, lane, front, !f.up, f.color, 'single', Math.min(1, (sweepMs + fadeMs - f.age) / fadeMs));
			ctx.restore();
		}
	}
}
