import { pixelDigits } from '../../factory/traffic-playback';
import { stamp } from '../cargo';
import { groundOffset } from './workshop-camera';
import { belts, freight, shutters } from './uplink.json';

type Pen = CanvasRenderingContext2D;

function ease(t: number) {
	if (t >= 1) return 1;
	if (t <= 0) return 0;
	return t * t * (3 - 2 * t);
}

/** Replace the idle shutter. The active reader poses already include the open doorway. */
export function rollDoor(c: Pen, art: HTMLImageElement, x: number, y: number, fraction: number) {
	const i = Math.round(ease(fraction) * shutters.length);
	if (i) stamp(c, art, x, y, shutters[i - 1]);
}

// The counter records the full consignment or queue, independently of
// how many objects can be inspected at once.
export function tally(c: Pen, x: number, y: number, count: number, ink: string) {
	const text = String(count);
	const half = text.length * 2 + 2;
	c.fillStyle = '#8b9896';
	c.fillRect(x - half - 1, y - 1, 2 * half + 1, 9);
	c.fillStyle = '#14212d';
	c.fillRect(x - half, y, 2 * half - 1, 7);
	c.fillStyle = ink;
	pixelDigits(c, text, x - half + 2, y + 1, 1);
}

// Project the near jamb and the underside of the transom. The moving
// tray may pass behind either edge. Clip in whole native pixel columns.
function portal() {
	const mask = new Path2D();
	for (let x = -52; x <= 68; x++) {
		const y = x < -18 ? -70 - Math.round((x + 35) * 14 / 24) : -128;
		mask.rect(x, y, 1, 80 - y);
	}
	return mask;
}
let mouth: Path2D | undefined;
export function freightCase(c: Pen, machine: HTMLImageElement, x: number, y: number, count: number) {
	stamp(c, machine, x, y, freight);
	tally(c, x, y - groundOffset - 18, count, '#ffe2a5');
}

export function rollShipment(c: Pen, machine: HTMLImageElement, x: number, y: number, inside: number, emerging: boolean) {
	if (inside <= 0) return;
	const distance = ease(inside);
	// Four stencil poses per half-tile repeat over three tiles.
	const phase = Math.round((emerging ? 1 - distance : distance) * 24) % 4;
	stamp(c, machine, x, y, belts[phase + (emerging ? 4 : 0)]);
	c.save();
	c.translate(x, y - groundOffset);
	c.clip(mouth ??= portal());
	// The whole case clears the near jamb before releasing the belt.
	c.translate(-x - Math.round(72 * distance), groundOffset - y - Math.round(42 * distance));
}
