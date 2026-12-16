import { expect, it } from 'vitest';
import { juniorLine } from '../junior-line';
import { kitLine } from '../kit-line';
import { ReplayPace } from '../replay-pace';
import type { Mark } from '../types';
import { WorkerTrace } from '../worker-trace';

it('shows one complete Celery cycle per service and no extra cycle on delivery', () => {
	const card = kitLine.cards.find((c) => c.id === 'dispatch')!;
	const receipt = kitLine.run(card, [1, 1, 0], 7143);
	const pace = new ReplayPace(receipt);
	const worker = new WorkerTrace(2, receipt.marks, pace);
	expect(worker.measured).toBe(true);
	const start = pace.screenAt(1000);
	const span = pace.screenAt(2000) - start;
	for (let i = 0; i < 24; i++) {
		worker.seek(pace.simulatedAt(start + (span * (i + 0.5)) / 24));
		expect(worker.active).toMatchObject({ key: 9, urgent: true });
		expect(Math.floor(24 * worker.ratio)).toBe(i);
	}
	worker.seek(2000);
	expect(worker.active?.key).toBe(3);
	expect(worker.ratio).toBe(0);
	worker.seek(8999);
	expect(worker.busy).toBe(1);
	for (const at of [9000, 9128, 9250, receipt.duration]) {
		worker.seek(at);
		expect(worker.active).toBeUndefined();
		expect(worker.busy).toBe(0);
		expect(worker.ratio).toBe(0);
	}
});

it('retains a final while the second Blender slot lends capacity to short previews', () => {
	const card = juniorLine.cards.find((c) => c.id === 'render-farm' && c.goal === 1)!;
	const { marks } = juniorLine.run(card, [1, 1, 1, 0], 7143);
	const a = new WorkerTrace(2, marks);
	const b = new WorkerTrace(3, marks);
	a.seek(6000);
	expect(a.pickup).toEqual([6000, 6000]);
	expect(a.busy).toBe(2);
	expect(a.active).toMatchObject({ key: 4, until: 12000 });
	a.seek(8650);
	expect(a.active?.key).toBe(4);
	expect(a.busy).toBe(1);
	expect(a.ratio).toBeCloseTo(2650 / 6000);
	expect(a.pickup).toEqual([6000, 8000]);
	b.seek(6000);
	expect(b.pickup).toEqual([0, 6000]);
	expect(b.active?.key).toBe(6);
	b.seek(5999);
	expect(b.pickup).toEqual([0, -Infinity]);
	expect(b.active?.key).toBe(3);
	b.seek(6000);
	expect(b.active?.key).toBe(6);
});

it('follows local slot numbers through a borrowed final, a preview and a rewind', () => {
	const card = juniorLine.cards.find((c) => c.id === 'render-farm' && c.goal === 1)!;
	const receipt = juniorLine.run(card, [2, 1, 1, 2], 7143);
	const pace = new ReplayPace(receipt);
	const b = new WorkerTrace(3, receipt.marks, pace);
	const { slots, progress } = b;
	const midpoint = (pace.screenAt(2000) + pace.screenAt(2500)) / 2;
	b.seek(pace.simulatedAt(midpoint));
	expect(slots.map((job) => job?.key)).toEqual([2, 3, 4, 5]);
	expect(slots.map((job) => job?.lane)).toEqual([0, 0, 0, 1]);
	expect(progress[0]).toBeCloseTo(midpoint / pace.screenAt(6000));
	expect(progress[3]).toBeCloseTo(0.5);
	b.seek(2500);
	expect(b.busy).toBe(3);
	expect(slots[3]).toBeUndefined();
	expect(progress[3]).toBe(0);
	b.seek(3000);
	expect(slots[3]?.key).toBe(6);
	b.seek(1800);
	expect(slots.map((job) => job?.key)).toEqual([2, 3, 4, undefined]);
	expect(b.slots).toBe(slots);
	expect(b.progress).toBe(progress);
});

it('lets the remaining parcel finish when the first slot releases, even on the same key', () => {
	const first: Mark = { pad: 1, at: 12, until: 20, op: 'work', key: 1, text: 'first' };
	const second = { ...first, at: 15, until: 30, text: 'second' };
	const worker = new WorkerTrace(1, [first, second, { ...first, at: 20, op: 'reply' }]);
	worker.seek(19);
	expect(worker.active).toBe(first);
	expect(worker.busy).toBe(2);
	worker.seek(20);
	expect(worker.active).toBe(second);
	expect(worker.ratio).toBeCloseTo(1 / 3);
	expect(worker.busy).toBe(1);
	worker.seek(12);
	expect(worker.active).toBe(first);
	expect(worker.busy).toBe(1);
});

it('parks unfinished parcels at close without extending the inspected receipt', () => {
	const running: Mark = { pad: 2, at: 20, key: 1, op: 'work', text: 'first', workerSlot: 1, until: 30, serviceEnd: 60 };
	const arrival: Mark = { pad: 2, at: 30, key: 2, op: 'work', text: 'second', serviceEnd: 70 };
	const worker = new WorkerTrace(2, [running, arrival]);
	for (const now of [30, 29, 30]) {
		worker.seek(now);
		expect(worker.active?.until).toBe(60);
		expect(worker.busy).toBe(now === 30 ? 2 : 1);
		expect(worker.ratio).toBeCloseTo((now - 20) / 40);
		expect(worker.slots[1]?.key).toBe(1);
		expect(worker.progress[1]).toBe(worker.ratio);
	}
	worker.seek(60);
	expect(worker.active?.key).toBe(2);
	worker.seek(70);
	expect(worker.busy).toBe(0);
	expect(running.until).toBe(30);
	expect(arrival.until).toBeUndefined();
});

it('preserves a retry still on the Celery press when the observation window closes', () => {
	const card = juniorLine.cards.find((c) => c.id === 'receipts' && c.goal === 1)!;
	const receipt = juniorLine.run(card, [1, 0, 2, 3, 0], 7143);
	const worker = new WorkerTrace(2, receipt.marks, new ReplayPace(receipt));
	worker.seek(receipt.duration);
	expect(worker.active).toMatchObject({ key: 5, at: 11200, until: 12200 });
	expect(worker.slots[0]).toBe(worker.active);
	expect(worker.progress[0]).toBe(worker.ratio);
	expect(worker.ratio).toBeGreaterThan(0);
	expect(worker.ratio).toBeLessThan(1);
	expect(receipt.marks.find((m) => m.pad === 2 && m.serviceEnd === 12200)?.until).toBe(12000);
});

it('distinguishes observation-only pads, startup waits and completions from service intervals', () => {
	const status: Mark = { pad: 2, at: 50, key: 4, op: 'work', text: 'capacity' };
	const worker = new WorkerTrace(2, [
		status,
		{ ...status, pad: 3, until: 80 },
		{ ...status, until: 50 },
		{ ...status, op: 'wait', until: 80 },
		{ ...status, completesService: true, until: 80 },
	]);
	worker.seek(55);
	expect(worker.measured).toBe(false);
	expect(worker.busy).toBe(0);
	expect(worker.pickup).toEqual([-Infinity, -Infinity]);
});
