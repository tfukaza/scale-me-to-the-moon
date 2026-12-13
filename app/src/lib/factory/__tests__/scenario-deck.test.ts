import { describe, expect, it } from 'vitest';
import { CityWorld } from '../city/world';
import { ScenarioDeck, fitScenarioDeck } from '../city/scenario-deck';
import { cityMap } from '../city/map-view';
import { machineSprite } from '../machine-sprites';
import { project } from '../isometric';
import { difficulties, menuScenarios } from '../scenario-menu';
import { serviceBays } from '../floor/http-district';
import { contracts } from '../scaling';
import { cases } from '../cases/catalog';
import { clusterStartLabel } from '../floor/cluster-district';
import type { TrafficView } from '../../game/traffic';

function floor() {
	const world = new CityWorld();
	fitScenarioDeck(world);
	return { world, deck: new ScenarioDeck() };
}

it('ranks each standalone scenario once and keeps its goals local', () => {
	expect(difficulties.map(tier => menuScenarios.filter(scenario => scenario.difficulty === tier).length)).toEqual([6, 5, 5, 2]);
	expect(new Set(menuScenarios.map(scenario => scenario.id)).size).toBe(18);
	expect(menuScenarios.slice(0, 5).map(scenario => scenario.id)).toEqual(['blog', 'catalog', 'video', 'watch-party', 'transit-alerts']);
	for (const scenario of menuScenarios) {
		expect(scenario.goals.length).toBeGreaterThan(1);
		expect(new Set(scenario.goals.map(goal => goal.id)).size).toBe(scenario.goals.length);
	}
});
describe('populated Everything Floor', () => {
	it('loads an old bay clock and traffic setting into the release HTTP service', () => {
		const deck = new ScenarioDeck({ 'classic-guestbook': {
			ticks: 3, edits: [{ at: 0, node: '', label: 'Traffic multiplier', value: '4' }],
		} });
		const bay = deck.byId.get('local-guestbook')!;
		expect(bay.view().stats).toContainEqual({ label: 'Delivered', value: 12 });
		expect(deck.save()['local-guestbook'].ms).toBe(3000);
		expect(deck.byId.has('classic-guestbook')).toBe(false);
	});
	it('reconstructs every installed bay and continues with the same workload results', () => {
		const { deck, world } = floor();
		expect(deck.byId.get('deployment')!.apply({ node: '', label: clusterStartLabel })).toBe(true);
		for (let i = 0; i < 9; i++) {
			world.tick();
			deck.tick(world);
		}
		const recovered = new ScenarioDeck(JSON.parse(JSON.stringify(deck.save())));
		for (const rack of deck.racks) {
			const loaded = recovered.byId.get(rack.spec.id)!;
			expect(loaded.save.ms, rack.spec.id).toBe(rack.save.ms);
			expect(loaded.view().stats, rack.spec.id).toEqual(rack.view().stats);
			rack.tick();
			loaded.tick();
			expect(loaded.view().stats, rack.spec.id).toEqual(rack.view().stats);
			expect(loaded.trial.flow, rack.spec.id).toEqual(rack.trial.flow);
		}
	});
	it('replays a tutorial TTL trial and preserves progress made before the lesson was added', () => {
		const deck = new ScenarioDeck();
		const rack = deck.byId.get('tutorial')!;
		function advance(seconds: number) {
			for (let i = 0; i < seconds; i++) rack.tick();
		}
		function select(label?: string, value?: string) {
			const name = label ?? rack.view().settings[0]?.label;
			expect(name).toBeTruthy();
			expect(rack.apply({ node: '', label: name, value })).toBe(true);
		}
		for (let i = 0; i < 5; i++) select();
		advance(8);
		select('Continue lesson');
		advance(8);
		select('Continue lesson');
		for (let i = 0; i < 3; i++) select();
		advance(24);
		select('Continue lesson');

		const legacy = new ScenarioDeck({
			tutorial: { ms: rack.save.ms + 8000, edits: [...rack.save.edits] },
		}).byId.get('tutorial')!;
		expect(legacy.view().settings[0]?.label).toBe('Continue lesson');
		legacy.restart();
		expect(legacy.save.modelVersion).toBe(1);

		advance(19);
		select('Inspect stale reply');
		expect(rack.view().detail).toContain('ms left at lookup');
		select('TTL for new entries (s)', '0.5');
		advance(27);
		expect(rack.view().settings.find(setting => setting.label === 'Grow audience again')?.disabled).toBe(false);
		const restored = new ScenarioDeck(deck.save()).byId.get('tutorial')!;
		expect(restored.view().stats).toEqual(rack.view().stats);
		expect(restored.trial.board.nodes.find(node => node.kind === 'cache')?.cachePolicy?.ttl).toBe(0.5);
	});
	it('locates the physical ingress and follows its installed hop through faults and rewiring', () => {
		const { world, deck } = floor();
		const pin = () => cityMap(world, deck).board.publicIngress;
		expect(pin()).toEqual({ id: 'fiber', next: 'gateway', status: '' });
		const lead = world.s.layout.cables.find((c) => c.from === 'fiber')!;
		world.toggle(lead.id);
		expect(pin()?.status).toBe('Cable offline');
		world.toggle('fiber');
		expect(pin()?.status).toBe('Offline');
		world.toggle('fiber');
		world.removeCable(lead.id);
		expect(pin()?.status).toBe('Disconnected');
		expect(world.connect('fiber', 'app')).toBeFalsy();
		expect(pin()).toEqual({ id: 'fiber', next: 'app', status: '' });
	});
	it('fits the scenario catalogs, equipment and real workload routes on one contiguous deck', () => {
		const { world, deck } = floor();
		const aliases: Record<string, string> = { video: 'render', clickstream: 'clicks' };
		const standaloneOnly = new Set(['watch-party', 'transit-alerts', 'wide-surge', 'doorbusters']);
		const ids = menuScenarios.filter(s => !standaloneOnly.has(s.id)).map(s => aliases[s.id] ?? s.id);
		for (const id of [
			...ids,
			...cases.map((c) => c.id),
			...Object.keys(contracts),
			...serviceBays.map(bay => bay.id),
			'tutorial',
			'growth',
			'activity',
		]) {
			expect(deck.byId.has(id), id).toBe(true);
		}
		world.tick();
		deck.tick(world);
		const { board, activeCables } = cityMap(world, deck);
		expect(activeCables).toBeGreaterThan(40);
		expect(board.platforms).toHaveLength(1);
		expect(board.nodes.length).toBeGreaterThanOrEqual(100);
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		expect(nodes.size).toBe(board.nodes.length);
		for (const [a, b] of board.links)
			expect(nodes.has(a) && nodes.has(b), a + ' → ' + b).toBe(true);
		const site = world.s.layout.sites[0];
		for (const [i, n] of board.nodes.entries()) {
			expect(
				n.x >= site.x && n.y >= site.y && n.x <= site.x + site.width && n.y <= site.y + site.height,
				n.id,
			).toBe(true);
			expect(
				board.nodes.slice(i + 1).find((b) => Math.abs(b.x - n.x) < 96 && Math.abs(b.y - n.y) < 96),
				n.id,
			).toBeUndefined();
		}
		const core = board.nodes.filter((n) => !n.fixed && !n.id.startsWith('floor-relay-'));
		expect(new Set(core.map((n) => machineSprite(n.kind, n.level, n.art).url)).size).toBe(
			core.length,
		);
	});
	it('uses less than half the original area per bay with room for playable expansions', () => {
		const { world, deck } = floor();
		const main = world.s.layout.sites[0];
		const originalAreaPerBay = (2048 * 5504) / 28;
		expect((main.width * main.height) / deck.racks.length).toBeLessThan(originalAreaPerBay / 2);
		const rack = deck.byId.get('deployment')!,
			fiber = deck.byId.get('fiber')!;
		const anchors = new Map(cityMap(world, deck).board.nodes.map((n) => [n.id, [n.x, n.y]]));
		for (let i = 0; i < 2; i++)
			expect(fiber.apply({ node: '', label: 'Lease fiber · $5/hr' })).toBe(true);
		expect(rack.apply({ node: 'node-2', label: 'Provision cloud node · 0.4 cr/s' })).toBe(true);
		expect(rack.apply({ node: 'node-3', label: 'Buy on-prem node · 18 cr' })).toBe(true);
		expect(rack.apply({ node: '', label: clusterStartLabel })).toBe(true);
		for (let t = 0; t < 28; t++) {
			world.tick();
			deck.tick(world);
		}
		const { board } = cityMap(world, deck);
		const hosts = board.nodes.filter((node) => node.id.startsWith('deployment/') && node.cluster?.kind === 'host');
		expect(hosts).toHaveLength(3);
		expect(new Set(hosts.map((host) => project(host).y)).size).toBe(1);
		const appColumn = project(board.nodes.find((node) => node.id === 'readers/app-host')!).x;
		const databaseReaders = board.nodes.filter((node) => node.id.startsWith('readers/reader-')).map(project);
		expect(databaseReaders.length).toBeGreaterThan(0);
		for (const reader of databaseReaders) expect(reader.x).toBeGreaterThan(appColumn);
		for (const bay of board.bays!) {
			const nodes = board.nodes.filter((n) => n.id.startsWith(bay.id + '/'));
			for (const n of nodes) {
				expect(
					n.x >= bay.x && n.x <= bay.x + bay.width && n.y >= bay.y && n.y <= bay.y + bay.height,
					n.id,
				).toBe(true);
				if (anchors.has(n.id)) expect([n.x, n.y]).toEqual(anchors.get(n.id));
			}
		}
	});
	it('compacts an old populated save without recreating a cut relay or moving player equipment', () => {
		const { world, deck } = floor(),
			main = world.s.layout.sites[0];
		delete main.bayLayoutVersion;
		main.bayStart = 704;
		main.height = 5504;
		for (const n of world.s.layout.units)
			if (n.id.startsWith('floor-relay-')) {
				n.x = 1024;
				n.y = 704 + (Number(n.id.slice(12)) + 1) * 480 - 16;
			}
		const user = world.build(main.id, 'cache', { x: 1792, y: 640 })!;
		const lead = world.s.layout.cables.find((c) => c.from === 'floor-relay-0')!;
		world.removeCable(lead.id);
		const loaded = fitScenarioDeck(CityWorld.load(world.save()), deck);
		expect(loaded.net.units.get(user.id)).toEqual(user);
		expect(loaded.s.layout.sites[0].bayStart!).toBeGreaterThan(user.y + 96);
		expect(loaded.net.cables.has(lead.id)).toBe(false);
		expect(loaded.net.units.get('floor-relay-9')!.y).toBeLessThan(loaded.s.layout.sites[0].height);
	});
	it('resumes traffic from a running schema 1 save that predates the outbox', () => {
		const { world, deck } = floor();
		world.s.time = 206;
		world.s.served = 997;
		const { outbox, coldReaders, undelivered, access, accessSamples, ...legacy } = world.s;
		const loaded = fitScenarioDeck(CityWorld.load(JSON.stringify(legacy)), deck);
		expect(loaded.s.time).toBe(206);
		expect(loaded.s.served).toBe(997);
		for (let i = 0; i < 3; i++) {
			loaded.tick();
			deck.tick(loaded);
		}
		expect(loaded.s.time).toBe(209);
		expect(cityMap(loaded, deck).activeCables).toBeGreaterThan(40);
		expect(Number.isFinite(loaded.s.undelivered)).toBe(true);
	});
	it('projects Pod stacks, replays placement and a rollout on reload, and observes a telemetry cut', () => {
		const { world, deck } = floor(),
			rack = deck.byId.get('deployment')!;
		expect(rack.apply({ node: 'node-2', label: 'Provision cloud node · 0.4 cr/s' })).toBe(true);
		expect(rack.apply({ node: 'web', label: 'Deploy failing revision' })).toBe(true);
		expect(rack.apply({ node: '', label: clusterStartLabel })).toBe(true);
		for (let t = 0; t < 14; t++) {
			world.tick();
			deck.tick(world);
			if (t === 1)
				expect(new ScenarioDeck(deck.save()).byId.get('deployment')!.trial.board).toEqual(rack.trial.board);
		}
		const nodes = cityMap(world, deck).board.nodes.filter((n) =>
			n.id.startsWith('deployment/node-'),
		);
		const pods = nodes.flatMap((n) => n.cluster?.kind === 'host' ? n.cluster.pods : []);
		expect(pods).toContainEqual(expect.objectContaining({ workload: 'web', phase: 'failed' }));
		expect(pods).toContainEqual(expect.objectContaining({ workload: 'render', phase: 'ready' }));
		const stored = deck.save(),
			reload = new ScenarioDeck(stored);
		expect(reload.byId.get('deployment')?.trial.board.nodes).toEqual(rack.trial.board.nodes);
		const relay = world.s.layout.cables.find((c) => c.from === 'floor-relay-0' && c.to === 'log')!;
		// A report that gets through is a packet from the bay's machine to its relay and on to the log.
		const reports = () => world.packets.legs.filter(leg => leg.kind === 'background' && leg.to === rack.relay);
		const before = reports().length, sender = 'deployment/' + rack.trial.board.nodes[0].id;
		expect(world.reportHealth(rack.relay, 3, sender)).toBe(true);
		const sent = reports().at(-1)!;
		expect(reports().length).toBe(before + 1);
		expect(world.packets.legs.filter(leg => leg.id === sent.id).map(leg => [leg.cable, leg.t0, leg.t1]))
			.toEqual([[sender + '>' + rack.relay, world.now, world.now + 3], [rack.relay + '>log', world.now + 3, world.now + 3 + relay.latency]]);
		world.toggle(relay.id);
		expect(world.reportHealth(rack.relay, 3, sender)).toBe(false);
		expect(reports().length).toBe(before + 1);
		const last = rack.lastReport;
		for (let t = 0; t < 8; t++) {
			world.tick();
			deck.tick(world);
		}
		expect(rack.trial.time).toBe(22);
		expect(rack.lastReport).toBe(last);
		world.toggle(relay.id);
		expect(world.reportHealth(rack.relay, 3)).toBe(true);
	});
	it('archives only the former Kubernetes bay and keeps a new cluster idle until its own start', () => {
		const { world, deck } = floor();
		const saved = deck.save();
		const former = { ticks: 21, edits: [{ at: 2, node: '', label: 'Deploy healthy revision' }] };
		saved.deployment = former;
		const restored = new ScenarioDeck(saved);
		for (let tick = 0; tick < 5; tick++) {
			world.tick();
			restored.tick(world);
		}
		expect(restored.save()['deployment-legacy']).toEqual(former);
		expect(restored.save().deployment).toMatchObject({ modelVersion: 1, ms: 0, edits: [] });
		expect(restored.byId.get('readers')!.trial.time).toBe(5);
		expect(new ScenarioDeck(restored.save()).save()['deployment-legacy']).toEqual(former);
	});
	it('upgrades saved floors once and preserves rewiring and additional platforms', () => {
		const world = new CityWorld();
		const optional = world.buildSite({ x: 0, y: 1024 })!;
		const before = structuredClone(optional);
		fitScenarioDeck(world);
		const main = world.s.layout.sites[0];
		expect(main.y + main.height).toBeLessThanOrEqual(optional.y);
		expect(optional).toEqual(before);
		const cable = world.s.layout.cables.find((c) => c.from === 'floor-relay-0')!;
		world.removeCable(cable.id);
		const saved = world.save();
		fitScenarioDeck(world);
		expect(world.save()).toEqual(saved);
	});
});

describe('the racks\' packets on the Everything Floor', () => {
	/** A floor that has played `seconds`, a whole second at a time. */
	function played(seconds: number) {
		const deck = new ScenarioDeck(), world = fitScenarioDeck(new CityWorld(), deck);
		for (let second = 0; second < seconds; second++) {
			world.tick();
			deck.tick(world);
		}
		return { world, deck };
	}
	const of = (view: TrafficView, bay: string) => view.legs.filter(leg => leg.from.startsWith(bay + '/'));

	it('plays each rack\'s own record on the cables and machines the city draws for it, as it happens', () => {
		const { world, deck } = played(8);
		const scene = cityMap(world, deck), view = scene.sim.traffic;
		expect(view.legs).toBe(world.packets.legs);
		const [racks] = view.mounted!;
		const cables = new Set(scene.board.links.map(([a, b]) => a + '>' + b)), machines = new Set(scene.board.nodes.map(node => node.id));
		expect(racks.legs.length).toBeGreaterThan(1000);
		for (const leg of racks.legs) expect(cables.has(leg.cable), leg.cable).toBe(true);
		for (const stay of racks.stays) expect(machines.has(stay.node), stay.node).toBe(true);
		// A rack that has played since the city began is on the city's clock: a crossing shows at its own time.
		const rack = deck.byId.get('catalog')!, catalog = of(racks, 'catalog');
		expect(rack.trial.now).toBe(world.now);
		expect(catalog.length).toBeGreaterThan(100);
		const own = new Set(rack.trial.traffic!.legs.map(leg => leg.t0 + '>' + leg.t1));
		for (const leg of catalog) expect(own.has(leg.t0 + '>' + leg.t1)).toBe(true);
		// What ended more than a second ago is no longer on the floor, and is left out.
		expect(Math.min(...catalog.map(leg => leg.t1))).toBeGreaterThanOrEqual(world.now - 1000);
		expect(rack.trial.traffic!.legs.some(leg => leg.t1 < world.now - 1000)).toBe(true);
	});

	/** A floor played to `ms` in slices of `slice` ms, as the page plays it frame by frame. */
	function followed(ms: number, slice: number, deck = new ScenarioDeck()) {
		const world = fitScenarioDeck(new CityWorld(), deck);
		expect(deck.byId.get('deployment')!.apply({ node: '', label: clusterStartLabel })).toBe(true);
		followTo(world, deck, ms, slice);
		return { world, deck };
	}
	function followTo(world: CityWorld, deck: ScenarioDeck, ms: number, slice: number) {
		while (world.now < ms) {
			const second = world.s.time;
			world.advanceTo(Math.min(ms, (second + 1) * 1000, world.now + slice));
			deck.follow(world);
			if (world.s.time !== second) deck.second(world);
		}
	}
	/** Everything a rack shows: its clock, its panel, its results, and each machine's queue and condition. */
	function reading(deck: ScenarioDeck) {
		return deck.racks.map(({ spec, trial, save, lastReport }) => ({
			id: spec.id, now: trial.now, time: trial.time, done: trial.done, ms: save.ms, lastReport,
			stats: trial.view().stats, results: trial.results?.(),
			flow: [...trial.flow], replies: [...trial.replyFlow ?? []], down: trial.downLink ?? null,
			machines: trial.board.nodes.map(node => [node.id, trial.queue(node), trial.condition(node.id)]),
		}));
	}

	/** Compares rack by rack, so a difference names its bay. */
	function same(actual: ReturnType<typeof reading>, expected: ReturnType<typeof reading>) {
		expect(actual.map(rack => rack.id)).toEqual(expected.map(rack => rack.id));
		for (let i = 0; i < expected.length; i++) expect(actual[i], expected[i].id).toEqual(expected[i]);
	}

	it('plays every rack to the same outcome whatever the size of the slices', () => {
		// 70 s covers a rack that ends at 60 s and starts again, and one whose trial ends between two seconds.
		const whole = followed(70_000, 1000), frames = followed(70_000, 16.7);
		const expected = reading(whole.deck);
		same(reading(frames.deck), expected);
		expect(expected.filter(rack => rack.now > 0).length).toBe(expected.length);
		// The auction's trial lasts 4.6 s: each run began at the ms the one before it ended.
		expect(expected.find(rack => rack.id === 'auction-night')!.ms).toBe(70_000 % 4600);
	}, 30_000);

	it('keeps each rack on the city\'s clock between seconds, with the packets in flight on the floor', () => {
		const { world, deck } = followed(12_340, 17);
		const rack = deck.byId.get('catalog')!;
		expect(rack.trial.now).toBe(12_340);
		expect(rack.save.ms).toBe(12_340);
		const catalog = of(deck.mounted(), 'catalog');
		expect(catalog.some(leg => leg.t0 <= world.now && leg.t1 >= world.now - 20)).toBe(true);
		expect(Math.max(...catalog.map(leg => leg.t0))).toBeLessThanOrEqual(world.now + 1000);
		// A bay whose model plays a whole second at a time has that second on record before the floor shows it.
		const clicks = deck.byId.get('clicks')!;
		expect(clicks.trial.now).toBe(12_340);
		expect(clicks.trial.traffic!.now).toBe(13_000);
		expect(of(deck.mounted(), 'clicks').some(leg => leg.t0 > world.now)).toBe(true);
	});

	it('changes a setting at the ms it was changed when a save is loaded', () => {
		const { world, deck } = followed(9_415, 17);
		const guestbook = deck.byId.get('local-guestbook')!;
		expect(guestbook.apply({ node: '', label: 'Traffic multiplier', value: '4' })).toBe(true);
		expect(guestbook.save.edits).toEqual([{ at: 9_415, node: '', label: 'Traffic multiplier', value: '4' }]);
		// Every other bay has its first open setting changed between two seconds, on the bay or on one of its machines.
		let changed = 1;
		for (const rack of deck.racks) {
			if (rack === guestbook || rack.spec.id === 'deployment') continue;
			for (const node of ['', ...rack.trial.board.nodes.map(machine => machine.id)]) {
				const setting = rack.view(node).settings.find(item => !item.disabled && (item.kind === 'action' || item.choices.some(choice => choice.value !== item.value)));
				if (!setting) continue;
				const value = setting.kind === 'choice' ? setting.choices.find(choice => choice.value !== setting.value)!.value : undefined;
				expect(rack.apply({ node, label: setting.label, value }), rack.spec.id + ' · ' + setting.label).toBe(true);
				changed++;
				break;
			}
		}
		expect(changed).toBeGreaterThan(deck.racks.length / 2);
		followTo(world, deck, 21_050, 17);
		const loaded = new ScenarioDeck(JSON.parse(JSON.stringify(deck.save())));
		same(reading(loaded), reading(deck));
		// The loaded racks carry on as the played ones do.
		loaded.attach(world.now);
		const again = CityWorld.load(world.save());
		followTo(world, deck, 30_000, 17);
		followTo(again, loaded, 30_000, 31);
		same(reading(loaded), reading(deck));
	}, 30_000);

	it('copies the records only when a rack has played on, restarted or been edited', () => {
		const { world, deck } = played(5);
		const first = deck.mounted(), entry = first.legs[0], count = first.legs.length;
		expect(deck.mounted().legs[0]).toBe(entry);
		expect(cityMap(world, deck).sim.traffic.mounted![0].legs).toHaveLength(count);
		// A restarted rack has nothing to show until it plays again; the others play on.
		deck.byId.get('catalog')!.restart();
		const after = deck.mounted();
		expect(of(after, 'catalog')).toHaveLength(0);
		expect(of(after, 'blog').length).toBeGreaterThan(0);
		// So has a rack whose setting rebuilt its trial.
		const exchange = deck.byId.get('link-exchange')!;
		expect(of(after, 'link-exchange').length).toBeGreaterThan(0);
		expect(exchange.apply({ node: '', label: 'Database engine', value: 'Indexed SQL' })).toBe(true);
		expect(of(deck.mounted(), 'link-exchange')).toHaveLength(0);
		world.tick();
		deck.tick(world);
		expect(of(deck.mounted(), 'catalog').length).toBeGreaterThan(0);
		expect(of(deck.mounted(), 'link-exchange').length).toBeGreaterThan(0);
	});

	it('shows nothing for racks that stand still: a site that is offline, a cluster not yet started', () => {
		const { world, deck } = played(4);
		expect(of(deck.mounted(), 'deployment')).toHaveLength(0);
		world.s.layout.sites[0].online = false;
		world.tick();
		deck.tick(world);
		expect(deck.mounted().legs).toHaveLength(0);
		expect(deck.mounted().stays).toHaveLength(0);
	});

	it('reads the compute, incident and render bays on the boards drawn for them', () => {
		const { world, deck } = played(14);
		const racks = deck.mounted();
		const cablesOf = (bay: string) => new Set(of(racks, bay).map(leg => leg.cable));
		// Kubernetes: visitors reach the Pods through the Service, and the Pods their stores through the pool.
		const readers = [...cablesOf('readers')].map(cable => cable.replaceAll('readers/', '')).sort();
		expect(readers).toEqual(expect.arrayContaining(['clients>service', 'service>app-host', 'app-host>storage']));
		expect(readers.filter(cable => cable.startsWith('storage>')).length).toBeGreaterThan(0);
		expect(readers.every(cable => /^(clients>service|service>app-host|app-host>storage|storage>(writer|reader-\d))$/.test(cable))).toBe(true);
		const service = of(racks, 'readers').filter(leg => !leg.reply && leg.cable.endsWith('/service'))[0];
		const pod = of(racks, 'readers').find(leg => leg.id === service.id && !leg.reply && leg.from.endsWith('/service'))!;
		expect(pod.t0).toBe(service.t1);
		// Films wait at the upload queue and render on the workers.
		const render = new Set(racks.stays.filter(stay => stay.node.startsWith('render/')).map(stay => stay.node));
		expect([...render]).toEqual(expect.arrayContaining(['render/queue', 'render/worker-1']));
		expect([...render].every(node => /^render\/(queue|worker-\d)$/.test(node))).toBe(true);
		// An incident's requests show at the first monitor of the part that holds them.
		const shown = new Set(racks.stays.filter(stay => stay.node.startsWith('objects/')).map(stay => stay.node));
		expect(shown.size).toBeGreaterThan(0);
		for (const node of shown) expect(deck.byId.get('objects')!.trial.board.nodes.some(n => 'objects/' + n.id === node)).toBe(true);
		expect(world.s.time).toBe(14);
	});

	it('plays the click pipeline and the activity history, whose models record every click and event', () => {
		const { deck } = played(14);
		const racks = deck.mounted();
		const cables = (bay: string) => [...new Set(of(racks, bay).map(leg => leg.cable.replaceAll(bay + '/', '')))].sort();
		expect(cables('clicks')).toEqual(['clients>redirect', 'redirect>workers', 'workers>sink']);
		expect(cables('activity')).toEqual(expect.arrayContaining(['api>kafka', 'clients>api', 'kafka>analytics', 'kafka>history']));
		expect(cables('activity').filter(cable => cable.startsWith('history>cassandra-')).length).toBeGreaterThan(1);
	});
});

