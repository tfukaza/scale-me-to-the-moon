import { describe, it, expect } from 'vitest';
import { RoutingEngine } from '../routing';
import type { PacketMeta, RoutingRule, EdgeDef } from '../types';

function makeMeta(overrides: Partial<PacketMeta> = {}): PacketMeta {
	return {
		userRequestId: 'ur-1',
		requestType: 'read_blog',
		purpose: 'request',
		...overrides,
	};
}

function makeRule(id: string, match: RoutingRule['match'], action?: Partial<RoutingRule['action']>): RoutingRule {
	return {
		id,
		match,
		action: {
			purpose: 'query',
			targetIp: '10.0.0.2',
			...action,
		},
	};
}

describe('RoutingEngine', () => {
	describe('match', () => {
		it('matches on httpMethod', () => {
			const engine = new RoutingEngine([
				makeRule('r1', { httpMethod: 'GET' }),
			]);
			const result = engine.match(makeMeta({ httpMethod: 'GET' }));
			expect(result).not.toBeNull();
			expect(result!.id).toBe('r1');

			// POST should not match
			expect(engine.match(makeMeta({ httpMethod: 'POST' }))).toBeNull();
		});

		it('matches on endpoint', () => {
			const engine = new RoutingEngine([
				makeRule('r1', { endpoint: '/api/posts' }),
			]);
			const result = engine.match(makeMeta({ endpoint: '/api/posts' }));
			expect(result).not.toBeNull();
			expect(result!.id).toBe('r1');

			expect(engine.match(makeMeta({ endpoint: '/api/users' }))).toBeNull();
		});

		it('matches on purpose', () => {
			const engine = new RoutingEngine([
				makeRule('r1', { purpose: 'request' }),
			]);
			expect(engine.match(makeMeta({ purpose: 'request' }))).not.toBeNull();
			expect(engine.match(makeMeta({ purpose: 'response' }))).toBeNull();
		});

		it('wildcard (undefined field) matches any', () => {
			// Rule with no constraints matches everything
			const engine = new RoutingEngine([
				makeRule('r-wildcard', {}),
			]);
			expect(engine.match(makeMeta({ httpMethod: 'GET', endpoint: '/any', purpose: 'request' }))).not.toBeNull();
			expect(engine.match(makeMeta({ httpMethod: 'POST', purpose: 'response' }))).not.toBeNull();
		});

		it('first match wins (test rule ordering)', () => {
			const engine = new RoutingEngine([
				makeRule('r1', { purpose: 'request' }, { targetIp: '10.0.0.1' }),
				makeRule('r2', { purpose: 'request' }, { targetIp: '10.0.0.2' }),
			]);
			const result = engine.match(makeMeta({ purpose: 'request' }));
			expect(result).not.toBeNull();
			expect(result!.id).toBe('r1');
			expect(result!.action.targetIp).toBe('10.0.0.1');
		});

		it('no match returns null', () => {
			const engine = new RoutingEngine([
				makeRule('r1', { httpMethod: 'POST', endpoint: '/api/posts', purpose: 'request' }),
			]);
			// None of the fields match
			const result = engine.match(makeMeta({ httpMethod: 'GET', endpoint: '/api/users', purpose: 'response' }));
			expect(result).toBeNull();
		});
	});

	describe('resolveTarget', () => {
		const edges: EdgeDef[] = [
			{
				id: 'e1',
				from: 'server-1',
				to: 'db-1',
				linkType: 'lan',
				fromAdapterSpeed: 64,
				toAdapterSpeed: 64,
				fromAdapterIp: '10.0.1.1',
				toAdapterIp: '10.0.1.2',
			},
			{
				id: 'e2',
				from: 'server-1',
				to: 'cache-1',
				linkType: 'lan',
				fromAdapterSpeed: 128,
				toAdapterSpeed: 128,
				fromAdapterIp: '10.0.2.1',
				toAdapterIp: '10.0.2.2',
			},
		];

		it('finds correct edge and direction (forward)', () => {
			// server-1 sending to db-1 via toAdapterIp
			const result = RoutingEngine.resolveTarget('server-1', '10.0.1.2', edges);
			expect(result).not.toBeNull();
			expect(result!.edgeId).toBe('e1');
			expect(result!.direction).toBe('forward');
			expect(result!.side).toBe('from');
		});

		it('finds correct edge and direction (reverse)', () => {
			// db-1 sending back to server-1 via fromAdapterIp
			const result = RoutingEngine.resolveTarget('db-1', '10.0.1.1', edges);
			expect(result).not.toBeNull();
			expect(result!.edgeId).toBe('e1');
			expect(result!.direction).toBe('reverse');
			expect(result!.side).toBe('to');
		});

		it('returns null for unreachable IP', () => {
			const result = RoutingEngine.resolveTarget('server-1', '192.168.0.99', edges);
			expect(result).toBeNull();
		});
	});
});
