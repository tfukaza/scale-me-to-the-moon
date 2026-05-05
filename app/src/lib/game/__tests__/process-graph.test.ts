import { describe, it, expect } from 'vitest';
import { deriveProcessGraph, SHARED_ADAPTER_ID } from '../process-graph';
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

	it('builds a single-segment loopback shape with extract+build between trigger and embedded-db', () => {
		expect(publishPostPipe.segments.length).toBe(1);

		// 7 nodes per pipeline: trigger, splitter, constructor, embedded-db,
		// event, ok, relay. The inbound adapter is shared via graph.sharedNodes.
		expect(publishPostPipe.nodes.length).toBe(7);
		const types = publishPostPipe.nodes.map((n) => n.type);
		expect(types).toEqual([
			'trigger', 'splitter', 'constructor',
			'embedded-db', 'event', 'ok', 'relay',
		]);
	});

	it('exposes a shared inbound adapter + a server-wide queue, and every pipeline returns to the adapter', () => {
		// Two shared nodes now: adapter (entry) + queue-buffer (server-wide queue).
		expect(graph.sharedNodes.length).toBe(2);
		const adapter = graph.sharedNodes.find((n) => n.id === SHARED_ADAPTER_ID);
		expect(adapter?.type).toBe('adapter');
		const queue = graph.sharedNodes.find((n) => n.type === 'queue-buffer');
		expect(queue).toBeDefined();

		// Per-pipeline relay still loops back to the adapter.
		for (const p of pipelines) {
			expect(p.connections.find((c) => c.to === SHARED_ADAPTER_ID)).toBeDefined();
		}
		// Shared adapter→queue connection is rendered once.
		expect(graph.sharedConnections?.find((c) => c.from === SHARED_ADAPTER_ID && c.to === queue!.id)).toBeDefined();
	});

	it('write pipelines carry blog-post fields, query pipelines carry a single key', () => {
		const writeSplitter = publishPostPipe.nodes.find((n) => n.type === 'splitter')!;
		const writeBuilder = publishPostPipe.nodes.find((n) => n.type === 'constructor')!;
		expect(writeSplitter.meta?.fields).toEqual(['title', 'body', 'author', 'thumb']);
		expect(writeBuilder.meta?.fields).toEqual(['title', 'body', 'author', 'thumb']);
		expect(writeBuilder.meta?.query).toBe('INSERT INTO posts');

		const querySplitter = fetchPostPipe.nodes.find((n) => n.type === 'splitter')!;
		const queryBuilder = fetchPostPipe.nodes.find((n) => n.type === 'constructor')!;
		expect(querySplitter.meta?.fields).toEqual(['key']);
		expect(queryBuilder.meta?.query).toBe('SELECT FROM posts');
	});

	it('write pipelines declare a fan-out band over the splitter→constructor lanes', () => {
		const seg = publishPostPipe.segments[0];
		expect(seg.fanOuts).toBeDefined();
		expect(seg.fanOuts!.length).toBe(1);
		const fanOut = seg.fanOuts![0];
		expect(fanOut.spineConnectionPosition).toBe(2);
		expect(fanOut.sisterConnectionIndices.length).toBe(3);
	});

	it('write pipelines have one parallel splitter→constructor connection per field', () => {
		const splitter = publishPostPipe.nodes.find((n) => n.type === 'splitter')!;
		const builder = publishPostPipe.nodes.find((n) => n.type === 'constructor')!;
		const fieldConns = publishPostPipe.connections.filter(
			(c) => c.from === splitter.id && c.to === builder.id,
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

	it('every segment cost equals parseRequest + embeddedStoreOp + buildResponse (= 7 cycles)', () => {
		for (const p of pipelines) {
			expect(p.segments[0].totalCost).toBe(7);
		}
	});

	it('write segment spine skips parallel field connections except the first', () => {
		const seg = publishPostPipe.segments[0];

		// Total connections in a write pipeline:
		// adapter→trigger, trigger→splitter, 4 field lanes,
		// constructor→db, db→on-resp, on-resp→ok, ok→relay, relay→adapter = 11
		expect(publishPostPipe.connections.length).toBe(11);

		// Spine: 2 pre-fields + 1 field (first) + 5 post = 8 indices.
		expect(seg.connectionIndices.length).toBe(8);
		expect(seg.connectionIndices[0]).toBe(0);
		expect(seg.connectionIndices[1]).toBe(1);
		expect(seg.connectionIndices[2]).toBe(2);
		expect(seg.connectionIndices[3]).toBe(6); // skips 3, 4, 5 (other field lanes)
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

	it('shared adapter is vertically centered across the pipeline rows', () => {
		const adapter = graph.sharedNodes.find((n) => n.id === SHARED_ADAPTER_ID)!;
		const triggerYs = pipelines.map((p) => p.nodes.find((n) => n.type === 'trigger')!.y);
		const expectedY = (Math.min(...triggerYs) + Math.max(...triggerYs)) / 2;
		expect(adapter.y).toBe(expectedY);
	});
});
