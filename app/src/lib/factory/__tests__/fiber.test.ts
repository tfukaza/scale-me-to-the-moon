import { describe, expect, it } from 'vitest';
import { Factory } from '../engine';
import { Sandbox } from '../sandbox';
import { fiberConnection, link, moveMachine, offers, place, resizeMachine, restoreBoardLayout, starter, uninstall } from '../topology';

describe('fiber handoff', () => {
	it('accepts a server-to-fiber drag and serves public requests through a single cable', () => {
		const board = starter();
		const [fiber, , app] = board.nodes;
		expect(link(board, app, fiber)).toBe(true);
		expect(link(board, fiber, app)).toBe(false);
		expect(fiberConnection(board).connected).toBe(true);
		const sim = new Factory(board, offers[0]);
		sim.tick();
		expect(sim.flow.get(fiber.id + '>' + app.id)).toBe(sim.lastRate);
		expect(sim.flow.has('lb1>app2')).toBe(false);
		expect(sim.lastThroughput).toBeGreaterThan(0);
	});

	it('repairs saved reverse cables while preserving installation IDs and removing duplicates', () => {
		const board = starter('connected');
		const original = board.links[0];
		board.links.push(['lb1', 'clients', 'reverse-duplicate'], ['app1', 'clients', 'reverse-only']);
		restoreBoardLayout(board);
		expect(board.links.filter(([from]) => from === 'clients')).toEqual([
			original, ['clients', 'app1', 'reverse-only'],
		]);
		expect(board.links.some(([, to]) => to === 'clients')).toBe(false);
	});

	it('opens a contract one cable short and routes requests over the installed cable', () => {
		const board = starter();
		const { source, destination, connected } = fiberConnection(board);
		expect(connected).toBe(false);
		expect(source).toMatchObject({ label: 'Modem', x: 0, y: 177.5 });
		expect(destination?.kind).toBe('balance');
		const sim = new Factory(board, offers[0]);
		sim.tick();
		expect(sim.failed).toBe(sim.arrivals);
		expect(link(board, source!, destination!)).toBe(true);
		sim.tick();
		expect(sim.flow.has('clients>lb1')).toBe(true);
		expect(sim.served).toBeGreaterThan(0);
		board.links = board.links.filter(([from]) => from !== source!.id);
		sim.tick();
		sim.tick();
		expect(sim.served).toBe(0);
	});

	it('keeps sandbox ingress manual and the socket permanent', () => {
		const sim = new Sandbox(24);
		const board = sim.state.board;
		const { source, connected, destination } = fiberConnection(board);
		expect(connected).toBe(false);
		expect(destination?.kind).toBe('router');
		expect(place(board, 'client', 125, 75)).toBeNull();
		moveMachine(source!, 340, 120);
		resizeMachine(source!, 1);
		expect(uninstall(board, source!.id)).toBe(false);
		expect(source).toMatchObject({ x: 0, y: 177.5, level: 1 });
		const extra = sim.install('router', 150, 230)!;
		expect(board.links.some(([from]) => from === extra.id)).toBe(false);
		expect(sim.connect(extra.id, 'lb1')).toBe(true);
		expect(fiberConnection(board).connected).toBe(false);
		sim.tick();
		expect(sim.state.lastServed).toBe(0);
		expect(sim.connect(source!.id, extra.id)).toBe(true);
		sim.tick();
		expect(sim.state.lastServed).toBeGreaterThan(0);
		sim.remove(source!.id);
		expect(fiberConnection(board).connected).toBe(true);
		sim.disconnect(source!.id, extra.id);
		sim.tick();
		expect(sim.state.lastServed).toBe(0);
	});

	it('relocates a legacy client while keeping its installation and tuned wire', () => {
		const sim = new Sandbox(24);
		const { source, destination } = fiberConnection(sim.state.board);
		sim.connect(source!.id, destination!.id);
		const wire = sim.state.board.links.find(([from]) => from === source!.id)![2]!;
		sim.tuneLink(wire, 'bandwidth', 42);
		Object.assign(source!, { label: 'Fiber handoff', x: 75, y: 200, externalAuthority: true });
		const restored = Sandbox.restore(JSON.stringify(sim.save()))!;
		expect(fiberConnection(restored.state.board).source).toMatchObject({
			id: source!.id, label: 'Modem', x: 0, y: 177.5, externalAuthority: true,
		});
		expect(restored.state.board.links).toEqual(sim.state.board.links);
		expect(restored.state.network.wires[wire].bandwidth).toBe(42);
		expect(Sandbox.restore(JSON.stringify(restored.save()))?.state).toEqual(restored.state);
	});
});

it('replaces a cable only when the new endpoints are accepted', () => {
	const sandbox = new Sandbox(24);
	const { board, network } = sandbox.state;
	const original = board.links.find(([from, to]) => from === 'lb1' && to === 'app1')!;
	const oldId = original[2]!;
	sandbox.tuneLink(oldId, 'bandwidth', 42);
	expect(sandbox.connect('lb1', 'app2', original)).toBe(false);
	expect(board.links).toContain(original);
	expect(network.wires[oldId].bandwidth).toBe(42);

	expect(sandbox.connect('router1', 'app1', original)).toBe(true);
	const updated = board.links.find(([from, to]) => from === 'router1' && to === 'app1')!;
	expect(updated[2]).not.toBe(oldId);
	expect(board.links).not.toContain(original);
	expect(network.wires[oldId]).toBeUndefined();
	expect(sandbox.connect('clients', 'router1', original)).toBe(false);
});
