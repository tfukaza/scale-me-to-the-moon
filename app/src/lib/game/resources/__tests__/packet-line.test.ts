import { expect, it } from 'vitest';
import { PacketLine, stockRoute, type Demand } from '../packet-line';

it('reuses the actual freed sender place, including at an exact departure with repeated addresses', () => {
	const requests = [{ at: 0, key: 7 }, { at: 0, key: 7, put: 2 }, { at: 5, key: 7 }, { at: 6, key: 7 }];
	const line = new PacketLine({ requests }, { ...stockRoute, transfer: 6, sendSlots: 2 }, 7143).finish();
	expect(requests.map((d) => line.sends.get(d)?.adapter)).toEqual([
		{ slot: 0, start: 0, end: 6 }, { slot: 1, start: 6, end: 12 }, undefined, { slot: 0, start: 12, end: 18 },
	]);
	expect(line.blocked.get(requests[2])).toMatchObject({ at: 5, pad: 0, bufferFull: 'sender' });
	expect(line.blocked.get(requests[2])?.loss).toBeUndefined();
	expect(line.marks.filter((m) => m.pad === 0 && (m.op === 'read' || m.op === 'write')).map((m) => m.until))
		.toEqual([6, 12, 5, 18]);
	expect(line.marks.filter((m) => m.from === 0).map((m) => m.at)).toEqual([10, 16, 22]);
});

it('identifies the last connected endpoint without animating a trip to a missing service', () => {
	const d = { at: 20, key: 87 };
	const load = { requests: [d], secondary: 4, hostPads: [6] };
	const run = (changes: Partial<typeof stockRoute>, down?: number) =>
		new PacketLine({ ...load, down }, { ...stockRoute, ...changes }, 7143).finish().blocked.get(d)!;
	for (const stopped of [run({ inlet: false }), run({ api: 0 })]) {
		expect(stopped.loss).toEqual({ kind: 'unsent', at: 20, from: 0 });
		expect(stopped.from).toBeUndefined();
	}
	expect(run({}, 0).loss).toEqual({ kind: 'offline', at: 20, from: 0, to: 6 });
	const unwired = run({ db: false });
	expect(unwired.routeFault).toEqual({ kind: 'unwired', pad: 6 });
	expect(unwired.loss).toEqual({ kind: 'unsent', at: 29, from: 6 });
	const unfed = run({ publicCopy: true });
	expect(unfed.from).toBeUndefined();
	expect(unfed.loss).toEqual({ kind: 'unsent', at: 29, from: 6, to: 4 });
	const cold = new PacketLine({ ...load, edge: 5 }, { ...stockRoute, cache: 1, db: false }, 7143).finish();
	expect(cold.blocked.get(d)?.loss).toEqual({ kind: 'unsent', at: 34, from: 5 });
});

it('distinguishes a real trip to an offline writer from a refusal, a blocked receipt and a wrong result', () => {
	const d = { at: 0, key: 41, put: 2, expect: 3 };
	const load = { requests: [d], secondary: 3 };
	const run = new PacketLine({ ...load, loss: 12 }, stockRoute, 7143).finish();
	expect(run.blocked.get(d)).toMatchObject({
		at: 13, from: 1, pad: 2, loss: { kind: 'offline', at: 13, from: 1, to: 2 },
	});
	expect(run.stats.committed).toBe(0);
	const declined = new PacketLine({ ...load, partition: [1, 30] }, { ...stockRoute, decline: true }, 7143).finish();
	const blocked = new PacketLine(load, { ...stockRoute, replies: false }, 7143).finish();
	const wrong = new PacketLine(load, stockRoute, 7143).finish();
	expect(declined.stats.declined).toBe(1);
	expect(blocked.stats.committed).toBe(1);
	expect(blocked.blocked.get(d)?.routeFault?.kind).toBe('reply');
	expect(wrong.received[0].mark.op).toBe('drop');
	for (const run of [declined, blocked, wrong]) expect(run.marks.some((m) => m.loss)).toBe(false);
});

it('captures seeded owner rows before service and preserves distinct keys with the same silhouette', () => {
	const initial = [0, 6, 2, 3].map((key) => ({ key, contents: key + 1 }));
	const requests = [{ at: 0, key: 6, put: 2 }, { at: 90, key: 2 }];
	const run = new PacketLine({ requests, initial, secondary: 3 }, { ...stockRoute, shards: 2 }, 7143).finish();
	const row = (key: number) => ({ key, version: 1 });
	expect(run.initialShelves).toEqual([[row(0), row(6)], [row(3)]]);
	const services = run.marks.filter((m) => m.pad === 2 && m.until !== undefined);
	expect(services.map((m) => m.stockKey)).toEqual([6, 2]);
	expect(services.map((m) => m.shelf)).toEqual([[row(0), row(6)], [row(0), row(2)]]);
	expect(run.received.map((r) => r.version)).toEqual([2, 1]);
});

it('keeps overlapping reads and writes of one key distinct through pool and disk waits', () => {
	const requests = [
		{ at: 0, key: 7 },
		{ at: 0, key: 7, put: 2 },
		{ at: 0, key: 7 },
		{ at: 0, key: 7, put: 3 },
	];
	const run = new PacketLine({ requests }, { ...stockRoute, api: 4, pool: 2 }, 7143).finish();
	const queued = run.marks.filter((m) => m.op === 'wait');
	const contents = (pad: number) => queued.filter((m) => m.pad === pad).map((m) => m.waitingFor);
	expect(contents(1)).toEqual(['read', 'write']);
	expect(contents(2)).toEqual(['write', 'read', 'write']);
	expect(requests.map((d) => run.queries.get(d)?.appWait)).toEqual([0, 0, 0, 0]);
	expect(requests.map((d) => run.queries.get(d)?.poolWait)).toEqual([0, 0, 32, 64]);
	expect(requests.map((d) => run.queries.get(d)?.diskWait)).toEqual([0, 32, 32, 32]);
	expect(run.received.map((r) => r.row?.version)).toEqual([1, 2, 2, 3]);
	const replies = run.marks.filter((m) => m.pad === 1 && m.op === 'reply');
	expect(replies.map((m) => m.stage)).toEqual([undefined, 'Save receipt', undefined, 'Save receipt']);
	expect(replies.filter((m) => m.stage).map((m) => m.version)).toEqual([2, 3]);
});

it('prints a receipt at the app only after the required store confirmations', () => {
	const requests = [{ at: 0, key: 7, put: 2 }];
	const load = { requests, secondary: 3, lag: 20 };
	const sync = { ...stockRoute, copy: true, sync: true };
	const receipts = (line: PacketLine) => {
		const run = line.finish();
		const printed = run.marks.filter((m) => m.stage === 'Save receipt');
		for (const mark of printed) expect(mark).toMatchObject({ pad: 1, op: 'reply', version: 2 });
		return [printed.map((m) => m.at), run.received.map((r) => r.at)];
	};
	expect(receipts(new PacketLine(load, stockRoute, 7143))).toEqual([[49], [53]]);
	expect(receipts(new PacketLine(load, { ...stockRoute, embedded: true }, 7143))).toEqual([[41], [45]]);
	expect(receipts(new PacketLine(load, sync, 7143))).toEqual([[80], [84]]);
	expect(receipts(new PacketLine({ ...load, partition: [0, 500] }, sync, 7143))).toEqual([[], []]);
	expect(receipts(new PacketLine(load, { ...stockRoute, echoLoaded: true }, 7143))).toEqual([[], [13]]);
	expect(receipts(new PacketLine(load, { ...stockRoute, replies: false }, 7143))).toEqual([[49], []]);
});

it('queues log replay behind a live reader and charges the confirmation hop only after application', () => {
	const update = { at: 0, key: 5, put: 2 };
	const reader = { at: 40, key: 5 };
	const follow = { at: 74, key: 5 };
	const load = { requests: [update, reader, follow], secondary: 3, lag: 20 };
	const plan = { ...stockRoute, copy: true, publicCopy: true };
	for (const sync of [false, true]) {
		const run = new PacketLine(load, { ...plan, sync }, 7143).finish();
		const reply = (d: Demand) => run.received.find((r) => r.demand === d)!;
		expect(reply(reader)).toMatchObject({ version: 1, at: 93 });
		expect(reply(follow)).toMatchObject({ version: 2, at: 128 });
		expect(run.marks.find((m) => m.pad === 3 && m.op === 'wait')).toMatchObject({
			at: 69, until: 85, from: 2, waitingFor: 'write', version: 2,
		});
		expect(run.remote.get(update)).toBe(88);
		expect(reply(update).at).toBe(sync ? 100 : 53);
		expect(run.stats.synced).toBe(Number(sync));
		expect(run.marks.filter((m) => m.pad === 2 && m.from === 3).map((m) => m.at)).toEqual(sync ? [92] : []);
	}
	const spare = new PacketLine(load, { ...plan, sync: true, disks: 2 }, 7143).finish();
	expect(spare.remote.get(update)).toBe(72);
	expect(spare.marks.find((m) => m.op === 'copy')).toMatchObject({ at: 69, until: 72, diskLane: 1 });
	// The first lane has already picked its clone. Only the later lookup sees the new value.
	expect(spare.received.find((r) => r.demand === reader)).toMatchObject({ at: 93, version: 1 });
	expect(spare.received.find((r) => r.demand === follow)).toMatchObject({ at: 127, version: 2 });
});

it('leaves a failed writer dark when queued work would have reached the head of its lane', () => {
	const requests = [{ at: 0, key: 0 }, { at: 1, key: 1, put: 2 }, { at: 2, key: 2 }];
	const line = new PacketLine({ requests, secondary: 3, loss: 24 }, { ...stockRoute, copy: true, pool: 2 }, 7143).finish();
	const visits = line.marks.filter((m) => m.diskLane !== undefined || m.queue || (m.pad === 2 && m.op === 'wait'));
	expect(visits.map((m) => [m.pad, m.at, m.until])).toEqual([[2, 13, 24], [2, 18, 24], [1, 23, 24]]);
	expect(line.stats.committed).toBe(0);
	expect(line.received).toHaveLength(0);
	expect(line.blocked.size).toBe(3);
	for (const d of requests) {
		const stop = line.blocked.get(d)!;
		expect(stop.at).toBeGreaterThan(24);
		expect(stop.from).toBeUndefined();
		expect(stop.loss).toEqual({ kind: 'interrupted', at: 24, from: 1, to: 2 });
	}
});

it.each([
	[66, 68, false], // request crossing 65–69
	[73, 74, true], // confirmation crossing 72–76
	[76, 77, true],
])('loses an in-flight hop during a short cut at %i ms, preserving completed commits', (start, end, applied) => {
	const update = { at: 0, key: 4, put: 2 };
	const run = new PacketLine(
		{ requests: [update], secondary: 3, lag: 20, partition: [start, end] },
		{ ...stockRoute, copy: true, sync: true }, 7143,
	).finish();
	expect(run.stats).toMatchObject({ committed: 1, timedOut: 1, synced: 0 });
	expect(run.remote.has(update)).toBe(applied);
	expect(run.confirmed).toEqual([]);
	const stop = run.blocked.get(update)!;
	expect(stop.from).toBeUndefined();
	expect(stop.at).toBe(applied ? 76 : 69);
	expect(stop.loss).toEqual({
		kind: 'link', at: start, from: applied ? 3 : 2, to: applied ? 2 : 3,
		departed: applied ? 72 : 65, due: stop.at,
	});
});

it('separates unsent replication, interrupted transfers and a lost acknowledgement after a real replica save', () => {
	const d = { at: 0, key: 17, put: 2 };
	const run = (partition?: readonly [number, number], loss?: number, sync = true) =>
		new PacketLine({ requests: [d], secondary: 4, lag: 20, partition, loss },
			{ ...stockRoute, copy: true, sync }, 7143).finish();
	const stop = (partition?: readonly [number, number], loss?: number) => run(partition, loss).blocked.get(d)?.loss;
	expect(stop([40, 50])).toEqual({ kind: 'link', at: 45, from: 2, to: 4 });
	expect(stop([55, 68])).toEqual({ kind: 'link', at: 65, from: 2, to: 4 });
	expect(run([55, 65]).received[0].at).toBe(84);
	expect(stop(undefined, 55)).toEqual({ kind: 'interrupted', at: 55, from: 2, to: 4 });
	expect(stop([68, 90], 67)).toEqual({ kind: 'interrupted', at: 67, from: 2, to: 4, departed: 65, due: 69 });
	expect(stop([66, 90], 67)).toEqual({ kind: 'link', at: 66, from: 2, to: 4, departed: 65, due: 69 });
	const saved = run(undefined, 70);
	expect(saved.remote.get(d)).toBe(72);
	expect(saved.blocked.get(d)?.loss).toEqual({ kind: 'offline', at: 72, from: 4, to: 2 });
	expect(stop(undefined, 75)).toEqual({ kind: 'interrupted', at: 75, from: 4, to: 2, departed: 72, due: 76 });
	const background = run([66, 68], undefined, false);
	expect(background.received[0].at).toBe(53);
	expect(background.blocked.size).toBe(0);
	expect(background.marks.find((m) => m.loss)?.loss).toEqual(stop([66, 68]));
});

it('records the destination of simultaneous office-directory reads and writes on the dispatching service', () => {
	// The even office goes to B and the odd one to A. Swapping only the
	// lookup rule misses both records without moving either stored row.
	const requests: Demand[] = [
		{ at: 0, key: 42, put: 2, parcel: { stamp: 7, load: 220 } },
		{ at: 0, key: 73, put: 2, parcel: { stamp: 6, load: 310 } },
		{ at: 90, key: 42, expect: 2, parcel: { stamp: 7 } },
		{ at: 90, key: 73, expect: 2, parcel: { stamp: 6 } },
	];
	for (const readToB of [1 << 7, 1 << 6]) {
		const trial = new PacketLine(
			{ requests, secondary: 3, initial: [] },
			{ ...stockRoute, api: 2, shards: 2, writeToB: 1 << 7, readToB },
			7143,
		).finish();
		const calls = trial.marks.filter((m) => m.routeTo !== undefined);
		const match = readToB === 1 << 7;
		expect(calls.map((m) => m.routeTo)).toEqual(match ? [3, 2, 3, 2] : [3, 2, 2, 3]);
		expect(calls.map((m) => m.routeTo)).toEqual(trial.received.map((r) => r.origin));
		expect(calls.map((m) => m.until)).toEqual([9, 9, 99, 99]);
		expect(trial.received.map((r) => r.at)).toEqual([53, 53, 143, 143]);
		expect(trial.received.slice(-2).map((r) => r.row?.contents)).toEqual(
			match ? [220, 310] : [undefined, undefined],
		);
	}
});

it('uses a saved address for both the edge and origin, independently of an expected directory revision', () => {
	const key = 73;
	const requests: Demand[] = [
		{ at: 0, key, put: 2, parcel: { load: 220, stamp: 7 } },
		{ at: 85, key, ticket: 1, expect: 1 },
		{ at: 170, key, ticket: 2, expect: 2 },
		{ at: 250, key, ticket: 1, expect: 1 },
		{ at: 330, key, ticket: 3, expect: 1 },
	];
	for (const seed of [7143, 4919]) {
		const run = (load: Demand[]) =>
			new PacketLine(
				{ requests: load, edge: 3, initial: [{ key, contents: 110 }] },
				{ ...stockRoute, versioned: true, cache: 2 },
				seed,
			).finish();
		const expected = run(requests);
		const changed = run(requests.map((d) => (d.ticket === 1 ? { ...d, expect: 2 } : d)));
		for (const r of [expected, changed]) {
			expect(r.received.map((v) => v.row?.contents)).toEqual([220, 110, 220, 110, undefined]);
			expect(r.received.map((v) => v.at)).toEqual([53, 148, 233, 272, 392]);
			expect(r.stats.hits).toBe(1);
			expect(r.stats.fetches).toBe(3);
		}
		expect(changed.received[1].mark.op).toBe('drop');
		expect(expected.received[1].mark.op).toBe('reply');
	}
});

it('keeps two local address files private, including when the second host writes first for a key', () => {
	// Two offices start from yesterday's directory. A changes room 73 and B
	// changes room 48, then each reads the other office's edit and its own.
	const a = { load: 220, stamp: 7 };
	const b = { load: 310, stamp: 9 };
	const requests: Demand[] = [
		{ at: 0, key: 73, put: 2, parcel: a },
		{ at: 0, key: 48, put: 3, parcel: b },
		{ at: 90, key: 48, expect: 3 },
		{ at: 90, key: 73, expect: 2 },
		{ at: 180, key: 73, expect: 2 },
		{ at: 180, key: 48, expect: 3 },
	];
	const load = {
		requests,
		double: 3,
		initial: [
			{ key: 73, contents: 110 },
			{ key: 48, contents: 300 },
		],
	};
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

it('observes why an address left without changing a later lookup or an earlier snapshot', () => {
	const requests = [73, 48, 73].map((key, i) => ({ at: i * 100, key }));
	const trace = (ttl: number) =>
		new PacketLine({ requests, edge: 3 }, { ...stockRoute, cache: 1, ttl }, 7143).finish();
	const full = trace(1000);
	const short = trace(90);
	const expired = trace(58);
	for (const trial of [full, short, expired]) {
		expect(trial.received.map((r) => r.row?.key)).toEqual([73, 48, 73]);
		expect(trial.stats.fetches).toBe(3);
	}
	for (const trial of [full, short])
		expect(trial.probes.get(requests[2])?.stock.map((row) => row.key)).toEqual([48]);
	// Both probes land on the exact boundary of the previous copy's TTL.
	expect(expired.probes.get(requests[1])?.stock).toEqual([]);
	expect(expired.probes.get(requests[2])?.stock).toEqual([]);
	expect(full.probes.get(requests[1])?.stock.map((r) => r.key)).toEqual([73]);
	expect(full.probes.get(requests[2])?.removed).toEqual({ reason: 'evicted', at: 155 });
	expect(short.probes.get(requests[2])?.removed).toEqual({ reason: 'expired', at: 145 });
	expect(expired.probes.get(requests[2])?.removed).toEqual({ reason: 'expired', at: 113 });
});

it('serializes competing lookups and commits fills before starting their TTL', () => {
	const requests = [0, 0, 100, 100].map((at, i) => ({ at, key: i % 2 }));
	const run = new PacketLine({ requests, edge: 3 }, { ...stockRoute, api: 2, disks: 2, cache: 2 }, 7143).finish();
	const visits = run.marks.filter((m) => m.cacheWork).map((m) => m.cacheWork!);
	expect(visits.map((v) => v.end - v.start)).toEqual([1, 1, 1, 1, 1, 1]);
	expect(visits[0]).toEqual({ start: 13, end: 14 });
	expect(visits[1]).toEqual({ start: 14, end: 15 });
	expect(run.received.map((r) => r.at)).toEqual([63, 64, 122, 123]);
	expect(run.received.map((r) => r.via)).toEqual(['primary', 'primary', 'cache', 'cache']);
});

it('charges the purge on the cache port without holding the independent save acknowledgement', () => {
	const requests = [{ at: 0, key: 0 }, { at: 90, key: 0, put: 2 }, { at: 180, key: 0 }];
	const run = (purge: boolean) =>
		new PacketLine({ requests, edge: 3 }, { ...stockRoute, cache: 1, purge }, 7143).finish();
	const kept = run(false);
	const fresh = run(true);
	expect(fresh.marks.find((m) => m.purge)).toMatchObject({ at: 140, cacheWork: { start: 139, end: 140 } });
	expect(fresh.received[1].at).toBe(kept.received[1].at);
	expect([kept.received[2].version, fresh.received[2].version]).toEqual([1, 2]);
});
