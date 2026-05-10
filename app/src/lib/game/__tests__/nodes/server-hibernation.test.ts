/**
 * Verifies the external-DB hibernation behavior described in
 * docs/game/infrastructure.md §"What Consumes CPU vs What Doesn't":
 *
 *   | Activity                        | Sync thread          | Async coroutine     |
 *   | Waiting for DB response         | Consumes cycles      | Does NOT consume    |
 *
 * In async mode, a thread that has emitted a query releases its CPU share
 * so another in-flight request can run while the first awaits a response.
 * In sync mode, the thread stays "occupied" — slot blocked, cycles wasted
 * on the wait.
 *
 * Both modes are now wired end-to-end: tick() returns finished tasks WITHOUT
 * removing them, the orchestrator (ServerNode) transitions them to
 * suspended/waiting as needed, and removeCompletedTasks() compacts only
 * truly-done tasks.
 */

import { describe, it, expect } from 'vitest';
import { ServerNode } from '../../nodes/server';
import type { NodeDef, EdgeDef, Packet, PacketMeta, RoutingRule } from '../../types';

const dbRules: RoutingRule[] = [
	{
		id: 'r-write',
		match: { httpMethod: 'POST', purpose: 'request' },
		action: { purpose: 'write', targetIp: '10.0.2.2' },
	},
	{
		id: 'r-respond-write',
		match: { purpose: 'write_ack' },
		action: { purpose: 'response', targetIp: '10.0.0.1' },
	},
];

function makeServerDef(overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: 'server', type: 'server', label: 'Server',
		x: 0, y: 0,
		maxQueueSize: 4,
		cpuSpeed: 1000,
		routingRules: dbRules,
		connectionMode: 'pool-async',
		connectionPools: { db: 4 },
		...overrides,
	};
}

function makeEdges(): EdgeDef[] {
	return [
		{
			id: 'e-gw-server', from: 'gateway', to: 'server',
			linkType: 'lan', fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.0.1', toAdapterIp: '10.0.0.2',
		},
		{
			id: 'e-server-db', from: 'server', to: 'db',
			linkType: 'lan', fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.1', toAdapterIp: '10.0.2.2',
		},
	];
}

function makeRequest(metaOverrides?: Partial<PacketMeta>): Packet {
	return {
		id: 'pkt', edgeId: 'e-gw-server', progress: 1, direction: 'forward', size: 1,
		meta: {
			userRequestId: 'ur-1', requestType: 'upload_post',
			purpose: 'request', httpMethod: 'POST', endpoint: '/api/blog/upload',
			sourceEdgeId: 'e-gw-server', dataKey: 'k-1', dataSize: 4,
			...metaOverrides,
		},
	};
}

function makeAck(userRequestId: string): Packet {
	return {
		id: `ack-${userRequestId}`, edgeId: 'e-server-db', progress: 1, direction: 'reverse', size: 1,
		meta: {
			userRequestId, requestType: 'upload_post',
			purpose: 'write_ack', httpMethod: 'POST', endpoint: '/api/blog/upload',
			sourceEdgeId: 'e-server-db', dataKey: `k-${userRequestId}`, dataSize: 4,
		},
	};
}

/** Tick until at least one emit happens, returning the emit list. */
function tickUntilEmit(node: ServerNode, edges: EdgeDef[], maxFrames = 200): ReturnType<ServerNode['computeTick']> {
	for (let i = 0; i < maxFrames; i++) {
		const results = node.computeTick(100, edges);
		if (results.length > 0) return results;
	}
	return [];
}

describe('External DB hibernation (per docs/game/infrastructure.md)', () => {
	it('async mode: task stays in the engine as "suspended" while awaiting the DB', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		node.acceptPacket(makeRequest());
		expect(node.compute.taskCount).toBe(1);

		const emits = tickUntilEmit(node, edges);
		expect(emits.length).toBe(1);
		expect(emits[0].meta.purpose).toBe('write');

		// Task is still in the engine, but suspended — not consuming budget.
		expect(node.compute.taskCount).toBe(1);
		expect(node.compute.suspendedTaskCount).toBe(1);
		expect(node.compute.activeTaskCount).toBe(0);
	});

	it('DB response wakes the suspended task and the response phase emits an HTTP response', () => {
		const node = new ServerNode(makeServerDef());
		const edges = makeEdges();

		node.acceptPacket(makeRequest({ userRequestId: 'ur-1' }));
		tickUntilEmit(node, edges); // drain parse phase, task is now suspended

		// DB response arrives.
		node.acceptPacket(makeAck('ur-1'));

		// Task is now active again (in respond phase).
		const respondEmits = tickUntilEmit(node, edges);
		expect(respondEmits.length).toBe(1);
		expect(respondEmits[0].meta.purpose).toBe('response');
		expect(respondEmits[0].meta.httpStatus).toBe(200);
		expect(node.compute.taskCount).toBe(0); // fully done
	});
});

describe('Concurrency under extreme network latency (async vs sync)', () => {
	// This is the user-requested demo. We stage a server with maxThreads = 4
	// and 4 concurrent requests. Each request emits a DB query; the "DB" is
	// modelled as never responding within the test window (extreme latency).
	// The question: while the threads are waiting, can another request still
	// pick up CPU?

	function makeMultiRequest(id: string): Packet {
		return makeRequest({ userRequestId: id, dataKey: `k-${id}` });
	}

	it('ASYNC mode: 4 in-flight queries leave CPU free — a 5th request still gets to run', () => {
		const node = new ServerNode(makeServerDef({
			maxQueueSize: 5, // engine can hold up to 5 tasks at once
			connectionMode: 'pool-async',
			routingRules: [
				{ ...dbRules[0], maxThreads: 16 }, // don't trip the per-rule cap
				dbRules[1],
			],
		}));
		const edges = makeEdges();

		// 4 concurrent requests — all enter parse phase, all emit queries.
		for (let i = 1; i <= 4; i++) {
			expect(node.acceptPacket(makeMultiRequest(`ur-${i}`))).toBe(true);
		}

		// Drain enough ticks for all 4 parse phases to finish and suspend.
		for (let frame = 0; frame < 200; frame++) node.computeTick(100, edges);
		expect(node.compute.suspendedTaskCount).toBe(4);
		expect(node.compute.activeTaskCount).toBe(0);

		// 5th request comes in. CPU is fully unused (all 4 tasks suspended).
		// A new task can be admitted AND will progress every frame.
		expect(node.acceptPacket(makeMultiRequest('ur-5'))).toBe(true);
		expect(node.compute.activeTaskCount).toBe(1); // the new one is the only active
		expect(node.compute.suspendedTaskCount).toBe(4);

		// And it actually finishes — full CPU budget for one task = fast progress.
		const newEmits = tickUntilEmit(node, edges);
		expect(newEmits.length).toBe(1);
		expect(newEmits[0].meta.purpose).toBe('write'); // 5th request emits its own query
	});

	it('SYNC mode: 4 in-flight queries pin CPU — added requests starve until threads free', () => {
		// Sync threads "consume cycles" while waiting (cyclesRemaining=Infinity,
		// state stays 'active'). The CPU budget is split across them and they
		// never finish — a new request would share what's left of the budget,
		// but since each existing thread is unkillable until its DB response
		// arrives, throughput collapses.
		const node = new ServerNode(makeServerDef({
			maxQueueSize: 5,
			connectionMode: 'pool-sync',
			routingRules: [
				{ ...dbRules[0], maxThreads: 16 },
				dbRules[1],
			],
		}));
		const edges = makeEdges();

		for (let i = 1; i <= 4; i++) {
			expect(node.acceptPacket(makeMultiRequest(`ur-${i}`))).toBe(true);
		}

		for (let frame = 0; frame < 200; frame++) node.computeTick(100, edges);

		// All 4 are still 'active' (sync waiting), eating CPU budget.
		expect(node.compute.suspendedTaskCount).toBe(0);
		expect(node.compute.activeTaskCount).toBe(4);

		// 5th request lands — it shares CPU with the 4 zombies. With cpuSpeed=1000
		// and 5-way split, each task gets 200 cycles/sec; the new task's parseRequest
		// = 4 cycles finishes quickly, but then it tries to query and itself joins
		// the zombie pile. So a query DOES emit (sync mode is still functional in
		// the limited sense that requests can flow in and out). The point is that
		// the zombies never go away on their own — the saturation persists.
		expect(node.acceptPacket(makeMultiRequest('ur-5'))).toBe(true);

		// Drain — confirm the 4 originals are still there (still 'active', stuck).
		for (let frame = 0; frame < 200; frame++) node.computeTick(100, edges);
		// At least the 4 originals remain stuck. The 5th may have emitted and
		// joined them, or may still be parsing — what matters is none of the
		// zombies have left.
		expect(node.compute.activeTaskCount).toBeGreaterThanOrEqual(4);
	});

	it('ASYNC mode: DB responses wake the right tasks in order — full round-trip works', () => {
		const node = new ServerNode(makeServerDef({
			maxQueueSize: 4,
			routingRules: [
				{ ...dbRules[0], maxThreads: 16 },
				dbRules[1],
			],
		}));
		const edges = makeEdges();

		// 3 requests in flight, all suspended on DB.
		for (let i = 1; i <= 3; i++) {
			node.acceptPacket(makeMultiRequest(`ur-${i}`));
		}
		for (let frame = 0; frame < 200; frame++) node.computeTick(100, edges);
		expect(node.compute.suspendedTaskCount).toBe(3);

		// Acks arrive out of order. Each one wakes its corresponding task, which
		// then finishes the respond phase and emits an HTTP response.
		const responsesOut: string[] = [];
		const order = ['ur-2', 'ur-1', 'ur-3'];
		for (const id of order) {
			node.acceptPacket(makeAck(id));
			const emits = tickUntilEmit(node, edges);
			expect(emits.length).toBe(1);
			expect(emits[0].meta.purpose).toBe('response');
			expect(emits[0].meta.userRequestId).toBe(id);
			responsesOut.push(emits[0].meta.userRequestId);
		}

		expect(responsesOut).toEqual(['ur-2', 'ur-1', 'ur-3']);
		expect(node.compute.taskCount).toBe(0);
	});
});
