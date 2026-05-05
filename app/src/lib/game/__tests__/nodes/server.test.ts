import { describe, it, expect } from 'vitest';
import { ServerNode } from '../../nodes/server';
import type { NodeDef, EdgeDef, Packet, PacketMeta, RoutingRule } from '../../types';

/**
 * Server routing rules:
 *   - request (POST /api/blog/upload) -> write to DB at 10.0.2.2
 *   - request (GET /api/blog/read)    -> query DB at 10.0.2.2
 *   - query_response                  -> response back to gateway at 10.0.0.1
 *   - write_ack                       -> response back to gateway at 10.0.0.1
 */
const serverRules: RoutingRule[] = [
	{
		id: 'r-write',
		match: { httpMethod: 'POST', purpose: 'request' },
		action: { purpose: 'write', targetIp: '10.0.2.2' },
	},
	{
		id: 'r-query',
		match: { httpMethod: 'GET', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.2.2' },
	},
	{
		id: 'r-respond-query',
		match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.0.1' },
	},
	{
		id: 'r-respond-write',
		match: { purpose: 'write_ack' },
		action: { purpose: 'response', targetIp: '10.0.0.1' },
	},
];

function makeServerDef(overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: 'server',
		type: 'server',
		label: 'Server',
		x: 0,
		y: 0,
		maxQueueSize: 10,
		cpuSpeed: 100, // high speed so tasks finish quickly in tests
		routingRules: serverRules,
		connectionMode: 'direct',
		...overrides,
	};
}

/**
 * Edge layout:
 *   gateway --[e-gw-server]--> server --[e-server-db]--> db
 *
 *   gateway adapter IP: 10.0.0.1 (fromAdapterIp on e-gw-server, reachable via reverse)
 *   server adapter IPs: 10.0.0.2 (toAdapterIp on e-gw-server), 10.0.2.1 (fromAdapterIp on e-server-db)
 *   db adapter IP: 10.0.2.2 (toAdapterIp on e-server-db, reachable via forward)
 */
function makeEdges(): EdgeDef[] {
	return [
		{
			id: 'e-gw-server',
			from: 'gateway',
			to: 'server',
			linkType: 'lan',
			fromAdapterSpeed: 64,
			toAdapterSpeed: 64,
			fromAdapterIp: '10.0.0.1',
			toAdapterIp: '10.0.0.2',
		},
		{
			id: 'e-server-db',
			from: 'server',
			to: 'db',
			linkType: 'lan',
			fromAdapterSpeed: 64,
			toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.1',
			toAdapterIp: '10.0.2.2',
		},
	];
}

function makeRequestPacket(metaOverrides?: Partial<PacketMeta>): Packet {
	return {
		id: 'pkt-1',
		edgeId: 'e-gw-server',
		progress: 1,
		direction: 'forward',
		size: 1,
		meta: {
			userRequestId: 'ur-1',
			requestType: 'read_blog',
			purpose: 'request',
			httpMethod: 'GET',
			endpoint: '/api/blog/read',
			sourceEdgeId: 'e-gw-server',
			...metaOverrides,
		},
	};
}

function tickUntilEmit(node: ServerNode, edges: EdgeDef[], maxFrames = 200): ReturnType<ServerNode['computeTick']> {
	// Tick with 100ms per frame until something is emitted or maxFrames reached
	for (let i = 0; i < maxFrames; i++) {
		const results = node.computeTick(100, edges);
		if (results.length > 0) return results;
	}
	return [];
}

describe('ServerNode -- routing', () => {
	it('matches routing rule and emits to correct target IP', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		// Accept a GET request -- should route to query on DB
		node.acceptPacket(makeRequestPacket({ httpMethod: 'GET', purpose: 'request' }));

		const results = tickUntilEmit(node, edges);

		expect(results.length).toBeGreaterThanOrEqual(1);
		const emit = results[0];
		expect(emit.edgeId).toBe('e-server-db');
		expect(emit.direction).toBe('forward');
		expect(emit.meta.purpose).toBe('query');
	});

	it('no matching rule results in dropped packet', () => {
		// Server with no routing rules
		const node = new ServerNode(makeServerDef({ routingRules: [] }));
		const edges = makeEdges();

		node.acceptPacket(makeRequestPacket());
		tickUntilEmit(node, edges);

		expect(node.totalDropped).toBeGreaterThanOrEqual(1);
	});

	it('unresolvable target IP results in dropped packet', () => {
		const badRules: RoutingRule[] = [
			{
				id: 'r-bad',
				match: { purpose: 'request' },
				action: { purpose: 'query', targetIp: '99.99.99.99' }, // no edge has this IP
			},
		];
		const node = new ServerNode(makeServerDef({ routingRules: badRules }));
		const edges = makeEdges();

		node.acceptPacket(makeRequestPacket());
		tickUntilEmit(node, edges);

		expect(node.totalDropped).toBeGreaterThanOrEqual(1);
	});

	it('response rule sets httpStatus = 200', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		// Feed a query_response to trigger the respond phase
		const dbResponse = makeRequestPacket({
			userRequestId: 'ur-standalone',
			purpose: 'query_response',
			sourceEdgeId: 'e-server-db',
		});
		node.acceptPacket(dbResponse);

		const results = tickUntilEmit(node, edges);

		expect(results.length).toBeGreaterThanOrEqual(1);
		const emit = results[0];
		expect(emit.meta.purpose).toBe('response');
		expect(emit.meta.httpStatus).toBe(200);
	});
});

describe('ServerNode -- compute model', () => {
	it('acceptPacket adds task to ComputeEngine', () => {
		const node = new ServerNode(makeServerDef());

		expect(node.compute.taskCount).toBe(0);

		node.acceptPacket(makeRequestPacket());

		expect(node.compute.taskCount).toBe(1);
	});

	it('computeTick returns emit results when parse phase completes', () => {
		const node = new ServerNode(makeServerDef({ cpuSpeed: 1000 }));
		const edges = makeEdges();

		node.acceptPacket(makeRequestPacket());

		// With cpuSpeed=1000, parse cost of 7 (4 parse + 3 connection setup) should
		// finish within a couple of 100ms frames
		const results = tickUntilEmit(node, edges);

		expect(results.length).toBeGreaterThanOrEqual(1);
		expect(results[0].meta.purpose).toBe('query');
	});

	it('acceptPacket with query_response (standalone) creates respond-phase task', () => {
		const node = new ServerNode(makeServerDef({ cpuSpeed: 1000 }));
		const edges = makeEdges();

		// Send a standalone query_response (no prior parse phase waiting for it).
		// This simulates a DB response arriving for a request that already timed
		// out or was dropped. handleDbResponse falls through to creating a new task.
		const dbResponse = makeRequestPacket({
			userRequestId: 'ur-standalone-resp',
			purpose: 'query_response',
			sourceEdgeId: 'e-server-db',
		});
		const accepted = node.acceptPacket(dbResponse);
		expect(accepted).toBe(true);

		// A respond-phase task should now exist in the compute engine
		expect(node.compute.taskCount).toBe(1);

		// Tick until the respond phase completes and emits an HTTP response
		const respondResults = tickUntilEmit(node, edges);
		expect(respondResults.length).toBeGreaterThanOrEqual(1);
		expect(respondResults[0].meta.purpose).toBe('response');
		expect(respondResults[0].meta.httpStatus).toBe(200);
	});

	it('pool.used increments on query/write emit', () => {
		const node = new ServerNode(makeServerDef({
			cpuSpeed: 1000,
			connectionPools: { db: 5 },
		}));
		const edges = makeEdges();

		const pool = node.pools.get('db');
		expect(pool).toBeDefined();
		expect(pool!.used).toBe(0);

		node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-pool' }));
		tickUntilEmit(node, edges);

		expect(pool!.used).toBe(1);
	});

	it('acceptPacket returns false when compute engine is full', () => {
		// maxQueueSize = 2 means only 2 concurrent tasks
		const node = new ServerNode(makeServerDef({ maxQueueSize: 2 }));

		expect(node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-a' }))).toBe(true);
		expect(node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-b' }))).toBe(true);
		expect(node.acceptPacket(makeRequestPacket({ userRequestId: 'ur-c' }))).toBe(false);

		expect(node.totalDropped).toBeGreaterThanOrEqual(1);
	});
});
