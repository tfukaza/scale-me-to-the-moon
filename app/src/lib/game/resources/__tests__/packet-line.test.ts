import { expect, it } from 'vitest';
import { PacketLine, stockRoute, type Demand } from '../packet-line';

it('keeps two local address files private, including when the second host writes first for a key', () => {
	// Two offices start from yesterday's directory. A changes room 73 and B
	// changes room 48, then each reads the other office's edit and its own.
	const a = { initial: 110, load: 220, stamp: 7 };
	const b = { initial: 300, load: 310, stamp: 9 };
	const requests: Demand[] = [
		{ at: 0, key: 73, put: 2, parcel: a },
		{ at: 0, key: 48, put: 3, parcel: b },
		{ at: 90, key: 48, expect: 3, parcel: b },
		{ at: 90, key: 73, expect: 2, parcel: a },
		{ at: 180, key: 73, expect: 2, parcel: a },
		{ at: 180, key: 48, expect: 3, parcel: b },
	];
	const load = { requests, double: 3 };
	for (const seed of [7143, 4919]) {
		const run = (embedded: boolean) =>
			new PacketLine(load, { ...stockRoute, apps: 2, embedded, db: !embedded }, seed).finish();
		const local = run(true);
		expect(local.stats.diskWait).toBe(0);
		expect(local.received.map((r) => r.row?.contents)).toEqual([220, 310, 300, 110, 220, 310]);
		expect(local.received.map((r) => r.origin)).toEqual([1, 3, 1, 3, 1, 3]);
		expect(local.received.every((r) => r.at - r.demand.at === 45 && r.via === 'primary')).toBe(true);
		expect(local.marks.some((m) => m.pad === 2 || m.from === 2)).toBe(false);
		const shared = run(false);
		expect(shared.stats.diskWait).toBe(32);
		expect(shared.received.map((r) => r.row?.contents)).toEqual([220, 310, 310, 220, 220, 310]);
		expect(shared.received.every((r) => r.origin === 2)).toBe(true);
		expect(shared.received.map((r) => r.at - r.demand.at)).toEqual([53, 85, 53, 85, 53, 85]);
	}
});
