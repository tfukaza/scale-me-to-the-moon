import { expect, it } from 'vitest';
import { BucketTrace } from '../bucket-trace';
import { campaign } from '../course';
import { Playback } from '../playback';
import { ReplayPace } from '../replay-pace';
import type { Mark } from '../types';
import { builds } from './course-fixture';

function replay(goal: number, pins = builds['premiere/' + goal]) {
	return new Playback(campaign.find((s) => s.key === 'kits/premiere/' + goal)!, pins);
}

it('stores two private uploads together after both four-ms hops, then leaves them seated', () => {
	const run = replay(2);
	expect(run.passed).toBe(true);
	expect(run.receipt.checks.map((c) => c.value)).toEqual([2, 2, 16]);
	const store = run.stations[4].bucket!;
	for (const t of [0, 4000, 4003, 4004, 4008, 6000, 4003, 4004]) {
		run.seek(t);
		if (t < 4004) expect(store.stored).toEqual([undefined, undefined]);
		else expect(store.stored).toMatchObject([
			{ key: 1, at: 4004, from: 2, stage: 'Stored' },
			{ key: 3, at: 4004, from: 3, stage: 'Stored' },
		]);
		const p = Math.max(0, Math.min(1, (run.pace.screenAt(t) - run.pace.screenAt(4004)) / 600));
		expect(store.progress).toEqual([p, p]);
	}
});

it('keeps local or blocked output out of the shared store and follows the connected encoder', () => {
	for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
		const run = replay(2, [1, 0, 1, a, b]);
		run.seek(run.receipt.duration);
		expect(run.receipt.checks.map((c) => c.value)).toEqual([2, a + b, 16]);
		expect(run.stations[4].bucket!.stored.map((m) => m?.from)).toEqual([a ? 2 : undefined, b ? 3 : undefined]);
		expect(run.passed).toBe(!!(a && b));
	}
	const local = replay(1, [1, 0, 1, 1, 1]);
	local.seek(local.receipt.duration);
	expect(local.receipt.checks.map((c) => c.value)).toEqual([8, 8, 16]);
	expect(local.stations[4].bucket!.stored).toEqual([undefined, undefined]);
});

it('admits two files from a single multi-slot encoder through the same physical cable', () => {
	const run = replay(2, [1, 1, 0, 1, 0]);
	run.seek(6000);
	expect(run.passed).toBe(true);
	expect(run.receipt.checks.map((c) => c.value)).toEqual([2, 2, 16]);
	expect(run.stations[4].bucket!.stored).toMatchObject([{ from: 2, key: 1 }, { from: 2, key: 3 }]);
	const spare = replay(2, [1, 1, 1, 1, 0]);
	expect(spare.receipt.checks.map((c) => c.value)).toEqual([2, 2, 24]);
});

it('keeps the latest revision in its own window regardless of journal order', () => {
	const first: Mark = { text: 'a', op: 'write', pad: 7, key: 4, at: 30, from: 9 };
	const second = { ...first, key: 8, from: 5 };
	const revised = { ...first, version: 2, at: 100 };
	const marks = [first, second, revised];
	const pace = new ReplayPace({ duration: 100, marks });
	for (const entries of [marks, marks.slice().reverse()]) {
		const store = new BucketTrace(7, entries, pace, [5, 9]);
		store.seek(100);
		expect(store.stored).toEqual([second, revised]);
		expect(store.progress).toEqual([1, 1]);
		store.seek(30);
		expect(store.stored).toEqual([second, first]);
	}
});
