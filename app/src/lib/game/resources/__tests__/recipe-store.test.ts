import { expect, it } from 'vitest';
import { RecipeStore, type Ingredient } from '../recipe-store';

// Two books share a cover design. A second order asks for the same book twice.
type Kind = 'cover' | 'text' | 'book' | 'pair';
const recipes = { book: ['cover', 'text'], pair: ['book', 'book'] } as const;
const cover = { id: 0, kind: 'cover', revision: 1 } as const;
const first = { id: 1, kind: 'text', revision: 3 } as const;
const second = { id: 2, kind: 'text', revision: 2 } as const;
const a = { id: 3, kind: 'book', revision: 1, inputs: [0, 1] } as const;
const b = { id: 4, kind: 'book', revision: 1, inputs: [0, 2] } as const;
const set = { id: 5, kind: 'pair', revision: 1, inputs: [3, 4] } as const;
const twins = { ...set, id: 6, inputs: [3, 3] } as const;
// Stock may arrive in any order, including parents before their ingredients.
const stock = [set, twins, a, b, first, second, cover];
const shop = (keys: readonly Kind[] = [], rows: readonly Ingredient<Kind>[] = stock) =>
	new RecipeStore<Kind>(rows, recipes, new Set(keys));

it('resolves the same nested books from copies, references and mixed layouts', () => {
	const product = {
		...set,
		parts: [
			{ ...a, parts: [cover, first] },
			{ ...b, parts: [cover, second] },
		],
	};
	expect(shop().read(5)).toEqual({ product, keys: [5], strokes: [a, b, set] });
	expect(shop(['cover']).read(5)).toEqual({ product, keys: [5, 0], strokes: [a, b, set] });
	expect(shop(['book', 'cover', 'text']).read(5)).toEqual({
		product,
		keys: [5, 3, 0, 1, 4, 2],
		strokes: [a, b, set],
	});
});

it('shares lookups within one order while pressing both requested copies', () => {
	const store = shop(['book', 'cover', 'text']);
	const book = { ...a, parts: [cover, first] };
	const order = store.read(6);
	expect(order).toEqual({
		product: { ...twins, parts: [book, book] },
		keys: [6, 3, 0, 1],
		strokes: [a, a, twins],
	});
	expect(store.read(6)).toEqual(order);
});

it('rewrites each enclosing copy once and exposes all revisions together at commit', () => {
	const store = shop();
	const before = store.read(5);
	const changes = new Map([
		[1, 4],
		[0, 2],
	]);
	const edit = store.prepare(changes);
	expect(edit.writes).toEqual([0, 1, 3, 4, 5, 6]);
	expect(store.read(0).product).toEqual(cover);
	expect(store.read(5)).toEqual(before);
	edit.commit();
	const newCover = { ...cover, revision: 2 };
	const newBook = { ...a, parts: [newCover, { ...first, revision: 4 }] };
	expect(store.read(5).product.parts).toEqual([newBook, { ...b, parts: [newCover, second] }]);
	expect(store.read(6).product.parts).toEqual([newBook, newBook]);
	expect(before.product.parts?.[0].parts).toEqual([cover, first]);
	expect(store.prepare(changes).writes).toEqual([]);
});

it('stops rewrites at the first reference even inside a copied book', () => {
	for (const [keys, writes] of [
		[['cover'], [0]],
		[['book'], [0, 3, 4]],
	] as const) {
		const store = shop(keys);
		const edit = store.prepare(new Map([[0, 7]]));
		expect(edit.writes).toEqual(writes);
		edit.commit();
		for (const id of [5, 6]) {
			expect(store.read(id).product.parts?.map((book) => book.parts?.[0].revision)).toEqual([7, 7]);
		}
	}
});

it('rejects a stale batch before it can roll back an embedded sibling', () => {
	const store = shop();
	const coverEdit = store.prepare(new Map([[0, 2]]));
	const textEdit = store.prepare(new Map([[1, 4]]));
	coverEdit.commit();
	expect(() => textEdit.commit()).toThrow('Stale edit');
	expect(store.read(1).product).toEqual(first);
	expect(store.read(3).product.parts).toEqual([{ ...cover, revision: 2 }, first]);
	store.prepare(new Map([[1, 4]])).commit();
	expect(store.read(5).product.parts?.[0].parts).toEqual([
		{ ...cover, revision: 2 },
		{ ...first, revision: 4 },
	]);
});

it('rejects invalid graphs, including malformed ingredients behind references', () => {
	const linked = (rows: readonly Ingredient<Kind>[]) => () => shop(['book', 'cover', 'text'], rows);
	expect(linked([...stock, cover])).toThrow('Duplicate recipe key');
	expect(linked([a, first])).toThrow('Missing ingredient');
	expect(linked([{ ...a, inputs: [1, 0] }, first, cover])).toThrow('Wrong ingredient');
	expect(linked([{ ...a, inputs: undefined }])).toThrow('Incomplete recipe');
	expect(linked([{ ...cover, inputs: [0, 1] }])).toThrow('Incomplete recipe');
	expect(
		linked([
			{ ...a, inputs: [4, 1] },
			{ ...b, inputs: [3, 2] },
		]),
	).toThrow('Cyclic recipe');
});

it('rejects a missing key without applying the valid half of an edit', () => {
	const store = shop();
	expect(() => store.read(99)).toThrow('Missing ingredient');
	expect(() =>
		store.prepare(
			new Map([
				[0, 2],
				[99, 2],
			]),
		),
	).toThrow('Missing ingredient');
	expect(store.read(0).product).toEqual(cover);
	expect(store.prepare(new Map()).writes).toEqual([]);
});

it('keeps an in-flight rebuild valid when another batch contains a missing key', () => {
	const store = new RecipeStore<Kind>(stock, recipes, new Set(['cover', 'book']), new Set(['book', 'pair']));
	const before = store.read(set.id);
	const rebuild = store.prepare(new Map([[cover.id, 2]]));
	expect(rebuild.refresh.map((item) => item.id)).toEqual([a.id, b.id, set.id, twins.id]);
	expect(() => store.prepare(new Map([[second.id, 5], [99, 2]]))).toThrow('Missing ingredient');
	expect(store.read(set.id)).toEqual(before);
	rebuild.commit();
	const printed = store.read(set.id);
	expect(printed.keys).toEqual([set.id]);
	expect(printed.strokes).toEqual([]);
	for (const [i, book] of printed.product.parts!.entries()) {
		expect(book.parts).toEqual([{ ...cover, revision: 2 }, i ? second : first]);
		expect(before.product.parts![i].parts![0]).toEqual(cover);
	}
	expect(store.read(second.id).product).toEqual(second);
});

it('discards stale finished products and rebuilds a retried edit against the winning cover', () => {
	const store = new RecipeStore<Kind>(stock, recipes, new Set(['cover', 'book']), new Set(['book', 'pair']));
	const revisions = new Map([[first.id, 4]]);
	const pending = store.prepare(revisions);
	store.prepare(new Map([[cover.id, 2]])).commit();
	const winner = store.read(twins.id);
	expect(() => pending.commit()).toThrow('Stale edit');
	expect(store.read(twins.id)).toEqual(winner);
	expect(store.read(first.id).product).toEqual(first);
	store.prepare(revisions).commit();
	for (const book of store.read(twins.id).product.parts!) {
		expect(book.parts).toEqual([{ ...cover, revision: 2 }, { ...first, revision: 4 }]);
	}
	expect(winner.product.parts![0].parts).toEqual([{ ...cover, revision: 2 }, first]);
});

it('rebuilds each stored book once through a shared cover key before publishing both orders', () => {
	const store = new RecipeStore<Kind>(stock, recipes, new Set(['cover', 'book']), new Set(['book']));
	expect(store.read(set.id)).toMatchObject({ keys: [5, 3, 4], strokes: [set] });
	const edit = store.prepare(
		new Map([
			[cover.id, 2],
			[first.id, 4],
		]),
	);
	expect(edit.reads).toEqual([3, 0, 4]);
	expect(edit.refresh.map((r) => r.id)).toEqual([3, 4]);
	expect(edit.writes).toEqual([0, 1, 3, 4]);
	const before = store.read(twins.id);
	expect(before.product.parts![0].parts![0].revision).toBe(1);
	edit.commit();
	expect(store.read(twins.id)).toMatchObject({ keys: [6, 3], strokes: [twins] });
	for (const book of store.read(twins.id).product.parts!) {
		expect(book.parts?.map((v) => v.revision)).toEqual([2, 4]);
	}
	expect(before.product.parts![0].parts![0].revision).toBe(1);
	expect(store.prepare(new Map([[cover.id, 2]]))).toMatchObject({ reads: [], writes: [], refresh: [] });
});

it('propagates a finished value through copies and reuses it in a materialized parent', () => {
	const store = new RecipeStore<Kind>(stock, recipes, new Set(['cover']), new Set(['book', 'pair']));
	const edit = store.prepare(new Map([[first.id, 5]]));
	expect(edit.refresh.map((r) => r.id)).toEqual([3, 5, 6]);
	expect(edit.writes).toEqual([1, 3, 5, 6]);
	edit.commit();
	expect(store.read(5)).toMatchObject({ keys: [5], strokes: [] });
	expect(store.read(5).product.parts![0].parts![1].revision).toBe(5);
});
