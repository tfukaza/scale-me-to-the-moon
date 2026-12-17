import { pixelDigits } from '../../factory/traffic-playback';
import type { RecordKey } from '../../game/resources/order';
import { stamp } from '../cargo';
import { keyPlate, links } from './models.json';

/** Match the press's pip keys. Stamp a number onto the blank nickel
 * plate for a linked row or a part key outside the small pip set. */
export function stampKey(
	c: CanvasRenderingContext2D,
	models: HTMLImageElement,
	x: number,
	y: number,
	{ part, key }: RecordKey,
) {
	const pips = part === undefined ? undefined : links[key - 1];
	stamp(c, models, x, y, pips ?? keyPlate);
	if (pips) return;
	const digits = String(key);
	const ink = c.fillStyle;
	c.fillStyle = '#8deaf6';
	// The recessed face is 12 × 6. Longer identifiers go just above it.
	const top = y - 16 + keyPlate[5];
	pixelDigits(c, digits, x - (digits.length * 2 - 1), top + (digits.length <= 3 ? 4 : -5), 1);
	c.fillStyle = ink;
}
