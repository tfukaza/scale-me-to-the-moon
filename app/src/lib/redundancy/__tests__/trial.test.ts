import { describe, expect, it } from 'vitest';
import { drills, startingDesign, type Design, type Drill } from '../scenarios';
import { capacityAfterAppLoss, faultTargets, qualify, RedundancyTrial } from '../trial';
import { link, place, type Kind } from '../../factory/topology';
import { leaseFiber } from '../../factory/public-ingress';
import { drawFault } from '../../factory/world-events';
import { Sandbox } from '../../factory/sandbox';
import { CityWorld } from '../../factory/city/world';
import { connectedSandbox } from '../../factory/__tests__/connected-sandbox';

function install(d: Design, kind: Kind, site = 'Site A') {
	const n = kind === 'client' ? leaseFiber(d.board)! : place(d.board, kind, 760, 310)!;
	d.sites[n.id] = site;
	return n.id;
}
function wire(d: Design, a: string, b: string) {
	const node = (id: string) => d.board.nodes.find((n) => n.id === id)!;
	expect(link(d.board, node(a), node(b))).toBe(true);
}
function complete(drill: Drill, redundantReplication = true) {
	const d = startingDesign(drill);
	if (drill.id === 'lose-an-app') {
		const app = install(d, 'app');
		wire(d, 'lb1', app);
		wire(d, app, 'db1');
	}
	if (drill.id === 'survivor-capacity') for (const n of d.board.nodes) if (n.kind === 'app') n.level = 2;
	if (drill.id === 'ingress-failover') {
		const fiber = install(d, 'client'),
			router = install(d, 'router'),
			lb = install(d, 'balance');
		wire(d, fiber, router);
		wire(d, router, lb);
		wire(d, lb, 'app1');
	}
	if (drill.sites || drill.faults.includes('writer')) {
		const replica = install(d, 'replica', drill.sites ? 'Site B' : 'Site A');
		wire(d, 'db1', replica);
		wire(d, 'app1', replica);
		if (drill.sites) {
			const fiber = install(d, 'client', 'Site B'),
				lb = install(d, 'balance', 'Site B'),
				app = install(d, 'app', 'Site B');
			wire(d, fiber, lb);
			wire(d, lb, app);
			wire(d, app, replica);
			wire(d, app, 'db1');
			wire(d, 'lb1', app);
			wire(d, lb, 'app1');
		}
	}
	if (drill.writes) {
		d.synchronous = true;
		d.promote = true;
		if (redundantReplication) {
			const second = install(d, 'replica', drill.sites ? 'Site B' : 'Site A');
			wire(d, 'db1', second);
			for (const app of d.board.nodes.filter(n => n.kind === 'app')) wire(d, app.id, second);
		}
	}
	if (drill.probes) {
		d.probe = 1;
		d.misses = 1;
	}
	return d;
}
describe('redundancy qualification', () => {
	it('accepts different survivor layouts within budget and fails an oversized lease', () => {
		const drill = drills.find(item => item.id === 'survivor-capacity')!;
		const three = startingDesign(drill);
		const third = install(three, 'app');
		wire(three, 'lb1', third);
		wire(three, third, 'db1');
		expect(capacityAfterAppLoss(three)).toBe(176);
		expect(qualify(three, drill)).toMatchObject({ passed: true, lease: 76 });
		const two = complete(drill);
		expect(qualify(two, drill)).toMatchObject({ passed: true, lease: 84 });
		for (const node of two.board.nodes) if (node.kind === 'app') node.level = 4;
		const over = qualify(two, drill);
		expect(over.results.every(row => row.passed)).toBe(true);
		expect(over).toMatchObject({ passed: false, withinBudget: false, lease: 116 });
	});
	it('grades a cut to the only replication peer and accepts independent replication paths', () => {
		const drill = drills.find(item => item.id === 'writer-recovery')!;
		const design = complete(drill);
		expect(qualify(design, drill).passed).toBe(true);
		design.board.links = design.board.links.filter(([from, to]) => from !== 'db1' || to !== 'replica2');
		const suite = qualify(design, drill);
		expect(suite.passed).toBe(false);
		expect(suite.results.find(row => row.target === 'db1>replica1')).toMatchObject({ passed: false, writes: 0 });
	});
	it('qualifies every probe phase and retains the failing onset for replay', () => {
		const drill = drills.find(item => item.id === 'probe-timing')!;
		const design = complete(drill);
		design.probe = 4;
		const suite = qualify(design, drill);
		const appFaults = suite.results.filter(row => row.target === 'app1');
		expect(appFaults.map(row => row.start).sort()).toEqual([6, 7, 8, 9]);
		expect(appFaults.find(row => row.start === 6)?.passed).toBe(true);
		expect(appFaults.find(row => row.start === 9)?.passed).toBe(false);
		expect(suite.passed).toBe(false);
	});
	it('promotes an initialized replica with a working public write path', () => {
		const drill = drills.find(item => item.id === 'writer-recovery')!;
		const design = startingDesign(drill);
		wire(design, 'db1', install(design, 'replica'));
		const reachable = install(design, 'replica');
		wire(design, 'db1', reachable);
		wire(design, 'app1', reachable);
		design.promote = design.synchronous = true;
		const fault = faultTargets(design, drill).find(item => item.target === 'db1')!;
		const trial = new RedundancyTrial(design, drill, fault);
		expect(trial.finish()).toMatchObject({ passed: true, writes: 11, lost: 0 });
		expect(trial.events.join(' ')).toContain('Read replica 02 promoted');
	});
	for (const drill of drills)
		it(drill.title, () => {
			expect(qualify(startingDesign(drill), drill).passed).toBe(false);
			const solved = qualify(complete(drill), drill);
			expect(solved.results.filter((r) => !r.passed)).toEqual([]);
			expect(solved.passed).toBe(true);
		});
	it('requires both cables and tests each serving app, excluding disconnected decoys', () => {
		const drill = drills[0],
			d = startingDesign(drill),
			app = install(d, 'app');
		expect(qualify(d, drill).results).toHaveLength(1);
		wire(d, 'lb1', app);
		const half = qualify(d, drill);
		expect(half.passed).toBe(false);
		expect(half.results[0].failure?.detail).toContain('database');
		wire(d, app, 'db1');
		const all = qualify(d, drill);
		expect(all.results).toHaveLength(2);
		expect(all.results.find((r) => r.target === 'app1')?.success?.reply).toEqual([
			'db1',
			app,
			'lb1',
			'clients',
		]);
	});
	it('distinguishes a working route under excess load from a missing backend', () => {
		const drill = drills[1],
			d = startingDesign(drill);
		const row = qualify(d, drill).results[0];
		expect(row.worstQueue).toBeGreaterThan(0);
		expect(row.failure?.detail).toMatch(/queue|late/i);
	});
	it('retains the shared router as a single failure and excludes it from an independent path', () => {
		const drill = drills[2],
			d = startingDesign(drill);
		wire(d, install(d, 'client'), 'router1');
		expect(qualify(d, drill).results.find((r) => r.target === 'router1')?.rate).toBe(0);
	});
	it('fences a recovered writer and exposes loss after async promotion', () => {
		const drill = drills[5],
			d = complete(drill);
		d.synchronous = false;
		const fault = faultTargets(d, drill)[0];
		const run = new RedundancyTrial(d, drill, fault);
		expect(run.finish().lost).toBeGreaterThan(0);
		expect(run.condition('db1')).toBe('Fenced');
		expect(run.events.join(' ')).toContain('promoted');
	});
	it('replays probe state deterministically across reconstruction and accelerated playback', () => {
		const drill = drills[4],
			d = startingDesign(drill);
		const fault = faultTargets(d, drill)[0];
		const first = new RedundancyTrial(d, drill, fault),
			second = new RedundancyTrial(d, drill, fault);
		while (first.time < 11) first.step();
		while (second.time < first.time) second.step();
		expect(first.snapshot()).toEqual(second.snapshot());
		expect(first.finish()).toEqual(second.finish());
		expect(first.events).toEqual(second.events);
		expect(first.events).toContain('12 s · App server 01 removed from rotation.');
	});
});
describe('targeted open-world failures', () => {
	it('recovers a timed site outage after loading a paired checkpoint', () => {
		const w = new CityWorld(),
			base = CityWorld.load(w.save()),
			id = w.s.layout.sites[0].id;
		expect(w.tripTarget(id)).toBe(true);
		expect(base.tripTarget(id)).toBe(true);
		for (let i = 0; i < 7; i++) {
			w.tick();
			base.tick();
		}
		const restored = CityWorld.load(w.save());
		for (let i = 0; i < 5; i++) {
			restored.tick();
			base.tick();
		}
		expect(restored.s.layout.sites[0].online).toBe(true);
		expect(restored.s.drillWindow).toEqual(base.s.drillWindow);
		expect(restored.s.drillWindow?.arrivals).toBeGreaterThan(0);
	});
	it('runs one targeted sandbox incident with random incidents disabled', () => {
		const sim = connectedSandbox(7143);
		sim.setIncidents(false);
		sim.state.service.phase = 'online';
		expect(sim.tripTarget('app1')).toBe(true);
		expect(sim.event?.target).toBe('app1');
		expect(sim.tripTarget('app2')).toBe(false);
		for (let i = 0; i < 13; i++) sim.tick();
		expect(sim.event).toBeNull();
		expect(sim.state.incidents).toBe(false);
		expect(sim.state.drillWindow?.arrivals).toBeGreaterThan(0);
	});
});

it('does not silently rewire a client when the city writer is promoted', () => {
	const world = new CityWorld();
	for (let i = 0; i < 4; i++) world.tick();
	const cable = world.s.layout.cables.find((c) => c.from === 'app' && c.to === 'reader')!;
	world.s.layout.cables = world.s.layout.cables.filter((c) => c !== cable);
	world.net.rebuild();
	world.toggle('writer');
	expect(world.promote('reader')).toBe(false);
	expect(world.net.targets('app', 'writer').map(node => node.id)).toEqual(['writer']);
	expect(world.connect('app', 'reader')).toBe('');
	expect(world.promote('reader')).toBe(true);
	expect(world.net.targets('app', 'writer').map(node => node.id)).toEqual(['reader']);
});

it('counts readers on cached ingress addresses until they can resolve the other path', () => {
	const drill = drills[2],
		d = complete(drill);
	const result = qualify(d, drill).results.find((r) => r.target === 'clients')!;
	expect(result.passed).toBe(true);
	expect(result.timely).toBeLessThan(result.total);
	expect(result.failure?.detail).toContain('Cached address');
	expect(result.success?.path[0]).toBe('fiber-2');
});
it('makes a severed replication cable visible to a writer awaiting a peer', () => {
	const drill = drills[5],
		d = complete(drill, false);
	const target = faultTargets(d, drill, true).find((f) => f.target === 'db1>replica1')!;
	const r = new RedundancyTrial(d, drill, target).finish();
	expect(r.writes).toBe(0);
	expect(r.failure?.detail).toContain('Replica acknowledgement');
});

it('restores a sandbox cable drill with the same remaining time and results', () => {
	const sim = connectedSandbox(991);
	sim.setIncidents(false);
	const wire = sim.state.board.links.find(([a, b]) => a === 'clients' && b === 'router1')!;
	expect(sim.tripTarget(wire[2]!)).toBe(true);
	for (let i = 0; i < 5; i++) sim.tick();
	const resumed = Sandbox.restore(JSON.stringify(sim.save()))!;
	expect(resumed.event).toEqual(sim.event);
	for (let i = 0; i < 8; i++) {
		sim.tick();
		resumed.tick();
	}
	expect(resumed.event).toBeNull();
	expect(resumed.state.drillWindow).toEqual(sim.state.drillWindow);
	expect(resumed.state.drillWindow?.replies).toBe(0);
});
it('draws expanded sandbox failures only from equipment on serving paths', () => {
	const sim = connectedSandbox(4),
		clock = { rng: 71, nextAt: 0 };
	const decoy = sim.install('primary', 930, 300)!;
	const seen = new Set<string>();
	for (let i = 0; i < 200; i++) {
		const fault = drawFault(clock, sim.state.board, 0, false, false, undefined, true)!;
		seen.add(fault.kind);
		expect(fault.target).not.toBe(decoy.id);
	}
	expect(seen.has('device-down')).toBe(true);
	expect(seen.has('cable-down')).toBe(true);
});
it('promotes an initialized sandbox replica without moving client cables or reviving the former writer', () => {
	const sim = connectedSandbox(17);
	sim.setIncidents(false);
	const replica = sim.install('replica', 840, 80)!;
	sim.connect('db1', replica.id);
	sim.connect('app1', replica.id);
	for (let i = 0; i < 5; i++) sim.tick();
	expect(sim.tripTarget('db1')).toBe(true);
	expect(sim.promote(replica.id)).toBe(true);
	for (let i = 0; i < 13; i++) sim.tick();
	expect(sim.state.board.nodes.find((n) => n.id === 'db1')?.kind).toBe('replica');
	expect(sim.state.board.nodes.find((n) => n.id === 'app1')?.writerId).toBe(replica.id);
	expect(sim.state.board.links.some(([a, b]) => a === 'app2' && b === replica.id)).toBe(false);
});

it('returns the actual publication made before the writer outage', () => {
	const drill = drills[3],
		d = complete(drill);
	const result = qualify(d, drill).results[0];
	expect(result.success?.detail).toBe('Published version 2 returned.');
	expect(result.arrivals).toBe(result.total);
	expect(result.replies).toBeGreaterThan(0);
});

it('sends the writer’s changes to each copy over the replication cable, where the floor shows them', () => {
	const drill = drills.find(d => d.id === 'writer-recovery')!, d = complete(drill);
	const replicas = d.board.nodes.filter(n => n.kind === 'replica').map(n => n.id);
	const trial = new RedundancyTrial(d, drill, faultTargets(d, drill).find(fault => fault.target === 'db1')!);
	trial.step();
	const copies = trial.traffic.legs.filter(leg => leg.kind === 'background');
	// One shipment to each copy as the first second opens: it crosses the cable, and the copy shows it 350 ms after it left.
	expect(copies.map(leg => [leg.from, leg.to, leg.t0, leg.reply])).toEqual(replicas.map(id => ['db1', id, 0, false]));
	for (const leg of copies) {
		expect(leg.t1).toBeGreaterThan(0);
		expect(trial.traffic.stays.find(stay => stay.id === leg.id)).toMatchObject({ node: leg.to, arrive: leg.t1, end: 350 });
	}
	// After the writer fails and a copy is promoted, the former writer is sent to against the cable’s direction.
	const result = trial.finish();
	expect(result.passed).toBe(true);
	const back = trial.traffic.legs.filter(leg => leg.kind === 'background' && leg.reply);
	expect(back.length).toBeGreaterThan(0);
	expect(new Set(back.map(leg => leg.from))).toEqual(new Set(['db1']));
});
