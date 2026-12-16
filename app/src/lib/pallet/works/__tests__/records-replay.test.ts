import { expect, it } from 'vitest';
import { campaign } from '../course';
import { juniorRecords } from '../junior-records';
import { Playback } from '../playback';
import type { Updates } from '../records-events';

const play = (goal: number, ...pins: number[]) =>
	new Playback(
		campaign.find((s) => s.key === 'kits/indexes/' + goal)!,
		pins,
	);

it('distinguishes expiry of an already indexed receipt from skipping its unread successor', () => {
	const p = play(1, 0, 0, 0);
	const r = p.receipt;
	expect(
		r.marks.filter((m) => m.log).map((m) => [m.log?.action, m.log?.entry, m.log?.slot, m.log?.retained]),
	).toEqual([
		['append', 1, 0, 1],
		['pickup', 1, 0, 1],
		['append', 2, 1, 2],
		['expire', 1, 0, 1],
		['skip', 2, 0, 1],
	]);
	expect(r.marks[p.problem]).toMatchObject({ at: 8000, pad: 2, log: { action: 'skip' }, version: 2 });
	expect(p.flights.legs.some((f) => f.mark.deliveryId === 2 && f.mark.from === 1)).toBe(false);
	p.seek(11984);
	expect(p.stations[3].shelf).toEqual([{ key: 1, version: 1 }]);
	expect(r.review?.box).toMatchObject({ at: 12000, slip: { complete: false } });
	const long = play(1, 1, 1, 0);
	expect(long.receipt.marks[long.problem]).toMatchObject({ at: 8000, diagnosis: { pad: 1 } });
	expect(long.receipt.review?.box.slip?.complete).toBe(true);
});

it('keeps a retained event and the indexed revision distinct through a seek or replay', () => {
	const p = play(1, 1, 0, 0);
	const search = p.stations[3];
	expect(p.passed).toBe(true);
	expect(p.receipt.checks.map((c) => c.value)).toEqual([1, 1]);
	for (const [time, version] of [
		[19, 0],
		[20, 1],
		[8019, 1],
		[8020, 2],
		[11984, 2],
		[8000, 1],
		[12000, 2],
	]) {
		p.seek(time);
		expect(search.shelf).toEqual(version ? [{ key: 1, version }] : []);
	}
	const flights = p.flights.legs.filter((f) => f.start >= 8000);
	expect(flights.map((f) => [f.start, f.end, f.mark.from, f.mark.pad])).toEqual([
		[8000, 8004, 1, 2],
		[8016, 8020, 2, 3],
		[11980, 11984, 0, 3],
		[11996, 12000, 3, 0],
	]);
	expect(p.receipt.review?.box).toMatchObject({ version: 2, slip: { complete: true, late: false } });
});

it('traces an expired receipt to Kafka and keeps both submission stamps even with no writes', () => {
	const p = play(2, 1, 0, 0);
	const r = p.receipt;
	expect(r.marks[p.problem]).toMatchObject({ at: 13000, pad: 1, log: { action: 'expire', retained: 0 } });
	expect(r.marks.filter((m) => m.log?.action === 'append').map((m) => m.deliveryId)).toEqual([1, 2]);
	expect(p.flights.legs.some((f) => f.mark.from === 1)).toBe(false);
	expect(p.wires).toEqual(
		expect.arrayContaining([
			[1, 2],
			[2, 3],
		]),
	);
	p.seek(2000);
	expect(p.box?.request?.address).toBe('1');
	p.seek(4000);
	expect(p.box?.request?.address).toBe('2');
	expect(p.stations[1].log?.entries.map((m) => m.deliveryId)).toEqual([1, 2]);
	p.seek(14984);
	expect(p.stations[1].log?.entries).toEqual([]);
	expect(p.stations[3].shelf).toEqual([]);
	expect(p.stations[3].work?.mark.version).toBeUndefined();
	expect(r.review?.box.order?.actual).toEqual([]);
});

it('processes both copies once without taking either off the retained roll', () => {
	const p = play(2, 1, 1, 1);
	expect(p.passed).toBe(true);
	const r = p.receipt;
	const reads = r.marks.filter((m) => m.log?.action === 'pickup');
	expect(reads.map((m) => [m.deliveryId, m.key, m.departed, m.at, m.log?.retained])).toEqual([
		[1, 2, 13000, 13004, 2],
		[2, 2, 13000, 13004, 2],
	]);
	const reader = p.stations[2];
	p.seek(13004);
	expect(reader.worker?.active?.deliveryId).toBe(1);
	expect(reader.waiting.map((m) => m.deliveryId)).toEqual([2]);
	p.seek(13024);
	expect(reader.worker?.active?.deliveryId).toBe(2);
	expect(reader.waiting).toEqual([]);
	expect(p.flights.legs.filter((f) => f.mark.from === 1)).toHaveLength(2);
	expect(r.marks.filter((m) => m.from === 2).map((m) => [m.at, m.op, m.deliveryId])).toEqual([
		[13020, 'write', 1],
		[13040, 'read', 2],
	]);
	const twice = play(2, 1, 1, 0);
	expect(twice.receipt.checks.map((c) => c.value)).toEqual([1, 2]);
	expect(twice.receipt.marks[twice.problem]).toMatchObject({
		at: 13040,
		deliveryId: 2,
		diagnosis: { pad: 3 },
	});
});

it('settles expiry and the bookmark before admitting another key at the exact instant of reconnect', () => {
	const card = juniorRecords.cards[0];
	const work: Updates = {
		op: 'replay',
		down: 100,
		up: 9000,
		events: [
			{ at: 1000, id: 5, part: 1, version: 1 },
			{ at: 2000, id: 9, part: 2, version: 1 },
			{ at: 9000, id: 6, part: 3, version: 1 },
		],
		kit: { at: 9010, deadline: 9040, id: 6, part: 3, version: 1 },
	};
	const r = juniorRecords.run({ ...card, id: 'different', work }, [0, 0, 0], 4919);
	expect(r.marks.filter((m) => m.log).map((m) => [m.log?.action, m.key])).toEqual([
		['append', 5],
		['append', 9],
		['expire', 5],
		['skip', 9],
		['append', 6],
		['pickup', 6],
	]);
	expect(r.checks.map((c) => c.value)).toEqual([1, 1]);
	expect(r.marks.find((m) => m.waitingFor === 'read')).toMatchObject({ at: 9014, until: 9024, from: 0 });
	expect(r.review?.box).toMatchObject({ at: 9040, slip: { complete: true, late: false } });
	const short = juniorRecords.run(
		{ ...card, work: { ...work, kit: { ...work.kit!, deadline: 9039 } } },
		[0, 0, 0],
		4919,
	);
	expect(short.review?.box.slip?.lateByMs).toBe(1);
	expect(short.review?.box.diagnosis).toEqual({ pad: 3, summary: 'Search · 1 ms late' });
	expect(short.checks[0].value).toBe(0);
});
