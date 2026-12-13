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
		expect(deck.save()['local-guestbook'].ticks).toBe(3);
		expect(deck.byId.has('classic-guestbook')).toBe(false);
	});
	it('reconstructs every installed bay and continues with the same workload results', () => {
		const { deck, world } = floor();
		expect(deck.byId.get('deployment')!.apply({ at: 0, node: '', label: clusterStartLabel })).toBe(true);
		for (let i = 0; i < 9; i++) {
			world.tick();
			deck.tick(world);
		}
		const recovered = new ScenarioDeck(JSON.parse(JSON.stringify(deck.save())));
		for (const rack of deck.racks) {
			const loaded = recovered.byId.get(rack.spec.id)!;
			expect(loaded.save.ticks, rack.spec.id).toBe(rack.save.ticks);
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
			expect(rack.apply({ at: rack.save.ticks, node: '', label: name, value })).toBe(true);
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
			tutorial: { ticks: rack.save.ticks + 8, edits: [...rack.save.edits] },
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
			expect(fiber.apply({ at: 0, node: '', label: 'Lease fiber · $5/hr' })).toBe(true);
		expect(rack.apply({ at: 0, node: 'node-2', label: 'Provision cloud node · 0.4 cr/s' })).toBe(true);
		expect(rack.apply({ at: 0, node: 'node-3', label: 'Buy on-prem node · 18 cr' })).toBe(true);
		expect(rack.apply({ at: 0, node: '', label: clusterStartLabel })).toBe(true);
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
		expect(rack.apply({ at: 0, node: 'node-2', label: 'Provision cloud node · 0.4 cr/s' })).toBe(true);
		expect(rack.apply({ at: 0, node: 'web', label: 'Deploy failing revision' })).toBe(true);
		expect(rack.apply({ at: 0, node: '', label: clusterStartLabel })).toBe(true);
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
		expect(world.reportHealth(rack.relay, 3)).toBe(true);
		world.toggle(relay.id);
		expect(world.reportHealth(rack.relay, 3)).toBe(false);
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
		expect(restored.save().deployment).toMatchObject({ modelVersion: 1, ticks: 0, edits: [] });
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
