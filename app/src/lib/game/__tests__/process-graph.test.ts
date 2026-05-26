import { describe, it, expect } from 'vitest';
import { deriveProcessGraph, SHARED_QUEUE_ID } from '../process-graph';
import { basicBlogScenario } from '../scenarios/basic-blog';
import type { NodeDef } from '../types';

describe('deriveProcessGraph — Moonberry Pi (basic-blog)', () => {
	const serverDef = basicBlogScenario.nodes.find((n) => n.type === 'server')!;
	const graph = deriveProcessGraph(serverDef, basicBlogScenario.edges);
	const pipelines = graph.pipelines;

	// Pick representative pipelines for shape assertions.
	const publishPostPipe = pipelines.find((p) => p.ruleId === 'rule-publish-post')!;
	const fetchPostPipe = pipelines.find((p) => p.ruleId === 'rule-fetch-post')!;

	it('produces one pipeline per request rule (8 for Moonberry Pi)', () => {
		expect(pipelines.length).toBe(8);
		expect(pipelines.map((p) => p.ruleId).sort()).toEqual([
			'rule-claim-blogger',
			'rule-fetch-feed',
			'rule-fetch-post',
			'rule-list-bloggers',
			'rule-login',
			'rule-publish-post',
			'rule-register',
			'rule-search',
		]);
	});

	it('attaches the trigger method/endpoint from the matched rule', () => {
		expect(publishPostPipe.trigger).toEqual({ httpMethod: 'POST', endpoint: '/api/posts' });
		expect(fetchPostPipe.trigger).toEqual({ httpMethod: 'GET', endpoint: '/api/posts' });
	});

	it('builds a two-segment loopback shape (parse + respond) with fields fanning trigger → embedded-db', () => {
		// Moonberry Pi has a real DB edge → two compute segments
		// hibernating across the DB hop. Sync handleLoopback fallback
		// (no real edge) collapses to one segment; that's covered
		// elsewhere.
		expect(publishPostPipe.segments.length).toBe(2);

		// 3 nodes per pipeline: trigger (carries fields), embedded-db
		// (absorbs Build Query template + On Response sublabel), ok.
		// The shared queue is in graph.sharedNodes; the response leg
		// back to the boundary adapter is rendered as an overlay Link
		// in the GameRenderer (not part of the process graph data).
		expect(publishPostPipe.nodes.length).toBe(3);
		const types = publishPostPipe.nodes.map((n) => n.type);
		expect(types).toEqual(['trigger', 'embedded-db', 'ok']);
	});

	it('exposes a single shared server-wide queue (no inner adapter)', () => {
		// One shared node now: just the queue-buffer. The simulation has
		// one network adapter per server; the UI materialises that as
		// the boundary adapter on the container's perimeter — there is
		// no second "inner" adapter inside the process graph.
		expect(graph.sharedNodes.length).toBe(1);
		const queue = graph.sharedNodes.find((n) => n.id === SHARED_QUEUE_ID);
		expect(queue).toBeDefined();
		expect(queue?.type).toBe('queue-buffer');

		// Every pipeline's request leg starts at the queue.
		for (const p of pipelines) {
			expect(p.connections.find((c) => c.from === SHARED_QUEUE_ID)).toBeDefined();
		}
		// No shared decoration connections any more — the old
		// adapter→queue line is gone with the inner adapter.
		expect(graph.sharedConnections ?? []).toEqual([]);
	});

	it('trigger carries the field list (write: 4 blog fields, query: single key)', () => {
		const writeTrigger = publishPostPipe.nodes.find((n) => n.type === 'trigger')!;
		expect(writeTrigger.meta?.fields).toEqual(['title', 'body', 'author', 'thumb']);

		const queryTrigger = fetchPostPipe.nodes.find((n) => n.type === 'trigger')!;
		expect(queryTrigger.meta?.fields).toEqual(['key']);
	});

	it('embedded-db absorbs the build-query template and the on-response ack purpose', () => {
		const writeDb = publishPostPipe.nodes.find((n) => n.type === 'embedded-db')!;
		expect(writeDb.meta?.fields).toEqual(['title', 'body', 'author', 'thumb']);
		expect(writeDb.meta?.query).toBe('INSERT INTO posts');
		expect(writeDb.sublabel).toBe('write_ack');

		const queryDb = fetchPostPipe.nodes.find((n) => n.type === 'embedded-db')!;
		expect(queryDb.meta?.query).toBe('SELECT FROM posts');
		expect(queryDb.sublabel).toBe('query_response');
	});

	it('write pipelines declare a fan-out band over the trigger→embedded-db lanes', () => {
		const seg = publishPostPipe.segments[0];
		expect(seg.fanOuts).toBeDefined();
		expect(seg.fanOuts!.length).toBe(1);
		const fanOut = seg.fanOuts![0];
		// firstFieldConnIdx is now the first entry of the spine (queue→trigger
		// is no longer in the segment), so fan-out anchors at position 0.
		expect(fanOut.spineConnectionPosition).toBe(0);
		expect(fanOut.sisterConnectionIndices.length).toBe(3);
	});

	it('write pipelines have one parallel trigger→embedded-db connection per field', () => {
		const trigger = publishPostPipe.nodes.find((n) => n.type === 'trigger')!;
		const db = publishPostPipe.nodes.find((n) => n.type === 'embedded-db')!;
		const fieldConns = publishPostPipe.connections.filter(
			(c) => c.from === trigger.id && c.to === db.id,
		);
		expect(fieldConns.length).toBe(4);
		for (let i = 0; i < 4; i++) {
			expect(fieldConns[i].fromPort).toBe(`right-${i}`);
			expect(fieldConns[i].toPort).toBe(`left-${i}`);
			expect(fieldConns[i].dotType).toBe('fields');
		}
	});

	it('marks the embedded-db node label according to action.purpose (write vs query)', () => {
		const writeDb = publishPostPipe.nodes.find((n) => n.type === 'embedded-db')!;
		const queryDb = fetchPostPipe.nodes.find((n) => n.type === 'embedded-db')!;
		expect(writeDb.label).toBe('Write');
		expect(queryDb.label).toBe('Read');
	});

	it('splits each pipeline into two compute segments — parseRequest (segment 0) and processDbResponse + buildResponse (segment 1)', () => {
		// Moonberry Pi has a real DB edge → two-segment process model.
		// The two segments compete for vHz separately: segment 0 burns
		// while parsing the request, the task hibernates while the DB
		// op runs off-CPU, then segment 1 burns processing the return
		// + building the 200 OK. Embedded store op cost lives on the
		// DB node, not the server.
		for (const p of pipelines) {
			expect(p.segments).toHaveLength(2);
			expect(p.segments[0].totalCost).toBe(4); // parseRequest
			expect(p.segments[1].totalCost).toBe(4); // processDbResponse + buildResponse
		}
	});

	// Phase-range tests removed — the walker now drives dot positions
	// per-entity, so per-segment phase metadata (`PhaseRangeDef`,
	// `parse|waiting|respond` polyline slicing) is no longer part of
	// the process-graph contract. See `pipeline-walker.test.ts` for
	// the replacement coverage (constant per-link traversal time;
	// parked nodes; resume-from-waiting).

	it('segment 0 spine = trigger→db (first field lane); segment 1 spine = db→ok', () => {
		// Total connections in a write pipeline:
		// queue→trigger, 4 field lanes (trigger→db), db→ok = 6.
		expect(publishPostPipe.connections.length).toBe(6);

		const [parseSeg, respondSeg] = publishPostPipe.segments;
		// Segment 0 (parse): just the first trigger→db field lane;
		// the other 3 field lanes are sister fan-outs, not spine.
		expect(parseSeg.connectionIndices).toEqual([1]);
		// Segment 1 (respond): the db→ok wire.
		expect(respondSeg.connectionIndices).toEqual([5]);
	});

	it('positions pipelines in stacked rows (8 distinct y bands)', () => {
		const ys = pipelines.map((p) => p.nodes.find((n) => n.type === 'trigger')!.y);
		expect(new Set(ys).size).toBe(8);
	});

	it('uses unique node ids across pipelines (no collisions in the same canvas)', () => {
		const allIds = [
			...graph.sharedNodes.map((n) => n.id),
			...pipelines.flatMap((p) => p.nodes.map((n) => n.id)),
		];
		expect(new Set(allIds).size).toBe(allIds.length);
	});

	it('returns an empty graph for non-server nodes', () => {
		const internet = basicBlogScenario.nodes.find((n) => n.type === 'internet')!;
		const result = deriveProcessGraph(internet, basicBlogScenario.edges);
		expect(result.pipelines).toEqual([]);
		expect(result.sharedNodes).toEqual([]);
	});

	it('returns an empty graph for a server with no routing rules', () => {
		const stripped: NodeDef = { ...serverDef, routingRules: [] };
		const result = deriveProcessGraph(stripped, basicBlogScenario.edges);
		expect(result.pipelines).toEqual([]);
		expect(result.sharedNodes).toEqual([]);
	});

	it('shared queue is vertically centered across the pipeline rows', () => {
		const queue = graph.sharedNodes.find((n) => n.id === SHARED_QUEUE_ID)!;
		const triggerYs = pipelines.map((p) => p.nodes.find((n) => n.type === 'trigger')!.y);
		const expectedY = (Math.min(...triggerYs) + Math.max(...triggerYs)) / 2;
		expect(queue.y).toBe(expectedY);
	});
});
