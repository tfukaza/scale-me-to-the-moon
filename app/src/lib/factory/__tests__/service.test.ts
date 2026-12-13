import { expect, it } from 'vitest';
import { Factory } from '../engine';
import { Sandbox } from '../sandbox';
import { changeService, newService, serviceSnapshot } from '../service';
import { copyBoard, link, offers, starter } from '../topology';

it('separates private tests, public uptime, and recorded downtime across a reload', () => {
	const board = starter('connected');
	const sim = new Factory(board, offers[0], 7143, newService());
	sim.customer('read');
	sim.tick();
	expect(sim.lastCustomer?.ok).toBe(true);
	expect(sim.lastRate).toBe(0);
	expect(sim.audienceRows[0].visits).toBe(0);
	expect(serviceSnapshot(sim.service).uptime).toBeNull();

	changeService(sim.service);
	sim.tick();
	expect(sim.lastThroughput).toBeGreaterThan(0);
	expect(sim.audienceRows[0].satisfaction).toBe(100);
	changeService(sim.service);
	changeService(sim.service);
	expect(sim.service.phase).toBe('offline');
	sim.tick();
	expect(sim.lastThroughput).toBe(0);
	expect(sim.lastRate).toBeGreaterThan(0);
	const resumed = new Factory(copyBoard(board), offers[0]);
	resumed.restore(sim.checkpoint());
	expect(resumed.audienceRows).toEqual(sim.audienceRows);
	expect(serviceSnapshot(resumed.service)).toMatchObject({ phase: 'offline', elapsed: 2, uptime: 50 });
	changeService(resumed.service);
	resumed.tick();
	expect(resumed.service.available).toBe(2);
	resumed.board.links = [];
	resumed.tick(); // A response already in flight can still reach the visitor.
	const previous = resumed.service.available;
	resumed.tick();
	expect(resumed.lastThroughput).toBe(0);
	expect(resumed.service.available).toBe(previous);
});

it('starts sandbox waves on Ready and counts outages after restoration', () => {
	const world = Sandbox.workshop(7143);
	const board = world.state.board;
	link(board, board.nodes[0], board.nodes.find(n => n.kind === 'router')!);
	world.tick();
	expect(world.state.time).toBe(0);
	expect(world.state.service.preparation).toBe(1);
	expect(world.state.total.web).toBe(0);
	changeService(world.state.service);
	world.tick();
	expect(world.state.lastServed).toBeGreaterThan(0);
	changeService(world.state.service);
	world.tick();
	expect(world.state.lastServed).toBe(0);
	const resumed = Sandbox.restore(JSON.stringify(world.save()))!;
	expect(serviceSnapshot(resumed.state.service)).toMatchObject({ phase: 'offline', uptime: 50 });
});
