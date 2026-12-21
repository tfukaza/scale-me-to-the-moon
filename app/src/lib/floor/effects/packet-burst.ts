import { animationFrameMs, elapsedFrames } from '../../ui/animation-frames';

const digits = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
	'111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
/** Print a numeric identifier without the count chip's plus sign or cap. */
function pixelDigits(sink: Pick<CanvasRenderingContext2D, 'fillRect'>, text: string, x: number, y: number, size: number) {
	let left = x;
	for (const char of text) {
		const bits = digits[char.charCodeAt(0) - 48];
		for (let i = 0; i < 15; i++) if (bits[i] === '1') sink.fillRect(left + (i % 3) * size, y + Math.floor(i / 3) * size, size, size);
		left += 4 * size;
	}
	return left - x - size;
}

// How long a callout holds after the latest loss at its place, and how long the fragments fly. Both are stage ms,
// measured from the recorded loss, so Pause freezes the count and the fragments.
export const lossHoldMs = 1200;
export const burstMs = 10 * animationFrameMs;

// The same graphite sleeve and red core as the severed fiber. The
// fragments follow short, unequal arcs like the factory's metal chips.
const sleeve = '#242932';
const red = '#ff695e';
const nickel = '#b2bab0';
const chips = [
	[-11, -2, -14, red],
	[8, -2, -17, nickel],
	[-7, 2, -7, nickel],
	[11, 2, -9, red],
] as const;

/** `age` is the stage time since the loss. Rewinding to contact restores the first pose. */
export function paintPacketBurst(c: CanvasRenderingContext2D, x: number, y: number, age: number, still: boolean) {
	if (age < 0 || age >= burstMs) return;
	const frame = elapsedFrames(age);
	const ink = c.fillStyle;
	const alpha = c.globalAlpha;
	x = Math.round(x);
	y = Math.round(y);
	if (still) {
		// Two broken ends, with the cut visible between them.
		for (let dx = -3; dx <= 3; dx += 6) {
			c.fillStyle = sleeve;
			c.fillRect(x + dx - 2, y - 2, 5, 5);
			c.fillStyle = red;
			c.fillRect(x + dx - 1, y - 1, 3, 3);
		}
	} else {
		if (frame < 5) {
			c.fillStyle = sleeve;
			c.fillRect(x - 2, y - 2, 5, 5);
			c.fillStyle = red;
			c.fillRect(x - 1, y - 1, 3, 3);
			if (frame < 2) {
				c.fillStyle = '#ffe9c4';
				c.fillRect(x, y, 1, 1);
			}
		}
		const t = frame / 9;
		const size = frame < 4 ? 3 : frame < 7 ? 2 : 1;
		if (frame >= 8) c.globalAlpha = alpha * (10 - frame) / 3;
		if (frame > 0) {
			for (const [dx, offset, dy, color] of chips) {
				const u = x + Math.round(Math.sign(dx) * 3 * (1 - t) + dx * t) - (size >> 1);
				const v = y + Math.round(offset * (1 - t) + dy * t + 16 * t * t) - (size >> 1);
				c.fillStyle = sleeve;
				c.fillRect(u - 1, v, size + 2, size + 1);
				c.fillStyle = color;
				c.fillRect(u, v, size, size);
			}
		}
	}
	c.fillStyle = ink;
	c.globalAlpha = alpha;
}

// Match the count chips' 3 × 5 type. The word stays the same for a single
// packet and a whole wave, so the number can change without moving its tip.
const lost = ['100100100100111', '111101101101111', '111100111001111', '111010010010010'];

type LabelPen = Pick<CanvasRenderingContext2D, 'fillRect' | 'fillStyle' | 'globalAlpha'>;
/** The edges callouts stay inside. A side left out has no edge, as on a floor that pans. */
export interface LabelBounds { readonly left?: number; readonly top?: number; readonly right?: number }

/** One short callout per contact. Reuse the occupied rows on later frames
 * and leave both sparks visible if adjacent outlets fail together. */
export function lossLabels(c: LabelPen, { left: west = -Infinity, top: north = -Infinity, right: east = Infinity }: LabelBounds = {}) {
	const rows: { x: number; y: number; width: number }[] = [];
	let used = 0;
	return {
		reset() { used = 0; },
		draw(x: number, y: number, count: number, age: number, still: boolean, align: 'center' | 'left' = 'center') {
			if (age < 0 || age >= lossHoldMs) return;
			const digits = String(count);
			const width = 40 + 8 * digits.length;
			let top = Math.max(north, Math.round(y) - 43);
			// Grow away from a busy intake or a load against the top
			// edge. Keep the tip on the contact as the count widens.
			const anchor = Math.round(x);
			const offset = top - north >= 16 && align === 'center' ? width / 2 : anchor - west >= width - 6 ? width - 6 : 6;
			const left = Math.max(west, Math.min(east - width, anchor - offset));
			let below = false;
			for (let i = 0; i < used; i++) {
				const other = rows[i];
				if (left < other.x + other.width + 2 && left + width + 2 > other.x && Math.abs(top - other.y) < 22) {
					if (other.y - north < 22) below = true;
					top = other.y + (below ? 22 : -22);
					i = -1;
				}
			}
			const row = rows[used] ??= { x: 0, y: 0, width: 0 };
			used++;
			row.x = left;
			row.y = top;
			row.width = width;
			const ink = c.fillStyle;
			const alpha = c.globalAlpha;
			if (!still) c.globalAlpha *= Math.min(1, (lossHoldMs - age) / 200);
			const tip = Math.max(left + 6, Math.min(left + width - 6, anchor));
			c.fillStyle = '#101e27';
			c.fillRect(left + 1, top, width - 2, 16);
			c.fillRect(left, top + 1, width, 14);
			c.fillRect(tip - 4, top + 16, 8, 2);
			c.fillRect(tip - 2, top + 18, 4, 2);
			c.fillStyle = '#fff5d7';
			const printed = pixelDigits(c, digits, left + 4, top + 3, 2);
			c.fillStyle = '#ff9783';
			c.fillRect(tip - 2, top + 16, 4, 2);
			for (let j = 0; j < lost.length; j++) {
				const start = left + 8 + printed + j * 8;
				for (let k = 0; k < 15; k++) {
					if (lost[j][k] === '1') c.fillRect(start + (k % 3) * 2, top + 3 + Math.floor(k / 3) * 2, 2, 2);
				}
			}
			c.fillStyle = ink;
			c.globalAlpha = alpha;
		},
	};
}
