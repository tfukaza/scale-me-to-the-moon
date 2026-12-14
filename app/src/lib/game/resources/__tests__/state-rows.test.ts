import { expect, it } from 'vitest';
import { StateRows } from '../state-rows';

for (const mode of ['append', 'replace'] as const) {
	it(mode + ' looks up the newest indexed row without examining older records or other IDs', () => {
		const inventory = new StateRows<'In stock' | 'Sold'>(mode);
		for (let i = 0; i < 80; i++) inventory.commit(i, 'In stock', 10, 'dock');
		const before = inventory.records(4);
		inventory.commit(4, 'Sold', 10, 'register');
		inventory.commit(12, 'Sold', 11, 'register');
		const result = inventory.lookup(4);
		expect(result.nodes).toHaveLength(1);
		expect(result.rows).toBe(1);
		expect(result.found).toMatchObject([{ id: 4, state: 'Sold', at: 10, source: 'register' }]);
		expect(inventory.records(4).map((r) => r.state)).toEqual(mode === 'append' ? ['In stock', 'Sold'] : ['Sold']);
		expect(before[0].state).toBe('In stock');
		expect(inventory.lookup(81).found).toEqual([]);
	});
}
