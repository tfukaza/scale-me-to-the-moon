import { expect, it } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { builds } from './course-fixture';

function replay(goal: number, edits: Record<number, number> = {}) {
	const key = 'agent-platform/' + goal;
	const shift = campaign.find((s) => s.key === 'kits/' + key)!;
	return new Playback(shift, builds[key].map((v, i) => edits[i] ?? v));
}

function metric(run: Playback, name: string) {
	return run.receipt.checks.find((c) => c.name === name)!.value;
}

it('keeps idle express capacity visible and paid even when urgent work goes to Main', () => {
	const base = replay(1);
	const idle = replay(1, { 9: 1 });
	const split = replay(1, { 5: 1, 9: 1 });
	expect(base.passed).toBe(true);
	expect(metric(base, 'Lease ($/hr)')).toBe(35);
	expect(metric(idle, 'Lease ($/hr)')).toBe(40);
	expect(idle.passed).toBe(false);
	expect(idle.receipt.fitted?.[3].slotSources).toEqual([0, 0, 1]);
	expect(idle.stations[2].broker?.lines).toHaveLength(2);
	idle.seek(470);
	expect(idle.stations[3].worker?.slots[1]).toMatchObject({ key: 25, lane: 0, urgent: true });
	expect(idle.stations[3].worker?.slots[2]).toBeUndefined();
	expect(idle.stations[2].broker?.lines[1].lastDispatch).toBe(-Infinity);
	expect(metric(idle, 'Support max (ms)')).toBe(790);
	expect(metric(split, 'Support max (ms)')).toBe(422);
	split.seek(102);
	expect(split.stations[3].worker?.slots[2]).toMatchObject({ key: 25, lane: 1, urgent: true });
});

it('lights exactly the receiving sockets after the pickup hop and on rewind', () => {
	const run = replay(3);
	const sources = run.receipt.fitted![3].slotSources!;
	const slots = run.stations[3].worker!.slots;
	const keys = (at: number) => {
		run.seek(at);
		return sources.map((_, i) => slots[i]?.deliveryId);
	};
	expect(keys(126)).toEqual([11, 12, undefined]);
	expect(run.stations[2].broker!.lines[1].lastDispatch).toBe(126);
	expect(keys(130)).toEqual([11, 12, 35]);
	expect(slots[2]?.text).toContain('Express 1');
	expect(keys(456)).toEqual([undefined, undefined, 35]);
	expect(keys(460)).toEqual([13, 21, 35]);
	expect(keys(476)).toEqual([13, 21, undefined]);
	expect(keys(130)).toEqual([11, 12, 35]);
	expect(keys(0)).toEqual([undefined, undefined, undefined]);
	expect(metric(run, 'Lease ($/hr)')).toBe(48);
	expect(metric(run, 'Support max (ms)')).toBe(418);
	const shared = replay(3, { 5: 0 });
	expect(metric(shared, 'Lease ($/hr)')).toBe(48);
	expect(metric(shared, 'Support max (ms)')).toBe(1548);
	expect(shared.passed).toBe(false);
});

it('holds the express slot on a provider rejection and reuses actual check slots after a crash', () => {
	const over = replay(3, { 8: 2 });
	expect(metric(over, 'Provider retries')).toBe(15);
	const slots = over.stations[3].worker!.slots;
	over.seek(130);
	expect(slots.map((m) => m?.deliveryId)).toEqual([11, 12, 13, 35]);
	expect(slots[3]).toMatchObject({ at: 130, until: 276, lane: 1 });
	over.seek(276);
	expect(slots[3]).toBeUndefined();
	over.seek(280);
	expect(slots[3]).toMatchObject({ at: 280, until: 426, lane: 1, deliveryId: 35 });
	const recovery = replay(4);
	const main = recovery.stations[3].worker!.slots;
	for (const at of [655, 656, 1156, 1160, 655]) {
		recovery.seek(at);
		expect(main[0]?.deliveryId).toBe(at === 655 || at === 1160 ? 13 : undefined);
	}
});

it('gives each pickup an installed position on its source row for all pool sizes', () => {
	for (const split of [0, 1]) for (const main of [1, 2, 3]) for (const express of [0, 1]) {
		const run = replay(3, { 5: split, 8: main - 1, 9: express });
		const sources = run.receipt.fitted![3].slotSources!;
		expect(sources).toEqual([...Array(main).fill(0), ...Array(express).fill(1)]);
		const free = Array<number>(sources.length).fill(0);
		for (const m of run.receipt.marks) {
			if (m.from !== 2 || m.pad !== 3 || m.op !== 'work') continue;
			const slot = m.workerSlot!;
			expect(sources[slot]).toBe(m.lane);
			expect(free[slot]).toBeLessThanOrEqual(m.departed!);
			free[slot] = m.until!;
		}
	}
});
