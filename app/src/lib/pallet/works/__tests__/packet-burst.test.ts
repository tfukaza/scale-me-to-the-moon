import { expect, it } from 'vitest';
import { animationFrameMs } from '../../../ui/animation-frames';
import { burstMs, lossHoldMs, lossLabels, paintPacketBurst } from '../packet-burst';

function paint(age: number, still = false) {
	const marks: { x: number; y: number; w: number; h: number; color: string; alpha: number }[] = [];
	const c = {
		fillStyle: '#fff',
		globalAlpha: 0.45,
		fillRect(x: number, y: number, w: number, h: number) {
			marks.push({ x, y, w, h, color: this.fillStyle, alpha: this.globalAlpha });
		},
	};
	paintPacketBurst(c as unknown as CanvasRenderingContext2D, 10.1, 15.8, age, still);
	expect(c.fillStyle).toBe('#fff');
	expect(c.globalAlpha).toBe(0.45);
	return marks;
}

it('breaks at the measured contact, disperses in whole pixels and clears on rewind', () => {
	const poses = Array.from({ length: 10 }, (_, i) => paint(i * animationFrameMs));
	expect(poses[0].at(-1)).toMatchObject({ x: 10, y: 16, color: '#ffe9c4' });
	for (const [i, pose] of poses.entries()) {
		expect(pose.length).toBeGreaterThan(0);
		if (i) expect(pose).not.toEqual(poses[i - 1]);
		for (const { x, y, w, h, alpha } of pose) {
			expect([x, y, w, h].every(Number.isInteger)).toBe(true);
			expect(Math.max(10 - x, x + w - 11, 16 - y, y + h - 17)).toBeLessThanOrEqual(13);
			expect(alpha).toBeLessThanOrEqual(0.45);
		}
	}
	expect(poses[9][0].alpha).toBeLessThan(poses[1][0].alpha);
	expect(paint(burstMs)).toEqual([]);
	expect(paint(5.5 * animationFrameMs)).toEqual(poses[5]);
	expect(paint(-0.001)).toEqual([]);
	expect(paint(0)).toEqual(poses[0]);
});

it('holds two open ends without sparks or fading for reduced motion', () => {
	const cut = paint(0, true);
	expect(cut.some(({ x, w }) => x + w <= 10)).toBe(true);
	expect(cut.some(({ x }) => x > 10)).toBe(true);
	expect(cut.every(({ x, w }) => x + w <= 10 || x > 10)).toBe(true);
	expect(paint(burstMs - 0.01, true)).toEqual(cut);
	expect(paint(burstMs, true)).toEqual([]);
});

it('keeps counts on the native grid, stacks adjacent callouts and clears them on seek', () => {
	const labels: { x: number; y: number; w: number; alpha: number }[] = [];
	const pen = {
		canvas: { width: 240 },
		fillStyle: '#abc',
		globalAlpha: 0.8,
		fillRect(x: number, y: number, w: number, h: number) {
			expect([x, y, w, h].every(Number.isInteger)).toBe(true);
			if (h === 16) labels.push({ x, y, w, alpha: this.globalAlpha });
		},
	};
	const paint = lossLabels(pen);
	paint.draw(102.5, 122.6, 20, 0, false);
	paint.draw(150.5, 122.6, 1, lossHoldMs - 100, false);
	expect(labels).toHaveLength(2);
	expect(labels[0].w - labels[1].w).toBe(8);
	expect(labels[0].y - labels[1].y).toBeGreaterThanOrEqual(20);
	expect(labels[1].alpha).toBeCloseTo(0.4);
	paint.reset();
	paint.draw(102.5, 122.6, 20, lossHoldMs - 100, true);
	expect(labels[2]).toEqual(labels[0]);
	paint.draw(110, 120, 1, lossHoldMs, true);
	paint.draw(110, 120, 1, -1, false);
	expect(labels).toHaveLength(3);
	expect(pen.fillStyle).toBe('#abc');
	expect(pen.globalAlpha).toBe(0.8);
});
