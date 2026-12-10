import { describe, expect, it } from 'vitest';
import { Factory } from '../engine';
import { advanceSeconds } from '../clock';
import { offers, starter, copyBoard, link } from '../topology';
import { wiredMachine } from './wired-machine';
import { Surges } from '../surges';

describe('live factory contracts', () => {
	it('preserves a forecast target across a save before the outage begins', () => {
		const board = starter('connected');
		const offer = offers.find(o => o.hazard === 'app-outage')!;
		const sim = new Factory(board, offer);
		const target = board.nodes.find(node => node.kind === 'app')!;
		sim.surges.schedule(2, board, offer, 7143, { target, onset: 4 });
		const resumed = new Factory(copyBoard(board), offer);
		resumed.restore(JSON.parse(JSON.stringify(sim.checkpoint())));
		resumed.board.links.length = 0;
		resumed.surges.activate(6, resumed.board);
		expect(resumed.surges.incident?.target).toBe(target.id);
	});
	it('rejects an invalid saved event boundary without replacing live state', () => {
		const sim = new Factory(starter('connected'), offers[0]);
		sim.tick();
		const before = sim.checkpoint();
		const corrupt = sim.checkpoint();
		corrupt.scheduled.unshift({ at: -1, value: { kind: 'start', op: 'read', key: 0 } });
		corrupt.audience.readers += 1;
		sim.restore(corrupt);
		expect(sim.checkpoint()).toEqual(before);
	});
	it('groups Orbital deadline outcomes by arrival second across a checkpoint', () => {
		const board = starter('connected');
		const offer = offers.find(offer => offer.id === 'relay')!;
		const run = new Surges();
		run.schedule(5, board, offer, 7143, { target: board.nodes.find(node => node.kind === 'app')!, onset: 4 });
		for (const at of [8999, 9000, 9999, 10_999, 11_000]) run.offered(at);
		run.delivered(8999, 150, false);
		run.delivered(9000, 201, false);
		run.recordRelayChange(9, 'Load balancer health checks turned off.');
		const counts = run.checkpointCounts();
		const restored = new Surges();
		restored.start = run.start;
		restored.incident = run.incident;
		restored.restoreCounts(JSON.parse(JSON.stringify(counts)));
		restored.delivered(10_999, 200, false);
		restored.finish(offer);
		expect(restored.last?.metrics).toMatchObject({ reads: 5, onTime: 2, incidentReads: 4, incidentMet: 1,
			outage: { late: 1, missing: 2, demandSeconds: 4, secondsMeetingTarget: 2 } });
		expect(restored.last?.changes).toEqual([{ at: 9, action: 'Load balancer health checks turned off.' }]);
		const { relaySeconds: _, relayChanges: _changes, ...legacyCounts } = counts;
		restored.restoreCounts(legacyCounts);
		restored.finish(offer);
		expect(restored.last?.metrics?.outage).toBeUndefined();
	});
	it('counts late replies, missing replies and distinct serviced demand seconds across reloads', () => {
		const board = starter('connected');
		const offer = offers[0];
		const run = new Surges();
		run.schedule(5, board, offer, 7143);
		for (const start of [5000, 5001, 6000, 7000]) run.offered(start);
		run.delivered(5000, 12, false);
		run.delivered(5001, 265, false);
		const restored = new Surges();
		restored.start = run.start;
		restored.restoreCounts(JSON.parse(JSON.stringify(run.counts)));
		restored.delivered(7000, 5, false);
		restored.finish(offer);
		expect(restored.last?.metrics).toMatchObject({
			reads: 4, onTime: 2, replies: { delivered: 3, demandSeconds: 3, replySeconds: 2 },
		});
		const legacy = new Surges();
		legacy.start = run.start;
		legacy.restoreCounts({ reads: 4, onTime: 2 });
		legacy.finish(offer);
		expect(legacy.last?.metrics?.replies).toBeUndefined();
	});
	it('starts the warning after serving traffic and recovers on the same floor', () => {
		const board = starter();
		const sim = new Factory(board, offers[0]);
		advanceSeconds(sim, 75);
		expect(sim.surges.start).toBeNull();
		link(board, board.nodes[0], board.nodes[1]);
		sim.tick();
		const start = sim.surges.start!;
		expect(start - sim.time).toBe(30);
		advanceSeconds(sim, 61);
		expect(sim.surges.last?.missed.length).toBeGreaterThan(0);
		expect(sim.surges.start).toBe(start + 60);
		wiredMachine(board, 'cache', 700, 80);
		advanceSeconds(sim, 60);
		expect(sim.surges.last?.missed).toEqual([]);
		expect(sim.time).toBeGreaterThan(sim.surges.last!.end);
	});
	it('charges every offered read to its surge, including requests dropped on reload', () => {
		const board = starter('connected');
		const sim = new Factory(board, offers[0]);
		advanceSeconds(sim, 46);
		const saved = sim.checkpoint();
		expect(saved.surges.counts.reads).toBeGreaterThan(saved.surges.counts.onTime);
		const restored = new Factory(copyBoard(board), offers[0]);
		restored.restore(saved);
		expect(restored.lastThroughput).toBeGreaterThan(0);
		expect(restored.monitorSnapshot().metrics).toEqual(sim.monitorSnapshot().metrics);
		expect(restored.lastDeadlineRead).toEqual(sim.lastDeadlineRead);
		expect(restored.lastDeadlineRead?.steps.some(step => step.node === 'db1' && step.wait > 0)).toBe(true);
		const counts = { ...restored.surges.counts };
		restored.board.links = [];
		advanceSeconds(restored, 17);
		expect(restored.surges.last!.score).toBeLessThan((100 * counts.onTime) / counts.reads);
		expect(restored.surges.last!.missed).toContain(counts.fresh + '/2 fresh author reads');
	});

	it('remembers an over-budget second after the equipment is removed', () => {
		const board = starter('connected');
		wiredMachine(board, 'cache', 700, 80);
		const sim = new Factory(board, offers[0]);
		advanceSeconds(sim, 35);
		const app = board.nodes.find((n) => n.kind === 'app')!;
		app.level = 4;
		sim.tick();
		app.level = 1;
		advanceSeconds(sim, 28);
		expect(sim.surges.last?.missed).toEqual(['$61/hr exceeds $48']);
	});

	it('keeps an incompatible cable and stops the request at the balancer and identifies the incompatible target', () => {
		const board = starter('connected');
		board.links = board.links.filter(([a]) => a !== 'lb1');
		const [source, lb, app, , db] = board.nodes;
		expect(link(board, lb, db)).toBe(true);
		expect(link(board, db, source)).toBe(true);
		const sim = new Factory(board, offers[0]);
		sim.tick();
		expect(sim.traces[0].failure).toContain('cannot accept web requests');
		expect(sim.traces[0].steps.at(-1)?.name).toBe(lb.label);
		expect(sim.traces[0].status).toBe(503);
		expect(sim.surges.start).toBeNull();
		link(board, lb, app);
		sim.tick();
		expect(sim.served).toBeGreaterThan(0);
	});
	it('restores a warning and an active incident with the same deadlines and counters', () => {
		const board = starter('connected');
		const offer = offers.find((o) => o.hazard === 'app-outage')!;
		let sim = new Factory(board, offer);
		for (const target of [3, 48]) {
			advanceSeconds(sim, target - sim.time);
			const checkpoint = sim.checkpoint();
			const resumed = new Factory(copyBoard(board), offer);
			resumed.restore(JSON.parse(JSON.stringify(checkpoint)));
			expect(resumed.checkpoint()).toEqual(checkpoint);
			sim = resumed;
		}
		advanceSeconds(sim, 15);
		expect(sim.surges.last?.end).toBe(61);
	});
});
