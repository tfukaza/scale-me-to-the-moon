import { expect, it } from 'vitest';
import { PacketLine, stockRoute } from '../../../game/resources/packet-line';
import { kitShifts, shifts } from '../catalog';
import { Playback, comparison } from '../playback';
import { path } from '../path';
import { pathWins } from './path-wins';
import type { Check } from '../types';
const passes = (c: Check) => (c.max ? c.value <= c.target : c.value >= c.target);
path.cards.forEach((c, i) =>
	it(c.title, () => {
		const base = path.run(c, c.start, 7143),
			solved = path.run(c, pathWins[i], 7143);
		expect.soft(base.checks.every(passes), JSON.stringify(base.checks)).toBe(false);
		expect.soft(solved.checks.every(passes), JSON.stringify(solved.checks)).toBe(true);
		expect(
			path.run(
				{
					...c,
					id: 'example',
					goal: 99,
					title: 'test',
					brief: 'alternate',
					lesson: 'alternate',
					pads: c.pads.map((p) => ({ ...p, name: 'alternate' })),
					sockets: c.sockets.map((s) => ({ ...s, title: 'test', options: s.options.map(() => '?') })),
				},
				pathWins[i],
				7143,
			),
		).toEqual(solved);
		const stricter = path.run(
			{ ...c, check: c.check.map((k) => ({ ...k, target: k.max ? -1 : 99999 })) },
			pathWins[i],
			7143,
		);
		expect(stricter.marks).toEqual(solved.marks);
		expect(stricter.checks.map((k) => k.value)).toEqual(solved.checks.map((k) => k.value));
		expect(stricter.checks.every(passes)).toBe(false);
		expect(path.run(c, pathWins[i], 4919).checks.every(passes)).toBe(true);
	}),
);

const get = (key: string) => shifts.find((s) => s.key === key)!;
it('keeps the missing host incident in its own wave with the original arrival spacing', () => {
	const shift = kitShifts.find((s) => s.key === 'kits/app-outages/1')!;
	const trial = shift.measure([0, 2, 0, 0]);
	expect(trial.checks.map((c) => c.value)).toEqual([0, 7]);
	const offline = trial.marks.find((m) => m.op === 'off' && m.pad === 3)!;
	expect(offline.at).toBe(288);
	const misses = trial.marks.filter((m) => m.loss);
	expect(misses.map((m) => m.loss?.at)).toEqual([288, 328, 368, 408, 448]);
	for (const m of misses) {
		expect(m.loss?.at).toBe(m.request?.at);
		expect(m.loss).toEqual({ kind: 'offline', at: m.at, from: 0, to: 3 });
	}
	expect(shift.measure([1, 1, 0, 0]).marks.some((m) => m.loss)).toBe(false);
});

it('shifts the departure, actual cut and expected arrival together when repeating a replica outage', () => {
	const base = path.cards.find((c) => c.id === 'breaking-news')!;
	const trial = path.run({
		...base,
		fixed: { ...base.fixed, apps: 2 },
		pads: [...base.pads, { name: 'Spare', kind: 'app' }],
		load: {
			requests: [{ at: 0, key: 7, put: 2 }], secondary: 3, double: 4, down: 0,
			lag: 20, partition: [66, 68],
		},
	}, [1, 0, 0, 0], 7143);
	const losses = trial.marks.filter((m) => m.loss);
	expect(losses.map((m) => m.at)).toEqual([69, 188]);
	expect(losses.map((m) => m.loss)).toEqual([
		{ kind: 'link', at: 66, from: 2, to: 3, departed: 65, due: 69 },
		{ kind: 'link', at: 185, from: 2, to: 3, departed: 184, due: 188 },
	]);
});

it('pays for every cold lookup and fill when twenty customers request twenty distinct items', () => {
	const catalog = get('midnight-drop/1');
	for (const pool of [2, 3]) {
		const direct = catalog.measure([2, pool, 0, 0]);
		expect(direct.checks.every(passes)).toBe(true);
		expect(direct.marks.some((m) => m.cacheWork)).toBe(false);
		for (const purge of [0, 1]) {
			const cold = catalog.measure([2, pool, 1, purge]);
			const cache = cold.marks.filter((m) => m.cacheWork);
			expect(cache.filter((m) => m.op === 'read')).toHaveLength(20);
			expect(cache.filter((m) => m.op === 'copy')).toHaveLength(20);
			expect(cold.checks[0].value).toBe(16);
			expect(cold.checks[1].value).toBe(direct.checks[1].value);
		}
	}
});

it('shows the new edition at commit and leaves it in place during a read', () => {
	const p = new Playback(get('first-server/1'), [1, 1, 1]);
	for (const [time, v] of [
		[20, 1],
		[45, 2],
		[95, 2],
		[44, 1],
	]) {
		p.seek(time);
		expect(p.stations[2].shelf[0].version).toBe(v);
	}
});
it('shows the actual purge and LRU eviction on the shelf during replay', () => {
	const edge = new Playback(get('edge-cdn/2'), [1, 1, 0]);
	edge.seek(120);
	expect(edge.stations[3].shelf).toEqual([{ key: 0, version: 1, expires: 10055 }]);
	edge.seek(205);
	expect(edge.stations[3].shelf).toEqual([]);
	const lru = new Playback(get('blog/2'), [1, 1, 0, 1]);
	lru.seek(295);
	expect(lru.stations[3].shelf.map((r) => r.key)).toEqual([0, 2]);
});
it('a confirmation in flight still counts as lost after the writer fails', () => {
	const r = new PacketLine(
		{ requests: [{ at: 0, key: 0, put: 2 }], secondary: 3, loss: 52 },
		{ ...stockRoute, copy: true, promote: true, fence: true },
		7143,
	).finish();
	expect(r.received[0].at).toBe(53);
	expect(r.stats.lost).toBe(1);
});
it('accepts a fast replica that has already caught up', () => {
	const c = path.cards.find((c) => c.id === 'morning-edition')!;
	expect(path.run({ ...c, load: { ...c.load, lag: 10 } }, [1, 1, 0], 7143).checks.every(passes)).toBe(true);
});
it('keeps each earlier guarantee during promotion', () => {
	const s = get('breaking-news/3');
	for (let i = 0; i < 4; i++) {
		const pins = [1, 1, 1, 1];
		pins[i] = 0;
		expect(s.measure(pins).checks.every(passes)).toBe(false);
	}
});
it('two independent sizing choices cover publishing beside the hot key', () => {
	const s = get('viral-link/2');
	for (const pins of [
		[1, 0, 1, 1],
		[0, 1, 1, 1],
	])
		expect(s.measure(pins).checks.every(passes)).toBe(true);
	for (const pins of [
		[0, 0, 1, 1],
		[1, 1, 1, 1],
		[1, 0, 1, 0],
	])
		expect(s.measure(pins).checks.every(passes)).toBe(false);
});
it('points to the same pallet when a pool moves waiting upstream', () => {
	const s = get('catalog/2');
	const a = s.measure([2, 0]),
		b = s.measure([2, 2]);
	const view = comparison(b, a);
	expect(view.before?.value).toBe(20);
	expect(view.check.value).toBe(4);
	expect(view.delta).toContain('Pool 0 → 108 ms · Disk 108 → 0 ms');
	expect(b.marks[view.wait].pad).toBe(1);
});
