import { expect, it } from 'vitest';
import { deck } from '../fitting';
import { Playback } from '../playback';
import { runPool, type PoolCard } from '../pool-run';
import { poolReplay } from '../pool-replay';
import type { Socket } from '../types';

const port = (pad: number, jack?: number): Socket => ({ pad, jack, title: 'Port', help: '', options: ['0', '1'] });

// A separate workload with two Blender hosts and a shorter upload.
// The north host can take a spare southern tile in its second round.
const tiles: PoolCard = {
	id: 'mosaics', goal: 1, title: 'Mosaics', brief: '', lesson: '',
	pads: deck(['queue', 'North'], ['store', 'North archive'], ['worker', 'Blender N'],
		['queue', 'South'], ['store', 'South archive'], ['worker', 'Blender S']),
	sockets: [port(1), port(2, 0), port(2, 3), port(2, 1), port(4), port(5, 3), port(5, 0), port(5, 4)],
	pools: [
		{ queue: 0, store: 1, lanePin: 0, workers: [{ pad: 2, localPin: 1, helpPin: 2, outPin: 3 }] },
		{ queue: 3, store: 4, lanePin: 4, workers: [{ pad: 5, localPin: 5, helpPin: 6, outPin: 7 }] },
	],
	start: [0, 1, 0, 1, 0, 1, 0, 1],
	waves: [{ at: 0, name: 'Panorama', counts: [1, 3] }],
	serviceMs: 10, writeMs: 3, deadlineMs: 35, duration: 70,
	workerRent: 5, laneRent: 3, budget: 10, unitName: 'Tile',
};
const shared = tiles.start.with(2, 1);
const measure = (pins: readonly number[], changes: Partial<PoolCard> = {}) =>
	runPool({ ...tiles, ...changes }, pins, 444);

it('takes local work before lending and credits the original queue at the inclusive deadline', () => {
	const own = measure(tiles.start);
	expect(own.checks[0].value).toBe(3);
	expect(own.marks[own.checks[0].focus!].diagnosis).toMatchObject({ pad: 3 });
	expect(own.rooms?.map((r) => r.missing)).toEqual([0, 1]);

	const r = measure(shared, { duration: 35 });
	expect(r.checks.map((c) => c.value)).toEqual([4, 10]);
	expect(r.rooms?.[1].waves[0]).toEqual({ sent: 3, onTime: 3 });
	expect(r.fitted?.[5].activity?.map((m) => m.key)).toEqual([2, 3]);
	expect(r.fitted?.[2].activity?.[1]).toMatchObject({ from: 3, key: 4, departed: 14, at: 18, until: 28 });
	expect(r.fitted?.[1].activity?.at(-1)).toMatchObject({ op: 'write', key: 4, at: 35 });
	expect(measure(shared, { duration: 34 }).checks[0].value).toBe(2);
});

it('reveals each original batch at its own deadline and keeps missed sources independent', () => {
	const site = {
		width: 960, height: 680, anchors: [],
		sections: [{ name: 'North', pads: [0] }, { name: 'South', pads: [3] }],
	};
	const waves = [{ at: 11, name: 'Day', counts: [1, 3] }, { at: 71, name: 'Night', counts: [3, 1] }];
	const receipt = measure(tiles.start, { waves, duration: 140 });
	const replay = poolReplay(site, receipt);
	expect(replay.deadlines).toEqual([46, 106]);
	expect(replay.cuts.map(c => c.value)).toEqual([3, 3]);
	expect(replay.sections.map(s => s.missedAt)).toEqual([106, 46]);
	// An earlier close ends observation. A result cannot appear after the bell.
	const short = poolReplay(site, measure(tiles.start, { waves, duration: 105 }));
	expect(short.last).toBe(105);
	expect(short.cuts.map(c => c.value)).toEqual([3, 2]);
});

it('holds the slot through pickup, allows simultaneous output and replays both transfers on rewind', () => {
	const play = new Playback({
		key: tiles.id, card: tiles, rank: 'Lab', chapter: tiles.title, total: 1, measure: (pins) => measure(pins),
	}, shared);
	for (const at of [15, 40, 15]) {
		play.seek(at);
		expect(play.stations[3].line.depth).toBe(0);
		if (at === 15) {
			expect(play.flights.visible.filter((f) => f.start === 14).map((f) => f.mark.key).sort()).toEqual([1, 2, 3, 4]);
			expect(play.stations[1].bucket?.stored.every((m) => !m)).toBe(true);
		}
	}
	expect(play.flights.legs).toHaveLength(8);
});

it('charges even a single attached cable and drops an unsent result exactly once', () => {
	const disconnected = measure(tiles.start.with(3, 0));
	expect(disconnected.connected).toBe(6);
	expect(disconnected.checks.map((c) => c.value)).toEqual([2, 10]);
	expect(disconnected.marks[disconnected.checks[0].focus!]).toMatchObject({
		pad: 2, at: 14, op: 'drop', loss: { kind: 'unsent' }, diagnosis: { pad: 2 },
	});
	expect(disconnected.fitted?.[1].activity).toEqual([]);
	const idle = measure(tiles.start.with(1, 0));
	expect(idle.checks[1].value).toBe(10);
	expect(idle.rooms?.[0].missing).toBe(1);
	const gone = measure(tiles.start.with(1, 0).with(3, 0));
	expect(gone.connected).toBe(5);
	expect(gone.checks[1].value).toBe(5);
});

it('distinguishes simultaneous rendering from two simultaneous writes', () => {
	const workload: Partial<PoolCard> = {
		pads: [...tiles.pads, { kind: 'worker', name: 'Blender spare' }],
		sockets: [...tiles.sockets, port(6, 0), port(6, 3), port(6, 1)],
		pools: [{
			...tiles.pools[0],
			workers: [...tiles.pools[0].workers, { pad: 6, localPin: 8, helpPin: 9, outPin: 10 }],
		}, tiles.pools[1]],
		waves: [{ at: 0, name: 'Proof', counts: [2, 1] }],
		deadlineMs: 21, budget: 18,
	};
	const pins = [...tiles.start, 1, 0, 1];
	const serial = measure(pins, workload);
	expect(serial.checks.map((c) => c.value)).toEqual([2, 15]);
	expect(serial.marks[serial.checks[0].focus!].diagnosis).toEqual({
		pad: 1, summary: 'Tile #2 · North archive wait 3 ms · 3 ms late',
	});
	const parallel = measure(pins.with(0, 1), workload);
	expect(parallel.checks.map((c) => c.value)).toEqual([3, 18]);
	expect(parallel.fitted?.[1].activity?.filter((m) => m.op === 'write').map((m) => m.at)).toEqual([21, 21]);
	for (const i of [2, 5, 6]) expect(parallel.fitted?.[i]).toEqual(serial.fitted?.[i]);
});

it('keeps backlog between batches and never shows a commit after the horizon', () => {
	const waves = [{ at: 0, name: 'First', counts: [2, 0] }, { at: 14, name: 'Next', counts: [1, 0] }];
	const overlap = measure(tiles.start, { waves, deadlineMs: 21, duration: 47 });
	expect(overlap.checks.map((c) => c.value)).toEqual([1, 0, 10]);
	expect(overlap.fitted?.[2].activity?.map((m) => m.departed)).toEqual([0, 14, 28]);
	expect(overlap.fitted?.[1].activity?.filter((m) => m.op === 'write').map((m) => m.at)).toEqual([21, 35]);
	for (const m of [...overlap.marks, ...overlap.fitted!.flatMap((f) => f.activity!)]) {
		expect(m.at).toBeLessThanOrEqual(47);
		expect(m.until ?? m.at).toBeLessThanOrEqual(47);
	}
});

it('reproduces identical traffic with renamed controls and independent budget grading', () => {
	const r = measure(shared);
	expect(measure(shared)).toEqual(r);
	const cheaper = measure(shared, {
		id: 'other', title: 'Other', budget: 9,
		sockets: tiles.sockets.map((s) => ({ ...s, title: 'Plug', options: ['Cut', 'Fit'] })),
	});
	expect(cheaper.fitted).toEqual(r.fitted);
	expect(cheaper.checks[1]).toMatchObject({ value: 10, target: 9 });
});
