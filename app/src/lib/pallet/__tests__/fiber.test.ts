import { expect, it } from 'vitest';
import { wiring } from '../fiber';
import { board } from '../scene';
it('routes all four fibers along the projected deck axes', () => {
	for (const w of [300, 350, 370, 390, 485, 600, 659, 660, 710, 800, 1000, 1280, 1680]) {
		for (const h of [448, 475, 570, 610]) {
			const { inlet, lines, bridge } = wiring(board(w, h));
			for (const path of [inlet, ...lines, bridge]) {
				for (const [i, p] of path.entries()) {
					expect.soft(p.x > 6 && p.x < w - 6 && p.y > 16 && p.y < h - 6, JSON.stringify([w, h, p])).toBe(true);
					if (i) expect(Math.abs(p.x - path[i - 1].x) * 14).toBeCloseTo(Math.abs(p.y - path[i - 1].y) * 24);
				}
			}
		}
	}
});
