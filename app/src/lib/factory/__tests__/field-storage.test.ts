import { describe, expect, it } from 'vitest';
import { FieldIndex, type Query, type Row } from '../field-db/storage';
import { FieldSession } from '../field-db/session';
import type { DatabaseScenario } from '../field-db/rules';

describe('field storage', () => {
	it('moves an updated row out of its old group and order position', () => {
		const order = [{ field: 'score', descending: true }, { field: 'id' }];
		const index = new FieldIndex<Row>({ id: 'id', group: 'team', order, buckets: 4 });
		index.add({ id: 'one', team: 'red', score: 10 });
		index.add({ id: 'two', team: 'blue', score: 9 });
		index.add({ id: 'one', team: 'blue', score: 8 });
		const query: Query<Row> = { field: 'team', value: 'blue', order, limit: 10 };
		expect(index.read({ ...query, value: 'red' }).found).toEqual([]);
		expect(index.read(query).found.map(r => r.id)).toEqual(['two', 'one']);
		expect(index.read({ ...query, after: [9, 'two'] }).found.map(r => r.id)).toEqual(['one']);
	});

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
