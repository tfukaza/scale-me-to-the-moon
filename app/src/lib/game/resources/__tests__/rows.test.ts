import { describe, expect, it } from 'vitest';
import { partitions, RowIndex, RowStore, type Query, type Row } from '../rows';

describe('RowIndex', () => {
	it('moves an updated row out of its old group and order position', () => {
		const order = [{ field: 'score', descending: true }, { field: 'id' }];
		const index = new RowIndex<Row>({ id: 'id', group: 'team', order, buckets: 4 });
		index.add({ id: 'one', team: 'red', score: 10 });
		index.add({ id: 'two', team: 'blue', score: 9 });
		index.add({ id: 'one', team: 'blue', score: 8 });
		const query: Query<Row> = { field: 'team', value: 'blue', order, limit: 10 };
		expect(index.read({ ...query, value: 'red' }).found).toEqual([]);
		expect(index.read(query).found.map(r => r.id)).toEqual(['two', 'one']);
		expect(index.read({ ...query, after: [9, 'two'] }).found.map(r => r.id)).toEqual(['one']);
	});

	it('prices a grouped read by the rows it examines and a read on another field by every row', () => {
		const order = [{ field: 'score', descending: true }, { field: 'id' }];
		const index = new RowIndex<Row>({ id: 'id', group: 'team', order, buckets: 1 });
		for (let n = 0; n < 12; n++) index.add({ id: 'row' + n, team: n < 9 ? 'red' : 'blue', score: n, owner: 'o' + (n % 2) });
		const grouped = index.read({ field: 'team', value: 'blue', order, limit: 10 });
		expect(grouped.found).toHaveLength(3);
		expect(grouped.nodes).toHaveLength(1);
		expect(grouped.work).toEqual([2 + 3]);
		const scan = index.read({ field: 'owner', value: 'o1', order, limit: 10 });
		expect(scan.found).toHaveLength(6);
		expect(scan.nodes).toEqual([...partitions]);
		expect(scan.rows).toBe(12);
	});
});

describe('RowStore', () => {
	const def = { id: 'id', group: 'id', order: [], buckets: 1 } as const;
	const lookup = { id: 'id', group: 'team', order: [{ field: 'id' }], buckets: 1 } as const;
	it('preserves the original and its secondary lookup when a retry collides', () => {
		const store = new RowStore<Row>(def, lookup);
		const original = { id: 'a', team: 'red' };
		expect(store.insertIfAbsent(original)).toBeUndefined();
		expect(store.insertIfAbsent({ id: 'a', team: 'blue' })).toBe(original);
		expect(store.primary.get('a')).toBe(original);
		expect(store.secondary!.read({field: 'team', value: 'red', order: lookup.order, limit: 5}).found).toEqual([original]);
		expect(store.secondary!.read({field: 'team', value: 'blue', order: lookup.order, limit: 5}).found).toEqual([]);
	});

	const run = (store: RowStore<Row>, asyncIndex: boolean) => {
		const work: (() => void)[] = [], log: string[] = [];
		store.write({ id: 'a', team: 'red' }, asyncIndex, (_p, units, finish) => { log.push('work ' + units); work.push(finish); },
			() => log.push('acknowledged'), delta => log.push('pending ' + delta));
		while (work.length) work.shift()!();
		return log;
	};

	it('acknowledges a write once the row and its second lookup are both stored', () => {
		const store = new RowStore<Row>(def, lookup);
		expect(run(store, false)).toEqual(['work 7', 'work 9', 'acknowledged']);
		expect(store.read({ field: 'team', value: 'red', order: [{ field: 'id' }], limit: 5 }).found).toHaveLength(1);
	});

	it('acknowledges first and indexes afterwards when the store indexes behind the write', () => {
		const store = new RowStore<Row>(def, lookup);
		expect(run(store, true)).toEqual(['work 7', 'acknowledged', 'pending 1', 'work 9', 'pending -1']);
	});

	it('answers a query on the second lookup’s field from that lookup', () => {
		const store = new RowStore<Row>(def, lookup);
		store.seed({ id: 'a', team: 'red' });
		store.seed({ id: 'b', team: 'red' });
		const query: Query<Row> = { field: 'team', value: 'red', order: [{ field: 'id' }], limit: 5 };
		expect(store.read(query).nodes).toHaveLength(1);
		expect(new RowStore<Row>(def).read(query).nodes).toEqual([...partitions]);
	});
});

describe('Keyed row identity with an optional ordered index', () => {
	type Event = { receipt: number; crew: string; day: number };
	for (const asyncIndex of [false, true]) it('resolves conflicting creates at commit and re-files updates, deferred index ' + asyncIndex, () => {
		const store = RowStore.keyed<Event>('receipt', { group: 'crew', order: [{field: 'day', descending: true}], buckets: 4 });
		const pending: (() => void)[] = [];
		const commits: number[] = [], rejected: number[] = [];
		const submit = (row: Event, operation: 'Create' | 'Update') =>
			store.write(row, asyncIndex, (_node, _units, finish) => pending.push(finish),
				() => commits.push(row.receipt), () => {}, { operation, reject: () => rejected.push(row.receipt) });
		const query = (crew: string) => store.read({field: 'crew', value: crew, order: [{field: 'day',descending:true}], limit: 10}).found.map(r=>r.receipt);
		const drain = () => { while(pending.length) pending.shift()!(); };
		submit({ receipt: 1, crew: 'A', day: 5 }, 'Create');
		submit({ receipt: 1, crew: 'B', day: 7 }, 'Create');
		submit({ receipt: 2, crew: 'A', day: 8 }, 'Create');
		submit({ receipt: 3, crew: 'B', day: 9 }, 'Update');
		expect(query('A')).toEqual([]);
		drain();
		expect(commits).toEqual([1,2]);
		expect(rejected).toEqual([1,3]);
		expect(query('A')).toEqual([2,1]);
		expect(query('B')).toEqual([]);
		submit({receipt:1,crew:'B',day:10}, 'Update');
		drain();
		expect(query('A')).toEqual([2]);
		expect(query('B')).toEqual([1]);
	});
	it('changes read work without changing the matching books or forcing unique authors', () => {
		type Book = { isbn: string; author: string; year: number };
		const order = [{field:'year', descending:true}] as const;
		const index = RowStore.keyed<Book>('isbn', { group:'author', order, buckets:1 });
		const scan = RowStore.keyed<Book>('isbn');
		for(const store of [scan,index]) {
			for(let year=0;year<20;year++) store.seed({isbn:'book-'+year,author:year%2?'a':'b', year});
			const plan = store.read({field:'author',value:'a',order,limit:3});
			expect(plan.found.map(b=>b.year)).toEqual([19,17,15]);
			expect(plan.rows).toBe(store===scan?20:3);
		}
	});
});
