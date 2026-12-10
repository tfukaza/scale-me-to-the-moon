import { wiredMachine } from './wired-machine';
import { connectedSandbox } from './connected-sandbox';
import { describe, it, expect } from 'vitest';
import { Sandbox } from '../sandbox';
import { advanceSeconds } from '../clock';
import { compareCampaign } from '../link-experiment';
import { grow, newProduct } from '../app-growth';
import { totals } from '../sandbox-state';
const world = () => {
	const s = connectedSandbox(96);
	s.setIncidents(false);
	return s;
};
describe('operations bench', () => {
	it('separates redirection, on-time delivery and later settlement on identical campaign traffic', () => {
		const [base, buffer, wire] = compareCampaign();
		expect(compareCampaign()).toEqual([base, buffer, wire]);
		expect(base.arrived).toBe(384);
		expect(buffer.redirected).toBeGreaterThan(base.redirected);
		expect(buffer.onTime).toBe(base.onTime);
		expect(buffer.late).toBeGreaterThan(base.late);
		expect(wire.onTime).toBeGreaterThan(base.onTime);
		for (const design of [base, buffer, wire])
			expect(design.late + design.onTime).toBe(design.redirected);
	});
	it('pins an accepted visitor across a wave boundary and attributes delayed work to its original report exactly once', () => {
		const s = world();
		advanceSeconds(s, 59);
		s.state.pipeline.workers = 0;
		s.pinNext();
		s.tick();
		const id = s.state.journeys.pinned;
		const t = () => s.state.journeys.samples.find((t) => t.id === id)!;
		expect(t().wave).toBe(1);
		expect(t().redirected).toBe(true);
		expect(t().completed).toBeNull();
		const copy = Sandbox.restore(JSON.stringify(s.state))!;
		for (const w of [s, copy]) {
			w.state.pipeline.workers = 3;
			advanceSeconds(w, 15);
		}
		expect(copy.state).toEqual(s.state);
		expect(t().completed).toBeGreaterThan(60);
		expect(t().steps.at(-1)?.text).toContain('Reporting store');
		const late = s.state.recent.find((r) => r.wave === 1)!.lateDelivered;
		expect(late).toBeGreaterThan(0);
		advanceSeconds(s, 140);
		expect(s.state.recent.find((r) => r.wave === 1)!.lateDelivered).toBe(late);
	});
	it('bounds the send buffer, records dropped attempts, and preserves acknowledged work through cable replacement', () => {
		const s = world();
		const wire = s.reportingLinks[0];
		s.tuneLink(wire.id, 'bandwidth', 1);
		s.tuneLink(wire.id, 'buffer', 4);
		advanceSeconds(s, 9);
		let link = s.state.channels[wire.id];
		expect(link.queue.length).toBe(4);
		expect(link.drops).toBeGreaterThan(0);
		const [a, b] = s.state.board.links.find((w) => w[2] === wire.id)!;
		expect(s.flow.get(a + '>' + b)).toBe(link.lastSent);
		const pending = s.pendingClicks;
		s.disconnect(a, b);
		expect(s.pendingClicks).toBe(pending);
		s.connect(a, b);
		expect(s.reportingLinks[0].id).not.toBe(wire.id);
		advanceSeconds(s, 20);
		expect(s.state.outstandingClicks).toHaveLength(s.pendingClicks);
	});
	it('enforces capacity on public links and exposes drops on the exact installation', () => {
		const s = world(),
			wire = s.state.board.links.find(([from]) => from === 'clients')![2]!;
		s.tuneLink(wire, 'bandwidth', 4);
		s.tuneLink(wire, 'buffer', 0);
		advanceSeconds(s, 15);
		const narrow = s.state.lastServed;
		expect(narrow).toBeLessThanOrEqual(4);
		expect(s.state.network.wires[wire].lastDrops).toBeGreaterThan(0);
		const ingress = s.state.board.links.find((edge) => edge[2] === wire)!;
		expect(s.flow.get(ingress[0] + '>' + ingress[1])).toBe(s.state.network.wires[wire].lastSent);
		s.tuneLink(wire, 'bandwidth', 512);
		s.tick();
		expect(s.state.lastServed).toBeGreaterThan(narrow);
	});
	it('resumes a populated adapter queue and its settings deterministically', () => {
		const s = world(),
			wire = s.reportingLinks[0];
		s.tuneLink(wire.id, 'bandwidth', 1);
		s.tuneLink(wire.id, 'buffer', 8);
		s.pinNext();
		advanceSeconds(s, 4);
		expect(s.state.channels[wire.id].queue.length).toBeGreaterThan(0);
		const copy = Sandbox.restore(JSON.stringify(s.state))!;
		advanceSeconds(copy, 95);
		advanceSeconds(s, 95);
		expect(copy.state).toEqual(s.state);
		expect(s.pendingClicks).toBe(s.state.outstandingClicks.length);
	});
	it('uses real database leases, records waiting and timeouts, and allows a cache to bypass contention', () => {
		const limited = world(),
			open = world(),
			cached = world();
		limited.tunePool('db1', 1);
		cached.tunePool('db1', 1);
		wiredMachine(cached.state.board, 'cache', 730, 90);
		for (const s of [limited, open, cached]) advanceSeconds(s, 22);
		const pool = limited.databasePools[0];
		expect(pool.peakActive).toBe(1);
		expect(pool.peakWaiting).toBeGreaterThan(0);
		expect(pool.timeouts).toBeGreaterThan(0);
		expect(open.state.lastServed).toBeGreaterThan(limited.state.lastServed);
		expect(cached.state.lastServed).toBeGreaterThan(limited.state.lastServed);
		const copy = Sandbox.restore(JSON.stringify(limited.state))!;
		advanceSeconds(limited, 2);
		advanceSeconds(copy, 2);
		expect(copy.state).toEqual(limited.state);
	});
	it('remembers bad creator waves independently and requires sustained recovery', () => {
		const app = newProduct(true);
		const good = {
			...totals(),
			uploads: 8,
			timelyPreviews: 8,
			shopReads: 40,
			shopServed: 40,
			web: 40,
			served: 40,
		};
		for (let w = 0; w < 3; w++) grow(app, { ...good, timelyPreviews: 0 });
		expect(app.cohorts.creators.atRisk).toBe(true);
		expect(app.cohorts.shoppers.score).toBeGreaterThan(80);
		grow(app, good);
		expect(app.cohorts.creators.atRisk).toBe(true);
		for (let i = 0; i < 8; i++) grow(app, good);
		expect(app.cohorts.creators.atRisk).toBe(false);
		expect(app.cohorts.creators.history).toHaveLength(8);
	});
	it('restores old saves without guessing the origin wave of earlier queued events', () => {
		const s = world();
		s.state.pipeline.workers = 0;
		advanceSeconds(s, 70);
		const legacy = JSON.parse(JSON.stringify(s.state));
		legacy.version = 3;
		delete legacy.channels;
		delete legacy.journeys;
		delete legacy.network.pools;
		delete legacy.product.cohorts;
		const copy = Sandbox.restore(JSON.stringify(legacy))!;
		expect(copy.state.clickQueue).toEqual(s.state.clickQueue);
		expect(copy.state.product.users).toBe(s.state.product.users);
		copy.state.pipeline.workers = 3;
		advanceSeconds(copy, 10);
		expect(copy.state.total.counted).toBeGreaterThan(0);
	});
});

it('retries unacknowledged adapter work through a connected mirror after a cut', () => {
	const sim = world();
	const wire = sim.reportingLinks[0];
	sim.tuneLink(wire.id, 'bandwidth', 1);
	sim.tuneLink(wire.id, 'buffer', 4);
	advanceSeconds(sim, 9);
	const queued = [...sim.state.channels[wire.id].queue];
	expect(queued).toHaveLength(4);
	const mirror = sim.install('report', 904, 480)!;
	mirror.role = 'mirror';
	expect(sim.connect('counter1', mirror.id)).toBe(true);
	expect(sim.tripTarget(wire.id)).toBe(true);
	const restored = Sandbox.restore(JSON.stringify(sim.state))!;
	for (const world of [sim, restored]) {
		advanceSeconds(world, 3);
		expect(world.state.channels[wire.id].queue).toHaveLength(0);
		expect(queued.every(id => !world.state.outstandingClicks.includes(id))).toBe(true);
		const alternate = world.reportingLinks.find(link => link.id !== wire.id)!;
		expect(world.state.channels[alternate.id].sent).toBeGreaterThanOrEqual(queued.length);
	}
	expect(restored.state).toEqual(sim.state);
});
