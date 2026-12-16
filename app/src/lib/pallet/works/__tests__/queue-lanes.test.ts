import { describe, expect, it } from 'vitest';
import { BrokerTrace } from '../broker-trace';
import { juniorLine } from '../junior-line';
import { kitLine } from '../kit-line';
import type { Receipt } from '../types';

function run(id: string, pins: number[]) {
	const line = [juniorLine, kitLine].find((l) => l.cards.some((c) => c.id === id))!;
	return line.run(line.cards.find((c) => c.id === id && c.goal === 1)!, pins, 7143);
}
const workers = (r: Receipt) => r.fitted!.slice(2, 4).map((w) => w.sources);
const pickups = (r: Receipt) => r.marks.filter((m) => m.op === 'work' && m.from === 1);
const replay = (r: Receipt) => new BrokerTrace(1, r.marks, r.fitted![1]);

describe('RabbitMQ pickup lanes', () => {
	it('does not split a shared queue when the two idle-worker switches are set', () => {
		const shared = run('render-farm', [0, 1, 1, 0]);
		expect(shared.fitted![1]).toMatchObject({ lanes: 1, policy: { discipline: 'fifo' } });
		expect(workers(shared)).toEqual([[0], [0]]);
		expect(shared.marks.filter((m) => m.op === 'wait' && m.urgent)).toHaveLength(24);
		expect(shared.marks.every((m) => !m.deliveryId || m.lane === 0)).toBe(true);
		expect(shared.checks[0].value).toBe(83.3);
		const split = run('render-farm', [1, 0, 0, 0]);
		expect(split.fitted![1].lanes).toBe(2);
		expect(workers(split)).toEqual([[0], [1]]);
		expect(split.checks[0].value).toBe(100);
	});

	it('keeps the source queue on the actual pickup when either worker helps the other', () => {
		const borrow = run('render-farm', [1, 0, 1, 0]);
		expect(workers(borrow)).toEqual([[0], [1, 0]]);
		expect(pickups(borrow).find((m) => m.pad === 3)).toMatchObject({ at: 0, until: 6000, key: 3, lane: 0 });
		expect(borrow.marks.filter((m) => m.deliveryId === 5)).toMatchObject([
			{ pad: 1, op: 'wait', lane: 1, at: 2000, until: 6000 },
			{ pad: 3, op: 'work', lane: 1, at: 6000 },
		]);
		expect(borrow.checks[0].value).toBe(75);
		const lend = run('render-farm', [1, 1, 0, 0]);
		expect(workers(lend)).toEqual([[0, 1], [1]]);
		expect(pickups(lend).find((m) => m.pad === 2 && m.lane === 1)).toMatchObject({ at: 12000, key: 15 });
		for (const r of [lend, borrow]) {
			const arrivals = r.marks.filter((m) => m.op === 'wait' && m.pad === 1);
			for (const m of pickups(r)) {
				expect(arrivals.find((q) => q.deliveryId === m.deliveryId)?.lane).toBe(m.lane);
				expect(r.fitted![m.pad].sources).toContain(m.lane);
			}
		}
		const broker = replay(borrow);
		for (const at of [5999, 6000, 5999]) {
			broker.seek(at);
			expect(broker.lines.map((l) => l.depth)).toEqual(at < 6000 ? [1, 4] : [0, 4]);
			if (at === 6000) expect(broker.lines.map((l) => l.departures[0].id)).toEqual([4, 5]);
			else expect(broker.lines.map((l) => l.places[0].kind)).toEqual(['waiting', 'urgent']);
		}
	});

	it('uses weighted turns inside a single queue and advances only on contested pickups', () => {
		const r = run('dispatch', [1, 1, 0]);
		expect(r.fitted![1]).toMatchObject({
			lanes: 1,
			policy: { discipline: 'weighted', ordering: 'keyed', preferred: '2', turns: [true, true, false] },
		});
		expect(workers(r)).toEqual([[0], [0]]);
		expect(pickups(r).slice(0, 8).map((m) => m.key)).toEqual([1, 2, 9, 10, 3, 11, 12, 4]);
		expect(pickups(r).every((m) => m.lane === 0)).toBe(true);
		const broker = replay(r);
		broker.seek(3000);
		const [line] = broker.lines;
		expect(line.departures.slice(0, line.departureCount)).toMatchObject([
			{ id: 12, from: 5, kind: 'urgent' },
			{ id: 4, from: 0, kind: 'waiting' },
		]);
	});

	it('retains distinct tickets for strict preview and HD jobs with the same movie key', () => {
		const r = run('premiere', [1, 1, 0, 0, 0]);
		expect(r.fitted![1]).toMatchObject({ lanes: 1, policy: { discipline: 'strict', preferred: '0' } });
		expect(workers(r)).toEqual([[0], []]);
		const first = r.marks.filter((m) => m.key === 1 && m.op === 'wait');
		expect(first).toMatchObject([
			{ lane: 0, deliveryId: 1, urgent: true },
			{ lane: 0, deliveryId: 2 },
		]);
		expect(pickups(r).filter((m) => m.key === 1)).toMatchObject([
			{ lane: 0, deliveryId: 1, at: 0 },
			{ lane: 0, deliveryId: 2, at: 4000 },
		]);
		const broker = replay(r);
		broker.seek(1000);
		const [line] = broker.lines;
		expect(line.places[0]).toMatchObject({ id: 2, kind: 'waiting' });
		expect(line.departures.slice(0, line.departureCount)).toMatchObject([
			{ id: 5, from: 2, kind: 'urgent' },
			{ id: 7, from: 4, kind: 'urgent' },
		]);
	});

	it('follows one broker delivery through a worker retry and the final ACK', () => {
		const r = run('receipts', [1, 1, 1, 1, 0]);
		expect(r.marks.filter((m) => m.deliveryId === 1)).toMatchObject([
			{ pad: 1, from: 0, op: 'wait', lane: 0 },
			{ pad: 2, from: 1, op: 'work', lane: 0 },
			{ pad: 1, from: 2, op: 'wait', lane: 0 },
			{ pad: 2, from: 1, op: 'work', lane: 0 },
			{ pad: 1, from: 2, op: 'reply', lane: 0 },
		]);
	});

	it('distinguishes retry eligibility from the later moment a worker actually takes it', () => {
		const r = run('receipts', [1, 2, 1, 3, 1]);
		const retry = r.marks.find((m) => m.deliveryId === 1 && m.retryAt !== undefined);
		expect(retry).toMatchObject({ lane: 0, at: 1200, retryAt: 2200, until: 2400 });
		const broker = replay(r);
		const [line] = broker.lines;
		const first = (at: number) => {
			broker.seek(at);
			return line.places.slice(0, line.depth).find((p) => p.id === 1);
		};
		expect(first(2199)?.delayed).toBe(true);
		expect(first(2200)?.delayed).toBe(false);
		expect(first(2399)?.delayed).toBe(false);
		expect(first(2400)).toBeUndefined();
		expect(first(1200)?.delayed).toBe(true);
	});
});
