import { expect, it } from 'vitest';
import { packed, screen, tile } from '../infrastructure-art';
import { deck, inside } from '../../game/infrastructure/plan';
it('every rectangular allocation covers its tiles exactly once and hit tests on the same grid', () => {
	for (let width = 1; width <= deck.width; width++)
		for (let height = 1; height <= deck.height; height++) {
			const r = { x: deck.width - width, y: deck.height - height, width, height };
			const visited = new Set<string>();
			for (let i = 0; i < width * height; i++) {
				const point = packed(r, i);
				expect(inside(r, point)).toBe(true);
				expect(tile(screen(point.x + 0.5, point.y + 0.5))).toEqual(point);
				visited.add(point.x + '/' + point.y);
			}
			expect(visited.size).toBe(width * height);
		}
});
