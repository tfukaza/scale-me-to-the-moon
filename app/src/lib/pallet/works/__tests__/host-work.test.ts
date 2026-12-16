import { describe, expect, it } from 'vitest';
import { extras } from '../catalog';
import { juniorLine } from '../junior-line';
import { Playback, passes } from '../playback';

function lab(id: string, goal = 2) {
	const base = juniorLine.cards.find(c => c.id === id && c.goal === goal)!;
	return juniorLine.extra!.get(base)!;
}
const extra = (key: string) => [...extras.values()].find(s => s.key === 'kits/' + key + '/extra')!;

for (const [id, machine, cost] of [
	['render-farm', 'blender', 500], ['upload-intake', 'celery', 160],
] as const) describe(id + ' shared CPU', () => {
	const rush = lab(id);
	const run = (pins: number[], card = rush) => juniorLine.run(card, pins, 7143);
	it('charges every installed slot even when no jobs arrive and accepts both safe layouts', () => {
		const quiet = lab(id, 1);
		const metrics = (pins: number[], card = rush) => run(pins, card).checks.map(c => c.value);
		expect(metrics([1, 0, 0, 0, 0], quiet)).toEqual([4, 4, 8]);
		expect(metrics([1, 0, 1, 1, 0], quiet)).toEqual([4, 4, 14]);
		expect(metrics([0, 0, 1, 1, 0], quiet)).toEqual([4, 4, 14]);
		expect(metrics([1, 0, 0, 0, 0])).toEqual([1, 2, 8]);
		expect(metrics([1, 2, 0, 0, 0])).toEqual([4, 4, 24]);
		expect(metrics([1, 0, 0, 0, 2])).toEqual([cost === 500 ? 0 : 4, 4, 24]);
		expect(metrics([0, 0, 2, 0, 0])).toEqual([4, 0, 20]);
		expect(metrics([0, 0, 1, 1, 0])).toEqual([4, 3, 14]);
		const fast = run([0, 0, 1, 1, 2]);
		expect(fast.marks.find(m => m.key === 3 && m.pad === 2 && m.op === 'work')?.text)
			.toContain('Picked up after ' + (cost / 2 + 4) + ' ms');
		expect(metrics([0, 0, 2, 1, 0])).toEqual([4, 4, 20]);
	});
	it('reserves equal work per piece, with a real accept and broker trip', () => {
		const local = run([1, 2, 0, 0, 0]);
		const remote = run([0, 0, 2, 1, 0]);
		for (const receipt of [local, remote]) expect(receipt.checks.every(passes)).toBe(true);
		expect(local.marks.filter(m => m.localWorkKind === machine)).toHaveLength(4);
		expect(local.marks.find(m => m.localWorkKind)).toMatchObject({ at: 10, until: 10 + cost, cpu: 0 });
		expect(remote.marks.find(m => m.pad === 1)).toMatchObject({ departed: 10, at: 14 });
		expect(remote.marks.find(m => m.pad === 2)).toMatchObject({ departed: 14, at: 18, until: 18 + cost });
		expect(remote.marks.some(m => m.localWorkKind)).toBe(false);
		const renamed = { ...rush, title: '', id: 'probe', pads: rush.pads.map(p => ({...p, name: 'x'})),
			sockets: rush.sockets.map(s => ({...s, title: '?', options: s.options.map(() => '?')})) };
		expect(run([1, 2, 0, 0, 0], renamed)).toEqual(local);
		expect(run([0, 0, 2, 1, 0], { ...renamed, goals: [] }).marks).toEqual(remote.marks);
	});
	it('refuses overflow at intake. One waiting place buys time but never runs work', () => {
		const shift = extra(id + '/2');
		const play = new Playback(shift, shift.card.start);
		const missed = play.receipt.marks.filter(m => m.bufferFull === 'intake');
		expect(missed.length).toBeGreaterThan(0);
		for (const drop of missed) {
			expect(play.receipt.marks.some(m => m.key === drop.key && m.op === 'work')).toBe(false);
		}
		play.seek(51);
		expect(play.stations[0].waiting).toHaveLength(1);
		expect(play.stations[0].local?.mark.key).toBe(1);
		expect(play.stations[0].localProgress).toBeGreaterThan(0);
		play.seek(missed[0].at);
		expect(play.flights.losses[0].impact.pad).toBe(0);
		play.seek(0);
		expect(play.stations[0].localProgress).toBe(-1);
		expect(play.flights.losses).toHaveLength(0);
		const queued = new Playback(shift, [0, 0, 2, 0, 0]);
		expect(queued.wires).toEqual([[0, 1]]);
		expect(queued.receipt.fitted?.[2].sources).toEqual([]);
		expect(queued.receipt.marks.filter(m => m.op === 'wait' && m.pad === 1)).toHaveLength(4);
	});
	it('a restart loses the running and waiting jobs, but a broker pickup survives', () => {
		if (rush.load.mode !== 'jobs') throw Error('jobs');
		const cut = { ...rush, load: { ...rush.load, incident: { start: 60, end: cost / 2 + 1 } } };
		const lost = run([1, 0, 0, 0, 0], cut).marks.filter(m => m.loss);
		expect(lost.map(m => [m.key, m.loss?.kind])).toEqual([[1, 'interrupted'], [2, 'interrupted'], [3, 'offline']]);
		const remote = run([0, 0, 2, 1, 0], cut);
		expect(remote.marks.find(m => m.key === 1 && m.op === 'reply')).toMatchObject({ at: 18 + cost });
		// The 50–70 ms foreground lookup belongs to the host in both designs.
		expect(remote.marks.filter(m => m.loss).map(m => m.key)).toEqual([2, 3]);
	});
});

it('renders the same preview locally or on a worker, including a complete but late film', () => {
	for (const [pins, done, late] of [
		[[1, 2, 0, 0, 0], 1260, false],
		[[0, 0, 1, 1, 0], 2030, true],
		[[0, 0, 2, 1, 0], 1272, false],
	] as const) {
		const play = new Playback(extra('render-farm/2'), pins);
		const { marks } = play.receipt;
		const last = marks.find((m) => m.key === 7 && m.request)!;
		expect(last).toMatchObject({ at: done, product: 'rendered', slip: { complete: true, late } });
		expect(last.request?.order.actual).toMatchObject([{ part: 0, key: 7 }]);
		expect(marks.filter((m) => m.product).map((m) => m.key)).toEqual([1, 3, 5, 7]);
		const pickup = marks.findLast((m) => m.key === 7 && m.op === 'work')!;
		play.seek(pickup.at, marks.indexOf(pickup));
		expect(play.pendingOrder).toBe(last);
		expect(pickup.product).toBeUndefined();
	}
	const disconnected = new Playback(extra('render-farm/2'), [0, 0, 2, 0, 0]);
	expect(disconnected.receipt.marks.some((m) => m.product)).toBe(false);
	const scans = new Playback(extra('upload-intake/2'), [0, 0, 2, 1, 0]);
	expect(scans.receipt.marks.some((m) => m.product)).toBe(false);
});

it('does not revive a previous print when the next local render loses power', () => {
	const quiet = lab('render-farm', 1);
	if (quiet.load.mode !== 'jobs') throw Error('jobs');
	const card = { ...quiet, load: { ...quiet.load, incident: { start: 800, end: 1000 } } };
	const play = new Playback({
		...extra('render-farm/1'),
		measure: (pins) => juniorLine.run(card, pins, 7143),
	}, [1, 0, 0, 0, 0]);
	const { marks } = play.receipt;
	const interrupted = marks.find((m) => m.key === 3 && m.loss)!;
	expect(interrupted).toMatchObject({ at: 800, op: 'drop' });
	const pickup = marks.find((m) => m.key === 3 && m.localWorkKind)!;
	play.seek(pickup.at, marks.indexOf(pickup));
	expect(play.pendingOrder).toBe(interrupted);
	for (const time of [510, 670, 800, 1000, 1169, 1170, 1171, 510, 1000]) {
		play.seek(time);
		expect(play.stations[0].last?.product).toBe(time === 510 ? 'rendered' : undefined);
	}
});

it('the SQLite fitting follows both hosts but their files stay separate', () => {
	const shift = extra('guestbook/1');
	const file = new Playback(shift, [1, 1]);
	expect(file.bays.filter(b => b?.installed).map(b => b?.slot)).toEqual([0, 0]);
	expect(file.receipt.marks.filter(m => m.localWorkKind === 'sqlite').map(m => m.pad)).toEqual([1, 3]);
	expect(file.receipt.checks[0].value).toEqual(1);
	expect(new Playback(shift, [0, 0]).receipt.checks[0].value).toBe(2);
	expect(new Playback(shift, [0, 1]).receipt.checks[0].value).toBe(0);
	expect(new Playback(extra('catalog/1'), [1, 0]).receipt.checks[0].value).toBe(3);
});

it('tracks each floor independently and never completes a later lane on a rewind', () => {
	const play = new Playback(extra('render-farm/2'), [1, 2, 0, 0, 0]);
	const s = play.stations[0];
	play.seek(300);
	expect(s.localCpus.map(m => m?.mark.key)).toEqual([1, 4, 3]);
	expect(s.localCpus[1]?.mark.localWorkKind).toBeUndefined();
	play.seek(510);
	expect(s.localCpus[0]).toBeUndefined();
	expect(s.localCpus.some(m => m?.mark.key === 3)).toBe(true);
	play.seek(30);
	expect(s.localCpus.slice(1)).toEqual([undefined, undefined]);
	expect(s.laneProgress[0]).toBeGreaterThan(0);
	expect(s.laneProgress.slice(1)).toEqual([-1, -1]);
});

it('replicas only see admitted calls and stale copies still fail a receipt check', () => {
	const shift = extra('morning-edition/2');
	const score = (pins: number[]) => shift.measure([...pins, 0]).checks.map(c => c.value);
	expect(score([1, 1, 0, 0, 0])).toEqual([2, 6, 1, 5]);
	expect(shift.measure([1, 1, 0, 0, 0, 1]).checks.map(c => c.value)).toEqual([2, 6, 1, 7]);
	expect(score([1, 1, 1, 1, 0])).toEqual([0, 6, 0, 7]);
	expect(score([1, 0, 0, 1, 0])).toEqual([0, 2, 0, 7]);
	expect(score([1, 1, 0, 1, 1])).toEqual([0, 8, 1, 9]);
	for (const layout of [[1, 1, 0, 1, 0], [1, 1, 0, 0, 1]]) {
		expect(score(layout)).toEqual([0, 8, 1, 7]);
		expect(shift.measure([...layout, 0]).marks.filter(m => m.roundTripMs !== undefined)
			.every(m => m.roundTripMs === m.at - m.request!.at && m.roundTripMs <= 64)).toBe(true);
	}
});
