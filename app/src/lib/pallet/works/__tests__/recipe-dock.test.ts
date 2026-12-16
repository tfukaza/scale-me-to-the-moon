import { expect, it, vi } from 'vitest';
import { RecipeStore } from '../../../game/resources/recipe-store';
import { crafting } from '../crafting';
import { modelCase, modelDeck, rockets } from '../model-art';
import { RecipeDock } from '../recipe-dock';
import drawer from '../case.json';

const card = crafting.cards[0];
const records = { engine: ['tank', 'nozzle'], rocket: ['cone', 'engine'] } as const;

it('keeps rejected batches out of stock and distinguishes no product from a complete old copy', () => {
	const store = new RecipeStore(card.stock, records, new Set(['engine']), new Set(['engine']));
	const prior = store.read(8).product;
	const pending = store.prepare(new Map([[5, 2]]));
	store.prepare(new Map([[0, 2]])).commit();
	const saved = store.read(8).product;
	expect(() => store.prepare(new Map([[3, 2], [99, 2]]))).toThrow('Missing ingredient');
	expect(() => pending.commit()).toThrow('Stale edit');
	expect(store.read(8).product).toEqual(saved);

	const dock = new RecipeDock(6);
	const empty = dock.receive(0, store.read(10).product, undefined, 3);
	const obsolete = dock.receive(1, saved, prior, 3);
	const fresh = dock.receive(2, store.read(9).product, store.read(9).product, 0);
	const retried = dock.receive(1, saved, saved, 0);
	expect(retried.rejected).toEqual([0]);
	expect(retried.models).toEqual([-1, 0, 0, -1, -1, -1]);
	expect(empty.issue).toBe('Missing rocket');
	expect(empty.slip).toMatchObject({ complete: false, matched: 0, extras: [] });
	expect(empty.models).toEqual([-1, -1, -1, -1, -1, -1]);
	expect(empty.rejected).toEqual([0]);
	expect(obsolete.issue).toBe('cone v1 · need v2');
	expect(obsolete.slip).toMatchObject({ complete: false, matched: 9, extras: [] });
	expect(obsolete.slip.bays.filter((item) => item.via === 'missing')).toEqual([{ id: 2, via: 'missing' }]);
	expect(obsolete.models).toEqual([-1, 3, -1, -1, -1, -1]);
	expect(fresh.slip.complete).toBe(true);
	expect(fresh.rejected).toEqual([0, 1]);

	const shift = { ...card, orders: [10, 8, 9, 11, 12, 13] };
	const tray = crafting.run(shift, [0, 0, 1, 0], 7143).marks.find((m) => m.models?.edit === 'commit')!.models!;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const sheet = {} as HTMLImageElement,
		models = {} as HTMLImageElement;
	const draw = (rows: boolean, rejected?: readonly number[]) => {
		drawImage.mockClear();
		modelCase(
			{ drawImage } as unknown as CanvasRenderingContext2D,
			sheet,
			models,
			0,
			0,
			{ ...tray, models: fresh.models, recipe: { ...tray.recipe!, rejected } },
			rows,
			5,
		);
		return drawImage.mock.calls.map((call) => call.slice(1, 5));
	};
	expect(draw(false, fresh.rejected)).toEqual([
		drawer.case, drawer.empty, drawer.reject, rockets[3][5], drawer.good, rockets[0][5],
	].map((frame) => frame.slice(0, 4)));
	expect(draw(true, fresh.rejected)).toEqual(draw(true));
	drawImage.mockClear();
	modelDeck(
		{ drawImage } as unknown as CanvasRenderingContext2D,
		sheet,
		models,
		0,
		0,
		{ ...tray, models: fresh.models, spares: [-1, 1] },
		false,
		5,
	);
	expect(drawImage.mock.calls.filter(([image]) => image === models)).toHaveLength(3);
});

it('does not borrow equal numbers from other sockets to hide a stale tank and nozzle', () => {
	const store = new RecipeStore(card.stock, records, new Set());
	store.prepare(new Map([[3, 2]])).commit();
	const prior = store.read(6).product;
	store.prepare(new Map([[3, 1], [5, 2]])).commit();
	const result = new RecipeDock(1).receive(0, store.read(6).product, prior, 1);
	expect(result.issue).toBe('tank v2 · need v1');
	expect(result.slip).toMatchObject({ complete: false, matched: 4, extras: [] });
	expect(result.slip.bays.map((v) => v.via)).toEqual(['primary', 'primary', 'primary', 'missing', 'primary', 'missing']);
});
