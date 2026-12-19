import { PublishedAssets } from '../game/resources/published-assets';
import { CacheWindow } from '../factory/cache-window';
import { Connections } from '../factory/connections';
import type { FloorState } from '../factory/floor-state';
import { RequestLinks, type RequestLink } from '../factory/request-links';
import type { WebEvent } from '../factory/request-path';
import { serviceCapacity, type Board, type Machine } from '../factory/topology';
import type { Trace } from '../factory/workload';
import { Engine } from '../game/engine/engine';
import type { Service, ServiceState } from '../game/engine/kernel';
import { steadyService } from '../game/engine/service';
import { Stations } from '../game/engine/stations';
import { assetStations, type AssetFloor } from '../game/stations/cdn';
import type { Installation } from './equipment';
import type { PlayableModel, Settings } from './runtime';

/**
 * Where a group of viewers is. Crossing times are one way, in ms: to the CDN's nearest location, from that
 * location to the origin, and straight to the origin. A purge reaches the location `purgeDelayMs` after it is sent.
 */
export interface EdgeRegion {
	readonly name: string;
	readonly edgeMs: number;
	readonly originMs: number;
	readonly directMs: number;
	readonly purgeDelayMs: number;
}
/** A file-delivery level: who asks for which file and when, and when the first file is corrected. Pure data. */
export interface EdgeScenario {
	readonly regions: readonly EdgeRegion[];
	readonly files: readonly string[];
	readonly requests: readonly { readonly at: number; readonly file: number; readonly region: number; readonly bookmark?: boolean }[];
	/** When the origin replaces the first file with its corrected version. */
	readonly correctionAt: number;
	readonly event?: 'opening' | 'gallery';
}
/** The cache policy, origin publishing strategy and link source are independent. */
export interface EdgePolicy {
	readonly caching: boolean;
	readonly publishing: 'overwrite' | 'purge' | 'versioned';
	/** The link viewers follow was printed before the correction, so it can never name the new version. */
	readonly printedLink: boolean;
}

const near: EdgeRegion = { name: 'Near', edgeMs: 25, originMs: 75, directMs: 82, purgeDelayMs: 0 };
const far: EdgeRegion = { name: 'Far', edgeMs: 25, originMs: 110, directMs: 117, purgeDelayMs: 1000 };
const nearFiles = [0, 0, 1, 0, 0, 1, 0, 1];
const farTimes = [300, 1300, 4300, 5300, 6300];
/** The festival poster and its map, opened once a second nearby and, with two locations, five times from far away. */
export function festivalScenario(twoLocations: boolean, event?: EdgeScenario['event']): EdgeScenario {
	return {
		event,
		regions: twoLocations ? [near, far] : [near],
		files: ['Poster', 'Map'],
		// In the gallery the far location has only seen the map before publication.
		// Its first poster request is a shared bookmark, forcing an origin read.
		requests: [
			...nearFiles.map((file, second) => ({
				at: second * 1000, file: event === 'gallery' && second === 7 ? 0 : file, region: 0,
				bookmark: event === 'gallery' && second === 6,
			})),
			...(twoLocations ? farTimes.map(at => ({
				at, file: event === 'gallery' && at < 4000 ? 1 : 0, region: 1,
				bookmark: event === 'gallery' && (at === 4300 || at === 6300),
			})) : []),
		],
		correctionAt: 4000,
	};
}

export interface Delivery {
	readonly region: number;
	readonly url: string;
	readonly start: number;
	/** The edition the viewer asked for, including historical links. */
	readonly wanted: number;
	readonly bookmark: boolean;
	readonly keyVersion: number;
	source: string;
	version?: number;
	ms?: number;
}
type EdgeEvent = WebEvent
	| { kind: 'request'; file: number; region: number; bookmark: boolean }
	| { kind: 'correct' }
	| { kind: 'purge'; region: number };

/** Viewers fetching files from a site, directly or through a CDN, on the installed floor. */
export class EdgeDelivery {
	readonly deliveries: Delivery[] = [];
	/** Requests the origin answered, per region. */
	readonly fetches: number[];
	/** The version of each file at the origin. */
	readonly versions: number[];
	/** What the CDN location of each region keeps, keyed by URL. */
	readonly copies: Map<string, number>[];
	offered = 0;
	private readonly byPacket = new Map<number, Delivery>();
	private readonly lookups = new CacheWindow();
	private readonly cdns: Set<string>;
	private readonly graph: Connections;
	private readonly links: RequestLinks;
	private readonly web: Stations<AssetFloor, Service>;
	private readonly engine: Engine<EdgeEvent, undefined, ServiceState>;
	private readonly service: Service;

	private readonly origin: PublishedAssets;
	readonly planned;
	constructor(readonly board: Board, readonly scenario: EdgeScenario, readonly policy: EdgePolicy) {
		const publishing = scenario.event !== 'opening';
		this.origin = new PublishedAssets(policy.publishing === 'versioned');
		for (const name of scenario.files) this.origin.publish(name, 1);
		this.planned = publishing ? [{ at: scenario.correctionAt / 1000,
			label: scenario.event === 'gallery' ? 'New edition published' : 'Poster corrected' }] : [];
		if (scenario.event === 'gallery') {
			for (const request of scenario.requests) {
				if (request.bookmark) this.planned.push({ at: request.at / 1000, label: 'Saved link opened' });
			}
			this.planned.sort((a, b) => a.at - b.at);
		}
		this.fetches = scenario.regions.map(() => 0);
		this.versions = scenario.files.map(() => 1);
		this.copies = scenario.regions.map(() => new Map());
		const purges = publishing && policy.publishing === 'purge'
			? scenario.regions.map((region, index) => ({ at: scenario.correctionAt + region.purgeDelayMs, event: { kind: 'purge' as const, region: index } }))
			: [];
		this.engine = new Engine<EdgeEvent, undefined, ServiceState>({
			open: () => undefined,
			close: (second) => {
				this.links.finish((second + 1) * 1000);
				this.engine.traffic.roll();
			},
			handle: (at, event) => this.handle(at, event),
		}, 7143, { commands: publishing ? [{ at: scenario.correctionAt, event: { kind: 'correct' } }, ...purges] : [] });
		this.service = steadyService(this.engine);
		// A CDN stands in the request path and forwards what it cannot answer, so it is routed as a proxy.
		this.cdns = new Set(board.nodes.filter(node => node.kind === 'cache').map(node => node.id));
		const routed: Board = { ...board, nodes: board.nodes.map(node => this.cdns.has(node.id) ? { ...node, kind: 'balance' } : node) };
		this.graph = new Connections(routed);
		const wires: Record<string, RequestLink> = {};
		this.links = new RequestLinks(routed, wires, 1000);
		const caching = policy.caching;
		this.web = new Stations<AssetFloor, Service>({
			board: routed, graph: this.graph, links: this.links, traffic: this.engine.traffic,
			route: () => this.graph,
			cursor: () => 0,
			online: () => true,
			deadline: () => Infinity,
			schedule: (at, event) => this.engine.schedule(at, event),
			process: (trace, node, at, hop) => { this.web.arrive(trace, node, at, hop, this.service); },
			finish: (trace, at, ok) => this.finish(trace, at, ok),
			sent: key => this.engine.traffic.count(key),
			replied: link => this.engine.traffic.countReply(link.from + '>' + link.to),
			cables: { latencyMs: (link, packet) => {
				const delivery = packet && this.byPacket.get(packet.id);
				if (!delivery) return undefined;
				const region = scenario.regions[delivery.region];
				if (this.graph.machine(link.from)?.kind !== 'client') return region.originMs;
				return this.cdns.has(link.to) ? region.edgeMs : region.directMs;
			} },
			url: trace => this.byPacket.get(trace.id)!.url,
			copies: trace => caching ? this.copies[this.byPacket.get(trace.id)!.region] : undefined,
			current: trace => this.origin.read(this.byPacket.get(trace.id)!.url),
			served: (trace, _node, from) => {
				const delivery = this.byPacket.get(trace.id)!;
				const throughCdn = caching && (trace.path?.length ?? 0) > 1;
				if (from === 'origin') this.fetches[delivery.region]++;
				if (from === 'edge' || throughCdn) this.lookups.record(this.engine.interval, from === 'edge');
				delivery.source = from === 'edge' ? 'Edge hit' : throughCdn ? 'Edge miss → origin' : 'Direct origin';
			},
		}, assetStations(node => this.cdns.has(node.id)));
		for (const request of scenario.requests) this.request(request.at, request.file, request.region, request.bookmark);
	}

	get now() { return this.engine.now; }
	get traffic() { return this.engine.traffic; }
	advanceTo(until: number) { this.engine.advanceTo(until); }

	/** A viewer in `region` asks for `file` at `at`. */
	request(at: number, file: number, region: number, bookmark = false) {
		this.offered++;
		this.engine.schedule(at, { kind: 'request', file, region, bookmark });
	}

	floor(): FloorState {
		const traffic = this.engine.traffic;
		return {
			board: this.board, flow: traffic.flow, replyFlow: traffic.replyFlow, traffic,
			queue: node => Math.max(0, Math.ceil((this.service.machine(node.id).free - this.engine.now)
				* serviceCapacity(this.graph.machine(node.id) ?? node) / 1000)),
			condition: () => '',
			cache: id => this.policy.caching && this.cdns.has(id) ? this.lookups.read(this.engine.interval) : undefined,
		};
	}

	private handle(at: number, event: EdgeEvent) {
		switch (event.kind) {
			case 'correct':
				this.origin.publish(this.scenario.files[0], ++this.versions[0]);
				return;
			case 'purge': this.copies[event.region].delete(this.scenario.files[0]); return;
			case 'request': return this.begin(at, event.file, event.region, event.bookmark);
			default: this.web.dispatch(at, event);
		}
	}

	private begin(at: number, file: number, region: number, bookmark: boolean) {
		const wanted = bookmark ? 1 : this.versions[file];
		const keyVersion = this.policy.printedLink ? 1 : wanted;
		const name = this.scenario.files[file];
		const trace: Trace = { id: this.engine.allocateId(), kind: 'read', key: file, start: at, steps: [], version: 0,
			expected: wanted, ms: 0, ok: false };
		const delivery: Delivery = { region, start: at, wanted, bookmark, keyVersion, source: '',
			url: this.origin.address(name, keyVersion) };
		this.deliveries.push(delivery);
		this.byPacket.set(trace.id, delivery);
		const entry = this.board.nodes.find(node => node.kind === 'client');
		if (!entry) return this.finish(trace, at, false);
		trace.steps.push({ name: entry.label, node: entry.id, kind: entry.kind, wait: 0 });
		this.web.enter(trace, entry, at);
	}

	private finish(trace: Trace, at: number, ok: boolean) {
		this.engine.traffic.end(trace.id, at, !ok);
		if (!ok) return;
		const delivery = this.byPacket.get(trace.id)!;
		delivery.version = trace.version;
		delivery.ms = Math.round(at - delivery.start);
	}
}

const machine = (id: string, kind: Machine['kind'], label: string, x: number, art?: Machine['art']): Machine =>
	({ id, kind, label, x, y: 230, level: 1, art });
/** The floor a policy is tried on when no installed floor is given: through Cloudflare unless the site serves directly. */
function referenceBoard(throughCdn: boolean): Board {
	const nodes = [machine('fiber', 'client', 'Public fiber', 145), machine('app', 'app', 'Node.js', 505)];
	if (throughCdn) nodes.splice(1, 0, machine('cdn', 'cache', 'Cloudflare', 325, 'cloudflare'));
	const links: Board['links'] = [];
	for (let i = 1; i < nodes.length; i++) links.push([nodes[i - 1].id, nodes[i].id, nodes[i - 1].id + '>' + nodes[i].id]);
	return { nodes, links, authorPrimary: true, replicaShare: 0 };
}

/** The machines of an installed floor that take part in file delivery: Public fiber, Cloudflare and Node.js. */
export function deliveryBoard(board: Installation): Board {
	const nodes = board.nodes.filter(node => ['fiber', 'cdn', 'app'].includes(node.tool));
	const ids = new Set(nodes.map(node => node.id));
	return { ...board, nodes, links: board.links.filter(([from, to]) => ids.has(from) && ids.has(to)), authorPrimary: true };
}

/** Replay opening day, a correction at a fixed URL or the gallery launch. */
export function festivalDelivery(settings: Settings, board?: Board): PlayableModel {
	const policy: EdgePolicy = {
		caching: settings.assets === 'CDN',
		publishing: settings.publish === 'Publish versioned files' ? 'versioned'
			: settings.publish === 'Overwrite and purge' ? 'purge' : 'overwrite',
		printedLink: settings.posterLink === 'printed',
	};
	const scenario = festivalScenario(settings.regions === 'Two locations',
		settings.event === 'gallery' || settings.event === 'opening' ? settings.event : undefined);
	const sim = new EdgeDelivery(board ?? referenceBoard(policy.caching), scenario, policy);
	const { regions, files, correctionAt } = scenario;
	const versioned = policy.publishing === 'versioned';
	const gallery = scenario.event === 'gallery';
	const savedRequests = scenario.requests.filter(request => request.bookmark).length;
	const place = (delivery: Delivery) => regions[delivery.region].name;
	return {
		advanceTo(ms) { sim.advanceTo(ms); },
		planned: sim.planned,
		floor: () => sim.floor(),
		metrics() {
			const received = sim.deliveries.filter(delivery => delivery.version !== undefined);
			const correct = received.filter(delivery => delivery.version === delivery.wanted).length;
			const outsideWindow = received.filter(delivery => delivery.version !== delivery.wanted
				&& (!policy.printedLink || delivery.start >= correctionAt + 1000)).length;
			const saved = gallery ? received.filter(d => d.bookmark && d.version === d.wanted).length : 0;
			return {
				...(gallery ? {
					'Correct editions (%)': 100 * correct / scenario.requests.length,
					'Saved links correct (%)': 100 * saved / savedRequests,
					'Correct saved links': saved,
					'Correct current requests': correct - saved,
					'Wrong editions': received.length - correct,
				} : {
					'Incorrect replies outside correction window': outsideWindow, 'Fresh versions delivered': correct,
					'Fresh asset delivery (%)': sim.offered ? 100 * correct / sim.offered : 0,
					'Stale viewer replies': received.length - correct,
				}),
				'Fast replies within 100 ms': received.filter(delivery => (delivery.ms ?? Infinity) <= 100).length,
				'Origin fetches': sim.fetches.reduce((sum, fetches) => sum + fetches, 0),
				'Most origin fetches per location': Math.max(...sim.fetches),
				'Viewer requests offered': sim.offered, 'Viewer replies delivered': received.length,
			};
		},
		visuals() {
			const latest = sim.deliveries.at(-1);
			return [{
				label: 'Viewer',
				detail: latest ? place(latest) + (latest.bookmark ? ' · Saved link · ' : ' · ') + latest.url + ' · expects v' + latest.wanted
					+ (latest.version ? ' · received v' + latest.version : ' · awaiting reply') : 'Awaiting first asset',
				tiles: latest?.source ? [latest.source] : [],
				status: !latest?.version ? 'waiting' : latest.version === latest.wanted ? 'good' : 'missed',
			}, ...regions.map((region, index) => ({
				label: region.name + ' edge',
				detail: sim.fetches[index] + ' origin fetches · ' + (sim.copies[index].size
					? Array.from(sim.copies[index], ([url, version]) => versioned ? url : url + ' v' + version).join(' · ') : 'Cache empty'),
			})), { label: 'Origin', detail: versioned && sim.versions[0] > 1 ? 'Poster-v1 and Poster-v2 available' : 'Current ' + files[0].toLowerCase() + ' v' + sim.versions[0] }];
		},
		evidence() {
			const run = sim.deliveries;
			const wrong = run.find(delivery => delivery.version !== undefined && delivery.version !== delivery.wanted
				&& (!policy.printedLink || delivery.start >= correctionAt + 1000));
			const slow = run.find(delivery => (delivery.ms ?? 0) > 100);
			const excess = sim.fetches.findIndex(fetches => fetches > 3);
			const issue = wrong ? place(wrong) + ' viewer at ' + wrong.start / 1000 + ' s requested ' + wrong.url + ' and received v'
					+ wrong.version + ' in ' + wrong.ms + ' ms. ' + (wrong.bookmark ? 'The saved link required v' : 'The viewer needed v') + wrong.wanted + '.'
				: excess >= 0 ? regions[excess].name + ' made ' + sim.fetches[excess] + ' origin fetches, above the limit of three. '
					+ (slow ? slow.url + ' took ' + slow.ms + ' ms.' : '') : undefined;
			const ordered = wrong ? [wrong, ...run.filter(delivery => delivery !== wrong)] : run;
			return [{
				title: 'Asset delivery by location', issue,
				columns: ['Location', 'Asset URL', 'Route', 'Expected', 'Delivered', 'Latency'],
				rows: ordered.map(delivery => [place(delivery), (delivery.bookmark ? 'Saved · ' : '') + delivery.url, delivery.source, 'v' + delivery.wanted,
					delivery.version === undefined ? 'Pending' : 'v' + delivery.version, delivery.ms === undefined ? '—' : delivery.ms + ' ms']),
			}, {
				title: 'Origin work', columns: ['Location', 'Origin fetches'],
				rows: regions.map((region, index) => [region.name, String(sim.fetches[index])]),
			}];
		},
	};
}
