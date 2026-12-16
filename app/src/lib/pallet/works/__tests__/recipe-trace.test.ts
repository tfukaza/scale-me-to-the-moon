import { expect, it } from 'vitest';
import { crafting, repairsLab } from '../crafting';

it.each([0, 1])('tracks the actual cone edit with storage pin %i even when a different plan ships first', (pin) => {
	const card = { ...crafting.cards[0], orders: [9, 10, 8, 11, 12, 13] };
	const { marks } = crafting.run(card, [0, 0, 0, pin], 7143);
	const before = marks.find((m) => m.models?.edit === 'master')!.models!;
	const saved = marks.find((m) => m.models?.edit === 'commit')!.models!;
	const [preview, ...orders] = marks.filter((m) => m.slip);
	// Plan 9 already had an orange cone. Plan 8's cone changes from blue
	// (model 3) to orange (model 0), even when its key stays unchanged.
	expect(preview.models!.models[0]).toBe(0);
	expect(before.recipe!.editModel).toBe(3);
	expect(saved.recipe!.editModel).toBe(0);
	expect(saved.models.every((model) => model === -1)).toBe(true);
	expect(orders.at(-1)!.models!.models).toEqual([0, 3, 0, 1, 1, 4]);
	expect(orders.every((m) => m.models!.recipe!.editModel === 0)).toBe(true);
});

it('keeps the saved engine distinct from a spare or rocket assembled before the rebuild', () => {
	const card = { ...repairsLab.cards[1], launchAt: 160 };
	const { marks } = repairsLab.run(card, [0, 0, 1, 0, 1], 7143);
	const shipped = marks.filter((m) => m.slip);
	const confirmation = marks.find((m) => m.models?.edit === 'commit')!;
	expect(shipped.at(-1)!.at).toBeLessThan(confirmation.at);
	expect(shipped.every((m) => m.models!.recipe!.editModel === 3)).toBe(true);
	expect(confirmation.models!.recipe!.editModel).toBe(5);
});

it('retains the original cone when even the warmup read sees the replacement', () => {
	const { marks } = crafting.run({ ...crafting.cards[0], editAt: 0 }, [0, 0, 0, 0], 7143);
	const firstRead = marks.find((m) => m.slip)!;
	const before = marks.find((m) => m.models?.edit)!;
	const saved = marks.find((m) => m.models?.edit === 'commit')!;
	expect(firstRead.at).toBeGreaterThan(saved.at);
	expect(before.models!.recipe!.editModel).toBe(3);
	expect(saved.models!.recipe!.editModel).toBe(0);
	expect(firstRead.models!.recipe!.editModel).toBe(0);
});
