import { describe, it, expect } from 'vitest';
import { PipelineWalker } from '../pipeline-walker';
import type { SimEntity } from '../sim-entity';
import type { Packet } from '../types';

function makePacket(requestId: string): Packet {
	return {
		id: `pkt-${requestId}`,
		edgeId: 'e-test',
		progress: 0,
		direction: 'forward',
		size: 1,
		meta: {
			userRequestId: requestId,
			requestType: 'view_feed',
			httpMethod: 'GET',
			endpoint: '/test',
			purpose: 'request',
		},
	};
}

function makePipeline() {
	const entities: SimEntity[] = [
		{ id: 'queue',   capacity: { kind: 'passive' },                costFor: () => 0 },
		{ id: 'link0',   capacity: { kind: 'link', linkSpeed: 4 },     costFor: () => 1 },
		{ id: 'trigger', capacity: { kind: 'compute', vHz: 0 },         costFor: () => 1 },
		{ id: 'link1',   capacity: { kind: 'link', linkSpeed: 4 },     costFor: () => 1 },
		{ id: 'db',      capacity: { kind: 'compute', vHz: 0 },         costFor: () => 1 },
		{ id: 'link2',   capacity: { kind: 'link', linkSpeed: 4 },     costFor: () => 1 },
		{ id: 'ok',      capacity: { kind: 'compute', vHz: 0 },         costFor: () => 1 },
	];
	const path: readonly string[] = ['queue', 'link0', 'trigger', 'link1', 'db', 'link2', 'ok'];
	return { entities, path };
}

describe('PipelineWalker', () => {
	it('admits a packet and walks through leading passive entities, parking at the first compute node', () => {
		const { entities, path } = makePipeline();
		const walker = new PipelineWalker();
		for (const e of entities) walker.setEntity(e);
		const id = walker.admit({ packet: makePacket('r1'), path, ruleId: 'rule-x' });
		expect(id).not.toBeNull();
		const inflight = walker.findByRequestId('r1')!;
		// Queue (passive) was hopped through; link0 took entry — first
		// non-passive stop. Subsequent ticks will advance through link0
		// by wall-time.
		expect(inflight.currentEntityId).toBe('link0');
	});

	it('advances a dot through a link in constant wall-time regardless of visitor count', () => {
		// Hard rule: same link → same dot speed, always. Walker advances
		// link entities by their own private linkSpeed; concurrency on
		// the host CPU pool must NOT affect link traversal time.
		const { entities, path } = makePipeline();
		const linkCost = 1; // cycles
		const linkSpeed = 4; // cycles/sec → traversal = 1/4s = 250ms
		const expectedTraversalMs = (linkCost / linkSpeed) * 1000;

		// Run two simulations: one with 1 visitor, one with 8 visitors.
		// In both, the FIRST visitor's link0 traversal should take the
		// same wall-time.
		const measureFor = (visitors: number): number => {
			const walker = new PipelineWalker();
			for (const e of entities) walker.setEntity(e);
			for (let i = 0; i < visitors; i++) {
				walker.admit({ packet: makePacket(`r${i}`), path, ruleId: 'r' });
			}
			// Tick until visitor 0 leaves link0 (lands on trigger).
			let elapsed = 0;
			const dt = 16;
			while (elapsed < 5000) {
				walker.tick(dt);
				elapsed += dt;
				const inflight = walker.findByRequestId('r0');
				if (!inflight) break;
				if (inflight.currentEntityId !== 'link0') return elapsed;
			}
			return elapsed;
		};

		const time1 = measureFor(1);
		const time8 = measureFor(8);
		// Same traversal time regardless of concurrency (dt-discretization
		// gives ±1 frame jitter; constant within that).
		expect(Math.abs(time1 - time8)).toBeLessThanOrEqual(16);
		// And in the right ballpark of cost / linkSpeed.
		expect(time1).toBeGreaterThanOrEqual(expectedTraversalMs);
		expect(time1).toBeLessThanOrEqual(expectedTraversalMs + 32);
	});

	it('parks a packet at a compute node until advanceFromNode is called', () => {
		// Walker auto-walks queue → link0 → (parks at trigger). It must
		// NOT autonomously cross trigger; the sim signals when the host
		// CPU has finished the work on this node.
		const { entities, path } = makePipeline();
		const walker = new PipelineWalker();
		for (const e of entities) walker.setEntity(e);
		walker.admit({ packet: makePacket('r1'), path, ruleId: 'r' });
		// Spin link0 to completion.
		for (let i = 0; i < 100; i++) walker.tick(16);
		expect(walker.findByRequestId('r1')!.currentEntityId).toBe('trigger');
		// More ticks shouldn't move the dot off the trigger (parked).
		for (let i = 0; i < 100; i++) walker.tick(16);
		expect(walker.findByRequestId('r1')!.currentEntityId).toBe('trigger');
		// Sim signal advances it. Walker hops trigger → link1.
		walker.advanceFromNode('r1');
		expect(walker.findByRequestId('r1')!.currentEntityId).toBe('link1');
	});

	it('parkAt fast-forwards to a target entity and applies the given state', () => {
		const { entities, path } = makePipeline();
		const walker = new PipelineWalker();
		for (const e of entities) walker.setEntity(e);
		walker.admit({ packet: makePacket('r1'), path, ruleId: 'r' });
		const ok = walker.parkAt('r1', 'db', 'waiting');
		expect(ok).toBe(true);
		const inflight = walker.findByRequestId('r1')!;
		expect(inflight.currentEntityId).toBe('db');
		expect(inflight.state).toBe('waiting');
	});

	it('resume hops a waiting packet to the next entity', () => {
		const { entities, path } = makePipeline();
		const walker = new PipelineWalker();
		for (const e of entities) walker.setEntity(e);
		walker.admit({ packet: makePacket('r1'), path, ruleId: 'r' });
		walker.parkAt('r1', 'db', 'waiting');
		const ok = walker.resume('r1');
		expect(ok).toBe(true);
		const inflight = walker.findByRequestId('r1')!;
		expect(inflight.state).toBe('compute');
		expect(inflight.currentEntityId).toBe('link2');
	});

	it('fires onPacketFinished and removes the packet on terminal hop', () => {
		const { entities, path } = makePipeline();
		const walker = new PipelineWalker();
		for (const e of entities) walker.setEntity(e);
		const finished: string[] = [];
		walker.onPacketFinished = (inflight) => {
			finished.push(inflight.packet.meta.userRequestId);
		};
		walker.admit({ packet: makePacket('r1'), path, ruleId: 'r' });
		// Park at ok and then advance off the end.
		walker.parkAt('r1', 'ok', 'compute');
		walker.advanceFromNode('r1');
		expect(finished).toEqual(['r1']);
		expect(walker.findByRequestId('r1')).toBeNull();
	});

	it('snapshot reports per-packet kind and progress for the renderer', () => {
		const { entities, path } = makePipeline();
		const walker = new PipelineWalker();
		for (const e of entities) walker.setEntity(e);
		walker.admit({ packet: makePacket('r1'), path, ruleId: 'r' });
		const snap0 = walker.getSnapshot();
		expect(snap0.packets.length).toBe(1);
		expect(snap0.packets[0].currentEntityKind).toBe('link');
		expect(snap0.packets[0].progress).toBeGreaterThanOrEqual(0);
		expect(snap0.packets[0].progress).toBeLessThan(1);
	});
});
