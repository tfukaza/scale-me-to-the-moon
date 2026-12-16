import { animationFrameMs, elapsedFrames } from '../../ui/animation-frames';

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

/** Screen time since loss. Rewinding to contact restores the first pose. */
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
