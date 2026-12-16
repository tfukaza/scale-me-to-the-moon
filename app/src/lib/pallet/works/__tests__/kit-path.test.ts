import { expect, it } from 'vitest';
import { kitPath } from '../kit-path';
import { pathWins } from './kit-path-fixture';
import { comparison, passes, Playback } from '../playback';
import { extras, kitShifts, urlFor } from '../catalog';
function measure(key: string, pins: number[]) {
	const card = kitPath.cards.find((c) => c.id + '/' + c.goal === key)!;
	return kitPath.run(card, pins, 7143);
}
const transfers: Record<string, number[]> = {
	'catalog/1': [0, 0], 'guestbook/1': [0, 0], 'blog/2': [1, 1, 0, 0],
	'morning-edition/2': [1, 1, 0, 1, 0, 0],
};
for (const card of [...kitPath.cards, ...(kitPath.extra?.values() ?? [])]) {
	const key = card.id + '/' + card.goal;
	it(card.title + ' verifies the kit that was returned', () => {
		const win = (kitPath.cards.includes(card) ? pathWins : transfers)[key];
		const r = kitPath.run(card, win, 7143);
		expect(r.checks.every(passes), JSON.stringify(r.checks)).toBe(true);
		expect(r.marks.filter((m) => m.order)).toHaveLength(card.load.requests.length);
		expect(kitPath.run(card, card.start, 7143).checks.every(passes)).toBe(false);
		expect(
			kitPath.run(
				{
					...card,
					id: 'test',
					title: 'new kit',
					sockets: card.sockets.map((s) => ({ ...s, title: 'test', options: s.options.map(() => '-') })),
					pads: card.pads.map((p) => ({ ...p, name: 'test' })),
				},
				win,
				7143,
			),
		).toEqual(r);
		expect(
			kitPath.run({ ...card, check: card.check.map((c) => ({ ...c, target: 99999 })) }, win, 7143).marks,
		).toEqual(r.marks);
	});
}
it('prices the lanes in both loads and admits any pool that serves the rush within the lease', () => {
	const launch = (lanes: number) => measure('catalog/1', [lanes, 0]);
	expect([0, 1, 2].map((n) => launch(n).checks.map((c) => c.value))).toEqual([
		[3, 11],
		[12, 14],
		[12, 20],
	]);
	expect(launch(2).checks.map(passes)).toEqual([true, false]);
	const rush = (pool: number) => measure('catalog/2', [1, pool]);
	const direct = rush(0);
	expect(direct.checks.map((c) => c.value)).toEqual([18, 14]);
	expect(direct.marks.at(-1)?.text).toContain('389 ms · late · 20 busy at admission · 48 ms query');
	expect(rush(1).checks[0].value).toBe(10);
	for (const n of [2, 3]) {
		const r = rush(n);
		expect(r.checks.every(passes)).toBe(true);
		expect(r.marks.at(-1)?.at).toBe(341);
		expect(comparison(r, direct).delta).toContain('Query 48 → 32 ms');
	}
	expect(measure('catalog/2', [2, 0]).checks.map(passes)).toEqual([true, false]);
	expect(comparison(rush(2), direct).delta).toContain('Pool 0 → 236 ms · Disk 300 → 32 ms');
});
it('moves only the pickup to host B and keeps the previous local save visible', () => {
	const base = kitShifts.find((s) => s.key === 'kits/guestbook/1')!;
	const next = extras.get(base)!;
	expect(urlFor(next)).toBe('?chapter=guestbook&goal=1&extra=1&mode=kits');
	expect(next.card.sockets).toBe(base.card.sockets);
	const original = pathWins['guestbook/1'];
	expect(new Playback(base, original).passed).toBe(true);
	for (const seed of [7143, 4919]) {
		for (const [pins, count] of [
			[[1, 1], 1],
			[[1, 0], 1],
			[[0, 1], 0],
			[[0, 0], 2],
		] as const) {
			const r = next.measure(pins, seed);
			expect(r.checks[0].value).toBe(count);
			expect(r.checks.every(passes)).toBe(count === 2);
		}
	}
	const local = new Playback(next, original);
	expect(local.pinsByPad[3]).toEqual([0]);
	expect(local.pinsByPad[3]).toEqual(local.pinsByPad[1]);
	const failed = local.receipt.marks[local.resultBox];
	expect(failed.text).toContain('Saved at SQLite A v2 → SQLite B clone v1');
	expect(failed.input?.order.actual.map((p) => p.part)).toEqual([0, 2]);
	expect(failed.order?.actual.map((p) => p.part)).toEqual([0, 1]);
	expect(local.wires).toEqual([
		[0, 1],
		[0, 3],
	]);
	const shared = new Playback(next, [0, 0]);
	expect(shared.wires).toEqual(
		expect.arrayContaining([
			[1, 2],
			[2, 3],
		]),
	);
	expect(shared.receipt.marks.at(-1)?.order?.actual.map((p) => p.part)).toEqual([0, 2]);
});
it('a save receipt proves a write, and readback tests the physical cargo independently of the revision', () => {
	const card = kitPath.cards[0];
	const requests = card.load.requests.map((d) =>
		d.put ? { ...d, parcel: { ...d.parcel!, load: card.load.initial![0].contents } } : d,
	);
	const wrong = kitPath.run({ ...card, load: { ...card.load, requests } }, pathWins['first-server/1'], 7143);
	expect(wrong.checks[0].value).toBe(0);
	const returned = wrong.marks.filter((m) => m.order);
	expect(returned.every((m) => m.version === 2 && !m.slip!.complete)).toBe(true);
	expect(returned[2].order!.actual.map((p) => p.part)).toEqual([0, 1]);
	expect(returned[2].order!.wanted.map((p) => p.part)).toEqual([0, 2]);
});
it('neither an echo nor an unacknowledged commit completes a round trip', () => {
	const echo = measure('first-server/1', [1, 1, 0, 1, 1]);
	expect(echo.marks.filter((m) => m.order).map((m) => m.order!.actual.length)).toEqual([0, 2, 2]);
	expect(echo.checks[0].value).toBe(0);
	const blocked = measure('first-server/1', [1, 1, 1, 1, 0]);
	expect(blocked.marks.some((m) => m.text.includes('Committed'))).toBe(true);
	expect(blocked.checks[0].value).toBe(0);
});
it('the same capacity can produce missing, late or correct packages', () => {
	for (const pins of [
		[1, 10, 5],
		[1, 15, 15],
	])
		expect(measure('sharding/1', pins).checks[0].value).toBeLessThan(12);
	for (const mask of [5, 10]) expect(measure('sharding/1', [1, mask, mask]).checks[0].value).toBe(12);
});
it('only a complete Filter to Router path can split ownership, independently on writes and reads', () => {
	const card = kitPath.cards.find((c) => c.id === 'sharding')!;
	const run = (...pins: number[]) => kitPath.run(card, pins, 7143);
	expect(card.start).toEqual([0, 0, 0, 1, 0, 0]);
	expect(card.pads.slice(2).map((pad) => pad.name)).toEqual(['PostgreSQL A', 'PostgreSQL B']);
	expect(card.sockets[0]).toMatchObject({ pad: 3, jack: 1 });
	expect(card.sockets[3].module).toMatchObject({
		input: 'stamp-cpu',
		tools: ['empty', 'filter', 'router'],
		outputs: [2, 3],
	});
	expect(card.sockets[4].module).toMatchObject({
		input: 'stamp-cpu',
		tools: ['empty', 'router', 'filter'],
		outputs: [2, 3],
	});
	expect(card.sockets[5].patch).toEqual({ from: 3, to: 4, reversible: true });
	const starter = run(...card.start);
	const delivered = (r: typeof starter) => r.marks.filter((m) => m.slip).map((m) => m.at);
	const dispatch = (r: typeof starter) => r.marks.find((m) => m.routeTo !== undefined)!;
	expect(dispatch(starter).localWork).toEqual([{ start: 4, end: 6.5 }]);
	expect(delivered(starter)[0]).toBe(50.5);
	const destinations = (r: typeof starter) =>
		r.marks.flatMap((m) => (m.routeTo === undefined ? [] : [m.routeTo]));
	const a = Array(12).fill(2);
	for (const [pin, reason] of [
		[0, 'B disconnected'],
		[3, 'No Filter'],
		[4, 'No Router'],
		[5, 'Filter isolated'],
	] as const) {
		const pins = [1, 10, 10, 1, 1, 1];
		pins[pin] = 0;
		const r = run(...pins);
		expect(r.checks[0].value).toBe(2);
		expect(destinations(r)).toEqual(a);
		// Removing the disk leaves the full local chain mounted. Disconnecting
		// a module or falling back to the default owner takes only one step.
		const routed = pin === 0;
		expect(dispatch(r).localWork).toHaveLength(routed ? 2 : 1);
		expect(delivered(r)).toEqual(delivered(starter).map((t) => t + (routed ? 2.5 : 0)));
		expect(r.marks.find((m) => m.slip?.late)?.text).toContain(reason);
	}
	const split = run(1, 10, 10, 1, 1, 1);
	expect(dispatch(split).localWork).toEqual([{ start: 4, end: 6.5 }, { start: 6.5, end: 9 }]);
	expect(delivered(split)[0]).toBe(53);
	expect(split).toEqual(run(1, 10, 10));
	expect(split.checks[0].value).toBe(12);
	expect(destinations(split)).toEqual([2, 3, 2, 3, 2, 3, 2, 3, 2, 3, 2, 3]);
	const wrong = run(1, 10, 5, 1, 1, 1);
	expect(delivered(wrong)).toEqual(delivered(split));
	expect(destinations(wrong)).toEqual([2, 3, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2]);
	expect(wrong.checks[0].value).toBe(8);
	expect(wrong.marks.find((m) => m.slip && !m.slip.complete)?.text).toMatch(/Owner A.*Owner B/);
});

it('prices the two actual operations and pipelines a second stamp behind a slower Router', () => {
	const card = kitPath.cards.find((c) => c.id === 'sharding')!;
	const requests = card.load.requests.slice(0, 2).map((d) => ({ ...d, at: 0 }));
	const model = {
		...card,
		load: { ...card.load, requests },
		moduleMs: { forward: 1, filter: 2, router: 7 },
	};
	const run = (pins: number[]) => kitPath.run(model, pins, 7143).marks.filter((m) => m.localWork);
	const chain = run([1, 10, 10, 1, 1, 1]);
	expect(chain.map((m) => m.localWork)).toEqual([
		[{ start: 4, end: 6 }, { start: 6, end: 13 }],
		[{ start: 6, end: 8 }, { start: 13, end: 20 }],
	]);
	expect(run([1, 10, 10, 2, 2, 2])).toEqual(chain);
	expect(run([1, 10, 10, 1, 0, 0])[0].until).toBe(6);
	expect(run([1, 10, 10, 0, 0, 0])[0].until).toBe(5);
});

it('serves the same owners at the same time with either Filter position and a matching lead', () => {
	const card = kitPath.cards.find((c) => c.id === 'sharding')!;
	const renamed = {
		...card,
		id: 'office-directory',
		sockets: card.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
		pads: card.pads.map((p) => ({ ...p, name: '?' })),
	};
	for (const mask of [3, 5, 6, 9, 10, 12]) {
		const forward = kitPath.run(card, [1, mask, mask, 1, 1, 1], 7143);
		const reverse = kitPath.run(renamed, [1, mask, mask, 2, 2, 2], 7143);
		expect(reverse).toEqual(forward);
		expect(reverse.checks[0].value).toBe(12);
	}
	expect(kitPath.run(card, [1, 10, 5, 2, 2, 2], 4919).checks[0].value).toBe(8);
});

it('swapping modules without moving the lead leaves the original owner handling every call', () => {
	for (const [left, right, lead, reason] of [
		[1, 1, 2, 'Router first'],
		[2, 2, 1, 'Router first'],
		[2, 2, 0, 'Filter isolated'],
		[1, 2, 1, 'Two Filters'],
		[2, 1, 2, 'Two Routers'],
		[0, 2, 2, 'No Router'],
		[2, 0, 2, 'No Filter'],
		[0, 0, 1, 'No modules'],
	] as const) {
		const r = measure('sharding/1', [1, 10, 10, left, right, lead]);
		expect(r.checks[0].value).toBe(2);
		expect(r.marks.find((m) => m.slip?.late)?.text).toContain(reason);
		expect(r.marks.filter((m) => m.routeTo !== undefined).map((m) => m.routeTo)).toEqual(Array(12).fill(2));
		expect(r.marks.every((m) => m.routeVia !== 'filter-router')).toBe(true);
	}
});
it('distinguishes a bypassed cache, an origin miss and a replaced edition', () => {
	const bypass = measure('edge-cdn/1', [0, 0, 0]);
	const direct = bypass.marks[bypass.checks[1].focus!];
	expect(direct).toMatchObject({
		at: 123,
		slip: { complete: true, late: false },
		diagnosis: { pad: 3, summary: '/1 · Cache bypassed' },
	});
	const cached = measure('edge-cdn/1', [1, 0, 0]);
	expect(cached.marks.filter((m) => m.slip).every((m) => !m.diagnosis)).toBe(true);
	const shared = measure('edge-cdn/3', [1, 1, 0]);
	expect(shared.marks.find((m) => m.slip && !m.slip.complete)).toMatchObject({
		at: 148,
		diagnosis: { pad: 2, summary: '/1 · PostgreSQL v2 · need v1' },
	});
	const card = kitPath.cards.find((c) => c.id === 'edge-cdn' && c.goal === 1)!;
	const relaxed = kitPath.run({ ...card, check: [{ metric: 'fetches', max: true, target: 6 }] }, card.start, 7143);
	expect(relaxed.marks).toEqual(bypass.marks);
	expect(relaxed.checks[0].focus).toBe(bypass.checks[1].focus);
});

it('the reader sees the actual CDN clone, including an obsolete part', () => {
	const stale = measure('edge-cdn/2', [1, 0, 0])
		.marks.filter((m) => m.order)
		.at(-1)!;
	expect(stale.order!.actual.map((p) => [p.part, p.via])).toEqual([
		[0, 'cache'],
		[1, 'cache'],
	]);
	expect(stale.order!.wanted.map((p) => p.part)).toEqual([0, 2]);
});

it('shows which address a purge touched and which one the original ticket still opens', () => {
	const fixed = measure('edge-cdn/2', [1, 1, 0]);
	const split = measure('edge-cdn/2', [1, 1, 1]);
	const kept = measure('edge-cdn/2', [1, 0, 0]);
	expect(fixed.review?.note).toContain('Purge /1 · removed v1');
	expect(split.review?.note).toContain('Purge /1/v2 · no copy here');
	expect(split.marks.find((m) => m.purge)?.shelf).toEqual([{ key: 0, version: 1, expires: 10055 }]);
	expect(kept.review?.box.request).toEqual(fixed.review?.box.request);
	expect(split.review?.box.request).toMatchObject({
		operation: 'Read',
		at: 225,
		address: '/1/v1 · fixed',
		order: { actual: [] },
	});
	expect(split.review?.box.input?.text).toContain('/1/v2');
	expect(split.review?.box.diagnosis).toEqual({ pad: 3, summary: 'Kit 1 · /1/v1 · Cached v1 · need v2' });
	expect(fixed.review?.box.diagnosis).toBeUndefined();
	expect(split.review?.box.at).toBe(247);
	expect(fixed.review?.box.at).toBe(288);
	expect(kept.review?.box.at).toBe(247);
	expect([kept, split, fixed].map((r) => r.checks[0].value)).toEqual([3, 3, 5]);
});

it('keeps the museum tickets constant if grading changes and charges for a third unnecessary origin read', () => {
	const c = kitPath.cards.find((c) => c.id === 'edge-cdn' && c.goal === 3)!;
	const run = (expect: number) => {
		const requests = c.load.requests.map((d, i) => (i === 1 ? { ...d, expect } : d));
		return kitPath.run({ ...c, load: { ...c.load, requests } }, [1, 0, 1], 7143);
	};
	const right = run(1);
	const wrong = run(2);
	const physical = (r: typeof right) =>
		r.marks.filter((m) => m.request).map((m) => [m.at, m.request, m.order?.actual]);
	expect(physical(wrong)).toEqual(physical(right));
	expect(right.checks.map((c) => c.value)).toEqual([4, 3, 2]);
	expect(wrong.checks.map((c) => c.value)).toEqual([3, 2, 2]);
	expect(measure('edge-cdn/3', [0, 0, 1]).checks.map((c) => c.value)).toEqual([4, 3, 3]);
	expect(measure('edge-cdn/3', [1, 1, 1]).checks.every(passes)).toBe(true);
});

it('keeps a family stamp on an empty read even when its owner changes', () => {
	const boxes = (read: number) => measure('sharding/1', [1, 3, read]).marks.filter((m) => m.order);
	const matched = boxes(3);
	const wrong = boxes(5);
	expect(matched.map((m) => m.request)).toEqual(wrong.map((m) => m.request));
	expect(matched[1].request).toMatchObject({ operation: 'Update', address: '2 · Fins stamp' });
	expect(matched[1].request?.order.actual.map((p) => p.part)).toEqual([1, 4]);
	expect(matched[9].request).toMatchObject({
		operation: 'Read',
		address: '2 · Fins stamp',
		order: { actual: [] },
	});
	expect(matched[9].order?.actual.length).toBe(2);
	expect(wrong[9].order?.actual.length).toBe(0);
});
it('isolates stale readback from latency on the same visitor schedule', () => {
	const first = kitShifts.find((s) => s.key === 'kits/morning-edition/1')!;
	const check = kitShifts.find((s) => s.key === 'kits/morning-edition/2')!;
	const route = pathWins['morning-edition/1'];
	expect(first.card.start[2]).toBe(route[2]);
	expect(new Playback(first, route).passed).toBe(true);
	for (const pins of [first.card.start, [1, 0, 1]]) {
		const queued = new Playback(first, pins);
		expect(queued.passed).toBe(false);
		expect(queued.receipt.marks[queued.problem]).toMatchObject({
			at: 85,
			diagnosis: { pad: 2, summary: 'Kit 1 · Disk wait 27 ms · 16 ms late' },
			slip: { complete: true, lateByMs: 16 },
		});
	}
	const stale = new Playback(check, route);
	const current = new Playback(check, pathWins['morning-edition/2']);
	expect(stale.receipt.checks.map((c) => c.value)).toEqual([7, 0]);
	expect(current.receipt.checks.map((c) => c.value)).toEqual([8, 1]);
	const guarded = current.receipt.marks[current.resultBox];
	const wrong = stale.receipt.marks[stale.resultBox];
	expect(guarded.at).toBe(154);
	expect(guarded.at).toBe(wrong.at);
	expect(guarded.input?.order.actual).toEqual(wrong.input?.order.actual);
	expect(guarded.order?.actual.map((p) => p.part)).toEqual([0, 2]);
	expect(wrong.order?.actual.map((p) => p.part)).toEqual([0, 1]);
	expect(current.inspect).toBe(current.resultBox);
	for (const p of [stale, current]) {
		const boxes = p.boxes.map((i) => p.receipt.marks[i]);
		expect(boxes).toHaveLength(8);
		expect(boxes.every((m) => !m.slip?.late)).toBe(true);
		expect(boxes[5].text).toContain('Replica clone v1');
		expect(boxes[7].text).toContain('Replica clone v2');
		expect(p.receipt.marks.find((m) => m.op === 'copy')?.at).toBe(229);
	}
});

it('reverses the eviction tradeoff by changing only the final visitor', () => {
	const base = kitShifts.find((s) => s.key === 'kits/blog/2')!;
	const other = extras.get(base)!;
	expect(urlFor(other)).toBe('?chapter=blog&goal=2&extra=1&mode=kits');
	expect(other.card.sockets).toBe(base.card.sockets);
	for (const seed of [7143, 4919])
		for (const policy of [0, 1]) {
			const settings = [1, 1, 0, policy];
			const original = base.measure(settings, seed);
			const swapped = other.measure(settings, seed);
			expect(original.marks.filter((m) => m.at < 300)).toEqual(swapped.marks.filter((m) => m.at < 300));
			expect(original.checks.map((c) => c.value)).toEqual([5, policy ? 2 : 1]);
			expect(swapped.checks.map((c) => c.value)).toEqual([5, policy ? 1 : 2]);
			for (const run of [original, swapped]) {
				const visit = run.review!.box;
				expect(visit).toBe(run.marks[run.checks[1].focus!]);
				expect(visit.request?.at).toBe(300);
				expect(visit.input?.text).toContain(policy ? '/1 → /3' : '/2 → /3');
				expect(visit.input?.order.actual.map((p) => p.key)).toEqual(policy ? [1, 1, 3, 3] : [2, 2, 3, 3]);
				if (run.checks.every(passes)) expect(visit.at).toBe(329);
				else expect(visit.text).toContain('evicted at 287 ms');
			}
			const ttl = base.measure([1, 1, 1, policy], seed);
			expect(ttl.review?.box.input?.order.actual.map((p) => p.key)).toEqual([3, 3]);
			expect(ttl.review?.box.text).toContain('expired at 182 ms');
		}
});

it('looks up the complete versioned address even when both cartons use the same part', () => {
	const r = measure('edge-cdn/3', [1, 1, 1]);
	const miss = r.marks.find((m) => m.at === 183 && m.pad === 3 && m.op === 'read')!;
	expect(miss.cacheSlot).toBe(-1);
	expect(miss.shelf?.[0].version).toBe(1);
	const hit = r.marks.find((m) => m.at === 263 && m.pad === 3 && m.op === 'read')!;
	expect(hit.shelf?.[hit.cacheSlot!].version).toBe(1);
	expect(hit.shelf?.some((row) => row.version === 2)).toBe(true);
});

it('explains a paid idle lease and a fast but overbuilt disk without blaming the last tray', () => {
	const test = (id: string, pins: number[]) =>
		new Playback(
			kitShifts.find((s) => s.key === 'kits/' + id)!,
			pins,
		);
	const rented = test('guestbook/1', [1, 0]);
	expect(rented.problem).toBe(-1);
	expect(rented.receipt.checks.map(passes)).toEqual([true, false]);
	expect(rented.receipt.checks[1].bill).toMatchObject({ pad: 2, text: expect.stringContaining('SQLite') });
	const tooMany = test('catalog/1', [2, 0]);
	expect(tooMany.receipt.checks.map(passes)).toEqual([true, false]);
	expect(tooMany.receipt.checks[1].bill?.text).toBe('App 8 · Disk 12 cr');
	expect(tooMany.problem).toBe(-1);
});
