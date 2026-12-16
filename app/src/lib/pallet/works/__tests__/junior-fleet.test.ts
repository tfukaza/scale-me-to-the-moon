import { expect, it } from 'vitest';
import { fleet } from '../fleet';
import { juniorFleet } from '../junior-fleet';
import type { Receipt } from '../types';
import { passes } from '../playback';
import { fleetWins } from './junior-fleet-fixture';

const byName = new Map(juniorFleet.cards.map((c) => [c.id + '/' + c.goal, c]));
function play(name: string, pins: readonly number[] = fleetWins[name]) {
	return juniorFleet.run(byName.get(name)!, pins, 7143);
}
const result = (r: Receipt) => r.checks.map((c) => c.value);
const boxes = (r: Receipt) => r.marks.filter((m) => m.slip);

it('keeps all ten placement, capacity and migration chapters available', () => {
	expect(byName.size).toBe(17);
	expect(new Set(juniorFleet.cards.map((c) => c.id)).size).toBe(10);
});

for (const [key, card] of byName)
	it(key + ' compares actual orders with the original fleet and keeps grading independent', () => {
		const before = fleet.cards.find((c) => c.id === card.id && c.goal === card.goal)!;
		for (const seed of [7143, 4919])
			for (const pins of [card.start, fleetWins[key]]) {
				const run = juniorFleet.run(card, pins, seed);
				expect(run.checks.every(passes)).toBe(pins !== card.start);
				expect(result(run)).toEqual(result(fleet.run(before, pins, seed)));
				const orders = boxes(run);
				expect(orders.length).toBeGreaterThan(0);
				expect(run.marks.length).toBeLessThan(500);
				expect(
					orders.every(
						(m) =>
							m.at <= run.duration &&
							m.request &&
							m.order &&
							m.request.at <= m.at &&
							(m.request.operation !== 'Read' || !m.request.order.actual.length),
					),
				).toBe(true);
				if (pins !== card.start) {
					const alt = structuredClone(card);
					alt.id = 'other';
					alt.goal = 6;
					alt.title = alt.brief = alt.lesson = 'other';
					for (const p of alt.pads) p.name = 'another machine';
					for (const socket of alt.sockets) {
						socket.title = 'label';
						socket.options = socket.options.map(() => 'other');
					}
					expect(juniorFleet.run(alt, pins, seed)).toEqual(run);
					alt.targets = [];
					const noGoals = juniorFleet.run(alt, pins, seed);
					expect(noGoals.checks).toEqual([]);
					expect(noGoals.marks).toEqual(run.marks);
				}
			}
	});

it('charges for actual parts but requires the whole requested package', () => {
	const card = byName.get('shared-machine/1')!;
	if (card.kind !== 'cluster' || card.shipment?.kind !== 'assembly') throw Error('Expected package work');
	const short = { ...card, shipment: { ...card.shipment, contents: card.shipment.contents.slice(1) } };
	const earlier = juniorFleet.run(short, fleetWins['shared-machine/1'], 7143);
	expect(boxes(earlier)[0].at).toBe(5004);
	expect(boxes(earlier)[0].slip?.complete).toBe(false);
	expect(earlier.checks.every(passes)).toBe(false);
	expect(boxes(play('shared-machine/1'))[0].at).toBe(6004);
	expect(boxes(play('shared-machine/2', [4, 0])).filter((m) => m.stage === 'Held')).toHaveLength(7);
	expect(boxes(play('shared-machine/2')).filter((m) => m.stage === 'Result')).toHaveLength(10);
});

it('explains why a second requested Pod gains no throughput on a full host', () => {
	const single = play('shared-machine/2', [4, 0]);
	const double = play('shared-machine/2', [4, 1]);
	expect(single.checks[0].value).toBe(3);
	expect(double.checks[0].value).toBe(3);
	const miss = (r: Receipt) => r.marks[r.checks[0].focus!];
	expect(miss(single).diagnosis?.summary).toContain('Still processing');
	expect(miss(double).diagnosis).toEqual({ pad: 2, summary: 'H1 · 10/10 slots · 1/2 Pods ready · 1 pending' });
	expect(miss(double).text).toContain('Package 4');
	const queued = boxes(double).filter((m) => m.stage === 'Held' && m.pad === 0);
	expect(queued).toHaveLength(6);
	expect(queued.every((m) => m.diagnosis?.pad === 0 && m.diagnosis.summary.includes('RabbitMQ'))).toBe(true);
	expect(play('shared-machine/2').checks[0].value).toBe(10);
});

it('labels the Pod controls and adds copies to host slots without growing the service tower', () => {
	for (const card of juniorFleet.cards) {
		if (card.kind !== 'cluster') continue;
		for (const socket of card.sockets) if (socket.dial) expect(socket.dialLabel).toBe(true);
	}
	const single = play('keep-three/1', [0, 1, 0]);
	const pair = play('keep-three/1', [1, 1, 0]);
	const packed = play('keep-three/1', [1, 0, 0]);
	expect([single, pair, packed].map((r) => r.checks.every(passes))).toEqual([false, true, false]);
	expect(pair.fitted![1].tier).toBe(single.fitted![1].tier);
	expect(pair.fitted![3].host!.placements[0].pods).toHaveLength(1);
	expect(packed.fitted![3].host!.placements[0].pods).toHaveLength(0);
});

it('requires the requested blueprint revision even when healthy Pods return on time', () => {
	const card = byName.get('keep-three/2')!;
	if (card.kind !== 'cluster') throw Error('Expected Pod placement');
	const incompatible = structuredClone(card);
	incompatible.plan.workloads[0].version = 2;
	const r = juniorFleet.run(incompatible, fleetWins['keep-three/2'], 7143);
	expect(result(r)[0]).toBe(0);
	expect(boxes(r).some((m) => m.stale?.length === 3)).toBe(true);
	const failed = boxes(play('keep-three/2', [2, 1, 0]));
	expect(failed.some((m) => m.request!.at >= 6000 && m.stage === 'Blocked')).toBe(true);
});

it('keeps the same package across process restart, replacement and a zone-bound volume', () => {
	const card = byName.get('recover-data/1')!;
	if (card.kind !== 'cluster' || card.shipment?.kind !== 'row') throw Error('Expected a persistent row');
	const damaged = { ...card, shipment: { ...card.shipment, contents: [3] } };
	const short = juniorFleet.run(damaged, fleetWins['recover-data/1'], 7143);
	expect(result(short)[0]).toBe(0);
	expect(boxes(short).map((m) => m.order?.actual.length)).toEqual([1, 1, 1]);
	const local = boxes(play('recover-data/1', [0, 0]));
	expect(local.map((m) => m.order?.actual.length)).toEqual([2, 2, 0]);
	const moved = boxes(play('recover-data/2'));
	expect(moved[1].text).toContain('H2');
	expect(moved[1].order?.actual).toEqual(moved[0].request?.order.actual);
	expect(boxes(play('recover-data/2', [1, 1]))[1].order?.actual).toEqual([]);
});

it('traces readiness, accepted work, finished lots and rental coverage separately', () => {
	const six = play('room-to-grow/1', [2, 2, 0, 4]);
	expect(boxes(six)[3].order?.actual).toHaveLength(2);
	expect(boxes(play('room-to-grow/1'))[3].order?.actual).toHaveLength(6);
	const intake = play('hosting-bill/1', [2, 0, 2, 1, 2]);
	const missed = intake.marks[intake.checks[1].focus!];
	expect(intake.checks.map(passes)).toEqual([true, false, true, true]);
	expect(missed.input!.order.actual.length).toBeGreaterThan(missed.order!.actual.length);
	expect(missed.at).toBeLessThan(intake.duration);
	const balanced = play('hosting-bill/1');
	expect(result(balanced).at(-1)).toBe(result(intake).at(-1));
	expect(result(play('buy-or-rent/2')).at(-1)).toBe(1800);
});

it('captures the stale value at lookup even if the owner gets a later edit', () => {
	const stale = play('hash-ring/3', [1, 1, 0, 0, 1, 1]);
	const m = stale.marks[stale.checks[4].focus!];
	expect(m.request?.at).toBe(8000);
	expect(m.at).toBe(8030);
	expect(m.order?.actual[0].revision).toBe(2);
	expect(m.input?.order.actual[0].revision).toBe(9);
	expect(m.order?.wanted[0].revision).toBe(9);
	expect(m.slip?.complete).toBe(false);
	const schedule = [1, 1, 1, 0, 3, 3];
	expect(play('hash-ring/3', schedule).checks.every(passes)).toBe(true);
	expect(play('growing-pains/1', schedule).checks.every(passes)).toBe(false);
	schedule[3] = 1;
	expect(play('growing-pains/1', schedule).checks.every(passes)).toBe(true);
});

it('reports the host charge when all service targets pass but the rental runs too long', () => {
	const expensive = play('opening-night/1', [3, 0, 4, 2, 1, 1]);
	expect(expensive.checks.map(passes)).toEqual([true, false]);
	expect(expensive.checks[1]).toMatchObject({ value: 5.5, bill: { text: '5 cr running · 0.5 cr upfront' } });
	const timed = play('opening-night/1');
	expect(timed.checks[1]).toMatchObject({ value: 3.58, bill: { text: '3.08 cr running · 0.5 cr upfront' } });
});

it('traces the closing bill when six delivered lots exceed the rental budget', () => {
	const expensive = play('room-to-grow/1', [2, 3, 1, 4]);
	expect(expensive.checks.map(passes)).toEqual([true, true, false]);
	const charge = expensive.marks[expensive.checks[2].focus!];
	expect(charge).toMatchObject({ stage: 'Ledger', pad: 3, at: expensive.duration });
	expect(charge.text).toContain('152 idle');
	expect(charge.order).toBeUndefined();
	expect(boxes(expensive)[3].order?.actual).toHaveLength(6);
});
