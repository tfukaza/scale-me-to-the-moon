import { expect, it } from 'vitest';
import { rushLab } from '../crafting';
import { extras, kitShifts } from '../catalog';
import { passes, Playback } from '../playback';

const [tank, pair] = rushLab.cards;
const shared = [0, 0, 1, 0, 0];
const prepared = [0, 0, 0, 0, 1];
const run = (card: typeof tank, pins: readonly number[]) => rushLab.run(card, pins, 7143);

it('checks each spare and rocket against the new spec, including unchanged orders and old deliveries still in place', () => {
	const receipt = run(tank, tank.start);
	expect(receipt.revision).toEqual({ sent: 134, delay: 6, read: 164, queued: 184, write: 292, committed: 327 });
	expect(receipt.checks.map((c) => c.value)).toEqual([4, 70, 178]);
	const [warmup, first, second, ...rockets] = receipt.marks.filter((m) => m.slip);
	expect(warmup.slip?.complete).toBe(true);
	expect(first.models?.recipe).toMatchObject({ withdrawal: warmup.models!.models[0], rebuilds: 1 });
	expect([warmup, second, ...rockets].every((m) => m.models?.recipe?.withdrawal === undefined)).toBe(true);
	expect(first.diagnosis?.summary).toBe('Repair 1 · tank v1 · need v2');
	expect(second.models?.recipe).toMatchObject({ rejected: [0], unchanged: true });
	expect(rockets.map((m) => m.slip?.complete)).toEqual([false, false, false, true, true, true]);
	expect(rockets.at(-1)?.models?.recipe).toMatchObject({ rejectedSpares: [0], rejected: [0, 1, 2] });
	expect(first.at).toBe(188);
	expect(receipt.marks[receipt.checks[0].focus!]).toBe(first);
});

it('tags the parts actually picked up, even if a correction commits before inspection', () => {
	const tanks = (pins: readonly number[]) => {
		const receipt = run(tank, pins);
		const [warmup, a, b] = receipt.marks.filter((m) => m.slip);
		const saved = receipt.marks.find((m) => m.models?.edit === 'commit')!;
		const versions = [warmup, a, b, saved].map((m) => m.models!.recipe!.engines.map((r) => r.tankRevision));
		return { versions, rebuilds: a.models!.recipe!.rebuilds };
	};
	const old = tanks(tank.start);
	expect(old.versions[1]).toEqual([1, 2]);
	expect(old.versions[2]).toEqual([1, 2]);
	expect(old.versions[3]).toEqual([2, 2, 2, 2, 2, 2]);
	expect(tanks(shared)).toEqual({ versions: [[1, 2], [2, 2], [2, 2], [2, 2]], rebuilds: 0 });
	const later = run(pair, prepared).marks.find((m) => m.models?.engineOnly)!.models!.recipe!;
	expect(later.rebuilds).toBe(2);
	expect(later.engines.map((r) => r.nozzleRevision)).toEqual([2, 2]);
});

it('sees the entire committed batch at an equal service boundary, including orders sent while writing', () => {
	for (const [card, pins, sent, committed] of [[tank, shared, 134, 146], [pair, prepared, 230, 266]] as const) {
		const receipt = run(card, pins);
		expect(receipt.revision).toMatchObject({ sent, read: committed, committed });
		expect(receipt.marks.filter((m) => m.slip?.complete)).toHaveLength(9);
		const lab = extras.get(kitShifts.find((s) => s.card.id === card.id && s.card.goal === card.goal)!)!;
		const play = new Playback(lab, pins);
		expect(play.passed).toBe(true);
		expect(play.pace.length).toBeLessThanOrEqual(24001);
		const changed = run({
			...card, id: 'new', title: 'Different labels', goal: 42, goals: [['last', 'Finish', 1, true]],
		}, pins);
		expect(changed.checks.every(passes)).toBe(false);
		expect(changed.marks).toEqual(receipt.marks);
		expect(changed.revision).toEqual(receipt.revision);
	}
});

it('makes every promise matter across the 64 builds and grades deliveries independently of the schedule', () => {
	for (const [card, win] of [[tank, shared], [pair, prepared]] as const) {
		const winners: number[][] = [];
		const misses = new Set<string>();
		for (let mask = 0; mask < 32; mask++) {
			const pins = card.sockets.map((_, i) => (mask >> i) & 1);
			const receipt = run(card, pins);
			const failures = receipt.checks.filter((c) => !passes(c));
			if (!failures.length) winners.push(pins);
			if (failures.length === 1) misses.add(failures[0].name);
			const timings = receipt.revision!;
			const stale = timings.read < timings.committed ? (card === tank ? 4 : 8) : 0;
			expect(receipt.checks[0].value).toBe(stale);
			expect(receipt.marks.filter((m) => m.slip && !m.slip.complete)).toHaveLength(stale);
		}
		expect(winners).toEqual([win]);
		expect(misses).toEqual(new Set(['Stale orders', 'Spares', 'Last rocket']));
	}
	expect(run(pair, [1, 1, 0, 0, 1]).checks.map((c) => c.value)).toEqual([8, 48, 156]);
	expect(run(pair, prepared).checks.map((c) => c.value)).toEqual([0, 76, 184]);
});
