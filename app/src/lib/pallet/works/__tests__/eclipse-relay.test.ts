import { expect, it } from 'vitest';
import { messageHopMs } from '../../../game/traffic';
import { dismantle, foundations, sitePlan } from '../construction';
import { eclipseRelay as card, relayLab } from '../eclipse-relay';
import { geometry } from '../floor';
import { Playback, passes } from '../playback';
import { runPool } from '../pool-run';
import { buildingTiles } from '../workshop-deck';
import type { Mark, Receipt } from '../types';

const [shift] = relayLab;
const staffing = [6, 6, 7, 5, 6, 6, 7, 5];
function design(counts = staffing, help: readonly number[] = [2, 2, 2, 2, 4, 0, 0, 0]) {
	const pins = card.start.map(() => 0);
	for (const [i, pool] of card.pools.entries()) {
		pins[pool.lanePin] = Number(counts[i] > 5);
		for (const [n, worker] of pool.workers.slice(0, counts[i]).entries()) {
			pins[worker.localPin] = pins[worker.outPin] = 1;
			pins[worker.helpPin] = Number(n < (help[i] ?? 0));
		}
	}
	return pins;
}
const numbers = (r: Receipt) => r.checks.map(c => c.value);
const jobsAt = (r: Receipt, pad: number, op: Mark['op']) =>
	r.fitted![pad].activity!.filter(m => m.pad === pad && m.op === op);

// Each slot is reserved during pickup. Its last output must also traverse a
// second fiber and finish at least one uncontended write. No grading code
// consults this bound, a pad count or the fixture's wiring.
it('requires at least 48 working encoders to serve a cut and can meet that bound', () => {
	const turns = Math.floor((card.deadlineMs - messageHopMs - card.writeMs) / (card.serviceMs + messageHopMs));
	expect(turns).toBe(2);
	for (const { counts } of card.waves) {
		expect(Math.ceil(counts.reduce((a, b) => a + b) / turns)).toBe(48);
	}
	const pins = design();
	const win = shift.measure(pins);
	expect(win.connected).toBe(64);
	expect(numbers(win)).toEqual([96, 96, 324]);
	const results = card.pools.flatMap(p => jobsAt(win, p.store, 'write'));
	expect(results).toHaveLength(192);
	expect(results.every(m => m.product === 'encoded')).toBe(true);
	const writes = card.pools.flatMap(p => jobsAt(win, p.store, 'wait'));
	expect(writes.filter(m => m.waitingFor === 'write' && m.product === 'encoded')).toHaveLength(192);
	expect(new Set(results.map(r => r.deliveryId)).size).toBe(192);
	for (const group of card.pools) {
		for (const w of group.workers) {
			if (!pins[w.localPin]) continue;
			const input = jobsAt(win, w.pad, 'work');
			expect(input.every(m => !m.product)).toBe(true);
			expect(input.map(m => m.at)).toEqual([4, 108, 604, 708]);
			const short = shift.measure(dismantle(card, pins, w.pad));
			expect(short.connected).toBe(63);
			expect(short.checks[0].value).toBeLessThanOrEqual(94);
			expect(short.checks[1].value).toBeLessThanOrEqual(94);
		}
	}
	expect(numbers(shift.measure(design([6, 6, 7, 5, 6, 6, 7, 4])))).toEqual([94, 94, 318]);
});

it('distinguishes overload, stranded capacity, queued writes and excess rent', () => {
	const starter = shift.measure(card.start);
	expect(starter.connected).toBe(60);
	expect(numbers(starter)).toEqual([84, 81, 273]);
	const local = shift.measure(design(staffing, []));
	expect(local.connected).toBe(64);
	expect(local.checks.slice(0, 2).every(c => !passes(c))).toBe(true);
	const slow = shift.measure(design().with(card.pools[0].lanePin, 0));
	expect(numbers(slow)).toEqual([95, 95, 320]);
	expect(slow.marks[slow.checks[0].focus!].diagnosis?.pad).toBe(card.pools[0].store);
	for (const [count, rent] of [[6, 368], [7, 424]]) {
		const extra = shift.measure(design(new Array(8).fill(count), new Array(8).fill(count)));
		expect(numbers(extra)).toEqual([96, 96, rent]);
		expect(extra.checks.map(passes)).toEqual([true, true, false]);
	}
	// Blindly subscribing every worker costs money even when all deadlines are met.
	const all = shift.measure(design(staffing, new Array(8).fill(7)));
	expect(numbers(all)).toEqual([96, 96, 360]);
	expect(all.checks.every(passes)).toBe(false);
	const alternate = shift.measure(design([7, 5, 7, 5, 5, 7, 7, 5], [4, 0, 2, 2, 2, 2, 0, 0]));
	expect(numbers(alternate)).toEqual([96, 96, 316]);
	expect(alternate.checks.every(passes)).toBe(true);
});

it('replays every transfer including non-journaled workers on the same clock', () => {
	const play = new Playback(shift, design());
	expect(play.flights.legs).toHaveLength(384);
	expect(play.receipt.marks.length).toBeLessThan(192);
	for (const time of [106, 706, 106]) {
		play.seek(time);
		expect(play.flights.visible.filter(f => f.start === time - 2)).toHaveLength(96);
		expect(play.stations[0].line.depth).toBe(0);
	}
	play.seek(5);
	expect(play.stations[0].line.depth).toBe(8);
	expect(play.stations.filter(s => s.worker?.busy)).toHaveLength(48);
});

it('keeps the grade and timing independent of positions, labels and offered equipment order', () => {
	const pins = design();
	const measured = shift.measure(pins);
	const renamed = runPool({
		...card, id: 'elsewhere', title: 'Other', budget: 323,
		sockets: card.sockets.map(s => ({ ...s, title: 'Choice', options: ['Off', 'On'] })),
		pools: card.pools.map(p => ({ ...p, workers: p.workers.slice().reverse() })),
	}, pins, 7143);
	expect(numbers(renamed)).toEqual(numbers(measured));
	expect(renamed.checks.every(passes)).toBe(false);
	const layout = foundations(card, pins);
	for (const dpr of [1, 1.25, 2, 2.625]) {
		const floor = geometry(1360, 810, dpr, card.pads.length, false, true, false, undefined, false, [], false, 0, card.site);
		const plan = sitePlan({ ...floor, tiles: card.pads.map(buildingTiles) }, layout);
		expect(plan.positions).toHaveLength(72);
		expect(new Set(plan.positions.map(p => p.x + ',' + p.y)).size).toBe(72);
		for (const { u, v } of plan.bases) {
			expect(Number.isInteger(2 * u) && Number.isInteger(2 * v)).toBe(true);
		}
	}
	expect(shift.measure(pins)).toEqual(measured);
});
