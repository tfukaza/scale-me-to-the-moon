import { expect, it } from 'vitest';
import { project } from '../../factory/isometric';
import { stations, statusWiring } from '../progress-scene';
import { port, wiring } from '../fiber';
import { board } from '../scene';
it('routes all four fibers along the projected deck axes', () => {
	for (const w of [300, 350, 370, 390, 485, 600, 659, 660, 710, 800, 1000, 1280, 1680]) {
		for (const h of [448, 475, 570, 610]) {
			const { inlet, lines, bridge } = wiring(board(w, h));
			for (const path of [inlet, ...lines, bridge]) {
				for (const [i, p] of path.entries()) {
					expect
						.soft(p.x > 6 && p.x < w - 6 && p.y > 16 && p.y < h - 6, JSON.stringify([w, h, p]))
						.toBe(true);
					if (i) expect(Math.abs(p.x - path[i - 1].x) * 14).toBeCloseTo(Math.abs(p.y - path[i - 1].y) * 24);
				}
			}
		}
	}
});

it('fits the single warehouse and keeps its two fibers on the same axes at closer zoom', () => {
	for (const w of [355, 390, 483, 659, 660, 760, 1280]) {
		for (const h of w < 660 ? [425, 520] : [340, 440]) {
			const b = board(w, h, true);
			expect(b.mid - 178).toBeGreaterThan(5);
			expect(b.store + 80).toBeLessThan(w);
			const { inlet, lines } = wiring(b);
			for (const path of [inlet, lines[0]]) {
				for (const [i, p] of path.entries()) {
					expect(p.x > 6 && p.x < w - 6 && p.y > 16 && p.y < h - 6).toBe(true);
					if (i) expect(Math.abs(p.x - path[i - 1].x) * 14).toBeCloseTo(Math.abs(p.y - path[i - 1].y) * 24);
				}
			}
		}
	}
});

it('connects all status fibers on the same grid up to each worker return jack', () => {
	for (const w of [355, 390, 483, 659, 660, 760, 900, 1150, 1520]) {
		for (const h of w < 660 ? [550, 570] : [445, 550, 610]) {
			const b = board(w, h);
			const paths = statusWiring(b);
			const { worker } = stations(b);
			const start = project(port(worker.x, worker.y, 'top', -24));
			const point = paths['worker>db'][0];
			expect(point.x).toBeCloseTo(start.x);
			expect(point.y).toBeCloseTo(start.y);
			for (const path of Object.values(paths)) {
				for (const [i, p] of path.entries()) {
					expect
						.soft(p.x > 6 && p.x < w - 6 && p.y > 16 && p.y < h - 6, JSON.stringify([w, h, p]))
						.toBe(true);
					if (i) expect(Math.abs(p.x - path[i - 1].x) * 14).toBeCloseTo(Math.abs(p.y - path[i - 1].y) * 24);
				}
			}
		}
	}
});
