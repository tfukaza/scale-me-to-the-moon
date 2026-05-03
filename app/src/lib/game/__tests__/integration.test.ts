import { describe, it, expect } from 'vitest';
import { basicBlogScenario } from '../scenarios/basic-blog';
import { Simulation } from '../simulation-v2';

const FRAME_DT = 16; // ~60fps in ms

// These tests exercise the full Simulation orchestration with UserManager-
// generated traffic. Moonberry Pi is now agentDriven by default (Phase D —
// agents emit traffic from outside, UserManager is dormant). Force the legacy
// path back on for these tests so they keep verifying the end-to-end flow.
const userManagerScenario = { ...basicBlogScenario, agentDriven: false };

/** Run the simulation for a given number of milliseconds of game time */
function runFor(sim: Simulation, gameMs: number): void {
	const frames = Math.ceil(gameMs / FRAME_DT);
	for (let i = 0; i < frames; i++) {
		sim.update(FRAME_DT);
	}
}

describe('Integration -- full request lifecycle', () => {
	it('requests complete end-to-end (totalServed > 0)', () => {
		const sim = new Simulation(userManagerScenario);
		sim.requestsPerSecond = 1;

		// Run for 120 seconds of game time -- enough for packets to travel
		// through the system: internet -> server -> response -> internet
		runFor(sim, 120_000);

		expect(sim.totalServed).toBeGreaterThan(0);
	});

	it('avgLatency is tracked (> 0)', () => {
		const sim = new Simulation(userManagerScenario);
		sim.requestsPerSecond = 1;

		runFor(sim, 120_000);

		expect(sim.avgLatency).toBeGreaterThan(0);
	});

	it('no drops at low traffic (1 req/s)', () => {
		const sim = new Simulation(userManagerScenario);
		sim.requestsPerSecond = 1;

		runFor(sim, 120_000);

		expect(sim.totalDropped).toBe(0);
	});
});

describe('Integration -- onNodeDrop wiring', () => {
	it('node-level drops fan out to sim.onNodeDrop', () => {
		const sim = new Simulation(userManagerScenario);
		const drops: string[] = [];
		sim.onNodeDrop = (id) => drops.push(id);

		// Force a drop directly on the GameNode — exercises the
		// base.drop() → onDrop → sim.onNodeDrop chain without needing
		// to recreate saturation in the test.
		const server = sim.getGameNode('server');
		expect(server).not.toBeNull();
		server!.drop();
		server!.drop();

		expect(drops).toEqual(['server', 'server']);
	});
});

describe('Integration -- high load recovery', () => {
	it('system overloads under high RPS then recovers when load decreases', () => {
		// Override the scenario's beefy default server with a tiny one so the
		// "overload at 50 RPS" premise still holds. The default Moonberry Pi
		// config was bumped to comfortably handle 30× agent traffic out of
		// the box, so the original tiny-server numbers don't overflow it.
		const tinyScenario = {
			...userManagerScenario,
			nodes: userManagerScenario.nodes.map((n) =>
				n.type === 'server'
					? { ...n, cpuSpeed: 20, coreCount: 1, maxQueueSize: 6, maxStoreBytes: 64 }
					: n,
			),
		};
		const sim = new Simulation(tinyScenario);

		// Phase 1: high load -- 50 RPS for 60 seconds
		sim.requestsPerSecond = 50;
		runFor(sim, 60_000);

		// At 50 RPS on a tiny server (cpuSpeed=20, maxQueueSize=6),
		// the system should be overwhelmed.
		const dropsOrTimeoutsAfterOverload = sim.totalDropped + sim.totalTimedOut;
		expect(dropsOrTimeoutsAfterOverload).toBeGreaterThan(0);

		// Phase 2: recovery -- drop to 1 RPS and run for 120 seconds
		sim.requestsPerSecond = 1;
		const servedBeforeRecovery = sim.totalServed;

		runFor(sim, 120_000);

		// System should continue serving requests (no deadlock)
		expect(sim.totalServed).toBeGreaterThan(servedBeforeRecovery);
	});
});
