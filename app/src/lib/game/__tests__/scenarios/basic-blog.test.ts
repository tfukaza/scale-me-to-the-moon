import { describe, it, expect } from 'vitest';
import { basicBlogScenario } from '../../scenarios/basic-blog';
import { LOOPBACK_IP, RoutingEngine } from '../../routing';
import type { RoutingRule } from '../../types';

/**
 * Phase A guardrails for the 8-endpoint Moonberry Pi scenario.
 * If any of these fail, the agent prototype's button names won't line up
 * with the simulation's routing.
 */
describe('basic-blog (Moonberry Pi) — 8-endpoint scenario', () => {
	const server = basicBlogScenario.nodes.find((n) => n.type === 'server')!;
	const rules = server.routingRules ?? [];

	const expectedButtons = [
		'register', 'login', 'claim_blogger_identity', 'publish_post',
		'list_bloggers', 'search', 'fetch_feed', 'fetch_post',
	] as const;

	it('declares all 8 agent-button request types', () => {
		expect(basicBlogScenario.requestTypes.sort()).toEqual([...expectedButtons].sort());
	});

	it('endpointMap covers every request type exactly once', () => {
		for (const t of expectedButtons) {
			expect(basicBlogScenario.endpointMap[t]).toBeDefined();
			expect(basicBlogScenario.endpointMap[t]?.method).toMatch(/^(GET|POST|PUT|DELETE|PATCH)$/);
			expect(basicBlogScenario.endpointMap[t]?.endpoint).toMatch(/^\/api\//);
		}
	});

	it('has exactly 10 routing rules: 8 request handlers + 2 ack→response', () => {
		expect(rules.length).toBe(10);
		const requestRules = rules.filter((r) => r.match.purpose === 'request');
		expect(requestRules.length).toBe(8);
		const ackRules = rules.filter((r) =>
			r.match.purpose === 'write_ack' || r.match.purpose === 'query_response',
		);
		expect(ackRules.length).toBe(2);
	});

	it('every request rule targets the loopback IP (embedded DataStore)', () => {
		const requestRules = rules.filter((r) => r.match.purpose === 'request');
		for (const rule of requestRules) {
			expect(rule.action.targetIp).toBe(LOOPBACK_IP);
			expect(rule.action.purpose === 'write' || rule.action.purpose === 'query').toBe(true);
		}
	});

	it('endpointMap entries match a routing rule (each agent button is reachable)', () => {
		for (const t of expectedButtons) {
			const mapping = basicBlogScenario.endpointMap[t]!;
			const matched = rules.find((r: RoutingRule) =>
				r.match.purpose === 'request'
				&& r.match.httpMethod === mapping.method
				&& r.match.endpoint === mapping.endpoint,
			);
			expect(matched, `no rule matches button ${t} (${mapping.method} ${mapping.endpoint})`).toBeDefined();
		}
	});

	it('ack→response rules return to the client adapter (10.0.0.1)', () => {
		const ackRules = rules.filter((r) =>
			r.match.purpose === 'write_ack' || r.match.purpose === 'query_response',
		);
		for (const r of ackRules) {
			expect(r.action.purpose).toBe('response');
			expect(r.action.targetIp).toBe('10.0.0.1');
		}
	});

	it('rules dispatch correctly via the RoutingEngine for each endpoint', () => {
		const engine = new RoutingEngine(rules);
		for (const t of expectedButtons) {
			const mapping = basicBlogScenario.endpointMap[t]!;
			const matched = engine.match({
				userRequestId: 'test', requestType: t, purpose: 'request',
				httpMethod: mapping.method, endpoint: mapping.endpoint,
			});
			expect(matched, `RoutingEngine misses ${t}`).not.toBeNull();
			expect(matched!.action.targetIp).toBe(LOOPBACK_IP);
		}
	});

	it('routes its DataStore through a freestanding SQLite node, not an embedded store', () => {
		// Moonberry Pi no longer carries an embedded `store` directly — it
		// reaches a real SQLite DatabaseNode via the e-server-db loopback
		// edge. The simulation path is identical to any inter-device DB
		// access, with parameters tuned for "same machine" (low latency).
		expect(server.maxStoreBytes).toBeUndefined();
		const db = basicBlogScenario.nodes.find((n) => n.id === 'pi-db');
		expect(db?.type).toBe('database');
		expect(db?.maxStoreBytes).toBeGreaterThan(0);
		const dbEdge = basicBlogScenario.edges.find((e) => e.id === 'e-server-db');
		expect(dbEdge?.from).toBe('server');
		expect(dbEdge?.to).toBe('pi-db');
		// Same tuning as before for cpu capacity.
		expect((server.cpuSpeed ?? 0) * (server.coreCount ?? 1)).toBeGreaterThanOrEqual(20);
	});
});
