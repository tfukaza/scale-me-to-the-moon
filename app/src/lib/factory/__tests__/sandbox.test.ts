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
		run(decoy, 45 * 60);
		expect(decoy.state.product.achieved).toBe(true);
		expect(decoy.state.total.previews).toBe(0);
		expect(decoy.qualification.achieved).toBe(false);
		expect(decoy.qualification.rows.find(row => row.key === 'creators')).toMatchObject({ percent: 0, passed: false });
		const healthy = build(2, 4, 3, 4);
		run(healthy, 18 * 60);
		expect(healthy.rent).toBe(164);
		expect(healthy.qualification).toMatchObject({ achieved: true, waves: 6 });
		expect(Sandbox.restore(JSON.stringify(healthy.save()))?.qualification).toEqual(healthy.qualification);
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
		const arrivedEarlier = new Set(sim.save().clock!.events.flatMap(({ value }) =>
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
		const copy = Sandbox.restore(JSON.stringify(sim.save()))!;
		expect(copy.state).toEqual(sim.state);
		run(copy, 311);
		run(sim, 311);
		expect(copy.state).toEqual(sim.state);
		// Every click taken in is still waiting or has been counted. A visitor whose redirect reply was lost at the
		// end of a second is counted all the same, so the count can run ahead of the redirects.
		expect(sim.state.outstandingClicks).toHaveLength(sim.state.clickQueue.length);
		expect(sim.state.total.accepted - sim.state.total.counted).toBeLessThanOrEqual(sim.state.clickQueue.length);
		expect(sim.state.jobs.length + sim.state.total.previews + sim.state.total.hd).toBe(
			(sim.state.total.uploads - sim.state.total.refused) * 2,
		);
	});
	it('shows each render as a packet between the store its upload reached and the app slot that renders it', () => {
		const sim = connectedSandbox(3);
		sim.setIncidents(false);
		sim.state.videoSlots = 2;
		run(sim, 12);
		// Both render slots are on one app; `app/0` and `app/1` are its workers.
		const app = { id: sim.allocation.renderWorkers[0].split('/')[0] }, store = sim.state.board.nodes.find(node => node.kind === 'primary')!;
		expect(sim.allocation.renderWorkers).toEqual([app.id + '/0', app.id + '/1']);
		const legs = sim.traffic.legs.filter(leg => leg.kind === 'job'), stays = sim.traffic.stays.filter(stay => stay.kind === 'job');
		expect(sim.state.total.uploads).toBeGreaterThan(0);
		expect(legs.length).toBeGreaterThan(0);
		// A render comes to the app against its cable to the store, and the result goes back along it.
		expect([...new Set(legs.map(leg => leg.cable))]).toEqual([app.id + '>' + store.id]);
		expect(legs.some(leg => leg.reply) && legs.some(leg => !leg.reply)).toBe(true);
		expect(new Set(stays.map(stay => stay.node))).toEqual(new Set([store.id, app.id]));
		// No more renders are at the app at once than it has render slots.
		for (let at = 10000; at < 12000; at += 50)
			expect(stays.filter(stay => stay.node === app.id && stay.arrive <= at && stay.end > at).length).toBeLessThanOrEqual(2);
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
		const restored = Sandbox.restore(JSON.stringify(sim.save()))!;
		run(restored, 150);
		run(sim, 150);
		expect(restored.state).toEqual(sim.state);
		sim.setIncidents(false);
		sim.tick();
		expect(sim.flow.has(e.target)).toBe(true);
	});
	it('reopens only a save taken by this version, with its clock', () => {
		const sim = connectedSandbox(84);
		run(sim, 17);
		const saved = sim.save();
		expect(Sandbox.restore(JSON.stringify(saved))?.now).toBe(17_000);
		// Saves from before the Sandbox ran on the engine are not carried over.
		expect(Sandbox.restore(JSON.stringify({ ...saved, version: 4 }))).toBeNull();
		expect(Sandbox.restore(JSON.stringify({ ...saved, clock: undefined }))).toBeNull();
		expect(Sandbox.restore(JSON.stringify({ ...saved, time: 16 }))).toBeNull();
		// The live floor keeps no copy of the clock it saved.
		expect(sim.state.clock).toBeUndefined();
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
	const slow = Sandbox.restore(JSON.stringify(fast.save()))!;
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

describe('the Sandbox on the engine clock', () => {
	const live = (seed: number) => {
		const sim = connectedSandbox(seed);
		for (const service of ['shop', 'video', 'links'] as const) sim.launch(service);
		return sim;
	};
	const flows = (sim: Sandbox) => [[...sim.flow].sort(), [...sim.replyFlow].sort()];

	it('plays the same in slices of any size as in whole seconds', () => {
		for (const step of [50, 7, 1000 / 3]) {
			const whole = live(61), sliced = live(61);
			for (let second = 0; second < 30; second++) {
				whole.tick();
				for (let at = second * 1000 + step; at < (second + 1) * 1000; at += step) sliced.advanceTo(at);
				sliced.advanceTo((second + 1) * 1000);
				expect(sliced.state.total, step + ' ms, second ' + second).toEqual(whole.state.total);
				expect(flows(sliced)).toEqual(flows(whole));
			}
			expect(sliced.now).toBe(30_000);
			expect(sliced.state).toEqual(whole.state);
		}
	});

	it('moves a request while the second is under way', () => {
		const sim = live(61);
		sim.advanceTo(400);
		// Visitors are on the cables and some have been answered; the second's tally is not in the totals yet.
		expect(sim.traffic.legs.length).toBeGreaterThan(0);
		expect(sim.state.total.served).toBe(0);
		expect(sim.state.time).toBe(0);
		expect(sim.now).toBe(400);
		sim.advanceTo(1000);
		expect(sim.state.total.served).toBeGreaterThan(0);
		expect(sim.state.time).toBe(1);
	});

	it('reopens a save taken inside a second and goes on as if it had never stopped', () => {
		const sim = live(62);
		let reopened = live(62);
		for (const at of [730, 4_512.5, 10_001, 10_999, 24_250, 31_000, 42_618]) {
			reopened.advanceTo(at);
			const saved = reopened.save();
			expect(saved.clock!.now).toBe(at);
			// Inside a second the save carries the second's own progress; between two seconds it has none to carry.
			expect(!!saved.clicking).toBe(at % 1000 !== 0);
			reopened = Sandbox.restore(JSON.stringify(saved))!;
			expect(reopened.now).toBe(at);
		}
		sim.advanceTo(60_000);
		reopened.advanceTo(60_000);
		expect(reopened.state.total).toEqual(sim.state.total);
		expect(flows(reopened)).toEqual(flows(sim));
		expect(reopened.state).toEqual(sim.state);
		expect(reopened.state.total.counted).toBeGreaterThan(0);
	});

	it('applies an edit to the second under way', () => {
		const control = live(63), cut = live(63), mended = live(63);
		for (const sim of [control, cut, mended]) sim.advanceTo(5_300);
		for (const sim of [cut, mended]) sim.disconnect('clients', 'router1');
		mended.advanceTo(5_500);
		expect(mended.connect('clients', 'router1')).toBe(true);
		for (const sim of [control, cut, mended]) sim.advanceTo(6_000);
		const served = (sim: Sandbox) => sim.state.lastServed;
		// The cut stops new visitors at once, and mending it lets them in again before the second ends.
		expect(served(control)).toBeGreaterThan(served(mended));
		expect(served(mended)).toBeGreaterThan(served(cut));
		expect(served(cut)).toBeGreaterThan(0);
		// The offered traffic of the second was planned when it opened and is the same in all three.
		expect(cut.state.lastWeb).toBe(control.state.lastWeb);
		cut.advanceTo(7_000);
		expect(served(cut)).toBe(0);
	});

	it('gives a machine resized inside a second the rest of its new grant', () => {
		const small = live(64), grown = live(64);
		for (const sim of [small, grown]) {
			sim.setDemand(4);
			sim.advanceTo(12_200);
		}
		for (const n of grown.state.board.nodes) if (n.kind === 'app' || n.kind === 'primary') resizeMachine(n, 6);
		grown.rewire();
		for (const sim of [small, grown]) sim.advanceTo(13_000);
		expect(grown.state.lastServed).toBeGreaterThan(small.state.lastServed);
	});

	it('cuts at once and scores a drill tripped inside a second from the next whole second', () => {
		const sim = live(65), control = live(65);
		for (const each of [sim, control]) {
			each.setIncidents(false);
			each.advanceTo(8_400);
		}
		const wire = sim.state.board.links.find(([from, to]) => from === 'clients' && to === 'router1')!;
		expect(sim.tripTarget(wire[2]!)).toBe(true);
		expect(sim.event).toMatchObject({ start: 8, end: 20, wireId: wire[2] });
		expect(sim.state.drillWindow).toMatchObject({ start: 9, end: 20, arrivals: 0, replies: 0 });
		for (const each of [sim, control]) each.advanceTo(9_000);
		// The cable is cut for the rest of second 8, which the drill does not score.
		expect(sim.state.lastServed).toBeGreaterThan(0);
		expect(sim.state.lastServed).toBeLessThan(control.state.lastServed);
		expect(sim.state.drillWindow).toMatchObject({ arrivals: 0, replies: 0 });
		sim.advanceTo(10_000);
		expect(sim.state.lastServed).toBe(0);
		expect(sim.state.drillWindow).toMatchObject({ arrivals: sim.state.lastWeb, replies: 0 });
		// Tripped between two seconds, the drill scores from that second on.
		const even = live(65);
		even.setIncidents(false);
		even.advanceTo(8_000);
		expect(even.tripTarget(wire[2]!)).toBe(true);
		expect(even.state.drillWindow).toMatchObject({ start: 8, end: 20 });
	});

	it('counts preparation without moving the floor clock', () => {
		const sim = Sandbox.workshop(66);
		sim.advanceTo(2_500);
		expect(sim.state.service.preparation).toBe(2);
		sim.advanceTo(600);
		expect(sim.state.service.preparation).toBe(3);
		expect(sim.now).toBe(0);
		expect(sim.state.time).toBe(0);
		changeService(sim.state.service);
		sim.advanceTo(1_000);
		expect(sim.now).toBe(1_000);
		expect(sim.state.service).toMatchObject({ phase: 'online', preparation: 3, elapsed: 1 });
	});
});
