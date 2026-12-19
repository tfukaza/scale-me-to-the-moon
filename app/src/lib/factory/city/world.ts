import { beginWindow, targetFault } from '../../redundancy/fault';
import { validBoard } from '../workshops';
import { machines, tileCenter, tileSize, type Board } from '../topology';
import {
	addSite,
	equipment,
	freeSiteSlot,
	roofSpan,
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
import { append, consumer, rewind, database, fleet, scale, verbs, maxNodeFloors, podAdmissionsPerSecond, podBootSeconds,
	provisionFloor, stopPods, type CloudCapacity, type Operation, type Request } from './operations';
import { initial, type CityClockEvent, type CityOutage, type CitySample, type CityState } from './state';
import { Engine } from '../../game/engine/engine';
import { moduleDuration, returnDuration, type Trace, type Grid, type TrainTrace } from '../../game/resources/module-grid';
import { packRefusalDuration, packRefusalWindow, type ProgramTrace } from '../../pallet/works/roof-program';
import { defaultRoof, resizeProgram, roofMin, validRoof, type RoofSize } from '../../game/resources/node-program';
import { needsRoofUpgrade } from '../../game/resources/roof-upgrade';
import { bindings, namedCallLead, type Programs } from './application-roof';
import { appRoute, canonicalEndpoint, datasetFor, handles, setHandler } from './app-program';
import { upgradeEndpoints } from './endpoint-upgrade';
import { CityTraffic } from './traffic';
import { canIndex } from './linked-tables';
import type { RangeAction, RangeCommand } from './table-range';
import {
	cityAccessChoices, cityAccessRule, cityListings, newCityAccessState,
	type CityAccessJob, type CityActor, type CityListing,
} from './access';
import type { AccessRule } from '../access-rules';
import { CityMonitor, type RackHealth } from './monitor';
import { cityScorecard, newCityScore } from './score';
import { cacheIsLive } from '../cache-policy';
import { ConnectionPool } from '../connection-pool';
import { arrivalOffsetMs, classArrivals } from '../workload';
import { filmKey, pickupReading, screeningReading, type FilmAddress, type Rendition, type ScreeningMode } from './film-delivery';

const noCalls: readonly Trace[] = [];
type RefusedPack = { host: string; operation: Operation; grid: Grid; pod: number; trace: Trace };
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
	private readonly engine: Engine<CityClockEvent>;
	/** Every request's movement across the city, for the floor to play back. */
	get packets() { return this.engine.traffic; }
	/** The clock in simulated ms. */
	get now() { return this.engine.now; }
	get nextEventTime() { return this.engine.nextEventTime; }
	private readonly monitor: CityMonitor;
	private scoreLayout = '';
	private scorePolicies = '';
	constructor(readonly s = initial(referenceCity()), replyObserved?: (sample: CitySample) => void) {
		upgradeEndpoints(s.layout);
		s.outages ??= [];
		s.outageCuts ??= [];
		s.scheduledRequests ??= s.serial;
		s.readerMemory ??= {};
		s.roofSplits ??= {};
		s.sqlWork ??= {};
		s.filmPickups ??= {};
		s.screenings ??= [];
		for (const wave of s.screenings) {
			wave.mode ??= 'withPickups' in wave && wave.withPickups ? 'poll' : 'uploads';
			wave.startedAt ??= wave.opensAt - wave.profile.openAfterMs;
		}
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
		this.monitor = new CityMonitor(s);
		const engine = this.engine = new Engine<CityClockEvent>({
			open: second => {
				this.offerTraffic(second);
				this.traffic.open();
				return undefined;
			},
			close: () => this.closeSecond(),
			handle: (at, event) => {
				if (event.kind === 'outage') this.applyOutage(event.target, event.online);
				else if (event.kind === 'range-command') this.traffic.rangeCommand(event.action, at);
				else this.traffic.handle(at, event);
			},
		}, 0, { linkLoss: s.layout.linkLoss });
		this.net = new Network(s.layout, engine.linkLoss);
		// A save holds the clock and the requests in flight. One from before the engine holds the requests alone,
		// taken between two seconds.
		// JSON loses sharing between an installed grid and the calls admitted by it.
		// Re-link equivalent programs only. A mid-call replacement must leave the old call alone.
		const restoredGrid = new Map<Grid, string>();
		const relinkRoof = (r: Request) => {
			if (!r.roof || !r.handler) return;
			const unit = this.net.units.get(r.handler);
			const grid = unit?.programs?.[canonicalEndpoint(r.operation)];
			if (!grid || (unit?.roofSize ?? defaultRoof).width !== (r.roof.width ?? defaultRoof.width)) return;
			if (!restoredGrid.has(grid)) restoredGrid.set(grid, JSON.stringify(grid));
			if (restoredGrid.get(grid) === JSON.stringify(r.roof.grid)) r.roof = { ...r.roof, grid };
		};
		engine.restore(s.clock ?? { now: s.time * 1000, nextId: s.serial + 1, random: 0, events: s.events }, new Map());
		s.readAttempts ??= {};
		s.readDeadlineMeters ??= {};
		engine.eachPending(value => {
			// A reopened engine starts a fresh visual traffic log.
			if ('packet' in value) delete value.packet;
			if ('r' in value) relinkRoof(value.r);
		});
		for (const { parent, arrivals } of Object.values(s.roofSplits)) {
			relinkRoof(parent);
			for (const lane of arrivals) relinkRoof(lane.request);
		}
		for (const { caller } of Object.values(s.readAttempts)) if (caller) relinkRoof(caller);
		for (const work of Object.values(s.sqlWork))
			for (const { r } of work.waiting) relinkRoof(r);
		s.clock = undefined;
		s.events = [];
		this.traffic = new CityTraffic(s, this.net, {
			get now() { return engine.now; },
			traffic: engine.traffic,
			schedule: (at, event, phase) => engine.schedule(at, event, phase),
			allocateId: () => engine.allocateId(),
			eachPending: visit => engine.eachPending(event => {
				if (event.kind !== 'outage' && event.kind !== 'range-command') visit(event);
			}),
		}, result => this.monitor.observeAccess(result), sample => {
			this.observePackRefusal(sample);
			replyObserved?.(sample);
		});
		if (s.second) this.traffic.resume(s.second);
		s.second = undefined;
		for (const n of s.layout.units) this.initialize(n);
		// Installed replicas begin with the source's original dataset. Later rewiring
		// must wait for a real sync before the copy represents its new source.
		if (s.owners && Object.keys(s.owners).length) for (const { from, to } of s.layout.cables) {
			if (s.dbs[from] && s.copies[to] && !Object.hasOwn(s.coldReaders, to))
				s.copies[to].dataset ??= s.dbs[from].dataset;
		}
		if (!s.score?.design) this.startScorecard();
		else this.trackScoreDesign(false);
	}
	private initialize(n: Unit) {
		const s = this.s;
		if (s.layout.appTemplate && n.role === 'app' && !n.programs) {
			n.programs = { ...s.layout.appTemplate };
			if (s.layout.appTemplateImports) n.handlerImports = s.layout.appTemplateImports;
		}
		if ((n.role === 'app' || n.role === 'reader') && !s.fleets[n.id]) {
			const f = s.fleets[n.id] = fleet();
			const size = n.level ?? 1;
			f.reserved = size;
			f.max = Math.max(f.max, size);
			f.min = size;
			provisionFloor(f);
		}
		if (n.role === 'app' && (!n.online || !s.layout.sites.some(site => site.id === n.site && site.online)))
			stopPods(s.fleets[n.id]);
		if (n.role === 'writer') {
			const existing = s.dbs[n.id];
			const data = s.dbs[n.id] ??= database();
			if (n.id === s.layout.tableRange?.target && s.layout.linkedSchema) {
				data.dataset = s.layout.linkedSchema.root.id;
				if (!existing) data.tableRows = [];
			} else data.dataset ??= n.id;
		}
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
					restored.scheduledRequests = s.scheduledRequests ?? s.serial;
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
		// Moving a pool must never silently lose replicas or overbook the target.
		if (n.site !== siteId && n.role === 'app' && site.hosting === 'owned' &&
			this.s.fleets[id].copies.length > (n.level ?? 1)) return false;
		const slot = freeSiteSlot(this.s.layout, site, n.role, p, n);
		if (!slot) return false;
		const { x, y } = slot;
		if (n.site !== siteId) this.interruptTransit(n.id);
		Object.assign(n, { site: siteId, x, y });
		this.net.rebuild();
		return true;
	}
	/** Use the same placement and grid checks for a preview and a commit. */
	planRoof(id: string, size: RoofSize, replacement?: { operation: Operation; grid: Grid }) {
		const host = this.net.units.get(id);
		const site = host && this.s.layout.sites.find(site => site.id === host.site);
		if (!site || !host?.programs) return { issue: 'Select a programmable Node.js host.' };
		if (!validRoof(size)) return { issue: 'Use at least ' + roofMin + ' whole tiles per side.' };
		if (replacement?.operation === 'private-report') return { issue: 'Private reports have no public endpoint.' };
		if (replacement) replacement = { ...replacement, operation: canonicalEndpoint(replacement.operation) };
		const current = host.roofSize ?? defaultRoof;
		const old = roofSpan(current);
		// The fixed corner is snapped in exactly the same way as the map.
		const origin = { x: tileCenter(host.x, 0, old.width / 2), y: tileCenter(host.y, 0, old.height / 2) };
		const center = {
			x: origin.x + (size.width - current.width) * tileSize / 2,
			y: origin.y + (size.height - current.height) * tileSize / 2,
		};
		const position = freeSiteSlot(this.s.layout, site, host.role, center, host, size);
		if (!position) return { issue: 'The preview overlaps equipment or the edge of the site.' };
		const programs: Programs = {};
		for (const [key, grid] of Object.entries(host.programs)) {
			if (replacement?.operation === key) continue;
			const adjusted = resizeProgram(grid, current, size);
			if (typeof adjusted === 'number') {
				const operation = key as Operation;
				const tile = adjusted + 1;
				const label = grid[adjusted]?.kind === 'read' ? 'Call'
					: grid[adjusted]?.kind === 'in' ? 'Intake' : 'Fitting';
				const clipped = adjusted % current.width >= size.width || Math.floor(adjusted / current.width) >= size.height;
				const issue = verbs[operation] + ' · ' + label + ' at tile ' + tile +
					(clipped ? ' would be cut off.' : ' needs a place on the outer edge.');
				return { issue, operation, index: adjusted };
			}
			programs[key as Operation] = adjusted;
		}
		if (replacement) programs[replacement.operation] = replacement.grid;
		return { ...position, host, programs, shift: { x: position.x - origin.x, y: position.y - origin.y } };
	}
	resizeRoof(id: string, size: RoofSize, replacement?: { operation: Operation; grid: Grid }) {
		const plan = this.planRoof(id, size, replacement);
		if ('issue' in plan) return plan;
		const { host, programs, x, y, shift } = plan;
		host.roofSize = { ...size };
		Object.assign(host, { programs, x, y });
		// Keep the same logical cables. Translate hand-picked ports along
		// their wall. The renderer clamps them to the new edge if needed.
		for (const cable of this.s.layout.cables) {
			const port = cable.rims?.[id];
			if (!port) continue;
			const offset = port.offset - (port.side === 'right' || port.side === 'left' ? shift.y : shift.x);
			cable.rims = { ...cable.rims, [id]: { ...port, offset } };
		}
		this.net.rebuild();
	}
	missingHandlerLeads(host: string, operation: Operation, grid: Grid) {
		operation = canonicalEndpoint(operation);
		const missing = new Set<string>();
		for (const block of grid) {
			if (block?.kind !== 'read') continue;
			const id = namedCallLead(operation, block.source, block.target, !!this.s.layout.feedAudience);
			if (id && !this.net.hasInstalledRoute(host, id)) missing.add(id);
		}
		return [...missing];
	}
	handlerRollout(from: string, operation: Operation) {
		operation = canonicalEndpoint(operation);
		const source = this.net.units.get(from), grid = source?.programs?.[operation];
		const wired: string[] = [];
		const missing: { host: string; leads: string[] }[] = [];
		if (!source || !grid || !handles(source, operation)) return { wired, missing };
		const size = source.roofSize ?? defaultRoof, recipe = JSON.stringify(grid);
		for (const host of this.s.layout.units) {
			if (host.role !== 'app' || host.id === from || !host.programs || !handles(host, operation)) continue;
			const peer = host.roofSize ?? defaultRoof;
			if (peer.width !== size.width || peer.height !== size.height) continue;
			const leads = this.missingHandlerLeads(host.id, operation, grid);
			if (leads.length) missing.push({ host: host.id, leads });
			else if (JSON.stringify(host.programs[operation]) !== recipe) wired.push(host.id);
		}
		return { wired, missing };
	}
	/** Fit one installed endpoint. In-flight requests keep the grid they entered. */
	copyHandler(from: string, to: string, operation: Operation) {
		operation = canonicalEndpoint(operation);
		const source = this.net.units.get(from), target = this.net.units.get(to);
		const grid = source?.programs?.[operation];
		if (!grid || !source || !handles(source, operation)) return 'The source handler is no longer fitted.';
		if (source.roofRepairs?.includes(operation)) return 'Refit the saved source handler before copying it.';
		if (from === to || !target?.programs || !handles(target, operation))
			return 'Choose another Node.js roof with ' + verbs[operation] + ' fitted.';
		return this.fitGrid(target, operation, grid, source.roofSize ?? defaultRoof);
	}
	handlerImports(host: Unit, op: Operation) {
		const endpoint = canonicalEndpoint(op);
		return host.handlerImports?.filter(item => canonicalEndpoint(item.source) === endpoint) ?? [];
	}
	importHandler(id: string, source: Operation) {
		const target = this.net.units.get(id);
		const saved = target?.handlerImports?.find(item => item.source === source);
		if (!saved || !target?.programs) return 'No saved circuit for this endpoint.';
		const endpoint = canonicalEndpoint(source);
		const issue = this.fitGrid(target, endpoint, saved.grid, saved.size);
		if (!issue && needsRoofUpgrade(saved.grid, saved.size.width))
			target.roofRepairs = [...(target.roofRepairs ?? []), endpoint];
		return issue;
	}
	private fitGrid(target: Unit, operation: Operation, grid: Grid, origin: RoofSize) {
		const to = target.id;
		const allowed = new Set<string>(bindings(operation, appRoute(target, this.s, operation)));
		if (!allowed.size || grid.some(block => block?.kind === 'read' && !allowed.has(block.source ?? '')))
			return 'A Call on this handler needs a service the destination cannot use.';
		const current = target.roofSize ?? defaultRoof;
		const fitted = resizeProgram(grid, origin, current);
		if (typeof fitted !== 'number') {
			if (JSON.stringify(fitted) === JSON.stringify(target.programs?.[operation]))
				return verbs[operation] + ' is already fitted on ' + to + '.';
			target.programs = { ...target.programs, [operation]: fitted };
			if (target.roofRepairs) target.roofRepairs = target.roofRepairs.filter(op => op !== operation);
			return;
		}
		const size = { width: Math.max(origin.width, current.width), height: Math.max(origin.height, current.height) };
		const wider = resizeProgram(grid, origin, size);
		if (typeof wider === 'number')
			return 'Call or Intake at socket ' + (wider + 1) + ' needs a different roof edge.';
		const issue = this.resizeRoof(to, size, { operation, grid: wider })?.issue;
		if (!issue && target.roofRepairs) target.roofRepairs = target.roofRepairs.filter(op => op !== operation);
		return issue;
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
			if (from.role === 'log' && this.s.consumers[to.id] &&
				this.s.consumers[to.id].subscriptionSource !== from.id) this.s.consumers[to.id] = consumer();
			this.net.rebuild();
			if (this.engine.opened && (from.role === 'log' || to.role === 'log'))
				this.traffic.refreshFilmLog();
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
				this.traffic.interruptTable(n.id, this.now, 'The SQL vault was removed.');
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
					this.s.sqlWork,
					this.s.encoderLastStore,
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
	/** Commands precede deliveries at a tie. Checkpoints retain both the pending
	 * commands and the cut we own, whereas a refit starts from designLayout(). */
	scheduleOutage({ target, start, end }: CityOutage) {
		if (!this.equipment(target) || !Number.isFinite(start) || start < this.now ||
			!Number.isFinite(end) || end <= start ||
			this.s.outages.some(w => w.target === target && start < w.end && end > w.start)) return false;
		this.s.outages.push({ target, start, end });
		if (start === this.now) this.applyOutage(target, false);
		else this.engine.apply({ kind: 'outage', target, online: false }, start);
		this.engine.apply({ kind: 'outage', target, online: true }, end);
		return true;
	}
	private applyOutage(target: string, online: boolean) {
		if (online) {
			// Touching windows have no intervening repair, in either booking order.
			if (this.s.outages.some(w => w.target === target && w.start === this.now)) return;
			if (this.s.outageCuts.includes(target)) this.toggle(target);
		} else if (this.equipment(target)?.online) {
			this.toggle(target);
			this.s.outageCuts.push(target);
		}
	}
	rangeCommand(action: RangeAction) {
		return this.traffic.rangeCommand(action, this.now);
	}
	planRangeCommand({ at, action }: RangeCommand) {
		this.engine.apply({ kind: 'range-command', action }, at);
	}
	rangeProgress() { return this.traffic.rangeProgress(); }

	/** Persist intentional switches and rewiring, never the temporary outage. */
	designLayout(): Layout {
		const { layout, outageCuts } = this.s;
		if (!outageCuts.length) return layout;
		const restore = <T extends { id: string; online: boolean }>(item: T) =>
			outageCuts.includes(item.id) ? { ...item, online: true } : item;
		return { ...layout, sites: layout.sites.map(restore), units: layout.units.map(restore), cables: layout.cables.map(restore) };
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
		// A manual repair takes ownership back. A later manual cut must stick.
		const cut = this.s.outageCuts.indexOf(id);
		if (cut !== -1) this.s.outageCuts.splice(cut, 1);
		const item = this.equipment(id);
		if (!item) return;
		item.online = !item.online;
		if (!item.online) {
			this.interruptTransit(id);
			const stopped = new Set<string>();
			// Loss of volatile cache and unfinished CPU work. Durable inputs remain queued.
			for (const n of this.s.layout.units)
				if (n.id === id || n.site === id) {
					this.traffic.interruptTable(n.id, this.now);
					if (n.role === 'gateway') n.gatewayEpoch = (n.gatewayEpoch ?? 0) + 1;
					if (n.role === 'chat' && this.s.consumers[n.id]) delete this.s.consumers[n.id].copyDue;
					if (n.role === 'app') {
						stopPods(this.s.fleets[n.id]);
						stopped.add(n.id);
					}
					delete this.s.caches[n.id];
					delete this.s.edge[n.id];
					delete this.s.edge['media-' + n.id];
					delete this.s.access.previews[n.id];
					if (n.role === 'worker')
						this.traffic.renders.stop(n.id, this.now);
				}
			if (stopped.size) {
				this.traceTime = -1;
				this.engine.eachPending(event => {
					if (event.kind === 'instruction' && stopped.has(event.node))
						event.r.hostStoppedAt ??= this.now;
				});
			}
		} else if (this.now === 0) {
			// Before an offer, power is part of the prepared installation.
			for (const n of this.s.layout.units)
				if (n.role === 'app' && (n.id === id || n.site === id) && this.net.up(n.id))
					provisionFloor(this.s.fleets[n.id]);
		}
		// At an exact boundary the traffic opener resets the transfer meters before polling Kafka.
		if (item.online && this.engine.opened) this.traffic.refreshFilmLog();
	}
	private traceTime = -1;
	private readonly inService = new Map<string, Partial<Record<Operation, {
		grid: Grid; traces: ProgramTrace[]; byPod: Map<number, ProgramTrace[]>;
	}>>>();
	private readonly refusedPacks: RefusedPack[] = [];
	private observePackRefusal({ handler, operation, roof }: CitySample) {
		if (!handler || !roof || roof.trace.stop !== 'schema') return;
		const last = roof.trace.steps.at(-1);
		if (!last || roof.grid[last.index]?.kind !== 'pack' || last.out !== undefined || last.packed !== undefined) return;
		let kept = 0;
		for (const stop of this.refusedPacks)
			if (stop.trace.end + packRefusalDuration > roof.trace.end) this.refusedPacks[kept++] = stop;
		this.refusedPacks.length = kept;
		this.refusedPacks.push({ host: handler, operation: canonicalEndpoint(operation), grid: roof.grid,
			pod: roof.pod, trace: roof.trace });
	}
	private refusalStillFitted({ host, operation, grid, pod }: RefusedPack) {
		return this.net.up(host) && this.net.units.get(host)?.programs?.[operation] === grid &&
			this.s.fleets[host]?.copies.some(copy => copy.id === pod);
	}
	/** The mounted artwork can outlast a verdict by one emptying stroke.
	 * Leave live work and stepping on their original trace view. */
	roofPresentation(id: string, op: Operation, grid: Grid, pod?: number): readonly ProgramTrace[] {
		const operation = canonicalEndpoint(op);
		const traces = this.roofTraces(id, operation, grid, pod);
		let drawing: ProgramTrace[] | undefined;
		for (let i = this.refusedPacks.length - 1; i >= 0; i--) {
			const stop = this.refusedPacks[i];
			if (stop.trace.end + packRefusalDuration <= this.now || stop.host !== id || stop.operation !== operation ||
				stop.grid !== grid || (pod !== undefined && stop.pod !== pod) || !this.refusalStillFitted(stop)) continue;
			const index = stop.trace.steps.at(-1)?.index;
			if (drawing?.some(ticket => ticket.packRefusal && ticket.steps.at(-1)?.index === index)) continue;
			const packRefusal = packRefusalWindow(stop.trace, traces, this.now);
			if (packRefusal) (drawing ??= [...traces]).push({ ...stop.trace, packRefusal });
		}
		return drawing ?? traces;
	}
	waitingForLane(host: string, operation: Operation, grid: Grid, socket: number) {
		if (!this.net.up(host)) return 0;
		operation = canonicalEndpoint(operation);
		let waiting = 0;
		for (const { parent, arrivals } of Object.values(this.s.roofSplits)) {
			if (parent.handler !== host || canonicalEndpoint(parent.operation) !== operation || parent.roof?.grid !== grid) continue;
			if (!this.s.fleets[host]?.copies.some(copy => copy.id === parent.roof!.pod)) continue;
			if (arrivals.some(lane => lane.socket === socket)) waiting++;
		}
		return waiting;
	}
	private indexRoofTraces() {
		if (this.traceTime !== this.now) {
			this.traceTime = this.now;
			this.inService.clear();
			const add = (r: Request, parked = false) => {
				const operation = canonicalEndpoint(r.operation);
				if (!r.handler || !r.roof || !this.net.up(r.handler) ||
					!this.s.fleets[r.handler]?.copies.some(c => c.id === r.roof!.pod) ||
					this.net.units.get(r.handler)?.programs?.[operation] !== r.roof.grid) return;
				let active = this.inService.get(r.handler);
				if (!active) this.inService.set(r.handler, active = {});
				const trace = r.roof.trace;
				const branches = r.roof.branches;
				const joined = branches?.slice().sort((a, b) => a.arrivedAt - b.arrivedAt || a.lane - b.lane);
				let view: ProgramTrace = trace;
				if (r.branch) {
					const mergeLane = r.branch.lane === 0 ? 0 : 1;
					view = { ...trace, mergeLane };
					if (parked) view = trace.steps.at(-1)?.merge ? { ...view, parkedAtMerge: true } : { ...view, parkedAtPack: true };
				} else if (joined) {
					const inputs = joined.map(branch => branch.trace);
					view = trace.steps[0]?.merge ? { ...trace, mergeInputs: inputs } : { ...trace, packInputs: inputs };
				}
				const running = active[operation] ?? (active[operation] = {
					grid: r.roof.grid, traces: new Array<ProgramTrace>(), byPod: new Map<number, ProgramTrace[]>(),
				});
				running.traces.push(view);
				const lane = running.byPod.get(r.roof.pod);
				if (lane) lane.push(view);
				else running.byPod.set(r.roof.pod, [view]);
			};
			this.engine.eachPending(event => {
				if ('r' in event && event.r.readCallerId === undefined && (event.kind !== 'table-query' || !event.stopped))
					add(event.r);
			});
			for (const work of Object.values(this.s.sqlWork))
				for (const { r } of work.waiting) add(r);
			for (const { caller } of Object.values(this.s.readAttempts)) if (caller) add(caller);
			for (const { arrivals } of Object.values(this.s.roofSplits))
				for (const lane of arrivals) if (lane.socket !== undefined) add(lane.request, true);
		}
	}
	roofHasMotion(id?: string, op?: Operation) {
		this.indexRoofTraces();
		const movingTrain = (train?: TrainTrace) => train?.cars.some(car =>
			car.roofAt !== undefined && this.now >= car.roofAt && this.now < (car.beltEnd ?? car.depart));
		const moving = (entry: { traces: Trace[] } | undefined) => entry?.traces.some(trace => {
			const step = trace.steps.at(-1);
			if (movingTrain(trace.replyTrain) || movingTrain(step?.call?.train ?? step?.unanswered?.train)) return true;
			if (!step || this.now < step.arrive || this.now >= step.end) return false;
			if (step.call) return this.now < step.call.depart || this.now >= step.call.liftAt;
			return !step.unanswered || this.now < step.unanswered.depart;
		});
		if (id && op) {
			if (moving(this.inService.get(id)?.[canonicalEndpoint(op)])) return true;
		} else {
			for (const service of this.inService.values())
				for (const entry of Object.values(service))
					if (moving(entry)) return true;
		}
		for (const stop of this.refusedPacks) {
			if (stop.trace.end + packRefusalDuration <= this.now || (id && stop.host !== id) ||
				(op && stop.operation !== canonicalEndpoint(op)) || !this.refusalStillFitted(stop)) continue;
			const unit = this.net.units.get(stop.host)!;
			const separated = this.net.hosting(stop.host) === 'owned' &&
				Math.max(unit.level ?? 1, this.s.fleets[stop.host].copies.length) > 1;
			const traces = this.roofTraces(stop.host, stop.operation, stop.grid, separated ? stop.pod : undefined);
			if (packRefusalWindow(stop.trace, traces, this.now)) return true;
		}
		return false;
	}
	roofTraces(id: string, op: Operation, grid: Grid, pod?: number): readonly ProgramTrace[] {
		op = canonicalEndpoint(op);
		this.indexRoofTraces();
		// A refit can replace the grid while paused at the very same time.
		// Requests already admitted keep running on their previous program.
		const active = this.inService.get(id)?.[op];
		return active?.grid === grid && this.net.units.get(id)?.programs?.[op] === grid
			? pod === undefined ? active.traces : active.byPod.get(pod) ?? noCalls : noCalls;
	}
	/** Step the real city to a visible instant inside the next booked CPU
	 * stroke. A Call has two strokes separated by its network and remote
	 * service time. Neither the remote wait nor the Pod queue is a stroke. */
	advanceToModule(id: string, op: Operation, until: number) {
		op = canonicalEndpoint(op);
		const grid = this.net.units.get(id)?.programs?.[op];
		if (!grid || !this.net.up(id) || !Number.isFinite(until)) return;
		// An admission can occur during any advance. Observe more often than
		// half the shortest stroke so a new midpoint can never be skipped.
		let shortest = returnDuration();
		for (const block of grid) {
			if (!block) continue;
			const duration = moduleDuration(block.kind);
			if (duration > 0) shortest = Math.min(shortest, duration);
		}
		while (this.now < until) {
			const limit = Math.min(until, this.now + shortest / 3);
			let target: { id: number; index: number; at: number } | undefined;
			for (const trace of this.roofTraces(id, op, grid)) {
				const step = trace.steps.at(-1);
				if (!step) continue;
				const consider = (index: number, at: number) => {
					if (at > this.now && at <= limit && (!target || at < target.at)) target = { id: trace.id, index, at };
				};
				const train = trace.replyTrain ?? step.call?.train ?? step.unanswered?.train;
				if (train?.port !== undefined) for (const car of train.cars) {
					if (car.roofAt !== undefined) consider(train.port, (car.roofAt + (car.beltEnd ?? car.depart)) / 2);
				}
				if (step.end > this.now) consider(step.port ?? step.index, ((step.call?.resume ?? step.start) + step.end) / 2);
			}
			this.advanceTo(target?.at ?? limit);
			if (target) return target;
		}
	}
	/** The closed platform keeps the same grid as the last handler inspected here. */
	mountedProgram(n: Unit, selected?: Operation) {
		const endpoint = selected ? canonicalEndpoint(selected) : (['read', 'feed', 'play', ...Object.keys(n.programs ?? {})] as Operation[])
			.find(op => n.programs?.[op] && handles(n, op));
		const grid = endpoint && n.programs?.[endpoint];
		if (!grid || !endpoint) return;
		const city = this;
		const storeys = this.net.hosting(n.id) === 'owned' ? Math.max(n.level ?? 1, this.s.fleets[n.id].copies.length) : 1;
		const floorStates = storeys > 1 ? Array.from({ length: storeys }, (_, index) => ({
			get ready() {
				const phase = city.s.fleets[n.id].copies[index]?.phase;
				return phase === 'ready' || phase === 'draining';
			},
			get traces() {
				const pod = city.s.fleets[n.id].copies[index];
				return pod ? city.roofPresentation(n.id, endpoint, grid, pod.id) : noCalls;
			},
		})) : undefined;
		return { width: (n.roofSize ?? defaultRoof).width, grid, storeys, floorStates,
			get traces() { return city.roofPresentation(n.id, endpoint, grid); } };
	}
	/** A deployment follows real gateway cables on one site, including idle standby hosts. */
	endpointBanks(host: Unit, op: Operation) {
		const banks = [];
		for (const link of this.s.layout.cables) {
			if (link.to !== host.id || this.net.units.get(link.from)?.role !== 'gateway') continue;
			const peers = this.net.targets(link.from, 'app').filter(unit => unit.site === host.site);
			const missing = peers.filter(unit => !handles(unit, op));
			const reachable = peers.filter(unit => handles(unit, op) && this.traffic.ready(unit.id)
				&& this.net.path(link.from, unit.id, 0)).length;
			banks.push({ gateway: link.from, reachable, missing, total: peers.length });
		}
		return banks;
	}
	fitBank(id: string, gateway: string, op: Operation) {
		const host = this.net.units.get(id);
		if (!host || host.role !== 'app') return;
		const bank = this.endpointBanks(host, op).find(b => b.gateway === gateway);
		for (const peer of bank?.missing ?? []) peer.operations = setHandler(peer, op, true);
	}
	installedSlots(id: string) {
		const n = this.net.units.get(id);
		return (n?.role === 'app' || n?.role === 'reader') && this.net.hosting(id) === 'owned' ? n.level ?? 1 : Infinity;
	}
	setNodeFloors(id: string, floors: number) {
		const unit = this.net.units.get(id);
		if (unit?.role !== 'app' || this.net.hosting(id) !== 'owned' || !Number.isInteger(floors) ||
			floors < 1 || floors > maxNodeFloors) return false;
		unit.level = floors;
		const fleet = this.s.fleets[id];
		fleet.min = floors;
		fleet.max = Math.max(fleet.max, floors);
		if (this.now === 0 && this.net.up(id)) provisionFloor(fleet);
		else for (let i = fleet.copies.length - 1; i >= floors; i--) {
			const pod = fleet.copies[i];
			if (pod.phase === 'ready') {
				pod.phase = 'draining';
				pod.due = Math.ceil(this.now / 1000) + 2;
			} else if (pod.phase === 'starting') fleet.copies.splice(i, 1);
		}
		return true;
	}
	setCloudCapacity(id: string, plan: CloudCapacity) {
		const f = this.s.fleets[id];
		if (!f || this.net.units.get(id)?.role !== 'app' || this.net.hosting(id) !== 'cloud') return;
		if (!Number.isInteger(plan.min) || plan.min < 1 || plan.min > f.max) return;
		if (!Number.isInteger(plan.reserved) || plan.reserved < 0 || plan.reserved > f.max) return;
		f.min = plan.min;
		f.reserved = plan.reserved;
		if (this.now === 0 && this.net.up(id) && f.rolloutTarget === undefined) provisionFloor(f);
	}
	setReplicaHold(id: string, held: boolean) {
		const unit = this.net.units.get(id);
		if (unit?.role !== 'reader') return;
		if (held) unit.holdReads = true;
		else delete unit.holdReads;
	}
	setUploadReceiptReuse(id: string, reuse: boolean) {
		const unit = this.net.units.get(id);
		if (unit?.role !== 'object') return;
		if (reuse) unit.reuseUploadReceipts = true;
		else delete unit.reuseUploadReceipts;
	}
	setRenderOrder(id: string, order: CityState['policy']['schedule']) {
		const store = this.net.units.get(id);
		if (store?.role === 'object') store.renderPolicy = order;
	}
	setEncoderAssignment(id: string, rendition?: Unit['renderOnly'], lend = false) {
		const worker = this.net.units.get(id);
		if (worker?.role !== 'worker') return;
		if (rendition) worker.renderOnly = rendition;
		else delete worker.renderOnly;
		if (rendition && lend) worker.renderLend = true;
		else delete worker.renderLend;
	}
	filmProgress(sample: CitySample) {
		const upload = sample.upload;
		const file = upload?.receipt?.file;
		if (!upload?.store || file === undefined) return [];
		const data = this.s.objects[upload.store], film = data?.films?.[file];
		return (['Preview', 'HD'] as const).map(type => {
			const trace = film?.[type];
			const stage = data?.jobs.find(job => job.upload === file && job.type === type)?.stage;
			const state = !film ? 'No record at this store'
				: trace?.delivered !== undefined ? 'Ready in ' + +((trace.delivered - upload.started) / 1000).toFixed(3) + ' s'
				: stage === 'outbound' ? 'Going to encoder' : stage === 'encoding' ? 'Encoding'
					: stage === 'holding' ? 'Waiting for a return cable' : stage === 'returning' ? 'Returning to storage' : 'Waiting for a worker';
			const pickup = upload.store ? this.filmPickup({ store: upload.store, file, rendition: type }) : undefined;
			return { type, state, worker: trace?.worker, pickup };
		});
	}
	watchFilm(sample: CitySample, rendition: Rendition) {
		this.traffic.watchFilm(sample, rendition);
	}
	screen(sample: CitySample, mode: ScreeningMode) {
		return this.traffic.screen(sample, mode);
	}
	screeningFor(sample: CitySample, selected?: number) {
		const chosen = this.s.screenings[(selected ?? 0) - 1];
		const wave = sample.screening !== undefined ? this.s.screenings[sample.screening - 1]
			: chosen?.source.id === sample.id ? chosen : this.s.screenings.findLast(wave => wave.source.id === sample.id);
		if (wave) return screeningReading(wave, this.s.filmPickups, this.now);
	}
	filmPickup(address: FilmAddress) {
		const pickup = this.s.filmPickups[filmKey(address)];
		if (pickup) return { ...pickup, ...pickupReading(pickup, this.now) };
	}
	filmPickupsAt(store: string) {
		return Object.values(this.s.filmPickups).filter(pickup => pickup.address.store === store);
	}
	waitingForEncoder(id: string, rendition?: Unit['renderOnly']) {
		const jobs = this.s.objects[id]?.jobs;
		if (!jobs) return 0;
		let waiting = 0;
		for (const job of jobs) if (job.worker === null && (!rendition || job.type === rendition)) waiting++;
		return waiting;
	}
	deploy(id: string, healthy: boolean) {
		const f = this.s.fleets[id];
		if (!f || f.copies.length >= this.installedSlots(id)) return;
		if (f.rolloutTarget !== undefined || f.copies.some((c) => c.phase === 'starting' && c.revision === f.revision)) return;
		f.copies = f.copies.filter((c) => c.phase !== 'failed');
		f.revision++;
		if (healthy) f.rolloutTarget = this.traffic.ready(id);
		f.copies.push({
			id: f.nextId++,
			phase: healthy ? 'starting' : 'failed',
			revision: f.revision,
			due: this.s.time + podBootSeconds,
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
		this.traffic.interruptTable(writer.id, this.now, 'Restore interrupted SQL work at ' + writer.id + '.');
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
		this.traffic.interruptTable(old.id, this.now, 'The old writer was fenced.');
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
		return this.traffic.act(op, options);
	}
	retryUpload(sample: CitySample) {
		if (sample.operation !== 'upload' || !sample.upload || sample.ok) return;
		const { intent, order, started, store } = sample.upload;
		return this.act('upload', { screening: sample.screening, upload: { intent, order, started, store } });
	}
	sendUploadBurst(sample: CitySample, count: number, repeat: boolean) {
		const input = sample.upload;
		if (!input?.store || !Number.isInteger(count) || count < 1) return;
		for (let i = 0; i < count; i++) {
			const at = this.now + i * 50;
			this.act('upload', { at, upload: { order: input.order, store: input.store,
				intent: repeat ? input.intent : undefined, started: repeat ? input.started : at } });
		}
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
		const layout = this.designLayout();
		const { policy, fleets, access } = this.s;
		const equipment = JSON.stringify([
			layout.sites.map(site => [site.id, site.online, site.hosting]),
			layout.units.map(unit => [unit.id, unit.site, unit.online, unit.level, unit.operations, unit.roofSize, unit.programs, unit.cacheReads, unit.replicaShare, unit.cacheMedia, unit.feedSource, unit.inboxAudienceMax, unit.streamCommits, unit.holdReads, unit.reuseUploadReceipts, unit.renderPolicy, unit.renderOnly, unit.renderLend, unit.tableIndex]),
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
		for (const [id, f] of Object.entries(s.fleets)) if (this.net.up(id)) scale(f, t, this.installedSlots(id));
		this.traffic.begin();
		if (s.traffic) {
			for (let waveIndex = 0; waveIndex < s.traffic.length; waveIndex++) {
				const wave = s.traffic[waveIndex];
				const count = classArrivals(wave, t);
				if (!count) continue;
				const draw = this.engine.stream(`arrivals:${waveIndex}`);
				for (let i = 0; i < count; i++) {
					const reader = wave.readers?.length ? wave.readers[(t + i) % wave.readers.length] : undefined;
					const author = wave.authors?.length ? wave.authors[(t + i) % wave.authors.length] : undefined;
					const record = wave.records?.length ? wave.records[(t + i) % wave.records.length] : undefined;
					const write = wave.writes?.length ? wave.writes[(t + i) % wave.writes.length] : undefined;
					const edit = write?.edit ?? (wave.edits?.length ? wave.edits[(t + i) % wave.edits.length] : undefined);
					const mutation = write && { target: write.target, retention: write.retention, component: write.component };
					const offset = arrivalOffsetMs(i, count, draw());
					const fixed = wave.arrivalMs;
					this.act(wave.operation, {
						at: t * 1000 + (fixed !== undefined && fixed >= 0 && fixed < 1000 ? fixed : offset),
						manual: false, reader, author, promiseMs: wave.promiseMs, record, edit, mutation,
						requireReplicaAck: wave.requireReplicaAck, collection: wave.collection,
					});
				}
			}
		} else this.offerDefault(t);
		if (t % 12 === 0) {
			// One new inventory lot per market interval. Existing charge receipts remain valid.
			for (const db of Object.values(s.dbs)) db.slots++;
			if (!s.traffic) this.act('checkout', { at: t * 1000 + 520, manual: false });
		}
		if (t < s.surgeUntil)
			for (let i = 0; i < 40; i++) this.act(s.surge, { at: t * 1000 + i * 12, manual: false });
	}

	private offerDefault(t: number) {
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
	private machineLease(n: Unit) {
		const f = this.s.fleets[n.id], base = machines[equipment[n.role][1]].price;
		const slots = this.installedSlots(n.id);
		return Number.isFinite(slots) ? base * slots : f
			? base * (f.reserved + 1.6 * Math.max(0, f.copies.length - f.reserved))
			: Math.max(1, base);
	}
	get hourly() {
		let price = this.s.layout.sites.length * 3;
		for (const c of this.s.layout.cables) if (c.trunk) price += Math.ceil(c.bandwidth / 25);
		for (const n of this.s.layout.units) price += this.machineLease(n);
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
	/** Fit an already built index before opening a new shift. In-flight SQL
	 * keeps its admitted schema and never changes plan when the player replays. */
	setTableIndex(id: string, indexed: boolean) {
		const node = this.net.units.get(id), schema = this.s.layout.linkedSchema;
		const data = this.s.dbs[id];
		const dataset = data?.dataset ?? id;
		const table = schema?.root.id === dataset ? schema.root : schema?.related.id === dataset ? schema.related : undefined;
		if (this.now !== 0 || this.engine.opened || node?.role !== 'writer' || !table || !canIndex(table)) return false;
		node.tableIndex = indexed || undefined;
		this.trackScoreDesign();
		return true;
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
		const online = this.net.up(id);
		const rows: [string, string | number][] = [['Status', online ? 'Online' : 'Offline']];
		if (node.role === 'reader') {
			const cold = Object.hasOwn(s.coldReaders, id);
			const admission = !online ? 'Offline' : cold ? 'Waiting for first copy'
				: node.holdReads ? 'Held' : this.traffic.ready(id) ? 'Open' : 'Starting';
			rows.push(['Read admission', admission], ['Reader lease', '$' + this.machineLease(node) + '/hr']);
		}
		if (s.pools[id]) {
			const pool = ConnectionPool.over(s.pools[id]);
			// The pool forecasts refusals. Don't reveal them before the caller's wait expires.
			let awaitingTimeout = 0;
			this.engine.eachPending(event => {
				if (event.kind === 'pool-timeout' && event.node === id) awaitingTimeout++;
			});
			rows.push(
				['Connections in use', pool.inUse(this.now) + ' / ' + pool.size],
				['Waiting now', pool.queued(this.now) + awaitingTimeout + (s.sqlWork[id]?.waiting.length ?? 0)],
				['Peak queued', s.pools[id].peakQueued],
				['Pool timeouts', pool.timeouts - awaitingTimeout],
			);
		}
		const deadlines = s.readDeadlineMeters[id];
		if (deadlines) rows.push(['Call deadlines reached', deadlines.expired], ['Late replies ignored', deadlines.lateReplies]);
		const db = s.dbs[id] ?? s.copies[id];
		if (db) {
			const schema = s.layout.linkedSchema;
			const dataset = db.dataset ?? id;
			const table = schema?.root.id === dataset ? schema.root : schema?.related.id === dataset ? schema.related : undefined;
			if (table) rows.push(['Table', table.title], ['Records', db.tableRows?.length ?? table.rows.length], ['Primary key', table.primary]);
			if (table?.index && canIndex(table)) rows.push(['Secondary index', node.tableIndex
				? [table.index.group, ...table.index.order.map(column => column.field)].join(', ') : 'None']);
			const dedicated = s.owners && Object.keys(s.owners).length > 0;
			const owns = (op: Operation) => db.dataset !== undefined && datasetFor(s, op) === db.dataset;
			if (dedicated) rows.push(['Dataset', db.dataset ?? 'Awaiting copy']);
			if (!dedicated || owns('publish') || owns('read'))
				rows.push([
					'Headline',
					Object.hasOwn(s.coldReaders, id) ? 'Catching up' : db.deleted ? 'Deleted' : 'v' + db.version,
				]);
			if (!dedicated || owns('checkout')) rows.push(
				['Seats', db.slots],
				['Charges at this writer', db.charges],
				['Repeat charges across writers', s.duplicateCharges],
				['Reused payment receipts', s.duplicates],
				['Oversells', db.oversells],
			);
			if (!dedicated || owns('shorten') || owns('redirect')) rows.push(['Short links', db.shortLinks]);
			if (owns('message') || owns('feed')) {
				rows.push(['Posts', db.chats], ['Latest stored post now', db.posts?.[0]?.id ?? 'Empty']);
				const source = s.layout.cables.find(cable => cable.to === id && s.dbs[cable.from])?.from;
				if (source)
					rows.push(['Follows', source], ['Posts behind now', Math.max(0, s.dbs[source].chats - db.chats)]);
			}
			if (owns('location')) rows.push(['Driver updates', db.latestLocation]);
			if (!dedicated || owns('price-edit')) rows.push(
				['Crater map price', '$' + (db.catalog?.['crater-map']?.price ?? cityListings['crater-map'].price)],
				['Moon poster price', '$' + (db.catalog?.['moon-poster']?.price ?? cityListings['moon-poster'].price)],
			);
		}
		const f = s.fleets[id];
		const slots = this.installedSlots(id);
		if (f && node.role === 'app') {
			const refused = this.traffic.admissionRefusalsAt(id);
			const allowance = online ? this.traffic.ready(id) * podAdmissionsPerSecond : 0;
			const admitted = this.traffic.requestsAt(id) - refused;
			rows.push(['Admissions this second', allowance ? admitted + ' / ' + allowance : admitted]);
			if (refused) rows.push(['Refused this second', refused]);
			rows.push(['Node.js lease', '$' + this.machineLease(node) + '/hr']);
		}
		if (f)
			rows.push(
				...(node.role === 'reader' ? [['Requests this second', this.traffic.requestsAt(id)] as [string, number]] : []),
				[node.role === 'app' ? this.net.hosting(id) === 'owned' ? 'Processor floors' : 'Pods' : 'Pool slots', !online ? 'Offline' : f.copies.map(c =>
					c.phase === 'starting' && node.role === 'app' ? 'starting · ready at ' + c.due + ' s' : c.phase + ' v' + c.revision).join(' · ')],
				['Ready / maximum', (online ? this.traffic.ready(id) : 0) + ' / ' + Math.min(f.max, slots)],
				Number.isFinite(slots) ? ['Installed slots', slots] : ['Reserved', f.reserved],
			);
		const log = s.logs[id];
		if (log)
			rows.push(
				['Retained events', log.records.length],
				['Latest offset', log.next],
				['Outbox waiting', s.outbox.length],
				['Outbox overflows', s.undelivered],
			);
		if (log?.readyFilms) {
			const topic = log.readyFilms;
			rows.push(['Retained ready notices', topic.records.length], ['Ready topic offset', topic.next]);
			const pending = new Map<string, number>();
			for (const record of topic.records)
				if (record.offset > (topic.offsets[record.subscriber] ?? 0))
					pending.set(record.subscriber, (pending.get(record.subscriber) ?? 0) + 1);
			const subscribers = new Set([...this.net.targets(id, 'app').map(app => app.id),
				...Object.keys(topic.offsets), ...pending.keys()]);
			for (const app of subscribers) {
				rows.push([app + ' committed', topic.offsets[app] ?? 0]);
				if (pending.has(app)) rows.push([app + ' awaiting commit', pending.get(app)!]);
			}
		}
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
								[node.inboxAudienceMax === undefined ? 'Follower deliveries' : 'Inbox writes', c.messages],
								[node.inboxAudienceMax === undefined ? 'Pending follower deliveries' : 'Pending inbox writes', c.outstanding],
								...(node.inboxAudienceMax === undefined ? [] : [['List writer',
									c.copyDue !== undefined ? 'Copying' : 'Idle']]),
								] as [string, string | number][])
						: ([['Clicks counted', c.clicks]] as [string, number][])),
			);
		const o = s.objects[id];
		if (o) {
			const waiting = this.waitingForEncoder(id);
			const previewsWaiting = this.waitingForEncoder(id, 'Preview');
			const running = o.jobs.reduce((count, job) => count + Number(job.stage === 'encoding'), 0);
			rows.push(
				['Durable uploads', o.uploads],
				['Upload receipts reused', o.reusedReceipts ?? 0],
				['Previews playable', o.previews],
				['HD playable', o.full],
				['Waiting for a worker', waiting ? waiting + ' · ' + previewsWaiting + ' Preview · ' + (waiting - previewsWaiting) + ' HD' : 0],
				['Encoding now', running],
			);
			const moving = o.jobs.length - waiting - running;
			if (moving) rows.push(['Travel or return', moving]);
			if (o.repeatedUploads) rows.push(['Repeated uploads stored', o.repeatedUploads]);
			let outbox = 0;
			for (const pickup of Object.values(s.filmPickups))
				if (pickup.address.store === id && pickup.publication && !pickup.publication.confirmed) outbox++;
			if (outbox) rows.push(['Ready notices in outbox', outbox]);
		}
		if (node.role === 'worker') {
			const work = this.traffic.renders.inspect(id);
			rows.push(['Assigned work', work ? 'File ' + work.job.upload + ' · ' + work.job.type : 'Idle']);
			if (work) {
				if (work.job.borrowed) rows.push(['Pickup', 'Borrowed slot']);
				rows.push(['From store', work.store], ['Stage', work.job.stage === 'encoding' ? 'Encoding'
					: work.job.stage === 'holding' ? 'Waiting for a return cable' : 'Receiving a film']);
				if (work.job.stage === 'encoding') rows.push(['Encoding left',
					+(((work.job.due ?? this.now) - this.now) / 1000).toFixed(3) + ' s']);
			}
		}
		const session = s.sessions[id];
		if (node.role === 'chat' && node.inboxAudienceMax === undefined)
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
