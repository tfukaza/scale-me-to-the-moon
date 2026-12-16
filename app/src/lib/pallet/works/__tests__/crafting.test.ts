import { expect, it, vi } from 'vitest';
import { crafting, repairsLab } from '../crafting';
import { extras, kitShifts } from '../catalog';
import { passes, Playback } from '../playback';
import { assemble } from '../assembler';
import { engines, rockets } from '../model-art';
import { frames } from '../parts.json';

const [rush, nozzle, overhaul] = crafting.cards;
const flat = [0, 0, 0, 0],
	nested = [0, 1, 0, 0],
	shared = [0, 0, 1, 0];
const solve = (card: typeof rush, pins: number[]) => crafting.run(card, pins, 7143);
const cost = (card: typeof rush, pins: number[]) => solve(card, pins).checks.map((c) => c.value);

it('carries four independent sockets across the optional benches without changing base equipment', () => {
	const wins = [flat, nested, shared];
	for (const [index, card] of crafting.cards.entries()) {
		const base = kitShifts.find((s) => s.card.id === card.id && s.card.goal === card.goal)!;
		const lab = extras.get(base)!;
		expect(lab.card).toBe(card);
		expect(lab.key).toBe(base.key + '/extra');
		expect(base.card.sockets).not.toBe(card.sockets);
		expect(card.sockets).toBe(rush.sockets);
		const first = new Playback(lab, card.start);
		expect(first.passed).toBe(false);
		expect(first.pace.length).toBeLessThanOrEqual(24_001);
		for (const stroke of first.receipt.marks.filter((m) => m.assembly).slice(0, 2)) {
			expect(first.pace.screenAt(stroke.until!) - first.pace.screenAt(stroke.at)).toBeGreaterThanOrEqual(850);
		}
		const passing = [];
		for (let mask = 0; mask < 16; mask++) {
			const pins = card.sockets.map((_, i) => (mask >> i) & 1);
			const run = solve(card, pins);
			const replies = run.marks.filter((m) => m.slip);
			expect(replies).toHaveLength(7);
			expect(replies.every((m) => m.slip!.complete)).toBe(true);
			expect(run.marks.filter((m) => m.assembly)).toHaveLength(14);
			expect(replies.at(-1)!.models!.models.every((v) => v >= 0)).toBe(true);
			if (run.checks.every(passes)) passing.push(pins);
		}
		expect(passing).toEqual([wins[index]]);
	}
});

it('makes lookups contend on one database and charges both strokes on the same CPU', () => {
	expect(cost(rush, rush.start.slice())).toEqual([29, 328, 0]);
	expect(cost(rush, flat)).toEqual([29, 176, 0]);
	expect(cost(nozzle, flat)).toEqual([71, 176, 0]);
	expect(cost(nozzle, shared)).toEqual([29, 232, 0]);
	expect(cost(nozzle, nested)).toEqual([15, 232, 0]);
	expect(cost(overhaul, nested)).toEqual([50, 232, 0]);
	expect(cost(overhaul, [1, 1, 0, 0])).toEqual([22, 328, 0]);
	expect(cost(overhaul, shared)).toEqual([36, 232, 0]);
	const slow = solve(rush, [1, 1, 0, 0]);
	expect(slow.marks[slow.checks[1].focus!]).toMatchObject({ pad: 2, op: 'wait', at: 228, until: 468 });
	const strokes = solve(rush, flat).marks.filter((m) => m.assembly);
	for (const [i, stroke] of strokes.entries()) {
		expect(!!stroke.holdAssembly).toBe(i % 2 === 0);
		expect(stroke.assembly).toBe(i % 2 ? 'rocket' : 'engine');
		expect(stroke.until! - stroke.at).toBe(12);
		if (i) expect(stroke.at).toBeGreaterThanOrEqual(strokes[i - 1].until!);
	}
});

it('shows keys one level down, traces all distinct rewrites and retains the before image', () => {
	const all = solve(nozzle, flat);
	const keyed = solve(nozzle, nested);
	const before = keyed.marks.find((m) => m.slip)!.models!;
	expect(before.models).toEqual([3, -1, -1, -1, -1, -1]);
	expect(before.recipe!.engines[0]).toEqual({ tank: undefined, nozzle: 0, tankRevision: 1, nozzleRevision: 1 });
	expect(before.linkedRight).toBe(false);
	expect(before.recipe!.engines).toHaveLength(6);
	const common = solve(nozzle, shared).marks.at(-1)!.models!;
	expect(common.linkedRight).toBe(true);
	expect(common.recipe!.engines).toHaveLength(2);
	expect(common.recipe!.focus).toBe(1);
	expect(keyed.marks.at(-1)!.models!.models).toEqual([4, 1, 4, 5, 2, 5]);
	expect(all.marks.at(-1)!.models!.models).toEqual(keyed.marks.at(-1)!.models!.models);
	expect(all.marks.filter((m) => m.op === 'write')).toHaveLength(9);
	expect(all.marks[all.checks[0].focus!].models!.recipe).toMatchObject({
		engineWrites: 2,
		productWrites: 6,
		reads: 1,
	});
	expect(before.recipe).toMatchObject({ engineWrites: 0, productWrites: 0, reads: 2 });
});

it('keeps the same measurements when retitled and the same deliveries when regraded', () => {
	const run = solve(nozzle, nested);
	expect(
		solve(
			{
				...nozzle,
				title: 'Another bench',
				id: 'unrelated',
				goal: 12,
				sockets: nozzle.sockets.map((s) => ({ ...s, title: 'Other', options: ['A', 'B'] })),
			},
			nested,
		),
	).toEqual(run);
	const harder = solve({ ...nozzle, goals: [['save', 'Save', 14, true, 'ms']] }, nested);
	expect(harder.marks).toEqual(run.marks);
	expect(harder.duration).toBe(run.duration);
	expect(harder.checks.every(passes)).toBe(false);
});

it('keeps the engine registered on the anvil between strokes and clears idle jaws', () => {
	const press = {} as HTMLImageElement,
		models = {} as HTMLImageElement,
		parts = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	function draw(phase: number, stage?: 'engine' | 'rocket') {
		drawImage.mockClear();
		assemble(
			{ drawImage } as unknown as CanvasRenderingContext2D,
			press,
			models,
			0,
			0,
			4,
			phase,
			parts,
			stage,
			true,
		);
		return drawImage.mock.calls.filter(([s]) => s !== press);
	}
	expect(draw(-1)).toEqual([]);
	expect(draw(0.2, 'engine').map((c) => c.slice(1, 5))).toEqual([
		frames[4][1].slice(0, 4),
		frames[2][1].slice(0, 4),
	]);
	const ready = draw(1, 'engine')[0];
	expect(ready.slice(1, 5)).toEqual(engines[1].slice(0, 4));
	expect(draw(0, 'rocket')[1]).toEqual(ready);
	expect(draw(0.75, 'rocket')[0].slice(1, 5)).toEqual(rockets[4][5].slice(0, 4));
});

it('trades launch time for a smaller write and switches to stored engines for urgent repairs', () => {
	const [first, express] = repairsLab.cards;
	const fits = [
		[0, 1, 0, 0, 0],
		[0, 0, 1, 0, 0],
		[0, 0, 1, 0, 1],
	];
	expect(cost(first, fits[0])).toEqual([15, 296, 0]);
	expect(cost(first, fits[1])).toEqual([29, 264, 0]);
	expect(cost(first, fits[2])).toEqual([93, 252, 0]);
	expect(cost(express, fits[0])).toEqual([50, 296, 0, 92]);
	expect(cost(express, fits[1])).toEqual([36, 264, 0, 60]);
	expect(cost(express, fits[2])).toEqual([100, 252, 0, 48]);
	expect(cost(express, [0, 1, 0, 0, 1])).toEqual([158, 156, 0, 48]);
	for (const card of repairsLab.cards) {
		const lab = extras.get(kitShifts.find((s) => s.card.id === card.id && s.card.goal === card.goal)!)!;
		expect(lab.card).toBe(card);
		const passing = [];
		for (let mask = 0; mask < 32; mask++) {
			const pins = card.sockets.map((_, i) => (mask >> i) & 1);
			const play = new Playback(lab, pins);
			const replies = play.receipt.marks.filter((m) => m.slip);
			expect(replies).toHaveLength(9);
			expect(replies.every((m) => m.slip!.complete)).toBe(true);
			expect(replies.filter((m) => m.models?.engineOnly)).toHaveLength(2);
			expect(replies.at(-1)!.models!.spares).toEqual(replies[2].models!.models.slice(0, 2));
			expect(replies.at(-1)!.models!.models.every((m) => m >= 0)).toBe(true);
			expect(play.pace.length).toBeLessThanOrEqual(24001);
			if (play.passed) passing.push(pins);
		}
		expect(passing).toEqual(card === first ? fits.slice(0, 2) : [fits[2]]);
	}
});

it('charges for a single batch refresh, reuses it across both consumers and leaves a trace on overload', () => {
	const card = repairsLab.cards[1];
	const saved = solve(card, [0, 0, 1, 0, 1]);
	const strokes = saved.marks.filter((m) => m.assembly);
	expect(strokes.filter((m) => m.assembly === 'engine').map((m) => [m.at, m.until])).toEqual([
		[168, 180],
		[180, 192],
	]);
	expect(strokes.filter((m) => m.assembly === 'stored')).toHaveLength(7);
	expect(saved.marks.filter((m) => m.models?.engineOnly).map((m) => m.at)).toEqual([392, 408]);
	expect(saved.marks.filter((m) => m.op === 'write').map((m) => m.at)).toEqual([196, 203, 210, 217]);
	const burden = solve(card, [0, 1, 0, 0, 1]);
	expect(burden.marks[burden.checks[0].focus!].models?.edit).toBe('refresh');
	expect(burden.marks.filter((m) => m.op === 'write')).toHaveLength(10);
	expect(solve({ ...card, id: 'book-club', title: 'Reprint', goal: 24 }, [0, 0, 1, 0, 1])).toEqual(saved);
	expect(solve({ ...card, goals: [['spares', 'Repair', 47, true, 'ms']] }, [0, 0, 1, 0, 1]).marks).toEqual(
		saved.marks,
	);
	expect(solve(rush, flat).marks.some((m) => m.text === 'Crew 6 · Press busy · 40 ms')).toBe(true);
});
