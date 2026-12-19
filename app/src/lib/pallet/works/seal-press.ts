import { stamp } from '../cargo';

export const sealArt = '/machines/seal-press.png';
// Bottom centre of a half-tile tray, directly on the entry rollers.
export const sealIntake = { x: -48, y: -24, edge: -60 } as const;

const frames = Array.from({ length: 23 }, (_, i) =>
	[i % 5 * 160, Math.floor(i / 5) * 160, 160, 160, -80, -108] as const);

/** Hit testing follows the cap and the crank. All three lamps are
 * recessed inserts and leave the outer profile untouched. */
export function sealFrame(
	phase: number, installed: boolean, _waiting: boolean, _refused: boolean, _selected: boolean, ready = true,
) {
	if (!installed) return frames[0];
	if (!ready) return frames[1];
	if (phase < 0) return frames[2];
	return frames[3 + Math.round(Math.min(1, phase) * 16)];
}

/** A single admission spans one full turn. Neighbouring calls can be
 * queued and refused simultaneously without displacing the active die. */
export function drawSeal(
	c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number,
	phase: number, installed: boolean, waiting: boolean, refused: boolean, selected: boolean, ready = true,
) {
	stamp(c, img, x, y, sealFrame(phase, installed, waiting, refused, selected, ready));
	if (selected && installed && ready) stamp(c, img, x, y, frames[20]);
	if (waiting) stamp(c, img, x, y, frames[21]);
	if (refused) stamp(c, img, x, y, frames[22]);
}
