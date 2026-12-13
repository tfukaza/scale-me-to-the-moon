import { publishingArt, stackLabel } from '../stack-art';
import { databaseScenarios } from '../field-db/scenarios';
import { FieldDistrict } from '../floor/field-district';
import { TutorialDistrict, cacheTutorialVersion } from '../floor/tutorial-district';
import { districts } from '../floor/catalog';
import { FactoryDistrict } from '../floor/factory-districts';
import { ComputeDistrict } from '../floor/workshop-districts';
import { ClusterDistrict } from '../floor/cluster-district';
import { HttpDistrict, serviceBays } from '../floor/http-district';
import { ExchangeDistrict } from '../floor/exchange-district';
import { makeTrial } from '../floor/session';
import type { FloorTrial, FloorView } from '../floor/trial';
import { MountedTraffic, type MountTime, type TrafficView } from '../../game/traffic';
import { contracts, type Contract } from '../scaling';
import { offers, type Board, type Machine } from '../topology';
import type { ServiceArt } from '../service-art';
import type { CityWorld } from './world';
import { packBays, socketPosition, type BayLayout } from './bay-layout';
import { wire, type Position, type Site } from './network';
import { accessScenarios } from '../access-scenarios';
import { AccessDistrict } from '../floor/access-district';

interface ScenarioBay {
	id: string;
	title: string;
	create(): FloorTrial;
}
const bays: ScenarioBay[] = [];
function include(id: string, title: string, create: () => FloorTrial) {
	if (!bays.some((bay) => bay.id === id)) bays.push({ id, title, create });
}
include('deployment', 'Kubernetes', () => new ClusterDistrict());
for (const contract of Object.keys(contracts) as Contract[])
	include(
		contract,
		contracts[contract].name,
		() =>
			new ComputeDistrict(contract === 'feature' ? 'monolith' : 'kubernetes', true, 2, contract),
	);
for (const offer of offers) include(offer.id, offer.name, () => new FactoryDistrict(offer.id));
for (const district of districts)
	for (const drill of district.drills) include(drill.id, drill.name, () => makeTrial(drill.id));
include('link-exchange', 'The Link Exchange', () => new ExchangeDistrict());
for (const bay of serviceBays) include(bay.id, bay.title, () => new HttpDistrict(bay));

include('tutorial', 'First deployment', () => new TutorialDistrict());
for (const def of databaseScenarios) include(def.id, def.name, () => new FieldDistrict(def));
// An old save contributes its clock and traffic setting only, replayed on current equipment.
const previousBayKeys: Record<string, string> = {
	'local-guestbook': 'classic-guestbook', 'embedded-blog': 'classic-moonberry-pi',
	'database-blog': 'classic-intermediate-blog', 'endpoint-services': 'classic-blog-platform',
};
const originalBayCount = bays.length;
const originalRelayCount = Math.ceil(originalBayCount / 3);
for (const scenario of accessScenarios)
	include(scenario.id, scenario.name, () => new AccessDistrict(scenario));

// Maximum simultaneous installations in bays that expand into free sockets.
const expandable: Record<string, number> = {
	render: 7,
	clicks: 5,
	fiber: 13,
	tutorial: 6,
	// Keep the pre-release bay footprints around saved relay installations.
	'embedded-blog': 3,
	'endpoint-services': 18,
};

export function fitScenarioDeck(world: CityWorld, deck = new ScenarioDeck()) {
	const layout = world.s.layout;
	const site = layout.sites[0];
	const previousVersion = site.bayLayoutVersion ?? 0;
	const previousStart = site.bayStart;
	const alreadyInstalled = previousStart !== undefined;
	const geometry = deck.layout;
	const previousCount = site.bayCount ?? originalBayCount;
	if (
		previousVersion === 4 && previousCount === deck.racks.length && previousStart !== undefined
		&& site.width >= geometry.width && site.height >= previousStart + geometry.height
	) return world;
	// Preserve player-built equipment and one clear build row in the service area.
	if (previousVersion < 2 || site.bayStart === undefined) {
		const core = layout.units.filter(
			(n) => n.site === site.id && (!n.id.startsWith('floor-relay-') || n.y < (previousStart ?? 0)),
		);
		site.bayStart = Math.ceil((Math.max(0, ...core.map((n) => n.y)) + 144) / 32) * 32;
	}
	site.width = Math.max(site.width, geometry.width);
	site.height = site.bayStart + geometry.height;
	site.bayLayoutVersion = 4;
	site.bayCount = deck.racks.length;
	if (
		layout.sites
			.slice(1)
			.some(
				(s) =>
					s.x < site.x + site.width + 64 &&
					s.x + s.width + 64 > site.x &&
					s.y < site.y + site.height + 64 &&
					s.y + s.height + 64 > site.y,
			)
	)
		site.y = Math.min(...layout.sites.slice(1).map((s) => s.y)) - site.height - 96;
	let upstream = layout.units.find((n) => n.role === 'log' && n.site === site.id);
	for (const [row, anchor] of geometry.relays.entries()) {
		const id = 'floor-relay-' + row;
		let relay = layout.units.find((n) => n.id === id);
		if (previousVersion < 4 && relay && relay.site === site.id && relay.y >= (previousStart ?? site.bayStart)) {
			relay.x = anchor.x;
			relay.y = site.bayStart + anchor.y;
		}
		const newAccessRelay = row >= originalRelayCount && previousCount <= originalBayCount;
		if (!relay && (!alreadyInstalled || newAccessRelay)) {
			relay = {
				id,
				site: site.id,
				role: 'collector',
				x: anchor.x,
				y: site.bayStart + anchor.y,
				online: true,
			};
			layout.units.push(relay);
			if (upstream) wire(layout, relay, upstream);
		}
		upstream = relay;
	}
	world.net.rebuild();
	return world;
}

type SettingEdit = { at: number; node: string; label: string; value?: string };
interface BaySave {
	modelVersion?: number;
	legacyTutorialEdits?: number;
	lastReport?: number | null;
	ticks: number;
	edits: SettingEdit[];
}
export type DeckSave = Record<string, BaySave>;
const clusterSaveVersion = 1;
function defaultArt(n: Machine): ServiceArt | undefined {
	if (n.art) return n.art;
	if (n.kind === 'client') return 'terminal';
	if (n.kind === 'cache') return 'cache-bank';
	if (n.kind === 'counter') return 'worker';
	if (n.kind === 'report') return 'analytics';
	return undefined;
}
const bayArt: Record<string, Record<string, ServiceArt>> = {
	activity: { analytics: 'analytics', history: 'worker' },
};
export class ScenarioRack {
	trial: FloorTrial;
	readonly origin: Position;
	private readonly slots = new Map<string, number>();
	private occupied = new Set<number>();
	readonly relay: string;
	active = false;
	sent = false;
	lastReport: number | null = null;
	save: BaySave = { ticks: 0, edits: [] };
	/** Where the trial's last step sits on the clock of the floor that hosts it, and the record that step wrote. */
	placed?: MountTime & { record: TrafficView };
	/** Counts every step, restart and edit, so the host knows when its copy of the packets is out of date. */
	changes = 0;
	constructor(
		readonly spec: ScenarioBay,
		index: number,
		readonly layout: BayLayout,
		trial: FloorTrial,
		saved?: BaySave,
	) {
		const relay = index < originalBayCount
			? Math.floor(index / 3)
			: originalRelayCount + Math.floor((index - originalBayCount) / 3);
		this.relay = 'floor-relay-' + relay;
		this.origin = layout.origin;
		this.trial = trial;
		if (trial instanceof ClusterDistrict) this.save.modelVersion = clusterSaveVersion;
		if (trial instanceof TutorialDistrict) {
			this.save.modelVersion = cacheTutorialVersion;
			if (saved && Array.isArray(saved.edits)) {
				const oldCount = saved.modelVersion === cacheTutorialVersion ? saved.legacyTutorialEdits ?? 0 : saved.edits.length;
				if (Number.isSafeInteger(oldCount) && oldCount > 0 && oldCount <= saved.edits.length)
					this.save.legacyTutorialEdits = oldCount;
			}
		}
		this.syncSlots();
		if (
			saved &&
			Number.isInteger(saved.ticks) &&
			saved.ticks >= 0 &&
			Array.isArray(saved.edits) &&
			saved.edits.length <= 512 &&
			saved.ticks <= 360 * (saved.edits.length + 1)
		) {
			let next = 0;
			for (let t = 0; t <= saved.ticks; t++) {
				while (next < saved.edits.length && saved.edits[next].at === t) {
					if (trial instanceof TutorialDistrict)
						trial.replayBeforeCacheTuning = next < (this.save.legacyTutorialEdits ?? 0);
					this.apply(saved.edits[next++]);
				}
				if (t < saved.ticks) this.tick();
			}
			if (trial instanceof TutorialDistrict) trial.replayBeforeCacheTuning = false;
			this.lastReport = saved.lastReport ?? null;
		}
	}
	/** Plays one step of the trial. With `at`, the host's clock in ms, the step's packets play from that moment on. */
	tick(at?: number) {
		this.active = false;
		this.placed = undefined;
		this.changes++;
		if (this.trial instanceof ClusterDistrict && (!this.trial.started || this.trial.done)) return;
		if (this.trial.done) {
			if (this.save.edits.length) return;
			this.restart();
		}
		const since = this.trial.traffic?.now ?? 0;
		this.trial.tick();
		this.active = true;
		this.syncSlots();
		this.save.ticks++;
		// A trial's step may cover less than a second of its own clock: it is stretched over the host's second.
		const record = this.trial.traffic;
		if (at !== undefined && record && record.now > since)
			this.placed = { record, since, at, scale: 1000 / (record.now - since) };
	}
	restart() {
		this.placed = undefined;
		this.changes++;
		this.trial = this.spec.create();
		this.save = { modelVersion: this.trial instanceof TutorialDistrict ? cacheTutorialVersion : this.save.modelVersion, ticks: 0, edits: [] };
		this.slots.clear();
		this.occupied.clear();
		this.syncSlots();
	}
	view(id = ''): FloorView {
		const n = this.trial.board.nodes.find((n) => n.id === id);
		return n ? this.trial.inspect(n) : this.trial.view();
	}
	apply(edit: SettingEdit) {
		const setting = this.view(edit.node).settings.find((s) => s.label === edit.label);
		if (!setting || setting.disabled || this.save.edits.length >= 512) return false;
		if (setting.kind === 'action') setting.run();
		else {
			if (!setting.choices.some((c) => c.value === edit.value)) return false;
			setting.change(edit.value!);
		}
		this.save.edits.push({ ...edit });
		this.syncSlots();
		this.changes++;
		return true;
	}
	private syncSlots() {
		if (this.trial instanceof ComputeDistrict || this.trial instanceof ClusterDistrict) return;
		const nodes = this.trial.board.nodes;
		for (const [id, slot] of this.slots)
			if (!nodes.some((n) => n.id === id)) {
				this.occupied.delete(slot);
				this.slots.delete(id);
			}
		for (const node of nodes)
			if (!this.slots.has(node.id)) {
				// Quantize the source drawing onto evenly spaced sockets. New machines
				// take a free socket without displacing existing ones.
				const { columns, rows } = this.layout;
				const preferredX = Math.max(0, Math.min(1, node.x / 960)) * (columns - 1);
				const preferredY = Math.max(0, Math.min(1, (node.y - 30) / 315)) * (rows - 1);
				let best = -1,
					score = Infinity;
				for (let i = 0; i < columns * rows; i++) {
					if (this.occupied.has(i)) continue;
					const distance =
						((i % columns) - preferredX) ** 2 + (Math.floor(i / columns) - preferredY) ** 2;
					if (distance < score) {
						best = i;
						score = distance;
					}
				}
				if (best < 0) throw Error('No free socket in ' + this.spec.title);
				this.occupied.add(best);
				this.slots.set(node.id, best);
			}
	}
	mount(node: Machine, site: Site): Machine {
		const slot = this.trial instanceof ComputeDistrict || this.trial instanceof ClusterDistrict
			? node
			: socketPosition(this.slots.get(node.id)!, this.layout);
		const publishing = this.trial instanceof FactoryDistrict || this.trial instanceof TutorialDistrict;
		const art = node.art ?? bayArt[this.spec.id]?.[node.id] ?? (publishing ? publishingArt[node.kind] : undefined) ?? defaultArt(node);
		return {
			...node,
			label: stackLabel(node.label, art),
			fixed: true,
			id: this.spec.id + '/' + node.id,
			art,
			x: site.x + this.origin.x + slot.x,
			y: site.y + site.bayStart! + this.origin.y + slot.y,
		};
	}
}
export class ScenarioDeck {
	readonly legacyDeployment?: BaySave;
	readonly racks: ScenarioRack[];
	readonly byId: Map<string, ScenarioRack>;
	readonly layout: ReturnType<typeof packBays>;
	constructor(saved?: DeckSave) {
		const trials = bays.map((b) => b.create());
		const deployment = saved?.deployment;
		const currentDeployment = deployment?.modelVersion === clusterSaveVersion ? deployment : undefined;
		this.legacyDeployment = saved?.['deployment-legacy'] ?? (currentDeployment ? undefined : deployment);
		this.layout = packBays(
			trials.map((t, i) =>
				t instanceof ComputeDistrict || t instanceof ClusterDistrict
					? t.baySize : Math.max(t.board.nodes.length, expandable[bays[i].id] ?? 0),
			),
			originalBayCount,
		);
		this.racks = bays.map(
			(b, i) => new ScenarioRack(b, i, this.layout.bays[i], trials[i], b.id === 'deployment' ? currentDeployment : saved?.[b.id] ?? saved?.[previousBayKeys[b.id]]),
		);
		this.byId = new Map(this.racks.map((r) => [r.spec.id, r]));
	}
	save(): DeckSave {
		const saved: DeckSave = Object.fromEntries(
			this.racks.map((r) => [r.spec.id, { ...r.save, lastReport: r.lastReport }]),
		);
		if (this.legacyDeployment) saved['deployment-legacy'] = this.legacyDeployment;
		return saved;
	}
	private readonly packets = new MountedTraffic();
	private assembled = -1;
	/**
	 * Every rack's packets in the city's machine ids and on the city's clock. Each rack keeps its own record on its
	 * own clock; the copy here is made afresh only when a rack has stepped, restarted or been edited.
	 */
	mounted(): TrafficView {
		let changes = 0;
		for (const rack of this.racks) changes += rack.changes;
		if (changes === this.assembled) return this.packets;
		this.assembled = changes;
		this.packets.begin();
		for (let i = 0; i < this.racks.length; i++) {
			const rack = this.racks[i], placed = rack.placed;
			// A setting that rebuilt the trial left the step's record behind: its packets are gone with it.
			if (placed && rack.trial.traffic === placed.record)
				this.packets.add(placed.record, rack.spec.id + '/', i, placed, rack.trial.trafficNames);
		}
		return this.packets;
	}
	/** One second of the city has ended at `world.now`: every rack plays its next step, shown from that moment. */
	tick(world: CityWorld, baseline?: CityWorld | null) {
		const online = world.s.layout.sites[0].online;
		for (let i = 0; i < this.racks.length; i++) {
			const rack = this.racks[i];
			rack.sent = false;
			if (online) rack.tick(world.now);
			else if (rack.placed) {
				rack.placed = undefined;
				rack.changes++;
			}
			if ((world.s.time + i) % 6 !== 0) continue;
			const count = rack.trial.board.nodes.filter((node) => node.cluster?.kind !== 'socket').length;
			if (online && world.reportHealth(rack.relay, count, rack.spec.id + '/' + rack.trial.board.nodes[0].id)) {
				rack.sent = true;
				rack.lastReport = world.s.time;
			}
			if (baseline?.s.layout.sites[0].online) baseline.reportHealth(rack.relay, count);
		}
	}
	project(board: Board, site: Site, flow: Map<string, number>, replies: Map<string, number>) {
		board.bays = [];
		const status = new Map<string, string>(),
			down = new Set<string>();
		for (const rack of this.racks) {
			const { trial } = rack,
				prefix = rack.spec.id + '/';
			board.bays.push({
				id: rack.spec.id,
				label: rack.spec.title,
				anchor: prefix + trial.board.nodes[0].id,
				x: site.x + rack.origin.x + 8,
				y: site.y + site.bayStart! + rack.origin.y + 8,
				width: rack.layout.width - 16,
				height: rack.layout.height - 16,
			});
			for (const node of trial.board.nodes) {
				const machine = rack.mount(node, site);
				if (!site.online && machine.instancePhase) machine.instancePhase = 'offline';
				board.nodes.push(machine);
				const detail = site.online ? trial.condition(node.id) : 'Offline';
				if (detail) status.set(machine.id, detail);
			}
			const sender = prefix + trial.board.nodes[0].id;
			const telemetry = sender + '>' + rack.relay;
			board.links.push([sender, rack.relay, telemetry]);
			if (rack.sent && site.online) flow.set(telemetry, 1);
			for (const [a, b] of trial.board.links) {
				const local = a + '>' + b,
					id = prefix + a + '>' + prefix + b;
				board.links.push([prefix + a, prefix + b, id]);
				if (!site.online || trial.downLink === local) {
					down.add(id);
					continue;
				}
				const send = trial.flow.get(local),
					reply = trial.replyFlow?.get(local);
				if (rack.active && send) flow.set(id, send);
				if (rack.active && reply) replies.set(id, reply);
			}
		}
		return { status, down };
	}
}
