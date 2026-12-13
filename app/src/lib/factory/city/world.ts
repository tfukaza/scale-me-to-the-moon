import { beginWindow, targetFault } from '../../redundancy/fault';
import { validBoard } from '../workshops';
import { machines, type Board } from '../topology';
import {
	addSite,
	equipment,
	install,
	Network,
	joinDemoPlatforms,
	referenceCity,
	singleSite,
	wire,
	type Layout,
	type Position,
	type Role,
	type Unit,
	type Cable,
} from './network';
import { append, consumer, rewind, database, fleet, scale, type Operation } from './operations';
import { initial, type CityEvent, type CitySample, type CityState } from './state';
import { Engine } from '../../game/engine/engine';
import { CityTraffic } from './traffic';
import {
	cityAccessChoices, cityAccessRule, cityListings, newCityAccessState,
	type CityAccessJob, type CityActor, type CityListing,
} from './access';
import type { AccessRule } from '../../game/resources/policy';
import { CityMonitor, type RackHealth } from './monitor';
import { cityScorecard, newCityScore } from './score';
import { cacheIsLive } from '../cache-policy';

const accessOperations: Record<CityAccessJob, Operation> = {
	price: 'price-edit',
	preview: 'member-preview',
	report: 'private-report',
};
const accessTraffic: readonly [CityAccessJob, CityActor][] = [
	['price', 'owner'],
	['preview', 'member'],
	['report', 'reporter'],
	['price', 'merchant'],
	['preview', 'expired'],
	['report', 'owner'],
];
// Lower-volume APIs share the same capacity and clock as the steady foreground mix.
const occasional: Partial<Record<number, Operation>> = {
	7: 'play',
	11: 'nearby',
	13: 'shorten',
	17: 'subscribe',
	19: 'replica',
	23: 'crawl',
};
/**
 * The Everything Floor. It runs on the engine: a second opens with that second's visitors and background work,
 * every request then moves as events at its own times, and the second closes on the monitors and the lease.
 */
export class CityWorld {
	readonly net: Network;
	private readonly traffic: CityTraffic;
	private readonly engine: Engine<CityEvent>;
	/** Every request's movement across the city, for the floor to play back. */
	get packets() { return this.engine.traffic; }
	/** The clock in simulated ms. */
	get now() { return this.engine.now; }
	private readonly monitor: CityMonitor;
	private scoreLayout = '';
	private scorePolicies = '';
	constructor(readonly s = initial(referenceCity()), replyObserved?: (sample: CitySample) => void) {
		s.access ??= newCityAccessState();
		s.access.previewLookupFirst ??= {};
		s.accessSamples ??= [];
		s.publicIssues ??= {};
		s.publicHealth ??= 'Awaiting traffic';
		s.reportDegraded ??= false;
		for (const fleet of Object.values(s.fleets)) {
			if (fleet.nextId === undefined) {
				fleet.nextId = 1;
				for (const copy of fleet.copies) copy.id = fleet.nextId++;
			}
		}
		this.net = new Network(s.layout);
		this.monitor = new CityMonitor(s);
		const engine = this.engine = new Engine<CityEvent>({
			open: second => {
				this.offerTraffic(second);
				this.traffic.open();
				return undefined;
			},
			close: () => this.closeSecond(),
			handle: (at, event) => this.traffic.handle(at, event),
		}, 0);
		// A save holds the clock and the requests in flight. One from before the engine holds the requests alone,
		// taken between two seconds.
		engine.restore(s.clock ?? { now: s.time * 1000, nextId: s.serial + 1, random: 0, events: s.events }, new Map());
		s.clock = undefined;
		s.events = [];
		this.traffic = new CityTraffic(s, this.net, {
			get now() { return engine.now; },
			traffic: engine.traffic,
			schedule: (at, event, phase) => engine.schedule(at, event, phase),
			allocateId: () => engine.allocateId(),
			eachPending: visit => engine.eachPending(visit),
		}, result => this.monitor.observeAccess(result), replyObserved);
		if (s.second) this.traffic.resume(s.second);
		s.second = undefined;
		for (const n of s.layout.units) this.initialize(n);
		if (!s.score?.design) this.startScorecard();
		else this.trackScoreDesign(false);
	}
	private initialize(n: Unit) {
		const s = this.s;
		if ((n.role === 'app' || n.role === 'reader') && !s.fleets[n.id]) {
			const f = s.fleets[n.id] = fleet();
			const size = n.level ?? 1;
			f.reserved = size;
			f.max = Math.max(f.max, size);
			f.min = size;
			while (f.copies.length < size) f.copies.push({ id: f.nextId++, phase: 'ready', due: 0, revision: 1 });
		}
		if (n.role === 'writer') (s.dbs[n.id] ??= database()).dataset ??= n.id;
		if (n.role === 'reader') s.copies[n.id] ??= database();
		if (n.role === 'log') s.logs[n.id] ??= { next: 0, records: [] };
		if (n.role === 'index' || n.role === 'analytics' || n.role === 'chat')
			s.consumers[n.id] ??= consumer();
		if (n.role === 'object') {
			const store = s.objects[n.id] ??= { uploads: 0, previews: 0, full: 0, jobs: [] };
			for (const job of store.jobs) if (typeof job.worker === 'number') job.worker = null;
		}
	}
	static load(raw: string | null) {
		if (raw)
			try {
				const data = JSON.parse(raw);
				if (validBoard(data?.board)) return CityWorld.fromBoard(data.board);
				if (validBoard(data)) return CityWorld.fromBoard(data);
				const s: CityState = data;
				if (s.schema === 1 && Array.isArray(s.layout.sites) && Array.isArray(s.events)) {
					joinDemoPlatforms(s.layout);
					// Schema 1 saves predate the retry outbox, cold readers and later policy fields.
					// Restore the player's state over fresh defaults before any scheduled work runs.
					const defaults = initial(s.layout);
					const restored = { ...defaults, ...s, policy: { ...defaults.policy, ...s.policy } };
					if (!s.paymentReceipts && s.lastToken) {
						const charge = Object.values(s.dbs).find(db => Object.hasOwn(db.holds, s.lastToken))?.holds[s.lastToken];
						if (charge !== undefined) restored.paymentReceipts[s.lastToken] = { charge, correct: true };
					}
					for (const [id, c] of Object.entries(restored.consumers))
						restored.consumers[id] = { ...consumer(), ...c };
					// A save from before the writers' pools were ConnectionPools holds a list of leases instead.
					for (const [id, pool] of Object.entries(restored.pools)) if (!Array.isArray(pool.free)) delete restored.pools[id];
					return new CityWorld(restored);
				}
			} catch {
				/* Start a fresh world if storage is unavailable or incomplete. */
			}
		return new CityWorld();
	}
	static fromBoard(board: Board) {
		return new CityWorld(initial(singleSite(board)));
	}
	/**
	 * The city as plain data at any moment: its state, the engine's clock, every request in flight and what the
	 * second under way has used. It shares the live state: serialise or clone it at once.
	 */
	snapshot(): CityState {
		return { ...this.s, events: [], clock: this.engine.checkpoint(),
			second: this.engine.opened ? this.traffic.meters() : undefined };
	}
	save() {
		return JSON.stringify(this.snapshot());
	}
	buildSite(p: Position) {
		const site = addSite(this.s.layout, p);
		if (site) this.net.rebuild();
		return site;
	}
	importPlatform(board: Board, p: Position) {
		const legacy = singleSite(board),
			deck = legacy.sites[0];
		const site = addSite(this.s.layout, p, 'Imported platform', deck.width, deck.height);
		if (!site) return;
		const ids = new Map<string, string>();
		for (const n of legacy.units) {
			if (n.role === 'uplink') continue;
			const copy = { ...n, id: site.id + '-' + n.id, site: site.id };
			this.s.layout.units.push(copy);
			this.initialize(copy);
			ids.set(n.id, copy.id);
		}
		for (const id of ids.values()) {
			const unit = this.s.layout.units.find(n => n.id === id)!;
			if (unit.writerId) unit.writerId = ids.get(unit.writerId);
		}
		for (const c of legacy.cables) {
			const from = ids.get(c.from),
				to = ids.get(c.to);
			if (from && to) this.s.layout.cables.push({ ...c, from, to, id: site.id + '-' + c.id });
		}
		this.net.rebuild();
		return site;
	}
	build(siteId: string, role: Role, p: Position) {
		const site = this.s.layout.sites.find((s) => s.id === siteId);
		const unit = site && install(this.s.layout, site, role, p);
		if (unit) {
			this.initialize(unit);
			if (role === 'reader') this.s.coldReaders[unit.id] = this.s.time;
			this.net.rebuild();
		}
		return unit;
	}
	move(id: string, siteId: string, p: Position) {
		const n = this.net.units.get(id),
			site = this.s.layout.sites.find((site) => site.id === siteId);
		if (!n || !site || n.role === 'uplink') return false;
		const x = Math.round(p.x / 32) * 32,
			y = Math.round(p.y / 32) * 32;
		if (
			x < 48 ||
			y < 48 ||
			x > site.width - 48 ||
			y > (site.bayStart ?? site.height) - 48 ||
			this.s.layout.units.some(
				(peer) =>
					peer.id !== id &&
					peer.site === siteId &&
					Math.abs(peer.x - x) < 96 &&
					Math.abs(peer.y - y) < 96,
			)
		)
			return false;
		if (n.site !== siteId) this.interruptTransit(n.id);
		Object.assign(n, { site: siteId, x, y });
		this.net.rebuild();
		return true;
	}
	journey(role: Role) {
		const route: Partial<Record<Role, Role[]>> = {
			reader: ['fiber', 'gateway', 'app', 'writer', 'reader'],
			log: ['fiber', 'gateway', 'app', 'writer', 'log', 'analytics'],
			index: ['fiber', 'gateway', 'app', 'writer', 'log', 'index'],
			chat: ['fiber', 'gateway', 'app', 'writer', 'log', 'chat'],
			object: ['fiber', 'gateway', 'app', 'object', 'worker'],
			app: ['fiber', 'gateway', 'app', 'writer'],
			writer: ['fiber', 'gateway', 'app', 'cache', 'writer'],
		};
		return (route[role] ?? ['fiber', 'gateway', 'app', 'writer']).flatMap((r) => {
			const n = this.role(r);
			return n ? [n.id] : [];
		});
	}
	connect(a: string, b: string) {
		const from = this.net.units.get(a),
			to = this.net.units.get(b);
		if (!from || !to) return 'Select two installed endpoints.';
		const issue = wire(this.s.layout, from, to);
		if (!issue) {
			if (from.role === 'writer' && to.role === 'reader') {
				this.s.coldReaders[to.id] = this.s.time;
				this.s.copies[to.id] = database();
			}
			if (from.role === 'log' && this.s.consumers[to.id]) this.s.consumers[to.id] = consumer();
			this.net.rebuild();
		}
		return issue;
	}
	removeCable(id: string) {
		this.s.layout.cables = this.s.layout.cables.filter((c) => c.id !== id);
		this.net.rebuild();
	}
	/** Reverse a construction edit while the simulation clock and surviving equipment keep running. */
	undoLayout(before: Layout) {
		const layout = this.s.layout,
			oldIds = new Set(before.units.map((n) => n.id));
		for (const n of layout.units)
			if (!oldIds.has(n.id)) {
				for (const table of [
					this.s.dbs,
					this.s.copies,
					this.s.vaults,
					this.s.snapshots,
					this.s.fleets,
					this.s.caches,
					this.s.edge,
					this.s.edgeKeys,
					this.s.logs,
					this.s.consumers,
					this.s.objects,
					this.s.sessions,
					this.s.coldReaders,
					this.s.pools,
					this.s.access.rules,
					this.s.access.previews,
					this.s.access.previewLookupFirst,
				])
					delete table[n.id];
			}
		const oldSites = new Set(before.sites.map((s) => s.id));
		layout.sites = layout.sites.filter((s) => oldSites.has(s.id));
		layout.units = before.units.map((prior) => {
			const n = this.net.units.get(prior.id) ?? prior;
			if (n.site !== prior.site) this.interruptTransit(n.id);
			return { ...n, site: prior.site, x: prior.x, y: prior.y };
		});
		layout.cables = before.cables.map((prior) => {
			const c = this.net.cables.get(prior.id);
			if (c) return { ...c, rims: prior.rims };
			// A reinstalled cable cannot deliver a packet left on the removed installation.
			return { ...prior, id: 'line-' + ++layout.serial };
		});
		this.net.rebuild();
	}

	private interruptTransit(id: string) {
		for (const c of this.s.layout.cables) {
			if (
				c.id === id ||
				c.from === id ||
				c.to === id ||
				this.net.units.get(c.from)?.site === id ||
				this.net.units.get(c.to)?.site === id
			)
				c.epoch = (c.epoch ?? 0) + 1;
		}
	}
	private equipment(id:string) {
		return this.net.units.get(id) ?? this.net.cables.get(id) ?? this.s.layout.sites.find(s=>s.id===id);
	}
	tripTarget(id:string) {
		const item=this.equipment(id);
		const s=this.s;
		if (!item?.online || (s.drillWindow && s.time<s.drillWindow.end)) return false;
		const label='name' in item ? item.name : 'role' in item ? equipment[item.role][0]+' · '+id : item.from+' → '+item.to;
		s.drillWindow = beginWindow(targetFault(id, label, s.time), s.serial);
		this.toggle(id);
		return true;
	}
	toggle(id: string) {
		const item =
			this.net.units.get(id) ?? this.net.cables.get(id) ?? this.s.layout.sites.find((s) => s.id === id);
		if (!item) return;
		item.online = !item.online;
		if (!item.online) {
			this.interruptTransit(id);
			// Loss of volatile cache and unfinished CPU work. Durable inputs remain queued.
			for (const n of this.s.layout.units)
				if (n.id === id || n.site === id) {
					delete this.s.caches[n.id];
					delete this.s.edge[n.id];
					delete this.s.access.previews[n.id];
					if (n.role === 'worker')
						for (const store of Object.values(this.s.objects))
							for (const job of store.jobs) if (job.worker === n.id) {
								job.left = job.duration;
								job.worker = null;
							}
				}
		}
	}
	deploy(id: string, healthy: boolean) {
		const f = this.s.fleets[id];
		if (!f) return;
		if (f.rolloutTarget !== undefined || f.copies.some((c) => c.phase === 'starting' && c.revision === f.revision)) return;
		f.copies = f.copies.filter((c) => c.phase !== 'failed');
		f.revision++;
		if (healthy) f.rolloutTarget = this.traffic.ready(id);
		f.copies.push({
			id: f.nextId++,
			phase: healthy ? 'starting' : 'failed',
			revision: f.revision,
			due: this.s.time + 4,
		});
	}
	private role(role: Role) {
		return this.s.layout.units.find((n) => n.role === role);
	}
	replayEvents(id: string) {
		const stream = this.s.layout.cables.find(c => c.to === id && this.s.logs[c.from]);
		const consumer = this.s.consumers[id];
		if (!stream || !consumer) return false;
		rewind(consumer, this.s.logs[stream.from]);
		return true;
	}
	captureBackup(id: string, at?: number) {
		const n = this.net.units.get(id);
		if (n?.role !== 'backup' || !this.net.up(id)) return false;
		const writer = this.traffic.target(id, 'writer');
		const db = writer && this.s.dbs[writer.id];
		const record = db?.dataset && this.s.snapshots[id]?.find(s => s.dataset === db.dataset && (at === undefined || at === s.at));
		const path = writer && this.net.path(id, writer.id);
		if (!writer || !db || !record || !path || !this.net.send(path)) return false;
		const snap = record.data;
		this.s.chargesLost = Math.max(0, db.charges - snap.charges);
		this.s.lastRecovery = { at: record.at, source: record.source, deleted: snap.deleted,
			versionsRolledBack: Math.max(0, db.version - snap.version) };
		this.s.dbs[writer.id] = {
			...structuredClone(snap),
			generation: db.generation + 1,
			recoveryEpoch: (db.recoveryEpoch ?? 0) + 1,
		};
		this.s.lastRestored = this.s.time;
		this.traffic.appendFrom(writer.id, 'change', snap.version, snap.deleted);
		return true;
	}

	deleteHeadline(id: string) {
		const db = this.s.dbs[id];
		if (!db || !this.net.up(id)) return;
		db.deleted = true;
		db.version++;
		db.generation++;
		this.traffic.appendFrom(id, 'change', db.version, true);
	}
	promote(id: string) {
		const n = this.net.units.get(id),
			data = this.s.copies[id];
		if (Object.hasOwn(this.s.coldReaders, id)) return false;
		if (!n || n.role !== 'reader' || !data || !this.net.up(id) || !this.traffic.ready(id)) return false;
		const incoming = this.s.layout.cables.find(
			(c) => c.to === id && this.net.units.get(c.from)?.role === 'writer',
		);
		const old = incoming && this.net.units.get(incoming.from);
		if (!old || (this.net.up(old.id) && this.net.path(old.id, id, 0))) return false;
		if (!this.s.layout.units.some(app => app.role === 'app' && this.net.path(app.id, id))) return false;
		// Fence the old primary after recovery. Replication reverses on the same cable.
		this.interruptTransit(id);
		this.interruptTransit(old.id);
		old.role = 'reader';
		n.role = 'writer';
		this.s.chargesLost = Math.max(0, this.s.dbs[old.id].charges - data.charges);
		this.s.copies[old.id] = this.s.dbs[old.id];
		delete this.s.dbs[old.id];
		this.s.dbs[id] = {
			...structuredClone(data),
			dataset: this.s.copies[old.id].dataset,
			generation: Math.max(data.generation, this.s.copies[old.id].generation) + 1,
		};
		for (const app of this.s.layout.units)
			if (app.writerId === old.id && this.net.path(app.id, id)) app.writerId = id;
		if (this.s.latestShort?.writer === old.id) this.s.latestShort.writer = id;
		delete this.s.copies[id];
		delete this.s.fleets[id];
		this.s.fleets[old.id] = fleet();
		if (incoming) {
			incoming.from = id;
			incoming.to = old.id;
		}
		this.net.rebuild();
		return true;
	}
	/**
	 * Instrumentation shares ordinary cable budgets and log retention with application events. A report that gets
	 * through is a packet: from `sender`, the machine that reports to relay `source`, and on along the cables to the log.
	 */
	reportHealth(source: string, machines: number, sender?: string) {
		const queue: { id: string; path: Cable[] }[] = [{ id: source, path: [] }],
			seen = new Set([source]);
		for (let i = 0; i < queue.length; i++) {
			const { id, path } = queue[i];
			for (const role of ['log', 'collector'] as const)
				for (const target of this.net.targets(id, role)) {
					if (seen.has(target.id)) continue;
					const hop = this.net.path(id, target.id);
					if (!hop) continue;
					const route = [...path, ...hop];
					if (role === 'log' && this.net.send(route)) {
						append(this.s.logs[target.id], 'health', machines, this.s.time);
						this.traffic.report(sender, route, this.now);
						return true;
					}
					seen.add(target.id);
					if (role === 'collector') queue.push({ id: target.id, path: route });
				}
		}
		return false;
	}
	get roles() { return ['Reader','Author','Shopper','Link visitor','Creator']; }
	testTraffic(role: string, count: 1 | 5) {
		const op = ({Reader:'read', Author:'publish', Shopper:'checkout', 'Link visitor':'redirect', Creator:'upload'} as const)[role as 'Reader'|'Author'|'Shopper'|'Link visitor'|'Creator'];
		if (!op) return [];
		const pending = new Set<number>(), replies: string[] = [];
		const test = new CityWorld(structuredClone(this.snapshot()), sample => {
			if (pending.delete(sample.id)) replies.push(sample.detail + ' · ' + sample.ms + ' ms');
		});
		for (let i = 0; i < count; i++) { test.act(op); pending.add(test.s.serial); }
		for (let i = 0; i < 10 && pending.size; i++) test.tick();
		if (pending.size) replies.push(pending.size + ' requests pending after 10 s');
		return replies;
	}
	act(op: Operation, options?: Parameters<CityTraffic['act']>[1]) {
		this.traffic.act(op, options);
	}
	runAccess(job: CityAccessJob, actor: CityActor, options: { at?: number; manual?: boolean; listing?: CityListing } = {}) {
		const { listing, ...timing } = options;
		this.act(accessOperations[job], {
			...timing, access: { job, actor, listing: job === 'price' ? listing ?? 'crater-map' : undefined },
		});
	}
	accessRule(id: string, job: CityAccessJob) {
		return cityAccessRule(this.s.access, id, job);
	}
	setAccessRule(id: string, job: CityAccessJob, rule: string) {
		const role = this.net.units.get(id)?.role;
		if (role !== (job === 'report' ? 'analytics' : 'app')) return;
		const choice = cityAccessChoices[job].find((option: AccessRule) => option === rule);
		if (choice) (this.s.access.rules[id] ??= {})[job] = choice;
	}
	cacheBeforeAccess(id: string) {
		return this.s.access.previewLookupFirst[id] === true;
	}
	setCacheBeforeAccess(id: string, first: boolean) {
		if (this.net.units.get(id)?.role !== 'app') return;
		if (first) this.s.access.previewLookupFirst[id] = true;
		else delete this.s.access.previewLookupFirst[id];
	}
	trackRackHealth(racks: readonly RackHealth[]) {
		this.monitor.observeRacks(racks);
	}
	monitorSnapshot() {
		return this.monitor.snapshot(this.metrics());
	}
	private scoreDesign() {
		const { layout, policy } = this.s;
		return `${layout.sites.length} ${layout.sites.length === 1 ? 'platform' : 'platforms'} · ${layout.units.length} core machines · ${layout.cables.length} cables · ${policy.cache ? `Cache ${policy.ttl}s` : 'Cache off'} · ${policy.readReplica ? 'Replica reads' : 'Writer reads'}`;
	}
	startScorecard() {
		this.s.score = newCityScore(this.s.time, this.scoreDesign());
		this.trackScoreDesign(false);
	}
	trackScoreDesign(record = true) {
		const { layout, policy, fleets, access } = this.s;
		const equipment = JSON.stringify([
			layout.sites.map(site => [site.id, site.online]),
			layout.units.map(unit => [unit.id, unit.site, unit.online]),
			layout.cables.map(cable => [cable.id, cable.from, cable.to, cable.bandwidth, cable.online]),
		]);
		const settings = JSON.stringify([policy, access.rules, access.previewLookupFirst,
			Object.entries(fleets).map(([id, f]) => [id, f.min, f.max, f.reserved, f.auto, f.revision])]);
		if (record && (equipment !== this.scoreLayout || settings !== this.scorePolicies)) {
			const changes = this.s.score.changes;
			const action = [equipment !== this.scoreLayout ? this.scoreDesign() : '',
				settings !== this.scorePolicies ? 'Service or access settings updated' : ''].filter(Boolean).join(' · ');
			const previous = changes.at(-1);
			if (previous?.at === this.s.time) previous.action = action;
			else {
				changes.push({ at: this.s.time, action });
				if (changes.length > 64) changes.shift();
			}
		}
		this.scoreLayout = equipment;
		this.scorePolicies = settings;
	}
	scorecard() {
		return cityScorecard(this.s.score, this.s.time, this.scoreDesign());
	}
	/** Plays to the end of the second the clock stands in. */
	tick() { this.advanceTo((this.s.time + 1) * 1000); }
	/** Plays up to `ms` of simulated time, in slices of any size. */
	advanceTo(ms: number) { this.engine.advanceTo(ms); }

	private offerTraffic(t: number) {
		const s = this.s;
		for (const [id, f] of Object.entries(s.fleets)) if (this.net.up(id)) scale(f, t);
		this.traffic.begin();
		const base: Operation[] = ['read', 'redirect', 'feed', 'search'];
		for (let i = 0; i < base.length; i++) this.act(base[i], { at: t * 1000 + i * 90, manual: false });
		if (t % 6 === 0) this.act('publish', { at: t * 1000 + 380, manual: false });
		if (t % 4 === 0) this.act('location', { at: t * 1000 + 420, manual: false });
		if (t % 5 === 0) this.act('message', { at: t * 1000 + 460, manual: false });
		if (t % 8 === 0) this.act('upload', { at: t * 1000 + 490, manual: false });
		if (t % 6 === 3) {
			const [job, actor] = accessTraffic[Math.floor(t / 6) % accessTraffic.length];
			this.runAccess(job, actor, { at: t * 1000 + 740, manual: false });
		}
		const op = occasional[t % 30];
		if (op) this.act(op, { at: t * 1000 + 550, manual: false });
		if (t % 12 === 0) {
			// One new inventory lot per market interval. Existing charge receipts remain valid.
			for (const db of Object.values(s.dbs)) db.slots++;
			this.act('checkout', { at: t * 1000 + 520, manual: false });
		}
		if (t < s.surgeUntil)
			for (let i = 0; i < 40; i++) this.act(s.surge, { at: t * 1000 + i * 12, manual: false });
	}

	private closeSecond() {
		const s = this.s;
		this.traffic.close();
		this.monitor.observeServing(this.traffic);
		const lease = this.hourly;
		s.cost += lease / 3600;
		s.score.cost += lease / 3600;
		s.score.peak = Math.max(s.score.peak, lease);
		s.score.elapsed++;
		if (s.layout.sites.some((site) => !site.online)) s.faultSeconds++;
		s.time++;
		// A drill ends by putting the equipment it tripped back in service.
		const drill = s.drillWindow;
		if (drill && s.time === drill.end && this.equipment(drill.target)?.online === false) this.toggle(drill.target);
	}
	get hourly() {
		let price = this.s.layout.sites.length * 3;
		for (const c of this.s.layout.cables) if (c.trunk) price += Math.ceil(c.bandwidth / 25);
		for (const n of this.s.layout.units) {
			const f = this.s.fleets[n.id],
				base = machines[equipment[n.role][1]].price;
			price += f
				? base * (f.reserved + 1.6 * Math.max(0, f.copies.length - f.reserved))
				: Math.max(1, base);
		}
		return price;
	}
	metrics() {
		const s = this.s,
			ms = [...s.latencies].sort((a, b) => a - b);
		return [
			{ id: 'served', label: 'Delivered', value: s.served },
			{ id: 'failed', label: 'Failed', value: s.failed },
			{ id: 'p95', label: 'Recent response p95 (ms)', value: ms[Math.ceil(ms.length * 0.95) - 1] ?? '—' },
			{
				id: 'oversold',
				label: 'Oversold seats',
				value: Object.values(s.dbs).reduce((n, d) => n + d.oversells, 0),
			},
			{
				id: 'stale',
				label: 'Max replica lag (versions)',
				value: Math.max(
					0,
					...s.layout.cables
						.filter((c) => s.dbs[c.from] && s.copies[c.to])
						.map((c) => s.dbs[c.from].version - s.copies[c.to].version),
				),
			},
			{
				id: 'expired',
				label: 'Expired consumer deliveries',
				value: Object.values(s.consumers).reduce((total, c) => total + c.skipped, 0),
			},
			{ id: 'cost', label: 'Accrued ($)', value: Number(s.cost.toFixed(3)) },
		];
	}
	inspect(id: string): [string, string | number][] {
		const s = this.s,
			node = this.net.units.get(id);
		if (!node) {
			const c = this.net.cables.get(id);
			if (c)
				return [
					['Status', this.net.open(c) ? 'Online' : 'Offline'],
					['Capacity', c.bandwidth + ' transfers/s'],
					['Latency', c.latency + ' ms'],
					[
						'Forward / return',
						(this.net.traffic.get(id) ?? 0) + ' / ' + (this.net.replies.get(id) ?? 0),
					],
					['Lease', c.trunk ? '$' + Math.ceil(c.bandwidth / 25) + '/hr' : 'Local wiring'],
				];
			const site = s.layout.sites.find((site) => site.id === id);
			return site
				? [
						['Status', site.online ? 'Online' : 'Offline'],
						['Installed machines', s.layout.units.filter((n) => n.site === id).length],
					]
				: [];
		}
		const rows: [string, string | number][] = [['Status', this.net.up(id) ? 'Online' : 'Offline']];
		const db = s.dbs[id] ?? s.copies[id];
		if (db)
			rows.push(
				[
					'Headline',
					Object.hasOwn(s.coldReaders, id) ? 'Catching up' : db.deleted ? 'Deleted' : 'v' + db.version,
				],
				['Seats', db.slots],
				['Charges at this writer', db.charges],
				['Repeat charges across writers', s.duplicateCharges],
				['Reused payment receipts', s.duplicates],
				['Oversells', db.oversells],
				['Short links', db.shortLinks],
				['Crater map price', '$' + (db.catalog?.['crater-map']?.price ?? cityListings['crater-map'].price)],
				['Moon poster price', '$' + (db.catalog?.['moon-poster']?.price ?? cityListings['moon-poster'].price)],
			);
		const f = s.fleets[id];
		if (f)
			rows.push(
				['Pending demand', f.busy],
				['Pool slots', f.copies.map((c) => c.phase + ' v' + c.revision).join(' · ')],
				['Ready / maximum', this.traffic.ready(id) + ' / ' + f.max],
				['Reserved', f.reserved],
			);
		const log = s.logs[id];
		if (log)
			rows.push(
				['Retained events', log.records.length],
				['Latest offset', log.next],
				['Outbox waiting', s.outbox.length],
				['Outbox overflows', s.undelivered],
			);
		const c = s.consumers[id];
		if (c)
			rows.push(
				['Offset', c.offset],
				['Expired before delivery', c.skipped],
				['Duplicates ignored', c.replays],
				...(node.role === 'index'
					? ([
							['Searchable headline', c.deleted ? 'Deleted at v' + c.version : 'v' + c.version],
							['Indexed driver position', c.location],
							['Unique catalog URLs', c.crawled],
							['Repeated URLs skipped', c.duplicateUrls],
						] as [string, string | number][])
					: node.role === 'chat'
						? ([
								['Follower deliveries', c.messages],
								['Pending follower deliveries', c.outstanding],
							] as [string, number][])
						: ([['Clicks counted', c.clicks]] as [string, number][])),
			);
		const o = s.objects[id];
		if (o)
			rows.push(
				['Durable uploads', o.uploads],
				['Previews playable', o.previews],
				['HD playable', o.full],
				['Jobs queued', o.jobs.length],
			);
		const session = s.sessions[id];
		if (node.role === 'chat')
			rows.push(
				['Live session', session?.connected ? 'Connected' : 'Disconnected'],
				['Live deliveries', session?.live ?? 0],
				['Recovered on reconnect', session?.recovered ?? 0],
			);
		if (node.role === 'backup')
			rows.push(
				['Last snapshot', s.snapshots[id]?.[0] ? 'v' + s.snapshots[id][0].data.version + ' · ' + s.snapshots[id][0].source + ' · ' + s.snapshots[id][0].at + ' s' : 'Pending'],
				['Headline at last restore', s.lastRecovery ? s.lastRecovery.deleted ? 'Deleted' : 'Present' : 'No restore'],
				['Versions rolled back', s.lastRecovery?.versionsRolledBack ?? 0],
				['Charges lost at last recovery', s.chargesLost],
			);
		if (node.role === 'cache')
			rows.push(
				['Cached headline', s.caches[id] && cacheIsLive(s.caches[id].expires, s.time) ? 'v' + s.caches[id].version : 'Cold'],
				['Hits / misses', s.hits + ' / ' + s.misses],
				['Members’ preview', cacheIsLive(s.access.previews[id]?.expires ?? 0, s.time) ? 'Warm' : 'Cold'],
			);
		if (node.role === 'gateway')
			rows.push(
				['Reporting path', this.net.targets(id, 'log').length ? 'Wired to event log' : 'Connect an event log to count cached redirects'],
				['This producer’s queued events', s.outbox.filter(event => event.from === id).length],
			);
		if (node.role === 'gateway')
			rows.push(['Rate limited', s.rateLimited], ['Origin queries', s.origin], ['Redirect events produced', s.clicksProduced]);
		return rows;
	}
}
