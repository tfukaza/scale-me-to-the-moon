import { expect, it } from 'vitest';
import { crafting, repairsLab } from '../crafting';
import type { Mark, Receipt } from '../types';

const prepared = [0, 0, 1, 0, 1];
const keyedNozzle = [0, 1, 0, 0];
const read = (r: Receipt, key: number) =>
	r.marks.find((m) => m.pad === 2 && m.op === 'read' && m.key === key);
const writes = (r: Receipt) => r.marks.filter((m) => m.op === 'write').map((m) => [m.at, m.until]);
const deliveries = (r: Receipt) => r.marks.filter((m) => m.slip);

// These are the customer's ordered (key, revision) pairs. A silhouette
// alone cannot distinguish two engines built from different parts.
const original = [
	[6, 1, 3, 1, 5, 1],
	[7, 1, 4, 2, 5, 1],
];
const rebuilt = [
	[6, 1, 3, 2, 5, 2],
	[7, 1, 4, 2, 5, 2],
];
function rocketOrders([a, b]: number[][]) {
	return [
		[8, 1, 0, 1, ...a],
		[9, 1, 1, 2, ...a],
		[10, 1, 2, 1, ...a],
		[11, 1, 0, 1, ...b],
		[12, 1, 1, 2, ...b],
		[13, 1, 2, 1, ...b],
	];
}
const oldRockets = rocketOrders(original);
const nozzleRockets = rocketOrders([[6, 1, 3, 1, 5, 2], rebuilt[1]]);

function checkOrders(replies: Mark[], orders: number[][]) {
	expect(replies.map((m) => m.slip!.bays.map((b) => b.id))).toEqual(orders);
	for (const reply of replies) {
		expect(reply.slip).toMatchObject({ complete: true, extras: [] });
		expect(reply.slip!.bays.every((b) => b.via === 'primary')).toBe(true);
	}
}

function repairRush(launchAt: number) {
	return repairsLab.run(
		{ ...repairsLab.cards[1], id: 'shift', title: 'Workshop', goal: 9, launchAt },
		prepared,
		7143,
	);
}

it('lets earlier arrivals use PostgreSQL while the press is preparing the replacement engines', () => {
	const run = repairRush(160);
	expect(run.marks.filter((m) => m.models?.edit === 'refresh').map((m) => [m.at, m.until])).toEqual([
		[132, 164],
		[168, 180],
		[180, 192],
	]);
	// Both spares and all six plans arrived at 168. The press can only
	// dispatch its batch at 192, so its 196 arrival cannot jump the line.
	expect(read(run, 7)).toMatchObject({ at: 168, until: 184 });
	expect(read(run, 8)).toMatchObject({ at: 184, until: 200 });
	expect(read(run, 1)).toMatchObject({ at: 200, until: 232 });
	expect(read(run, 6)).toMatchObject({ at: 360, until: 392 });
	expect(writes(run)).toEqual([
		[392, 399],
		[399, 406],
		[406, 413],
		[413, 420],
	]);
	expect(run.marks.find((m) => m.models?.edit === 'commit')?.at).toBe(424);
	expect(run.marks[run.checks[0].focus!]).toMatchObject({
		at: 196,
		until: 392,
		op: 'wait',
		waitingFor: 'write',
	});
	// Final read ends at 392, then 4 ms back to the press, 12 ms to fit
	// the cone to the stored engine and 4 ms home. 412 - 160 = 252.
	expect(deliveries(run).at(-1)!.at).toBe(412);
	expect(run.checks.map((c) => c.value)).toEqual([296, 252, 0, 48]);
	const replies = deliveries(run);
	checkOrders(replies, [oldRockets[0], ...original, ...oldRockets]);
	expect(replies.at(-1)!.models).toMatchObject({ spares: [0, 1], models: [3, 0, 3, 4, 1, 4] });
});

it('collects both rebuilt engines when the edit commits during the outbound trip', () => {
	const run = repairRush(220);
	expect(writes(run)).toEqual([
		[196, 203],
		[203, 210],
		[210, 217],
		[217, 224],
	]);
	expect(read(run, 7)).toMatchObject({ at: 228, until: 244 });
	expect(run.checks.map((c) => c.value)).toEqual([100, 252, 0, 48]);
	const replies = deliveries(run);
	checkOrders(replies, [oldRockets[0], ...rebuilt, ...rocketOrders(rebuilt)]);
	expect(replies[1].models!.models[0]).toBe(2);
	expect(replies[2].models!.models.slice(0, 2)).toEqual([2, 2]);
	expect(replies.at(-1)!.models).toMatchObject({ spares: [2, 2], models: [5, 2, 5, 5, 2, 5] });
});

it.each([126, 130])(
	'uses the committed nozzle when a read sent at %i starts exactly at commit',
	(launchAt) => {
		const run = crafting.run(
			{ ...crafting.cards[1], id: 'maintenance', goal: 7, launchAt },
			keyedNozzle,
			7143,
		);
		expect(writes(run)).toEqual([[132, 139]]);
		expect(run.marks.find((m) => m.pad === 2 && m.op === 'wait' && m.key === 1)).toMatchObject({
			at: launchAt + 8,
			until: 139,
			waitingFor: 'read',
		});
		expect(read(run, 1)).toMatchObject({ at: 139, until: 171 });
		expect(run.marks.find((m) => m.models?.edit === 'commit')?.at).toBe(143);
		const replies = deliveries(run);
		checkOrders(replies, [oldRockets[0], ...nozzleRockets]);
		expect(replies.at(-1)!.models!.models).toEqual([4, 1, 4, 5, 2, 5]);
		expect(run.checks.map((c) => c.value)).toEqual([15, 363 - launchAt, 0]);
	},
);

it('keeps the original order and product together when an edit commits on their return flight', () => {
	const run = crafting.run({ ...crafting.cards[1], editAt: 58 }, keyedNozzle, 7143);
	expect(read(run, 0)).toMatchObject({ at: 8, until: 40 });
	expect(run.marks.find((m) => m.key === 0 && m.assembly === 'rocket')?.until).toBe(68);
	expect(writes(run)).toEqual([[62, 69]]);
	const replies = deliveries(run);
	expect(replies[0].at).toBe(72);
	expect(replies[0].models!.models[0]).toBe(3);
	expect(replies[1].models!.models[0]).toBe(4);
	checkOrders(replies, [oldRockets[0], ...nozzleRockets]);
});

it('acknowledges a repeated edit without issuing writes or rebuilding a finished engine', () => {
	const run = repairsLab.run({ ...repairsLab.cards[1], changes: [[5, 1]] }, prepared, 7143);
	expect(writes(run)).toEqual([]);
	expect(run.marks.some((m) => m.models?.edit === 'refresh')).toBe(false);
	const check = run.marks.find((m) => m.text.startsWith('Check stored revision'))!;
	expect(check).toMatchObject({ op: 'read', pad: 2, until: check.at + 16 });
	expect(run.checks.map((c) => c.value)).toEqual([24, 252, 0, 48]);
	checkOrders(deliveries(run), [oldRockets[0], ...original, ...oldRockets]);
});
