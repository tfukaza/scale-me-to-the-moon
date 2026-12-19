import { keys } from './address-clock.json';
import { stamp } from '../cargo';

export const entranceArt = '/machines/entrance.png';
const frames = Array.from({ length: 10 }, (_, i) => [i * 80, 0, 80, 96, 8, -113] as const);

export function entranceFrame(closed: number, powered: boolean, selected: boolean) {
	const cell = !powered ? 9 : closed > 0 ? Math.max(1, Math.round(closed * 7)) : selected ? 8 : 0;
	return frames[cell];
}

/** Public-side semaphore on the rear of a host. A broken entrance can
 * coexist with a working rack. Only a power loss extinguishes the sign. */
export function drawEntrance(
	c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number,
	address: string, closed: number, powered: boolean, selected: boolean,
) {
	stamp(c, img, x, y, entranceFrame(closed, powered, selected));
	const glyph = keys.indexOf(address[0]?.toUpperCase() ?? '?');
	if (powered && glyph >= 0 && glyph < keys.length - 1)
		c.drawImage(img, glyph * 20, 96, 20, 32, x + 33, y - 108, 20, 32);
}
