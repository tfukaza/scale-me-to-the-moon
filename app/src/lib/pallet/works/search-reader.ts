import { aperture, packet, stamp } from '../cargo';
import { gridCargo } from './grid-cargo';
import { stampPiece } from './loose-part';
import { paintHoist, fittingArt } from './platform-art';
import { partArt } from './returns';
import type { SearchTrace } from './search-trace';
import { groundOffset } from '$lib/render/workshop-camera';
import frames from './search-reader.json';

export const searchArt = '/machines/search-reader.png';

function ramp(t: number) {
	const p = Math.max(0, Math.min(1, t));
	return p * p * (3 - 2 * p);
}

export function paintSearch(
	c: CanvasRenderingContext2D, images: Record<string, HTMLImageElement>,
	x: number, y: number, trace: SearchTrace, now: number, reduced: boolean,
) {
	const sheet = images[searchArt];
	stamp(c, sheet, x, y, frames.body[0]);
	const sweep = trace.sweep;
	const t = sweep ? (now - sweep.start) / (sweep.end - sweep.start) : 0;
	const lens = !sweep ? 0 : reduced ? 8 : 1 + Math.round(14 * ramp(Math.min(t / 0.6, (1 - t) / 0.4)));
	stamp(c, sheet, x, y, frames.lens[lens]);
	const signal = trace.update?.log?.action === 'skip' ? 3 : sweep ? 1 : trace.update ? 2 : 0;
	stamp(c, sheet, x, y, frames.indicator[signal]);
	for (let i = 0; i < frames.seats.length; i++) {
		const seat = frames.seats[i], u = x + seat[0], v = y + seat[1];
		const work = trace.visible[i];
		const at = work ? reduced ? 0.68 : (now - work.start) / (work.end - work.start) : 0;
		// Advance over the slip, then retrace the rail over the result.
		const travel = Math.min((at - 0.1) / 0.25, (0.9 - at) / 0.37);
		const head = work ? 1 + Math.round(12 * ramp(travel)) : 0;
		stamp(c, sheet, u, v, frames.back[head]);
		// Both lifts clear the mouth before exchanging cargo below deck.
		const outgoing = at >= 0.39;
		const half = outgoing ? Math.min(at - 0.39, 1 - at) : Math.min(at, 0.39 - at);
		const item = outgoing ? work?.item : undefined;
		const bed = v - groundOffset;
		const open = work && (!outgoing || item) ? Math.round(6 * ramp(half / 0.06)) : 0;
		paintHoist(c, images[fittingArt], u, bed, false, open);
		if (open === 6 && work) {
			const drop = Math.round((item ? 30 : 16) * (1 - ramp((half - 0.06) / 0.09)));
			const grip = Math.round(2 * ramp((half - 0.13) / 0.04));
			if (drop) aperture(c, u, bed, 12);
			paintHoist(c, images[fittingArt], u, bed + drop, false, 7 + grip);
			if (item) stampPiece(c, images[partArt], images[gridCargo], u, v + drop, item, 0);
			else packet(c, u, bed + 5 + drop, work.row, false);
			paintHoist(c, images[fittingArt], u, bed + drop, false, 10 + grip);
			if (drop) c.restore();
		}
		stamp(c, sheet, u, v, frames.front[head]);
		const result = trace.signals[i] ?? (at >= 0.78 ? item : undefined);
		const lamp = result ? 1 + 2 * result.part + Number(result.revision >= 2) : 0;
		stamp(c, sheet, u, v, frames.contact[lamp]);
	}
}
