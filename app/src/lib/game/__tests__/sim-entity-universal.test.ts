import { describe, it, expect } from 'vitest';
import { createNode } from '../nodes';
import { Adapter } from '../adapter';
import { Link } from '../link';
import type { NodeDef, Packet } from '../types';

function makeDef(type: string, overrides?: Partial<NodeDef>): NodeDef {
	return {
		id: `${type}-1`,
		type: type as NodeDef['type'],
		label: type,
		x: 0,
		y: 0,
		maxQueueSize: 16,
		...overrides,
	};
}

function makePacket(purpose: 'query' | 'write' = 'query'): Packet {
	return {
		id: 'pkt-1',
		edgeId: 'e-1',
		progress: 0,
		direction: 'forward',
		size: 1,
		meta: {
			userRequestId: 'r1',
			requestType: 'view_feed',
			purpose,
		},
	};
}

describe('SimEntity universal application', () => {
	it('every node type satisfies SimEntity (id, capacity, costFor)', () => {
		// User goal (memory: feedback_universal_sim_peer): every visual
		// entity has a sim peer with own capacity + costFor. The base
		// GameNode provides passive defaults so this is true for every
		// node type, even ones that don't override.
		const types = ['internet', 'gateway', 'server', 'database', 'firewall',
			'loadbalancer', 'cache', 'queue', 'worker', 'cdn'] as const;
		for (const type of types) {
			const node = createNode(makeDef(type));
			expect(node.id).toBe(`${type}-1`);
			expect(node.capacity).toBeDefined();
			expect(['compute', 'link', 'passive']).toContain(node.capacity.kind);
			expect(typeof node.costFor(makePacket())).toBe('number');
		}
	});

	it('compute-bound nodes (DatabaseNode) declare their own vHz pool', () => {
		const db = createNode(makeDef('database', { dbSpeed: 25 }));
		expect(db.capacity.kind).toBe('compute');
		if (db.capacity.kind === 'compute') {
			expect(db.capacity.vHz).toBe(25);
		}
	});

	it('ServerNode declares cpuSpeed × coreCount as its compute pool', () => {
		// Server CPU and DB CPU are independent pools — they don't
		// share. Capacity is the total vHz across cores; coreCount is
		// the per-tick parallelism cap.
		const srv = createNode(makeDef('server', { cpuSpeed: 20, coreCount: 4 }));
		expect(srv.capacity.kind).toBe('compute');
		if (srv.capacity.kind === 'compute') {
			expect(srv.capacity.vHz).toBe(80); // 20 × 4
			expect(srv.capacity.coreCount).toBe(4);
		}
	});

	it('non-compute nodes default to passive capacity (no shared CPU pool)', () => {
		// Internet, gateway, etc. don't have a vHz pool today — they
		// process via ProcessingQueue countdowns. Their SimEntity
		// shape is `passive`, and `costFor` returns 0 (no cycles).
		// This is correct; full migration to vHz/cost is a follow-up.
		for (const type of ['internet', 'gateway', 'firewall', 'cache']) {
			const node = createNode(makeDef(type));
			expect(node.capacity.kind).toBe('passive');
			expect(node.costFor(makePacket())).toBe(0);
		}
	});

	it('network Adapter is SimEntity-shaped: link capacity + size-as-cost', () => {
		// Bandwidth lives on the entity. Cost is the packet size in bytes.
		// Time = size / speed seconds — the same shape every link uses.
		const ad = new Adapter('10.0.0.1', 100, 32);
		expect(ad.id).toBe('10.0.0.1');
		expect(ad.capacity.kind).toBe('link');
		if (ad.capacity.kind === 'link') {
			expect(ad.capacity.linkSpeed).toBe(100);
		}
		const pkt = makePacket();
		pkt.size = 50;
		expect(ad.costFor(pkt)).toBe(50);
	});

	it('network Link is SimEntity-shaped: link capacity derived from propagation', () => {
		// Wire propagation expressed as cycles/sec so the universal
		// link-private capacity rule applies: every visitor on the
		// same wire propagates in identical time, never shared.
		const link = new Link('lan');
		expect(link.id).toBe('link:lan');
		expect(link.capacity.kind).toBe('link');
		if (link.capacity.kind === 'link') {
			// LAN propagation is 100 game-ms → 1000/100 = 10 cycles/sec.
			expect(link.capacity.linkSpeed).toBe(10);
		}
		expect(link.costFor(makePacket())).toBe(1);
	});
});
