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

it('keeps the warmup separate from the six measured crews and two repairs', () => {
	const card = repairsLab.cards[0];
	const { marks } = repairsLab.run(card, card.start, 7143);
	expect(marks[0].text).toBe('Warmup · Rocket 1');
	expect(marks.filter((m) => m.slip).map((m) => m.text.split(' · ')[0])).toEqual([
		'Warmup', 'Repair 1', 'Repair 2', 'Crew 1', 'Crew 2', 'Crew 3', 'Crew 4', 'Crew 5', 'Crew 6',
	]);
});

// Earlier arrivals than the playable shift force contention on both machines.
it('names each repair at both queues and at the dock, preserving the internal keys', () => {
	const card = { ...repairsLab.cards[0], launchAt: 0 };
	const { marks } = repairsLab.run(card, card.start, 7143);
	for (const [key, actor, db, press, elapsed] of [
		[7, 'Repair 1', 16, 8, 68],
		[8, 'Repair 2', 32, 4, 80],
	] as const) {
		const path = marks.filter((m) => m.key === key && (m.op === 'wait' || m.slip));
		expect(path.map((m) => m.text)).toEqual([
			actor + ' · PostgreSQL busy · ' + db + ' ms',
			actor + ' · Press busy · ' + press + ' ms',
			actor + ' · engine · 1 row · ' + elapsed + ' ms',
		]);
		expect(path.map((m) => (m.until ?? m.at) - m.at)).toEqual([db, press, 0]);
	}
	expect(marks.find((m) => m.waitingFor === 'write')?.text).toBe('Save · PostgreSQL busy · 20 ms');
});

it('identifies the waiter when refresh and warmup share the same key', () => {
	const run = (editAt: number) => repairsLab.run({ ...repairsLab.cards[0], editAt }, [0, 0, 0, 0, 1], 7143);
	const queued = (editAt: number) =>
		run(editAt).marks.filter((m) => m.key === 0 && m.op === 'wait').map((m) => [m.at, m.until, m.text]);
	expect(queued(0)).toEqual([
		[8, 36, 'Warmup · PostgreSQL busy · 28 ms'],
		[56, 64, 'Warmup · Press busy · 8 ms'],
	]);
	expect(queued(15)).toEqual([[19, 24, 'Refresh · PostgreSQL busy · 5 ms']]);
	expect(run(15).marks.find((m) => m.at === 19 && m.op === 'wait')?.diagnosis?.summary).toBe('Refresh waited 5 ms');
});
