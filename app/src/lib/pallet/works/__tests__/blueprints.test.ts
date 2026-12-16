import { expect, it } from 'vitest';
import { ComponentCatalog } from '../../../game/resources/component-catalog';
import { blueprints } from '../blueprints';
import { passes } from '../playback';

it('finds books with the same cover but distinct suppliers, with independent identity and label', () => {
	const books = new ComponentCatalog(
		{ left: 'reference', right: 'copy', index: 'left' },
		[
			{ left: 1, right: 1 },
			{ left: 0, right: 0 },
			{ left: 2, right: 1 },
		],
		{ left: [9, 5, 6], right: [4, 8] },
	);
	const before = books.snapshot();
	const change = { field: 'left' as const, id: 1, value: 9 };
	expect(books.edits(change)).toEqual({ copies: [], writes: 1, indexUpdates: 0 });
	books.commit(change);
	expect(books.find('left', 9)).toMatchObject({
		examined: 2,
		joinedRows: 3,
		rows: [
			{ id: 0, left: 9, right: 8 },
			{ id: 1, left: 9, right: 4 },
		],
	});
	expect(before.left[1]).toBe(5);
	const binding = { field: 'right' as const, id: 1, value: 7 };
	expect(books.edits(binding)).toEqual({ copies: [0, 2], writes: 3, indexUpdates: 0 });
	books.commit(binding);
	expect(books.find('right', 7).rows).toEqual([
		{ id: 0, left: 9, right: 7 },
		{ id: 2, left: 6, right: 7 },
	]);
	expect(books.find('right', 8).rows).toEqual([]);
});
it('moves copied values between index groups and leaves independent keys intact', () => {
	const store = new ComponentCatalog(
		{ left: 'copy', right: 'reference', index: 'left' },
		[
			{ left: 0, right: 0 },
			{ left: 0, right: 1 },
		],
		{ left: [1], right: [8, 9] },
	);
	const edit = { field: 'left' as const, id: 0, value: 2 };
	expect(store.edits(edit).indexUpdates).toBe(2);
	store.commit(edit);
	expect(store.find('left', 1).rows).toEqual([]);
	expect(store.find('left', 2).rows).toEqual([
		{ id: 0, left: 2, right: 8 },
		{ id: 1, left: 2, right: 9 },
	]);
});
const orange = blueprints.cards[0],
	engines = blueprints.extra!.get(orange)!;
for (const [card, correct] of [
	[orange, [1, 0, 1]],
	[engines, [0, 1, 2]],
] as const) {
	it('tests every layout and index in ' + card.title, () => {
		const solutions: number[][] = [];
		for (let left = 0; left < 2; left++)
			for (let right = 0; right < 2; right++)
				for (let index = 0; index < 3; index++) {
					const pins = [left, right, index];
					const receipt = blueprints.run(card, pins, 7143);
					const replies = receipt.marks.filter((m) => m.slip);
					expect(replies.map((m) => m.slip?.matched)).toEqual([2, 4, 4, 4, 4]);
					expect(replies.every((m) => m.slip?.complete)).toBe(true);
					if (receipt.checks.every(passes)) solutions.push(pins);
				}
		expect(solutions).toEqual([correct]);
		const trial = blueprints.run(card, correct, 7143);
		expect(trial.checks.map((check) => check.value)).toEqual([0, 15, 92]);
		expect(trial).toEqual(
			blueprints.run(
				{
					...card,
					id: 'spare',
					title: 'Other',
					sockets: card.sockets.map((s) => ({ ...s, title: 'Spare', options: s.options.map(() => '?') })),
				},
				correct,
				7143,
			),
		);
		const stricter = blueprints.run({ ...card, goals: [['edit', 'Smaller budget', 1, true]] }, correct, 7143);
		expect(stricter.marks).toEqual(trial.marks);
		expect(stricter.checks.every(passes)).toBe(false);
	});
}
it('shows the original and revised assemblies, preserving model identity for duplicate designs', () => {
	const receipt = blueprints.run(orange, [1, 0, 1], 7143);
	const [before, after] = receipt.marks.filter((m) => m.slip);
	expect(before.models?.models).toEqual([0, 1, -1, -1, -1, -1]);
	expect(after.models?.models).toEqual([0, 1, 2, 0, -1, -1]);
	expect(after.models?.inspected).toEqual([0, 1, 2, 3]);
	expect(before.models?.rows).toEqual(after.models?.rows);
	expect(after.models?.left).toEqual([0, 0, 1]);
	expect(before.models?.left).toEqual([0, 1, 1]);
});
it('isolates the cost of propagation, scan and extra join', () => {
	for (const [pins, ms] of [
		[
			[0, 0, 0],
			[33, 84],
		],
		[
			[0, 0, 1],
			[51, 74],
		],
		[
			[1, 0, 0],
			[15, 108],
		],
		[
			[1, 1, 1],
			[15, 116],
		],
	]) {
		expect(
			blueprints
				.run(orange, pins, 7143)
				.checks.map((c) => c.value)
				.slice(1),
		).toEqual(ms);
	}
});
it('queues assembly behind a faster lookup without slowing the reference-and-index plan', () => {
	const embedded = blueprints.run(orange, [0, 0, 1], 7143);
	const busy = embedded.marks.filter((m) => m.pad === 1 && m.op === 'work' && m.component !== undefined);
	expect(busy.map((m) => m.until! - m.at)).toEqual([12, 12, 12, 12, 12]);
	expect(busy.slice(2).every((m, i) => m.at === busy[i + 1].until)).toBe(true);
	const waits = (r: typeof embedded) => r.marks.filter((m) => m.pad === 1 && m.op === 'wait');
	expect(waits(embedded).map((m) => m.until! - m.at)).toEqual([2, 4, 6]);
	expect(waits(blueprints.run(orange, [1, 0, 1], 7143))).toEqual([]);
});

it('points at the actual bottleneck and stages the two copies and index changes in order', () => {
	const run = blueprints.run(orange, [0, 0, 1], 7143);
	const events = run.marks.filter((m) => m.models?.edit);
	expect(run.marks[run.checks[1].focus!]).toBe(events[0]);
	expect(events.map((m) => m.models?.edit)).toEqual([
		'master',
		'copy',
		'index',
		'copy',
		'index',
		'commit',
		'commit',
	]);
	expect(events.map((m) => m.at)).toEqual([124, 135, 142, 151, 158, 167, 171]);
	expect(events[0].models?.inspected).toEqual([2, 3]);
	expect(events[1].models?.rows.map((r) => r.left)).toEqual([0, 0, 0, 1, 1, 1]);
	const read = blueprints.run(orange, [1, 0, 0], 7143);
	expect(read.marks[read.checks[2].focus!].text).toContain('108 ms');
});
