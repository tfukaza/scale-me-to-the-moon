import { wiredMachine } from './wired-machine';
import { connectedSandbox } from './connected-sandbox';
import { describe, it, expect } from 'vitest';
import { Sandbox, featureAt } from '../sandbox';
import { place, resizeMachine, starter } from '../topology';
import { scheduleFault } from '../world-events';
import { changeService } from '../service';
const run = (sim: Sandbox, seconds: number) => {
	for (let i = 0; i < seconds; i++) sim.tick();
};
describe('continuous sandbox', () => {
	it('separates population growth from service qualification and rejects an assisted wave', () => {
		function build(video: number, appLevel: number, primaryLevel: number, counting: number) {
			const sim = connectedSandbox(7143);
			const board = sim.state.board;
			for (const n of board.nodes) {
				if (n.kind === 'app') resizeMachine(n, appLevel - n.level);
				if (n.kind === 'primary') resizeMachine(n, primaryLevel - n.level);
			}
			const cache = wiredMachine(board, 'cache', 780, 70)!;
			expect(cache).toBeTruthy();
			sim.state.videoSlots = video;
			sim.state.pipeline.workers = counting;
			sim.state.pipeline.buffer = 240;
			const counterApp = place(board, 'app', 896, 256)!;
			resizeMachine(counterApp, counting - 1);
			expect(sim.connect(counterApp.id, 'counter1')).toBe(true);
			for (const [, , id] of board.links) {
				if (!id) continue;
				sim.tuneLink(id, 'bandwidth', 1024);
				sim.tuneLink(id, 'buffer', 256);
			}
			for (const module of ['shop', 'video', 'links'] as const) sim.launch(module);
			return sim;
		}
		const decoy = build(0, 3, 2, 3);
		run(decoy, 35 * 60);
		expect(decoy.state.product.achieved).toBe(true);
		expect(decoy.state.total.previews).toBe(0);
		expect(decoy.qualification.achieved).toBe(false);
		expect(decoy.qualification.rows.find(row => row.key === 'creators')).toMatchObject({ percent: 0, passed: false });
		const healthy = build(2, 4, 3, 4);
		run(healthy, 18 * 60);
		expect(healthy.rent).toBe(164);
		expect(healthy.qualification).toMatchObject({ achieved: true, waves: 6 });
		expect(Sandbox.restore(JSON.stringify(healthy.state))?.qualification).toEqual(healthy.qualification);
		healthy.setDemand(0.5);
		healthy.tick();
		healthy.setDemand(1);
		run(healthy, 59);
		expect(healthy.qualification.waves).toBe(0);
	}, 20000);
	it('never targets an unwired primary in the storage drill', () => {
		const sim = connectedSandbox(7143);
		const decoy = sim.install('primary', 800, 420)!;
		expect(sim.startFault('storage')).toBe(true);
		expect(sim.event?.target).toBe('db1');
		expect(sim.event?.target).not.toBe(decoy.id);
		run(sim, 10);
		expect(sim.state.total.served).toBe(0);
	});
	it('reports promise and affected counts for the same window, including traffic turned away while offline', () => {
		const sim = connectedSandbox(7143);
		sim.setIncidents(false);
		sim.state.videoSlots = 0;
		run(sim, 5);
		const good = sim.state.lastServed;
		expect(good).toBeGreaterThan(0);
		expect(sim.monitorSnapshot().metrics.slice(0, 3)).toMatchObject([
			{ id: 'promise', value: good + ' / ' + good },
			{ id: 'affected', value: 0 },
			{ id: 'health', value: 'Serving public reads' },
		]);
		const arrivedEarlier = new Set(sim.state.network.scheduled?.flatMap(({ value }) =>
			'trace' in value && value.trace.kind === 'read' ? [value.trace.id] : [])).size;
		expect(arrivedEarlier).toBeGreaterThan(0);
		changeService(sim.state.service);
		sim.tick();
		const affected = sim.state.lastWeb + arrivedEarlier;
		expect(sim.monitorSnapshot().metrics.slice(0, 3)).toMatchObject([
			{ id: 'promise', value: '0 / ' + affected },
			{ id: 'affected', value: affected },
			{ id: 'health', value: 'Offline' },
		]);
		expect(sim.state.waveMeter.uptime).toMatchObject({
			feed: { demandSeconds: 6, replySeconds: 5 },
			shop: { demandSeconds: 6, replySeconds: 5 },
			links: { demandSeconds: 6, replySeconds: 5 },
			video: { demandSeconds: 0, replySeconds: 0 },
		});
	});
	it('visits all six customers in every tour without stopping', () => {
		const sim = connectedSandbox(77);
		for (let tour = 0; tour < 3; tour++) {
			const featured = new Set<number>();
			for (let wave = 0; wave < 6; wave++) {
				featured.add(sim.feature);
				run(sim, 60);
			}
			expect(featured.size).toBe(6);
		}
		expect(sim.wave).toBe(18);
		expect(sim.state.recent.length).toBe(8);
		expect(sim.state.log.length).toBeLessThanOrEqual(20);
		expect(sim.state.total.web).toBeGreaterThan(0);
		expect(sim.state.total.hd).toBeGreaterThan(0);
		expect(sim.state.total.counted).toBeGreaterThan(0);
	});
	it('preserves every queued job, accepted click and setting across wave boundaries and reloads', () => {
		const sim = connectedSandbox(13);
		sim.setIncidents(false);
		sim.state.videoSlots = 0;
		sim.state.pipeline.workers = 0;
		run(sim, 60);
		expect(sim.phase).toBe(0);
		expect(sim.state.jobs.length).toBe(4);
		expect(sim.state.clickQueue.length).toBe(160);
		sim.state.videoSlots = 2;
		sim.state.pipeline.workers = 2;
		const copy = Sandbox.restore(JSON.stringify(sim.state))!;
		expect(copy.state).toEqual(sim.state);
		run(copy, 311);
		run(sim, 311);
		expect(copy.state).toEqual(sim.state);
		expect(sim.state.total.accepted - sim.state.total.counted).toBe(sim.state.clickQueue.length);
		expect(sim.state.jobs.length + sim.state.total.previews + sim.state.total.hd).toBe(
			(sim.state.total.uploads - sim.state.total.refused) * 2,
		);
	});
	it('makes shared compute change customer outcomes on the same traffic', () => {
		const web = connectedSandbox(3),
			render = connectedSandbox(3);
		web.setIncidents(false);
		render.setIncidents(false);
		web.state.videoSlots = 0;
		render.state.videoSlots = 3;
		run(web, 60);
		run(render, 60);
		expect(web.state.total.web).toBe(render.state.total.web);
		expect(web.state.total.served).toBeGreaterThan(render.state.total.served);
		expect(web.state.total.previews).toBe(0);
		expect(render.state.total.previews).toBeGreaterThan(0);
		const app = wiredMachine(render.state.board, 'app', 500, 100)!;
		expect(render.allocation.total).toBe(5);
		render.state.board.links = render.state.board.links.filter(([, to]) => to !== app.id);
		expect(render.allocation.total).toBe(5);
		expect(render.allocation.ingressSlots).toBe(4);
	});
	it('schedules varied outages independent of waves and restores the affected services', () => {
		const sim = connectedSandbox(999);
		const seen = new Set<string>();
		const starts: number[] = [];
		for (let i = 0; i < 3000; i++) {
			sim.tick();
			const e = sim.event;
			if (!e || e.start !== sim.state.time) continue;
			seen.add(e.kind);
			starts.push(e.start);
			if (e.kind === 'app-outage') expect(sim.allocation.total).toBe(2);
			if (e.kind === 'disk-pressure') expect(sim.condition(e.target)).toBe('Throttled');
			if (e.kind === 'sink-outage') {
				sim.tick();
				expect(sim.state.clickQueue.length).toBeGreaterThan(0);
			}
			run(sim, e.end - sim.state.time);
			expect(sim.event).toBeNull();
		}
		expect(seen).toEqual(
			new Set(['app-outage', 'disk-pressure', 'sink-outage', 'port-down', 'report-link-down']),
		);
		expect(new Set(starts.map((n) => n % 60)).size).toBeGreaterThan(4);
		const low = { rng: 101, nextAt: 0 },
			high = { ...low };
		scheduleFault(low, 50, 250, sim.state.board);
		scheduleFault(high, 50, 10000, sim.state.board);
		expect(high.nextAt).toBeLessThan(low.nextAt);
	});
	it('drops only the failed port and sends real requests over a surviving route', () => {
		const sim = connectedSandbox(90),
			board = sim.state.board;
		run(sim, 7);
		expect(sim.startFault(true)).toBe(true);
		const e = sim.event!;
		expect(e.kind).toBe('port-down');
		expect(board.links).toContainEqual([...e.link!, e.wireId]);
		expect(sim.allocation.ingressSlots).toBe(0);
		expect(sim.allocation.total).toBe(4);
		const accepted = sim.state.total.accepted;
		run(sim, 4);
		expect(sim.state.lastServed).toBe(0);
		expect(sim.state.total.refused).toBe(1);
		expect(sim.state.total.accepted).toBe(accepted);
		expect(sim.flow.has(e.target)).toBe(false);
		const router = wiredMachine(board, 'router', 200, 300)!;
		expect(sim.connect('clients', router.id)).toBe(true);
		sim.tick();
		expect(sim.state.lastServed).toBeGreaterThan(0);
		expect(sim.flow.has('clients>' + router.id)).toBe(true);
		expect(sim.flow.has(e.target)).toBe(false);
		const restored = Sandbox.restore(JSON.stringify(sim.state))!;
		run(restored, 150);
		run(sim, 150);
		expect(restored.state).toEqual(sim.state);
		sim.setIncidents(false);
		sim.tick();
		expect(sim.flow.has(e.target)).toBe(true);
	});
	it('carries an existing factory into the everything app sandbox', () => {
		const old = connectedSandbox(84);
		old.state.board = starter('connected');
		run(old, 17);
		const { product, faultClock, ...legacy } = old.state;
		const migrated = Sandbox.restore(JSON.stringify({ ...legacy, version: 1 }))!;
		expect(migrated.state.board.nodes).toEqual(expect.arrayContaining(old.state.board.nodes));
		expect(migrated.state.board.links.map(([a, b]) => [a, b])).toEqual(
			expect.arrayContaining(old.state.board.links.map(([a, b]) => [a, b])),
		);
		expect(migrated.state.time).toBe(17);
		expect(Object.values(migrated.state.product.live).every(Boolean)).toBe(true);
		expect(migrated.state.faultClock.nextAt).toBeGreaterThan(17);
		expect(migrated.allocation.total).toBe(2);
	});
	it('changes demand on release and sustains growth past the launch milestone', () => {
		const beta = connectedSandbox(56),
			live = connectedSandbox(56),
			broken = connectedSandbox(56);
		for (const sim of [beta, live, broken]) sim.setIncidents(false);
		for (const sim of [live, broken])
			for (const feature of ['shop', 'links', 'video'] as const) sim.launch(feature);
		for (const machine of live.state.board.nodes) machine.level = 10;
		live.state.pipeline.workers = 4;
		live.state.videoSlots = 3;
		broken.state.board.links = [];
		run(beta, 60);
		run(live, 60);
		run(broken, 60);
		expect(live.state.total.web).toBeGreaterThan(beta.state.total.web);
		expect(live.state.total.uploads).toBeGreaterThan(beta.state.total.uploads);
		expect(live.state.total.clicks).toBeGreaterThan(beta.state.total.clicks);
		expect(live.state.product.users).toBe(250);
		expect(broken.state.product.users).toBe(250);
		run(live, 60 * 17);
		expect(live.state.product.achieved).toBe(true);
		const before = live.state.product.users;
		run(live, 60);
		expect(live.state.product.users).toBeGreaterThan(before);
	}, 20_000); // Twenty simulated minutes on three floors: about 2 s alone, several times that beside the whole suite.
	it('keeps stock network and click settings isolated and bounds prolonged starvation', () => {
		const sim = connectedSandbox(18);
		sim.setIncidents(false);
		sim.state.videoSlots = 0;
		sim.state.pipeline.workers = 0;
		sim.state.board.links = sim.state.board.links.filter(([, to]) => to !== 'db1');
		run(sim, 5000);
		expect(sim.state.total.served).toBe(0);
		expect(sim.state.jobs.length).toBeLessThanOrEqual(256);
		expect(sim.state.total.refused).toBeGreaterThan(0);
		expect(connectedSandbox(18).state.board.links.length).toBeGreaterThan(0);
		expect(Sandbox.restore('invalid')).toBeNull();
		expect(featureAt(0, 5)).toBe(0);
	});
});
it('turns additional hot reads into downstream click traffic', () => {
	const plain = connectedSandbox(2),
		cached = connectedSandbox(2);
	wiredMachine(cached.state.board, 'cache', 720, 100);
	run(cached, 43);
	run(plain, 43);
	expect(cached.state.total.served).toBeGreaterThan(plain.state.total.served);
	expect(cached.state.total.clicks - plain.state.total.clicks).toBe(
		Math.floor(cached.state.total.served / 8) - Math.floor(plain.state.total.served / 8),
	);
});
it('keeps the author promise and six-second premiere opening observable', () => {
	const secure = connectedSandbox(1),
		stale = connectedSandbox(1);
	for (const sim of [secure, stale]) {
		sim.setIncidents(false);
		sim.state.pipeline.workers = 0;
		wiredMachine(sim.state.board, 'replica', 800, 80);
		sim.state.board.replicaShare = 100;
	}
	stale.state.board.authorPrimary = false;
	run(stale, 60);
	run(secure, 60);
	expect(stale.state.total.fresh).toBe(0);
	expect(secure.state.total.fresh).toBe(2);
	secure.state.videoSlots = 3;
	run(secure, 76);
	expect(secure.state.openingChecked).toBe(true);
	expect(secure.state.openingPreviews).toBe(8);
});

it('makes the premiere deadline sensitive to a narrow upload connection', () => {
	const fast = connectedSandbox(7143);
	fast.setIncidents(false);
	fast.state.pipeline.workers = 0;
	fast.state.videoSlots = 5;
	const app = fast.state.board.nodes.find(n => n.id === 'app1')!;
	app.level = 3;
	run(fast, 130);
	const slow = Sandbox.restore(JSON.stringify(fast.state))!;
	const wire = slow.state.board.links.find(([from]) => from === 'clients')!;
	slow.tuneLink(wire[2]!, 'bandwidth', 8);
	run(fast, 6);
	run(slow, 6);
	expect(fast.state.openingPreviews).toBe(8);
	expect(slow.state.openingPreviews).toBeLessThan(8);
});

it('checks upload placement at the writer reached by each physical path', () => {
	const sim = connectedSandbox(9);
	sim.state.pipeline.workers = 4;
	const other = sim.install('primary', 832, 448)!;
	expect(sim.connect('app2', other.id)).toBe(true);
	sim.state.board.nodes.find(n => n.id === 'app2')!.writerId = other.id;
	sim.launch('video');
	run(sim, 10);
	sim.state.incident = { kind:'storage-restart', label:'Writer restart', target:'db1', seed:9, start:10, end:32, manual:true };
	sim.tick();
	expect(sim.state.total.uploads).toBeGreaterThanOrEqual(3);
	expect(sim.state.total.refused).toBe(0);
	expect(sim.flow.get('app2>' + other.id)).toBeGreaterThanOrEqual(3);
	expect(sim.flow.has('app1>db1')).toBe(false);
});

it('cannot use nominal premiere capacity before accepted uploads enter the render queue', () => {
	const sim = connectedSandbox(7143);
	sim.setIncidents(false);
	sim.state.pipeline.workers = 0;
	sim.state.videoSlots = 5;
	sim.state.policy = 'Arrival order';
	sim.state.board.nodes.find(n => n.id === 'app1')!.level = 3;
	run(sim, 130);
	const wire = sim.state.board.links.find(([from]) => from === 'clients')!;
	sim.tuneLink(wire[2]!, 'bandwidth', 9);
	const refused = sim.state.total.refused;
	run(sim, 6);
	expect(sim.state.total.refused).toBe(refused);
	expect(sim.state.openingPreviews).toBe(6);
});
