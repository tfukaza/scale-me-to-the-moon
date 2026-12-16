import { expect, it } from 'vitest';
import { ModuleLine } from '../module-line';
import { PacketLine, stockRoute } from '../packet-line';

it('pipelines three unequal operations with FIFO service on each CPU', () => {
	const line = new ModuleLine([{ serviceMs: 3 }, { serviceMs: 7 }, { serviceMs: 1 }]);
	expect(line.reserve(4).localWork).toEqual([
		{ start: 4, end: 7 },
		{ start: 7, end: 14 },
		{ start: 14, end: 15 },
	]);
	expect(line.hasRoom(4, 0)).toBe(false);
	expect(line.hasRoom(4, 1)).toBe(true);
	expect(line.reserve(4)).toMatchObject({
		start: 7,
		end: 22,
		waitMs: 7,
		localWork: [
			{ start: 7, end: 10 },
			{ start: 14, end: 21 },
			{ start: 21, end: 22 },
		],
	});
	expect(line.hasRoom(4, 1)).toBe(false);
	expect(line.hasRoom(7, 1)).toBe(true);
	expect(line.hasRoom(10, 0)).toBe(true);
	expect(line.reserve(40)).toMatchObject({ start: 40, end: 51, waitMs: 0 });
});

it('admits a returning parcel at its own CPU without reserving the other stops', () => {
	const line = new ModuleLine([{ serviceMs: 3 }, { serviceMs: 7 }]);
	expect(line.reserveStage(1, 4)).toEqual({ start: 4, end: 11 });
	expect(line.hasRoom(4, 0, 1)).toBe(false);
	expect(line.hasRoom(4, 0)).toBe(true);
	expect(line.reserveStage(0, 4)).toEqual({ start: 4, end: 7 });
	expect(line.reserveStage(1, 7)).toEqual({ start: 11, end: 18 });
	expect(() => line.reserveStage(2, 7)).toThrow(RangeError);
});

it('preserves the incoming revision and dispatches an ordinary record after its final local step', () => {
	const requests = [{ at: 0, key: 7 }, { at: 0, key: 7, put: 9 }, { at: 0, key: 7 }];
	const plan = { ...stockRoute, localStages: [{ serviceMs: 3 }, { serviceMs: 7 }] };
	const run = new PacketLine({ requests, diskMs: 1 }, plan, 7143).finish();
	const writes = run.marks.filter((m) => m.pad === 1 && m.version === 9 && m.op !== 'reply');
	expect(writes[0]).toMatchObject({ op: 'wait', waitingFor: 'write', at: 4, until: 7 });
	expect(writes[1]).toMatchObject({
		op: 'write', at: 7, until: 21,
		localWork: [{ start: 7, end: 10 }, { start: 14, end: 21 }],
	});
	expect(run.marks.filter((m) => m.diskLane !== undefined).map((m) => m.at)).toEqual([18, 25, 32]);
	expect(requests.map((d) => run.queries.get(d)?.appWait)).toEqual([0, 7, 14]);
	expect(run.stats.appWait).toBe(14);
	expect(run.received.map((r) => r.version)).toEqual([1, 9, 9]);
});

it('rejects overflowing input but admits on first-stage release while the downstream CPU is busy', () => {
	const requests = [0, 0, 3].map((at, key) => ({ at, key }));
	const plan = { ...stockRoute, buffer: 0, localStages: [{ serviceMs: 3 }, { serviceMs: 7 }] };
	const run = new PacketLine({ requests }, plan, 7143).finish();
	expect(run.stats.refused).toBe(1);
	expect(run.blocked.has(requests[1])).toBe(true);
	expect(run.marks.filter((m) => m.localWork).map((m) => m.until)).toEqual([14, 21]);
	expect(run.queries.get(requests[2])?.appWait).toBe(4);
});

it('rejects an empty or unclockable module line', () => {
	expect(() => new ModuleLine([])).toThrow(RangeError);
	for (const serviceMs of [0, -1, NaN, Infinity])
		expect(() => new ModuleLine([{ serviceMs }])).toThrow(RangeError);
});
