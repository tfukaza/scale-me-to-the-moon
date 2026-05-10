import { describe, it, expect } from 'vitest';
import { ServerNode } from '../../nodes/server';
import { LOOPBACK_IP } from '../../routing';
import type { NodeDef, EdgeDef, Packet, PacketMeta, RoutingRule } from '../../types';

/**
 * Loopback server rules — embedded DataStore writes/reads on 127.0.0.1.
 *
 *   POST /api/blog/upload + request -> write 127.0.0.1   (loopback)
 *   GET  /api/blog/read   + request -> query 127.0.0.1   (loopback)
 *   write_ack                       -> response 10.0.0.1 (client)
 *   query_response                  -> response 10.0.0.1 (client)
 */
const loopbackRules: RoutingRule[] = [
	{
		id: 'r-write',
		match: { httpMethod: 'POST', purpose: 'request' },
		action: { purpose: 'write', targetIp: LOOPBACK_IP },
	},
	{
		id: 'r-query',
		match: { httpMethod: 'GET', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP },
	},
	{
		id: 'r-respond-write',
		match: { purpose: 'write_ack' },
		action: { purpose: 'response', targetIp: '10.0.0.1' },
	},
	{
		id: 'r-respond-query',
		match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.0.1' },
	},
];

function makeServerDef(overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: 'server',
		type: 'server',
		label: 'Moonberry Pi',
		x: 0,
		y: 0,
		maxQueueSize: 10,
		cpuSpeed: 1000, // high speed so tasks finish quickly in tests
		routingRules: loopbackRules,
		connectionMode: 'direct',
		maxStoreBytes: 64,
		...overrides,
	};
}

function makeEdges(): EdgeDef[] {
	// Loopback scenario only needs the inbound client edge. There is no
	// outbound DB edge — the embedded store lives inside the server.
	return [
		{
			id: 'e-client-server',
			from: 'client',
			to: 'server',
			linkType: 'lan',
			fromAdapterSpeed: 64,
			toAdapterSpeed: 64,
			fromAdapterIp: '10.0.0.1',
			toAdapterIp: '10.0.0.2',
		},
	];
}

function makeRequestPacket(metaOverrides?: Partial<PacketMeta>): Packet {
	return {
		id: 'pkt-1',
		edgeId: 'e-client-server',
		progress: 1,
		direction: 'forward',
		size: 1,
		meta: {
			userRequestId: 'ur-1',
			requestType: 'upload_post',
			purpose: 'request',
			httpMethod: 'POST',
			endpoint: '/api/blog/upload',
			sourceEdgeId: 'e-client-server',
			dataKey: 'post-1',
			dataSize: 4,
			...metaOverrides,
		},
	};
}

function tickUntilEmit(node: ServerNode, edges: EdgeDef[], maxFrames = 200): ReturnType<ServerNode['computeTick']> {
	for (let i = 0; i < maxFrames; i++) {
		const results = node.computeTick(100, edges);
		if (results.length > 0) return results;
	}
	return [];
}

describe('ServerNode -- embedded loopback', () => {
	it('embedded write produces a single response emit and persists in the store', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		expect(node.store!.usedBytes).toBe(0);

		node.acceptPacket(makeRequestPacket({
			httpMethod: 'POST',
			endpoint: '/api/blog/upload',
			dataKey: 'post-1',
			dataSize: 4,
		}));

		const results = tickUntilEmit(node, edges);

		expect(results.length).toBe(1);
		const emit = results[0];
		expect(emit.edgeId).toBe('e-client-server');
		expect(emit.direction).toBe('reverse'); // back to client
		expect(emit.meta.purpose).toBe('response');
		expect(emit.meta.httpStatus).toBe(200);
		expect(node.store!.usedBytes).toBe(4);
		expect(node.totalDropped).toBe(0);
	});

	it('embedded query hit returns 200 response', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		// Pre-populate the store so the GET hits.
		node.store!.write('post-1', 4);

		node.acceptPacket(makeRequestPacket({
			userRequestId: 'ur-read',
			requestType: 'read_blog',
			httpMethod: 'GET',
			endpoint: '/api/blog/read',
			dataKey: 'post-1',
		}));

		const results = tickUntilEmit(node, edges);

		expect(results.length).toBe(1);
		expect(results[0].meta.purpose).toBe('response');
		expect(results[0].meta.httpStatus).toBe(200);
		expect(node.totalDropped).toBe(0);
	});

	it('embedded query miss returns 404 response, not a drop', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		// Empty store -- guaranteed miss
		node.acceptPacket(makeRequestPacket({
			userRequestId: 'ur-miss',
			requestType: 'read_blog',
			httpMethod: 'GET',
			endpoint: '/api/blog/read',
			dataKey: 'never-written',
		}));

		const results = tickUntilEmit(node, edges);

		expect(results.length).toBe(1);
		expect(results[0].meta.purpose).toBe('response');
		expect(results[0].meta.httpStatus).toBe(404);
		expect(node.totalDropped).toBe(0);
	});

	it('embedded query with undefined dataKey succeeds (collection read, 200)', () => {
		// A query with no specific dataKey is a collection-style read
		// (list_bloggers, search, etc. — agents issue these). The server
		// can't 404 it because there's no key to be missing. The read
		// still cost CPU cycles via the parseRequest + embeddedStoreOp
		// segment cost — that's all that matters at the simulation layer.
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		const pkt = makeRequestPacket({
			userRequestId: 'ur-no-key',
			requestType: 'read_blog',
			httpMethod: 'GET',
			endpoint: '/api/blog/read',
		});
		delete (pkt.meta as Partial<PacketMeta>).dataKey;
		node.acceptPacket(pkt);

		const results = tickUntilEmit(node, edges);

		expect(results.length).toBe(1);
		expect(results[0].meta.httpStatus).toBe(200);
		expect(node.totalDropped).toBe(0);
	});

	it('loopback rule with no matching response rule drops once', () => {
		// Only the request rule, not the write_ack rule
		const partialRules: RoutingRule[] = [
			{
				id: 'r-write-only',
				match: { purpose: 'request' },
				action: { purpose: 'write', targetIp: LOOPBACK_IP },
			},
		];
		const node = new ServerNode(makeServerDef({ routingRules: partialRules }));
		const edges = makeEdges();

		node.acceptPacket(makeRequestPacket());
		tickUntilEmit(node, edges);

		// One drop, not two — the original request rule succeeded; only the
		// missing response rule should count.
		expect(node.totalDropped).toBe(1);
	});

	it('loopback rule does not bump connection pool slots', () => {
		const node = new ServerNode(makeServerDef({
			connectionPools: { db: 5 }, // pool exists but loopback should not touch it
		}));
		const edges = makeEdges();

		const pool = node.pools.get('db');
		expect(pool).toBeDefined();
		expect(pool!.used).toBe(0);

		node.acceptPacket(makeRequestPacket());
		tickUntilEmit(node, edges);

		// Loopback flows skip the pool — there is no remote target and no
		// releasePoolSlot will ever fire. A bump would leak the slot forever.
		expect(pool!.used).toBe(0);
	});

	it('loopback uses embedded segment cost (parse + storeOp + buildResponse), no hibernation', () => {
		// Loopback path walks queue → trigger (4 cycles) → db (1
		// cycle, embedded store op runs inline) → ok (2 cycles) → done.
		// Total compute = 7 cycles. With the walker driving timing,
		// per-entity hops happen one-per-tick rather than collapsed
		// into a single tick, but the key invariant is the same: the
		// task completes within a few ticks, never hibernates, never
		// transitions to a `waiting` state.
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		node.acceptPacket(makeRequestPacket());
		const results = tickUntilEmit(node, edges);

		expect(results.length).toBeGreaterThanOrEqual(1);
		expect(results[0].meta.purpose).toBe('response');
		// No suspended visitors at any point — loopback never parks.
		expect(node.compute.suspendedTaskCount).toBe(0);
		// Drain remaining ticks; task should fully exit the walker.
		for (let i = 0; i < 10; i++) node.computeTick(100, edges);
		expect(node.compute.taskCount).toBe(0);
	});

	it('loopback with no DataStore configured drops the packet', () => {
		const node = new ServerNode(makeServerDef({ maxStoreBytes: undefined }));
		const edges = makeEdges();

		expect(node.store).toBeNull();

		node.acceptPacket(makeRequestPacket());
		tickUntilEmit(node, edges);

		expect(node.totalDropped).toBe(1);
	});

	it('per-rule maxThreads cap drops requests beyond the cap', () => {
		// CPU is slow so tasks don't complete within this test's tick window —
		// they pile up in the engine and we observe the cap.
		const cappedRules: RoutingRule[] = [
			{
				id: 'r-write-capped',
				match: { httpMethod: 'POST', purpose: 'request' },
				action: { purpose: 'write', targetIp: LOOPBACK_IP },
				maxThreads: 2,
			},
			{
				id: 'r-respond-write',
				match: { purpose: 'write_ack' },
				action: { purpose: 'response', targetIp: '10.0.0.1' },
			},
		];
		const node = new ServerNode(makeServerDef({
			routingRules: cappedRules,
			cpuSpeed: 1,    // very slow — tasks won't finish in this window
			maxQueueSize: 100,
		}));

		const accepted1 = node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-1' }));
		const accepted2 = node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-2' }));
		const accepted3 = node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-3' }));
		const accepted4 = node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-4' }));

		// First 2 fit under the cap. 3rd and 4th are dropped.
		expect(accepted1).toBe(true);
		expect(accepted2).toBe(true);
		expect(accepted3).toBe(false);
		expect(accepted4).toBe(false);

		expect(node.totalDropped).toBe(2);
		expect(node.compute.taskCount).toBe(2);
	});

	it('cap frees up after a task completes (counter reconciles from engine state)', () => {
		const cappedRules: RoutingRule[] = [
			{
				id: 'r-write-capped',
				match: { httpMethod: 'POST', purpose: 'request' },
				action: { purpose: 'write', targetIp: LOOPBACK_IP },
				maxThreads: 1,
			},
			{
				id: 'r-respond-write',
				match: { purpose: 'write_ack' },
				action: { purpose: 'response', targetIp: '10.0.0.1' },
			},
		];
		const node = new ServerNode(makeServerDef({ routingRules: cappedRules }));
		const edges = makeEdges();

		// Admit one — fills the single slot
		expect(node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-1' }))).toBe(true);
		// Second is rejected — slot full
		expect(node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-2' }))).toBe(false);

		// Drain the first task (completes in one tick at high cpuSpeed)
		const emits = tickUntilEmit(node, edges);
		expect(emits.length).toBe(1);

		// Slot is now free — third admit should succeed
		expect(node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-3' }))).toBe(true);
	});
});
