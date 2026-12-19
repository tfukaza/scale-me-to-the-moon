import { aperture, box, boxSeat, packet, stamp } from '../cargo';
import { groundOffset } from '$lib/render/workshop-camera';
import { paintHoist } from './platform-art';
import type { GateTrace } from './gate-trace';
import frames from './gate.json';

export const gateArt = '/machines/pallet-gate.png';

function ramp(t: number) {
	const u = Math.min(1, Math.max(0, t));
	return u * u * (3 - 2 * u);
}

// The two beds are one tile apart. Paint each behind its own near wall,
// with the forward row last so both loads keep their actual silhouettes.
export function gateFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, fittings: HTMLImageElement,
	x: number, y: number, gate: GateTrace | undefined, now: number, reduced: boolean,
) {
	stamp(c, sheet, x, y, frames.case[0][0]);
	for (let lane = 0; lane < 2; lane++) {
		const pass = gate?.visible[lane];
		const t = !pass ? 0 : reduced ? 0.5 : (now - pass.mark.at) / (pass.end - pass.mark.at);
		const half = Math.min(t, 1 - t);
		const lift = Math.round(8 * ramp(half / 0.26));
		const opening = pass?.stop ? 0 : lift;
		const reverse = pass?.reverse || (pass?.stop && t >= 0.5);
		// Four quarter-pitch frames per twelve projected pixels. Retreat
		// along the same belt after a brief hold against the stop.
		const distance = pass?.stop ? 15 * ramp((half - 0.22) / 0.20) : 48 * ramp((t - 0.22) / 0.56);
		const step = Math.round(pass?.reverse ? 48 - distance : distance);
		const phase = Math.round((reverse ? 48 - step : step) / 3) % 4;
		const belt = !pass ? 0 : 1 + (reverse ? 4 : 0) + phase;
		stamp(c, sheet, x, y, frames.piston[lane][lift]);
		stamp(c, sheet, x, y, frames.bed[lane][0]);
		stamp(c, sheet, x, y, frames.belt[lane][belt]);
		const well = pass?.stop ? 0 : Number((t >= 0.5) !== !!pass?.reverse);
		const door = pass ? Math.round(6 * Math.min(ramp(half / 0.06), ramp((0.33 - half) / 0.11))) : 0;
		for (let end = 0; end < 2; end++)
			stamp(c, sheet, x, y, frames.shutter[2 * lane + end][end === well ? door : 0]);
		// The stop retracts into the far rail before the carrier crosses.
		if (opening > 3) stamp(c, sheet, x, y, frames.latch[lane][opening]);
		if (pass) {
			const mark = pass.mark;
			const track = frames.track[lane];
			const seat = track[step];
			const u = x + seat[0], v = y - groundOffset + seat[1];
			if (half > 0.06) {
				const key = mark.stockKey ?? mark.key;
				const drop = Math.round((mark.kitPart === undefined ? 16 : 26) * (1 - ramp((half - 0.06) / 0.16)));
				if (drop) aperture(c, u, v, 12);
				const grip = Math.round(2 * ramp((half - 0.14) / 0.08));
				if (drop) paintHoist(c, fittings, u, v + drop, false, 7 + grip);
				if (mark.kitPart !== undefined) box(c, u, v + boxSeat + drop, key, mark.version ?? 1, false, mark.kitPart);
				else packet(c, u, v + 5 + drop, key, false);
				if (drop) paintHoist(c, fittings, u, v + drop, false, 10 + grip);
				if (drop) c.restore();
			}
		}
		if (opening <= 3) stamp(c, sheet, x, y, frames.latch[lane][opening]);
		const indicator = gate?.indicators[lane] ?? 0;
		stamp(c, sheet, x, y, frames.front[lane][indicator]);
		const travel = pass ? Math.round(3 * ramp(t / 0.28)) : 3;
		const slide = indicator < 2 ? indicator : 2 + (indicator - 2) * 4 + travel;
		stamp(c, sheet, x, y, frames.slide[lane][slide]);
	}
}
