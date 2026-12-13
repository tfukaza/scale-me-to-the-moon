import { describe, expect, it } from 'vitest';
import { FieldSession } from '../field-db/session';
import type { DatabaseScenario } from '../field-db/rules';

describe('field session', () => {
	it('runs another conditional-write scenario entirely from its definition', () => {
		const inventory: DatabaseScenario = {
			id: 'stock', number: '', name: 'Stock', client: '', storeName: 'Inventory', description: '', promise: '',
			idField: 'sku', fields: { sku: 'string', state: 'string' }, request: { item: 'string' }, slots: [],
			operations: { Claim: { kind: 'write', key: 'item',
				when: [{ left: 'row.state', op: '=', right: { literal: 'available' } }],
				set: { state: { literal: 'claimed' } } } },
			waves: [{ name: 'Claim', objective: '', initial: [{ sku: 'bolt', state: 'available' }],
				arrivals: [
					{ id: 'first', at: 0, input: { item: 'bolt' }, op: 'Claim', incident: 'Stock', expect: { status: 'accepted' } },
					{ id: 'second', at: 0, input: { item: 'bolt' }, op: 'Claim', incident: 'Stock', expect: { status: 'declined' } },
				], final: [{ sku: 'bolt', state: 'claimed' }], exactCount: 1 }],
		};
		const game = new FieldSession(inventory);
		while (!game.done) game.tick();
		expect(game.snapshot().passed).toBe(true);
	});
});
