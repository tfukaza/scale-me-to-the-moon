import { expect, it } from 'vitest';
import { messageHopMs } from '../../game/traffic';
import { fiber } from '../fiber';

const path = [
	{ x: 0, y: 30 },
	{ x: 96, y: 86 },
	{ x: 192, y: 30 },
];

function draw(elapsed: number, reply = false, fraction?: number, duplex = false) {
	const stamps: { x: number; y: number; size: number; color: string; alpha: number }[] = [];
	const pen: Pick<CanvasRenderingContext2D, 'globalAlpha' | 'fillStyle' | 'fillRect'> = {
		globalAlpha: 1,
		fillStyle: '',
		fillRect(x: number, y: number, size: number) {
			stamps.push({ x, y, size, color: String(pen.fillStyle), alpha: pen.globalAlpha });
		},
	};
	const ctx = pen as CanvasRenderingContext2D;
	fiber(ctx, {}, '', path, duplex).pulse(ctx, elapsed, reply, '#a5edff', fraction);
	expect(pen.globalAlpha).toBe(1);
	return stamps;
}

it('preserves the ordinary pulse, including in-flight frames even when a trail is requested', () => {
	const original = draw(messageHopMs);
	expect(original.filter((s) => s.size === 5)).toHaveLength(25);
	expect(original.filter((s) => s.color === '#fffce6')).toHaveLength(7);
	expect(draw(messageHopMs, false, 0)).toEqual(original);
	expect(draw(messageHopMs / 2, true, 1)).toEqual(draw(messageHopMs / 2, true));
});

it.each([false, true])(
	'leaves one bright receiving tip and a tapered trace on the same cable (reply %s)',
	(reply) => {
		const original = draw(messageHopMs, reply);
		const lit = draw(messageHopMs, reply, 1);
		expect(lit.slice(-original.length)).toEqual(original);
		const tip = lit.at(-1)!;
		const trace = lit.slice(0, -original.length);
		expect(Math.abs(tip.x + 1 - path[reply ? 0 : 2].x)).toBeLessThan(3);
		expect(Math.abs(trace.at(-1)!.x + 1 - path[reply ? 2 : 0].x)).toBeLessThan(3);
		expect(trace[0].alpha).toBeLessThan(tip.alpha);
		expect(trace.at(-1)!.alpha).toBeLessThan(trace[0].alpha);
		expect(trace.every((s) => s.size === 3 && s.color === '#a5edff')).toBe(true);
		expect(trace.every((s) => Number.isInteger(s.x) && Number.isInteger(s.y))).toBe(true);
		// The trace follows the elbow rather than drawing a chord between the two jacks.
		expect(trace.some((s) => s.y > tip.y + 40)).toBe(true);
	},
);

it('shortens at the sending end and fades with the original pulse', () => {
	const full = draw(messageHopMs, false, 1);
	const half = draw(messageHopMs, false, 0.5);
	expect(half.length).toBeLessThan(full.length);
	expect(Math.abs(Math.min(...half.map((s) => s.x)) + 1 - path[1].x)).toBeLessThan(3);
	const fading = draw(messageHopMs + 3, false, 0.5);
	expect(fading).toEqual(half.map((s) => ({ ...s, alpha: s.alpha / 2 })));
	expect(draw(messageHopMs + 7, false, 1)).toEqual([]);
});

it('keeps both directions inside the original jacket and separates their heads at the elbow', () => {
	for (const t of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]) {
		for (const reverse of [false, true]) {
			const tip = draw(t, reverse, 1, true).at(-1)!;
			const core = draw(t, reverse).at(-1)!;
			expect(tip.size).toBe(2);
			expect(tip.x).toBeGreaterThanOrEqual(core.x - 1);
			expect(tip.y).toBeGreaterThanOrEqual(core.y - 1);
			expect(tip.x).toBeLessThanOrEqual(core.x + 2);
			expect(tip.y).toBeLessThanOrEqual(core.y + 2);
		}
	}
	const a = draw(2, false, 0, true).at(-1)!,
		b = draw(2, true, 0, true).at(-1)!;
	expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(2);
});
