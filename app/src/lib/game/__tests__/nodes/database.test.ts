import { describe, it, expect } from 'vitest';
import { DatabaseNode } from '../../nodes/database';
import type { NodeDef, EdgeDef, Packet, PacketMeta } from '../../types';

function makeDbDef(overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: 'db',
		type: 'database',
		label: 'Database',
		x: 0,
		y: 0,
		maxQueueSize: 8,
		maxStoreBytes: 64,
		...overrides,
	};
}

function makeEdges(): EdgeDef[] {
	return [
		{
			id: 'e-server-db',
			from: 'server',
			to: 'db',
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
		edgeId: 'e-server-db',
		progress: 1,
		direction: 'forward',
		size: 4,
		meta: {
			userRequestId: 'ur-1',
			requestType: 'upload_post',
			purpose: 'write',
			dataKey: 'post-1',
			dataSize: 4,
			sourceEdgeId: 'e-server-db',
			...metaOverrides,
		},
	};
}

describe('DatabaseNode', () => {
	it('write stores entry in DataStore', () => {
		const node = new DatabaseNode(makeDbDef());
		const edges = makeEdges();
		const pkt = makePacket({ purpose: 'write', dataKey: 'post-1', dataSize: 4 });

		node.onPacketProcessed(pkt, edges);

		expect(node.store.has('post-1')).toBe(true);
		expect(node.store.usedBytes).toBe(4);
	});

	it('write responds with write_ack on arrival edge', () => {
		const node = new DatabaseNode(makeDbDef());
		const edges = makeEdges();
		const pkt = makePacket({ purpose: 'write', dataKey: 'post-1' });

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		expect(results[0].meta.purpose).toBe('write_ack');
		expect(results[0].edgeId).toBe('e-server-db');
		expect(results[0].direction).toBe('reverse');
	});

	it('query responds with query_response on arrival edge', () => {
		const node = new DatabaseNode(makeDbDef());
		const edges = makeEdges();
		const pkt = makePacket({
			purpose: 'query',
			dataKey: 'post-1',
			requestType: 'read_blog',
		});

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		expect(results[0].meta.purpose).toBe('query_response');
		expect(results[0].edgeId).toBe('e-server-db');
		expect(results[0].direction).toBe('reverse');
	});

	it('duplicate key write does not duplicate in store', () => {
		const node = new DatabaseNode(makeDbDef());
		const edges = makeEdges();

		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'post-1', dataSize: 4 }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'post-1', dataSize: 4 }), edges);

		expect(node.store.entryCount).toBe(1);
		expect(node.store.usedBytes).toBe(4);
	});

	it('writtenKeys set tracks unique keys', () => {
		const node = new DatabaseNode(makeDbDef());
		const edges = makeEdges();

		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'post-1' }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'post-2' }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'post-1' }), edges);

		expect(node.writtenKeys.size).toBe(2);
		expect(node.writtenKeys.has('post-1')).toBe(true);
		expect(node.writtenKeys.has('post-2')).toBe(true);
	});

	it('writtenKeys capped at 500', () => {
		const node = new DatabaseNode(makeDbDef({ maxStoreBytes: 99999 }));
		const edges = makeEdges();

		for (let i = 0; i < 510; i++) {
			node.onPacketProcessed(
				makePacket({ purpose: 'write', dataKey: `post-${i}`, dataSize: 1 }),
				edges,
			);
		}

		expect(node.writtenKeys.size).toBe(500);
		// The first 10 keys should have been evicted
		expect(node.writtenKeys.has('post-0')).toBe(false);
		expect(node.writtenKeys.has('post-9')).toBe(false);
		// The last 500 keys should still be present
		expect(node.writtenKeys.has('post-10')).toBe(true);
		expect(node.writtenKeys.has('post-509')).toBe(true);
	});

	it('store capacity: write evicts old entries when full', () => {
		// Store capacity = 16 bytes
		const node = new DatabaseNode(makeDbDef({ maxStoreBytes: 16 }));
		const edges = makeEdges();

		// Write 4 entries of 4 bytes each = 16 bytes (full)
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'a', dataSize: 4 }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'b', dataSize: 4 }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'c', dataSize: 4 }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'd', dataSize: 4 }), edges);
		expect(node.store.usedBytes).toBe(16);

		// Write one more -- should evict 'a' (FIFO)
		node.onPacketProcessed(makePacket({ purpose: 'write', dataKey: 'e', dataSize: 4 }), edges);

		expect(node.store.has('a')).toBe(false);
		expect(node.store.has('b')).toBe(true);
		expect(node.store.has('e')).toBe(true);
		expect(node.store.usedBytes).toBe(16);
	});

	it('response routes back via meta.sourceEdgeId', () => {
		const node = new DatabaseNode(makeDbDef());
		const secondEdge: EdgeDef = {
			id: 'e-cache-db',
			from: 'cache',
			to: 'db',
			linkType: 'lan',
			fromAdapterSpeed: 128,
			toAdapterSpeed: 128,
			fromAdapterIp: '10.0.2.1',
			toAdapterIp: '10.0.2.2',
		};
		const edges = [...makeEdges(), secondEdge];

		// Packet arrived on the second edge
		const pkt = makePacket({
			purpose: 'query',
			sourceEdgeId: 'e-cache-db',
		});

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		expect(results[0].edgeId).toBe('e-cache-db');
		expect(results[0].direction).toBe('reverse');
	});
});
