import { describe, it, expect } from 'vitest';
import { PacketTransport } from '../transport';
import { Link, type LinkType } from '../link';
import type { Packet, EdgeDef } from '../types';

function makePacket(overrides: Partial<Packet> = {}): Packet {
	return {
		id: 'test-pkt',
		edgeId: 'e1',
		progress: 0,
		direction: 'forward',
		size: 1,
		meta: { userRequestId: 'ur-1', requestType: 'read_blog', purpose: 'request' },
		...overrides,
	};
}

function makeEdge(overrides: Partial<EdgeDef> = {}): EdgeDef {
	return {
		id: 'e1',
		from: 'nodeA',
		to: 'nodeB',
		linkType: 'wan',
		fromAdapterSpeed: 64,
		toAdapterSpeed: 64,
		fromAdapterIp: '10.0.0.1',
		toAdapterIp: '10.0.0.2',
		...overrides,
	};
}

/**
 * Build a Link map from a list of edges. Uses each edge's `linkType` —
 * propagation values come from the production `Link` class (no test
 * back-doors that would dictate latency from the outside).
 *
 * Reference propagation values from `link.ts`:
 *   loopback 5  | lan 100  | cdn-edge 600  | wan 1000  | internet 3500
 */
function makeLinks(edges: EdgeDef[]): Map<string, Link> {
	const map = new Map<string, Link>();
	for (const e of edges) map.set(e.id, new Link(e.linkType));
	return map;
}

describe('PacketTransport — basic movement', () => {
	it('packet at progress 0 advances proportionally to dt / propagation', () => {
		const transport = new PacketTransport();
		const pkt = makePacket();
		transport.send(pkt);

		// wan link = 1000ms propagation. 100ms dt → progress 0.1.
		const edges = [makeEdge({ linkType: 'wan' })];
		transport.tick(100, makeLinks(edges));

		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(0.1, 10);
	});

	it('on wan link (1000ms): after 500ms dt, progress = 0.5', () => {
		const transport = new PacketTransport();
		const pkt = makePacket();
		transport.send(pkt);

		const edges = [makeEdge({ linkType: 'wan' })];
		transport.tick(500, makeLinks(edges));

		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(0.5, 10);
	});

	it('packet arrives (progress >= 1) and is returned', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ linkType: 'wan' })];
		const arrived = transport.tick(1000, makeLinks(edges));

		expect(arrived.length).toBe(1);
		expect(arrived[0].id).toBe('test-pkt');
		expect(arrived[0].progress).toBe(1);
	});

	it('arrived packet is removed from inFlightPackets', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ linkType: 'wan' })];
		transport.tick(1000, makeLinks(edges));

		expect(transport.inFlightPackets.length).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('multiple packets on same edge move independently', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'pkt-1', progress: 0 }));
		transport.send(makePacket({ id: 'pkt-2', progress: 0 }));

		const edges = [makeEdge({ linkType: 'wan' })];
		transport.tick(300, makeLinks(edges)); // 300/1000 = 0.3

		expect(transport.inFlightPackets.length).toBe(2);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(0.3, 10);
		expect(transport.inFlightPackets[1].progress).toBeCloseTo(0.3, 10);
	});
});

describe('PacketTransport — different link types', () => {
	it('fast lan link: packet arrives quickly', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ edgeId: 'fast' }));

		// lan = 100ms propagation
		const edges = [makeEdge({ id: 'fast', linkType: 'lan' })];
		const arrived = transport.tick(100, makeLinks(edges));

		expect(arrived.length).toBe(1);
	});

	it('slow internet link: packet takes many frames', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ edgeId: 'slow' }));

		// internet = 3500ms propagation
		const edges = [makeEdge({ id: 'slow', linkType: 'internet' })];
		const links = makeLinks(edges);

		transport.tick(1000, links);
		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(1000 / 3500, 5);

		transport.tick(1000, links);
		expect(transport.inFlightPackets.length).toBe(1);

		transport.tick(1000, links);
		expect(transport.inFlightPackets.length).toBe(1);

		// 4 × 1000 = 4000ms > 3500ms → arrives
		const arrived = transport.tick(1000, links);
		expect(arrived.length).toBe(1);
		expect(transport.inFlightPackets.length).toBe(0);
	});

	it('packets on different link types arrive at different times', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'fast-pkt', edgeId: 'fast' }));
		transport.send(makePacket({ id: 'slow-pkt', edgeId: 'slow' }));

		const edges = [
			makeEdge({ id: 'fast', linkType: 'lan' }),     // 100ms
			makeEdge({ id: 'slow', linkType: 'wan' }),     // 1000ms
		];
		const links = makeLinks(edges);

		// After 100ms: fast arrives, slow at 0.1
		const arrived1 = transport.tick(100, links);
		expect(arrived1.length).toBe(1);
		expect(arrived1[0].id).toBe('fast-pkt');
		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].id).toBe('slow-pkt');

		// After 900ms more: slow arrives (total 1000ms)
		const arrived2 = transport.tick(900, links);
		expect(arrived2.length).toBe(1);
		expect(arrived2[0].id).toBe('slow-pkt');
		expect(transport.inFlightPackets.length).toBe(0);
	});
});

describe('PacketTransport — edge cases', () => {
	it('tick with dt=0: nothing moves', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ linkType: 'wan' })];
		const arrived = transport.tick(0, makeLinks(edges));

		expect(arrived.length).toBe(0);
		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBe(0);
	});

	it('tick with very large dt: all packets arrive in one tick', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'p1', edgeId: 'e1' }));
		transport.send(makePacket({ id: 'p2', edgeId: 'e2' }));
		transport.send(makePacket({ id: 'p3', edgeId: 'e3' }));

		const types: LinkType[] = ['loopback', 'wan', 'internet'];
		const edges = types.map((linkType, i) => makeEdge({ id: `e${i + 1}`, linkType }));

		const arrived = transport.tick(100000, makeLinks(edges)); // 100 seconds — well past any propagation
		expect(arrived.length).toBe(3);
		expect(transport.totalInFlight).toBe(0);
	});

	it('unknown edgeId: packet is silently removed (not leaked)', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ edgeId: 'nonexistent-edge' }));

		const edges = [makeEdge({ id: 'e1', linkType: 'wan' })];
		const arrived = transport.tick(100, makeLinks(edges));

		expect(arrived.length).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('empty transport: tick returns empty array', () => {
		const transport = new PacketTransport();
		const edges = [makeEdge()];
		const arrived = transport.tick(100, makeLinks(edges));

		expect(arrived.length).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('send then immediately tick with enough dt: packet arrives', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		// lan = 100ms; one tick of 100ms drives progress to 1.
		const edges = [makeEdge({ linkType: 'lan' })];
		const arrived = transport.tick(100, makeLinks(edges));

		expect(arrived.length).toBe(1);
		expect(arrived[0].progress).toBe(1);
		expect(transport.totalInFlight).toBe(0);
	});
});

describe('PacketTransport — counting', () => {
	it('countOnEdge returns correct count per edge', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'p1', edgeId: 'e1' }));
		transport.send(makePacket({ id: 'p2', edgeId: 'e1' }));
		transport.send(makePacket({ id: 'p3', edgeId: 'e2' }));

		expect(transport.countOnEdge('e1')).toBe(2);
		expect(transport.countOnEdge('e2')).toBe(1);
		expect(transport.countOnEdge('e3')).toBe(0);
	});

	it('bytesOnEdge sums packet sizes correctly', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'p1', edgeId: 'e1', size: 4 }));
		transport.send(makePacket({ id: 'p2', edgeId: 'e1', size: 8 }));
		transport.send(makePacket({ id: 'p3', edgeId: 'e2', size: 2 }));

		expect(transport.bytesOnEdge('e1')).toBe(12);
		expect(transport.bytesOnEdge('e2')).toBe(2);
		expect(transport.bytesOnEdge('e3')).toBe(0);
	});

	it('totalInFlight tracks all packets', () => {
		const transport = new PacketTransport();
		expect(transport.totalInFlight).toBe(0);

		transport.send(makePacket({ id: 'p1' }));
		expect(transport.totalInFlight).toBe(1);

		transport.send(makePacket({ id: 'p2' }));
		expect(transport.totalInFlight).toBe(2);

		transport.send(makePacket({ id: 'p3', edgeId: 'e2' }));
		expect(transport.totalInFlight).toBe(3);
	});

	it('after arrival, counts decrease', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'p1', edgeId: 'e1', size: 4 }));
		transport.send(makePacket({ id: 'p2', edgeId: 'e1', size: 8 }));

		expect(transport.countOnEdge('e1')).toBe(2);
		expect(transport.bytesOnEdge('e1')).toBe(12);
		expect(transport.totalInFlight).toBe(2);

		// lan = 100ms; one full tick delivers both packets.
		const edges = [makeEdge({ id: 'e1', linkType: 'lan' })];
		transport.tick(100, makeLinks(edges));

		expect(transport.countOnEdge('e1')).toBe(0);
		expect(transport.bytesOnEdge('e1')).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('clear() removes everything', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'p1' }));
		transport.send(makePacket({ id: 'p2' }));
		transport.send(makePacket({ id: 'p3', edgeId: 'e2' }));

		expect(transport.totalInFlight).toBe(3);

		transport.clear();

		expect(transport.totalInFlight).toBe(0);
		expect(transport.countOnEdge('e1')).toBe(0);
		expect(transport.countOnEdge('e2')).toBe(0);
		expect(transport.inFlightPackets.length).toBe(0);
	});
});
