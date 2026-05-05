import { describe, it, expect } from 'vitest';
import { CacheNode } from '../../nodes/cache';
import type { NodeDef, EdgeDef, Packet, PacketMeta } from '../../types';

function makeCacheDef(overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: 'cache',
		type: 'cache',
		label: 'Cache',
		x: 0,
		y: 0,
		maxQueueSize: 16,
		maxStoreBytes: 32,
		...overrides,
	};
}

/**
 * Edge layout:
 *   server --[e-server-cache]--> cache --[e-cache-db]--> db
 */
function makeEdges(): EdgeDef[] {
	return [
		{
			id: 'e-server-cache',
			from: 'server',
			to: 'cache',
			linkType: 'lan',
			fromAdapterSpeed: 64,
			toAdapterSpeed: 128,
			fromAdapterIp: '10.0.1.1',
			toAdapterIp: '10.0.1.2',
		},
		{
			id: 'e-cache-db',
			from: 'cache',
			to: 'db',
			linkType: 'lan',
			fromAdapterSpeed: 128,
			toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.1',
			toAdapterIp: '10.0.2.2',
		},
	];
}

function makePacket(metaOverrides?: Partial<PacketMeta>): Packet {
	return {
		id: 'pkt-1',
		edgeId: 'e-server-cache',
		progress: 1,
		direction: 'forward',
		size: 1,
		meta: {
			userRequestId: 'ur-1',
			requestType: 'read_blog',
			purpose: 'query',
			dataKey: 'post-1',
			sourceEdgeId: 'e-server-cache',
			...metaOverrides,
		},
	};
}

describe('CacheNode', () => {
	it('cache miss: query forwarded to outgoing edge', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();
		const pkt = makePacket({ purpose: 'query', dataKey: 'post-1' });

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		expect(results[0].edgeId).toBe('e-cache-db');
		expect(results[0].direction).toBe('forward');
		expect(results[0].meta.purpose).toBe('query');
	});

	it('cache miss: missCount increments', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();

		expect(node.misses).toBe(0);

		node.onPacketProcessed(makePacket({ purpose: 'query', dataKey: 'post-1' }), edges);

		expect(node.misses).toBe(1);
		expect(node.hits).toBe(0);
	});

	it('cache hit: query_response returned on arrival edge', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();

		// Pre-populate the cache
		node.store.write('post-1', 4);

		const pkt = makePacket({ purpose: 'query', dataKey: 'post-1' });
		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(1);
		expect(results[0].edgeId).toBe('e-server-cache');
		expect(results[0].direction).toBe('reverse');
		expect(results[0].meta.purpose).toBe('query_response');
	});

	it('cache hit: hitCount increments', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();

		node.store.write('post-1', 4);

		expect(node.hits).toBe(0);

		node.onPacketProcessed(makePacket({ purpose: 'query', dataKey: 'post-1' }), edges);

		expect(node.hits).toBe(1);
		expect(node.misses).toBe(0);
	});

	it('query_response from DB: entry cached, forwarded to caller', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();

		// Simulate a query_response arriving from DB on e-cache-db
		const pkt = makePacket({
			purpose: 'query_response',
			dataKey: 'post-42',
			dataSize: 4,
			sourceEdgeId: 'e-cache-db',
		});

		const results = node.onPacketProcessed(pkt, edges);

		// Entry should now be cached
		expect(node.store.has('post-42')).toBe(true);

		// Response forwarded back to the caller (server) via e-server-cache
		expect(results).toHaveLength(1);
		expect(results[0].edgeId).toBe('e-server-cache');
		expect(results[0].direction).toBe('reverse');
		expect(results[0].meta.purpose).toBe('query_response');
	});

	it('LRU eviction: oldest entry evicted when capacity exceeded', () => {
		// 12 bytes capacity, each entry is 4 bytes => max 3 entries
		const node = new CacheNode(makeCacheDef({ maxStoreBytes: 12 }));
		const edges = makeEdges();

		// Populate cache with 3 entries via query_response
		for (const key of ['a', 'b', 'c']) {
			node.onPacketProcessed(
				makePacket({ purpose: 'query_response', dataKey: key, dataSize: 4, sourceEdgeId: 'e-cache-db' }),
				edges,
			);
		}
		expect(node.store.entryCount).toBe(3);

		// Read 'a' to make it recently used
		node.store.read('a');

		// Add 'd' -- should evict 'b' (LRU, since 'a' was refreshed)
		node.onPacketProcessed(
			makePacket({ purpose: 'query_response', dataKey: 'd', dataSize: 4, sourceEdgeId: 'e-cache-db' }),
			edges,
		);

		expect(node.store.has('b')).toBe(false); // evicted (LRU)
		expect(node.store.has('a')).toBe(true);  // refreshed by read
		expect(node.store.has('c')).toBe(true);
		expect(node.store.has('d')).toBe(true);
	});

	it('hit rate: correct after mixed hits and misses', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();

		// Pre-populate 'post-1'
		node.store.write('post-1', 4);

		// 2 hits
		node.onPacketProcessed(makePacket({ purpose: 'query', dataKey: 'post-1' }), edges);
		node.onPacketProcessed(makePacket({ purpose: 'query', dataKey: 'post-1' }), edges);
		// 1 miss
		node.onPacketProcessed(makePacket({ purpose: 'query', dataKey: 'post-2' }), edges);

		expect(node.hits).toBe(2);
		expect(node.misses).toBe(1);
		expect(node.hitRate).toBeCloseTo(2 / 3);
	});

	it('unknown purpose is dropped', () => {
		const node = new CacheNode(makeCacheDef());
		const edges = makeEdges();
		const pkt = makePacket({ purpose: 'write' as PacketMeta['purpose'] });

		expect(node.totalDropped).toBe(0);

		const results = node.onPacketProcessed(pkt, edges);

		expect(results).toHaveLength(0);
		expect(node.totalDropped).toBe(1);
	});
});
