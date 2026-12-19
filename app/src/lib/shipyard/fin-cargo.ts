import { aperture } from '../pallet/cargo';
import { paintHoist } from '../pallet/works/platform-art';

export const finArt = '/machines/fin-cargo.png';

const column = { request: 0, blue: 1, orange: 2, receipt: 3 } as const;
export type FinLoad = keyof typeof column;
const frames = Array.from({ length: 8 }, (_, i) => [(i % 4) * 32, i < 4 ? 0 : 32, 32, 32, -16, -24] as const);

/** Only the actual payload determines the light. An address stays neutral. */
export const signal: Record<FinLoad, string> = {
	request: '#fff5dc',
	blue: '#58aaff',
	orange: '#ff8737',
	receipt: '#60ffd1',
};

/** Origin is the centre of the half-tile contact on a machine or receiver. */
export function finFrame(load: FinLoad, selected = false) {
	return frames[column[load] + (selected ? 4 : 0)];
}

export function finCargo(
	c: CanvasRenderingContext2D,
	image: HTMLImageElement,
	x: number,
	y: number,
	load: FinLoad,
	selected = false,
) {
	const [sx, sy, w, h, dx, dy] = finFrame(load, selected);
	c.drawImage(image, sx, sy, w, h, x + dx, y + dy, w, h);
}

// The spindle and the scan bow sit at different heights above the
// socket. Both use the platform's two-piece hatch and travelling jaws.
export function hostLift(
	c: CanvasRenderingContext2D, fittings: HTMLImageElement, cargo: HTMLImageElement,
	x: number, y: number, renderer: boolean, load: FinLoad, progress: number, selected: boolean,
) {
	const t = Math.min(progress, 1 - progress);
	if (t <= 0) return;
	const bed = y - (renderer ? 18 : 24);
	const doors = Math.min(6, Math.floor(t * 48));
	paintHoist(c, fittings, x, bed, false, doors);
	if (doors < 6) return;
	const rise = Math.min(1, (t - 0.125) / 0.22);
	const drop = Math.round(29 * (1 - rise * rise * (3 - 2 * rise)));
	const grip = Math.round(2 * Math.min(1, Math.max(0, (t - 0.33) / 0.08)));
	if (drop) aperture(c, x, bed, 13);
	paintHoist(c, fittings, x, bed + drop, false, 7 + grip);
	finCargo(c, cargo, x, bed + drop, load, selected);
	paintHoist(c, fittings, x, bed + drop, false, 10 + grip);
	if (drop) c.restore();
}
