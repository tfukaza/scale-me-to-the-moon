import { describe, it, expect } from 'vitest';
import { GatewayNode } from '../../nodes/gateway';
import type { NodeDef, EdgeDef, Packet, PacketMeta } from '../../types';

function makeGatewayDef(overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: 'gateway',
		type: 'gateway',
		label: 'Gateway',
		x: 0,
		y: 0,
		maxQueueSize: 20,
		...overrides,
	};
}

function makeEdges(): EdgeDef[] {
	return [
		{
			id: 'e-in',
			from: 'upstream',
			to: 'gateway',
			linkType: 'lan',
			fromAdapterSpeed: 64,
			toAdapterSpeed: 64,
			fromAdapterIp: '10.0.0.1',
			toAdapterIp: '10.0.0.2',
		},
		{
			id: 'e-out',
			from: 'gateway',
			to: 'downstream',
			linkType: 'lan',
			fromAdapterSpeed: 64,
			toAdapterSpeed: 64,
			fromAdapterIp: '10.0.1.1',
			toAdapterIp: '10.0.1.2',
		},
	];
}

function makePacket(metaOverrides?: Partial<PacketMeta>): Packet {
	return {
		id: 'pkt-1',
		edgeId: 'e-in',
		progress: 1,
		direction: 'forward',
		size: 1,
		meta: {
			userRequestId: 'ur-1',
			requestType: 'read_blog',
			purpose: 'request',
			httpMethod: 'GET',
			endpoint: '/api/blog/read',
			sourceEdgeId: 'e-in',
			...metaOverrides,
		},
	};
}

describe('GatewayNode -- passthrough', () => {
	it('request packet emits forward on outgoing edge', () => {
		const node = new GatewayNode(makeGatewayDef());
		const edges = makeEdges();
		const pkt = makePacket({ purpose: 'request' });

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		expect(results[0].edgeId).toBe('e-out');
		expect(results[0].direction).toBe('forward');
		expect(results[0].meta.purpose).toBe('request');
	});

	it('response packet emits reverse on incoming edge (NOT sourceEdgeId)', () => {
		const node = new GatewayNode(makeGatewayDef());
		const edges = makeEdges();
		// Response arrives on e-out (from downstream), sourceEdgeId = 'e-out'
		const pkt = makePacket({
			purpose: 'response',
			sourceEdgeId: 'e-out',
		});

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		// findReturnEdge looks for an edge where e.to === 'gateway' AND e.id !== 'e-out'
		// That matches 'e-in'
		expect(results[0].edgeId).toBe('e-in');
		expect(results[0].direction).toBe('reverse');
		expect(results[0].meta.purpose).toBe('response');
	});

	it('unknown purpose is dropped and totalDropped increments', () => {
		const node = new GatewayNode(makeGatewayDef());
		const edges = makeEdges();
		const pkt = makePacket({ purpose: 'query' as PacketMeta['purpose'] });

		expect(node.totalDropped).toBe(0);

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(0);
		expect(node.totalDropped).toBe(1);
	});

	it('no outgoing edge results in nothing emitted', () => {
		const node = new GatewayNode(makeGatewayDef());
		// Only provide the incoming edge, no outgoing edge
		const edges: EdgeDef[] = [
			{
				id: 'e-in',
				from: 'upstream',
				to: 'gateway',
				linkType: 'lan',
				fromAdapterSpeed: 64,
				toAdapterSpeed: 64,
				fromAdapterIp: '10.0.0.1',
				toAdapterIp: '10.0.0.2',
			},
		];
		const pkt = makePacket({ purpose: 'request' });

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(0);
		// Not a "drop" -- just no route available
		expect(node.totalDropped).toBe(0);
	});
});
