import { describe, expect, it } from 'vitest';
import { cuePosition } from '../cue-position';

const panel = { width: 318, height: 56 };
const view = { width: 1024, height: 500 };

describe('tutorial prompt', () => {
	it('slides along the edge while pointing at the first or last control', () => {
		for (const left of [8, 980]) {
			const dock = { left, right: left + 36, top: 450, bottom: 486 };
			const p = cuePosition(dock, panel, view, []);
			expect(p.side).toBe('above');
			expect(p.y + panel.height).toBeLessThan(dock.top);
			expect(p.x).toBeGreaterThanOrEqual(8);
			expect(p.x + panel.width).toBeLessThanOrEqual(view.width - 8);
			expect(p.x + p.pointer).toBe(left + 18);
		}
	});

	it('leaves the floor control and lower tool drawer clear', () => {
		const button = { left: 460, right: 530, top: 318, bottom: 354 };
		const tools = { left: 0, right: view.width, top: 360, bottom: view.height };
		const p = cuePosition(button, panel, view, [tools]);
		expect(p.side).toBe('above');
		expect(p.y + panel.height).toBeLessThan(button.top);
	});

	it('keeps the focus action reachable when the player scrolls past a step', () => {
		for (const top of [-260, 820]) {
			const target = { left: 480, right: 540, top, bottom: top + 30 };
			const p = cuePosition(target, panel, view, []);
			expect(p.side).toBe(top < 0 ? 'below' : 'above');
			expect(p.y).toBeGreaterThanOrEqual(8);
			expect(p.y + panel.height).toBeLessThanOrEqual(view.height - 8);
		}
	});
});
