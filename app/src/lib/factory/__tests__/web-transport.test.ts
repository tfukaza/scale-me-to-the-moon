import { describe, expect, it } from 'vitest';
import { Connections } from '../connections';
import { newRequestLink, RequestLinks } from '../request-links';
import type { Board } from '../topology';
import { WebTransport, type CableProfile } from '../web-transport';
import { Traffic, type Packet } from '../../game/traffic';

const board: Board = {
	nodes: [{ id: 'a', kind: 'client', label: 'A', x: 0, y: 0, level: 1 }, { id: 'b', kind: 'app', label: 'B', x: 100, y: 0, level: 1 }],
	links: [['a', 'b']], authorPrimary: false, replicaShare: 0,
};
const packet = (id: number): Packet => ({ id, kind: 'read', key: id });

function setup(cables?: CableProfile, bandwidth = 32, buffer = 16) {
	const graph = new Connections(board), traffic = new Traffic();
	const links = new RequestLinks(board, { 'a>b': { ...newRequestLink(), bandwidth, buffer } }, 1000);
	const transport = new WebTransport(graph, links, traffic, cables);
	const stays = () => traffic.stays.map(s => [s.id, s.node, s.arrive, s.start, s.end, s.rejected]);
	const legs = () => traffic.legs.map(l => [l.id, l.from, l.to, l.t0, l.t1, l.reply]);
	return { transport, wire: graph.hop('a', 'b'), stays, legs };
}

describe('WebTransport', () => {
	it('records a crossing as one leg that takes at least 4 ms out and 2 ms back', () => {
		const { transport, wire, stays, legs } = setup(undefined, 512);
		expect(transport.transfer(wire, 10, Infinity, false, packet(1))).toBe(14);
		expect(transport.transfer(wire, 20, Infinity, true, packet(1))).toBe(22);
		expect(legs()).toEqual([[1, 'a', 'b', 10, 14, false], [1, 'a', 'b', 20, 22, true]]);
		expect(stays()).toEqual([]);
	});

	it('makes the wait for a slow cable part of the crossing', () => {
		const { transport, wire, legs } = setup({ size: () => 8 });
		expect(transport.transfer(wire, 0, Infinity, false, packet(1))).toBe(250);
		expect(transport.transfer(wire, 0, Infinity, false, packet(2))).toBe(500);
		expect(legs()).toEqual([[1, 'a', 'b', 0, 250, false], [2, 'a', 'b', 0, 500, false]]);
	});

	it('takes the least crossing time from the level where it sets one', () => {
		const { transport, wire } = setup({ distance: (_wire, _packet, reply) => reply ? 30 : 40 }, 512);
		expect(transport.transfer(wire, 0, Infinity, false, packet(1))).toBe(40);
		expect(transport.transfer(wire, 100, Infinity, true, packet(1))).toBe(130);
		// A crossing that cannot finish by the deadline is not started.
		expect(transport.transfer(wire, 200, 239, false, packet(2))).toBeNull();
	});

	it('shows a request waiting in a send buffer as a stay at the sender, then a crossing', () => {
		const { transport, wire, stays, legs } = setup({ size: () => 8, distance: () => 0, sendBuffer: () => true });
		expect(transport.transfer(wire, 0, Infinity, false, packet(1))).toBe(250);
		expect(transport.transfer(wire, 0, Infinity, false, packet(2))).toBe(500);
		// Each holds its buffer slot until its last byte has left.
		expect(stays()).toEqual([[1, 'a', 0, 0, 250, false], [2, 'a', 0, 250, 500, false]]);
		expect(legs()).toEqual([[1, 'a', 'b', 0, 250, false], [2, 'a', 'b', 250, 500, false]]);
	});

	it('shows a request the send buffer has no room for as turned away at the sender', () => {
		const { transport, wire, stays, legs } = setup({ size: () => 8, distance: () => 0, sendBuffer: () => true }, 32, 0);
		expect(transport.transfer(wire, 0, Infinity, false, packet(1))).toBe(250);
		expect(transport.transfer(wire, 0, Infinity, false, packet(2))).toBeNull();
		expect(stays()).toEqual([[1, 'a', 0, 0, 250, false], [2, 'a', 0, 0, 0, true]]);
		expect(legs()).toHaveLength(1);
	});

	it('records nothing for a refused crossing on a cable without a visible send buffer', () => {
		const { transport, wire, stays, legs } = setup({ size: () => 8 }, 32, 0);
		transport.transfer(wire, 0, Infinity, false, packet(1));
		expect(transport.transfer(wire, 0, Infinity, false, packet(2))).toBeNull();
		expect(stays()).toEqual([]);
		expect(legs()).toHaveLength(1);
	});

	it('sends replies straight back whatever the send buffer holds', () => {
		const profile: CableProfile = { size: (_wire, _packet, reply) => reply ? 0 : 8, distance: (_wire, _packet, reply) => reply ? 4 : 0, sendBuffer: () => true };
		const { transport, wire, stays, legs } = setup(profile);
		transport.transfer(wire, 0, Infinity, false, packet(1));
		transport.transfer(wire, 0, Infinity, false, packet(2));
		expect(transport.transfer(wire, 100, Infinity, true, packet(3))).toBe(104);
		expect(stays()).toHaveLength(2);
		expect(legs()[2]).toEqual([3, 'a', 'b', 100, 104, true]);
	});
});
