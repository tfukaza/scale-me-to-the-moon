import { describe, it, expect } from 'vitest';
import { PacketTransport } from '../transport';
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
		latency: 1000,
		fromAdapterSpeed: 64,
		toAdapterSpeed: 64,
		fromAdapterIp: '10.0.0.1',
		toAdapterIp: '10.0.0.2',
		...overrides,
	};
}

describe('PacketTransport — basic movement', () => {
	it('packet at progress 0 moves toward 1 based on edge latency', () => {
		const transport = new PacketTransport();
		const pkt = makePacket();
		transport.send(pkt);

		const edges = [makeEdge({ latency: 1000 })];
		transport.tick(100, edges); // 100ms on 1000ms edge -> progress = 0.1

		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(0.1, 10);
	});

	it('packet with latency 1000: after 500ms dt, progress = 0.5', () => {
		const transport = new PacketTransport();
		const pkt = makePacket();
		transport.send(pkt);

		const edges = [makeEdge({ latency: 1000 })];
		transport.tick(500, edges);

		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(0.5, 10);
	});

	it('packet arrives (progress >= 1) and is returned', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ latency: 1000 })];
		const arrived = transport.tick(1000, edges);

		expect(arrived.length).toBe(1);
		expect(arrived[0].id).toBe('test-pkt');
		expect(arrived[0].progress).toBe(1);
	});

	it('arrived packet is removed from inFlightPackets', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ latency: 1000 })];
		transport.tick(1000, edges);

		expect(transport.inFlightPackets.length).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('multiple packets on same edge move independently', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'pkt-1', progress: 0 }));
		transport.send(makePacket({ id: 'pkt-2', progress: 0 }));

		const edges = [makeEdge({ latency: 1000 })];
		transport.tick(300, edges); // 300ms -> progress = 0.3

		expect(transport.inFlightPackets.length).toBe(2);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(0.3, 10);
		expect(transport.inFlightPackets[1].progress).toBeCloseTo(0.3, 10);
	});
});

describe('PacketTransport — different latencies', () => {
	it('fast edge (100ms): packet arrives quickly', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ edgeId: 'fast' }));

		const edges = [makeEdge({ id: 'fast', latency: 100 })];
		const arrived = transport.tick(100, edges);

		expect(arrived.length).toBe(1);
	});

	it('slow edge (3600ms): packet takes many frames', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ edgeId: 'slow' }));

		const edges = [makeEdge({ id: 'slow', latency: 3600 })];

		// After 1000ms: progress = 1000/3600 ~= 0.278
		transport.tick(1000, edges);
		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBeCloseTo(1000 / 3600, 5);

		// After another 1000ms: progress ~= 0.556
		transport.tick(1000, edges);
		expect(transport.inFlightPackets.length).toBe(1);

		// After another 1000ms: progress ~= 0.833
		transport.tick(1000, edges);
		expect(transport.inFlightPackets.length).toBe(1);

		// After another 1000ms: progress ~= 1.111 -> arrives
		const arrived = transport.tick(1000, edges);
		expect(arrived.length).toBe(1);
		expect(transport.inFlightPackets.length).toBe(0);
	});

	it('packets on different edges arrive at different times', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'fast-pkt', edgeId: 'fast' }));
		transport.send(makePacket({ id: 'slow-pkt', edgeId: 'slow' }));

		const edges = [
			makeEdge({ id: 'fast', latency: 200 }),
			makeEdge({ id: 'slow', latency: 1000 }),
		];

		// After 200ms: fast arrives, slow at 0.2
		const arrived1 = transport.tick(200, edges);
		expect(arrived1.length).toBe(1);
		expect(arrived1[0].id).toBe('fast-pkt');
		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].id).toBe('slow-pkt');

		// After 800ms more: slow arrives (total 1000ms)
		const arrived2 = transport.tick(800, edges);
		expect(arrived2.length).toBe(1);
		expect(arrived2[0].id).toBe('slow-pkt');
		expect(transport.inFlightPackets.length).toBe(0);
	});
});

describe('PacketTransport — edge cases', () => {
	it('tick with dt=0: nothing moves', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ latency: 1000 })];
		const arrived = transport.tick(0, edges);

		expect(arrived.length).toBe(0);
		expect(transport.inFlightPackets.length).toBe(1);
		expect(transport.inFlightPackets[0].progress).toBe(0);
	});

	it('tick with very large dt: all packets arrive in one tick', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ id: 'p1', edgeId: 'e1' }));
		transport.send(makePacket({ id: 'p2', edgeId: 'e2' }));
		transport.send(makePacket({ id: 'p3', edgeId: 'e3' }));

		const edges = [
			makeEdge({ id: 'e1', latency: 100 }),
			makeEdge({ id: 'e2', latency: 5000 }),
			makeEdge({ id: 'e3', latency: 10000 }),
		];

		const arrived = transport.tick(100000, edges); // 100 seconds
		expect(arrived.length).toBe(3);
		expect(transport.totalInFlight).toBe(0);
	});

	it('unknown edgeId: packet is silently removed (not leaked)', () => {
		const transport = new PacketTransport();
		transport.send(makePacket({ edgeId: 'nonexistent-edge' }));

		// Provide edges that don't include 'nonexistent-edge'
		const edges = [makeEdge({ id: 'e1', latency: 1000 })];
		const arrived = transport.tick(100, edges);

		// Packet with unknown edge should be removed (not in arrived, not in flight)
		expect(arrived.length).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('empty transport: tick returns empty array', () => {
		const transport = new PacketTransport();
		const edges = [makeEdge()];
		const arrived = transport.tick(100, edges);

		expect(arrived.length).toBe(0);
		expect(transport.totalInFlight).toBe(0);
	});

	it('send then immediately tick with enough dt: packet arrives', () => {
		const transport = new PacketTransport();
		transport.send(makePacket());

		const edges = [makeEdge({ latency: 500 })];
		const arrived = transport.tick(500, edges);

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

		// Deliver all packets
		const edges = [makeEdge({ id: 'e1', latency: 100 })];
		transport.tick(100, edges);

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
