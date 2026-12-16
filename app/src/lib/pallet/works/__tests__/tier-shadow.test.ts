import { expect, it } from 'vitest';
import { tierRise } from '../platform';
import { shadeAlpha } from '../tier-shadow';

it('retains lower cargo contrast and lets light in toward the open sill', () => {
	const ceiling = shadeAlpha(0);
	const base = shadeAlpha(tierRise);
	expect(ceiling).toBeLessThan(0.4 * 255);
	expect(ceiling).toBeGreaterThan(0.3 * 255);
	expect(base).toBeLessThan(0.1 * 255);
	expect(shadeAlpha(-1)).toBe(ceiling);
	expect(shadeAlpha(tierRise + 1)).toBe(base);
	for (let y = 1; y <= tierRise; y++) {
		const delta = shadeAlpha(y - 1) - shadeAlpha(y);
		expect(delta).toBeGreaterThanOrEqual(0);
		expect(delta).toBeLessThanOrEqual(2);
	}
});
