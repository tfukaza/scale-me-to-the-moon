import { nextRandomState } from '../game/world';
import { newService, audienceRow, serviceHealth } from './service';
import { shardRouting } from './components/shard-routing';
import { storageRecovery } from './components/storage-recovery';
import { beginWindow, targetFault } from '../redundancy/fault';
import { drawFault, scheduleFault, faultNames, type WorldDrill, type WorldIncident } from './world-events';
import { cohortKeys, cohortNames, qualificationSnapshot, services, type Service } from './app-growth';
import { CustomerMonitor } from './monitor';
import { newRequestLink } from './request-links';
import { beginClicks, pendingClicks, syncChannels, reportingWires, type ClickProgress, type ClickSecond } from './sandbox-clicks';
import { ConnectionPool, defaultLimit } from './connection-pool';
import { Records, writerFor } from './records';
import { ServiceNetwork, type NetworkTally } from './sandbox-network';
import { WaveEconomy } from './sandbox-waves';
import { Connections } from './connections';
import { ClickLedger, setReportingMirror, reportingDestination } from './reporting';
import { hourly, place, link, uninstall, type CableRims, type Connection, type Kind, type Machine } from './topology';
import { advanceRenderPool, enqueueUploads, RenderPackets, renderPacketId, type RenderHop } from './video';
import { freshState, readSave, totals, type SandboxEvent, type Save, type SecondPlan, type Totals } from './sandbox-state';
import { allocateWorkers, placementReady } from './worker-pool';
export { waveSeconds } from './sandbox-state';
export { featureAt } from './sandbox-waves';
import { Engine } from '../game/engine/engine';
import { messageHopMs } from '../game/traffic';

/** Upload packets get ids far above the web requests a second allocates. */
const uploadPackets = 1_000_000;
/**
 * The open-ended floor: four products served by one installation, wave after wave. It runs on the engine: a
 * second opens with that second's visitors, uploads and worker grants, every request and click then moves as an
 * event at its own time, and the second closes with the tallies the economy reads.
 */
export class Sandbox {
	readonly trial = false;
	flow = new Map<string, number>();
	replyFlow = new Map<string, number>();
	private blocked: Record<string, number> = {};
	readonly state: Save;
	private accounting = new ClickLedger();
	private readonly monitor: CustomerMonitor;
	private readonly engine: Engine<SandboxEvent, SecondPlan>;
	private readonly network: ServiceNetwork;
	/** Reads each closed second and settles each wave: growth and the customer promises. */
	private readonly economy: WaveEconomy;
	/** The click pipeline of the second under way. */
	private clicks?: ClickSecond;
	/** Hand-sent visitors that replace the public traffic of the next seconds, on a bench copy of the floor. */
	private test?: { role: string; count: number };
	/** Preparation time not yet counted as a whole second. */
	private preparedMs = 0;
	constructor(seed: number, saved?: Save, linkLoss?: readonly import('../game/engine/link-loss').LinkLoss[]) {
		this.state = saved ?? freshState(seed);
		this.monitor = new CustomerMonitor(this.state.monitor);
		this.economy = new WaveEconomy(this.state, text => this.note(text));
		this.engine = new Engine<SandboxEvent, SecondPlan>({
			open: () => this.open(),
			close: (_, plan) => this.close(plan),
			handle: (at, event) => {
				if (event.kind === 'click') this.clicks?.receive(at);
				else this.network.handle(at, event);
			},
		}, seed, { linkLoss });
		this.network = new ServiceNetwork(this.state.network, {
			schedule: (at, event) => this.engine.schedule(at, event), traffic: this.engine.traffic, linkLoss: this.engine.linkLoss,
		});
		if (this.state.clock) {
			this.engine.restore(this.state.clock, new Map());
			this.state.clock = undefined;
		}

		syncChannels(this.state);
		this.accounting.queue = this.state.clickQueue;
		this.accounting.arrived = this.state.total.clicks;
		const pending = this.state.outstandingClicks ?? [...this.state.clickQueue, ...Object.values(this.state.channels).flatMap(ch => ch.queue)];
		for (const id of pending) this.accounting.outstanding.add(id);
		this.state.outstandingClicks = pending;
		if (!saved) this.economy.begin();
		// A save taken inside a second goes on with that second.
		const clicking = this.state.clicking;
		if (clicking) {
			this.accounting.arrived = clicking.arrived;
			this.accounting.acknowledged = clicking.acknowledged;
			this.wire(clicking);
			this.state.clicking = undefined;
		}
	}
	static workshop(seed: number) {
		const world = new Sandbox(seed);
		world.state.service = newService();
		return world;
	}
	get audienceRows() {
		const { total: t, product } = this.state;
		const rows = [audienceRow('Readers', t.web - t.shopReads, t.served - t.shopServed),
			audienceRow('Authors', t.authors, t.fresh), audienceRow('Shoppers', t.shopReads, t.shopServed),
			audienceRow('Link visitors', t.clicks, t.accepted)];
		if (product.live.video || t.uploads) rows.push(audienceRow('Creators', t.uploads, t.timelyPreviews));
		return rows;
	}
	get qualification() {
		return qualificationSnapshot(this.state.qualification);
	}
	monitorSnapshot() {
		const s = this.state;
		const failed = s.lastReadFailures ?? 0;
		const stale = s.lastStale ?? 0;
		const completed = s.lastServed + failed;
		return this.monitor.snapshot([
			{ id: 'promise', label: 'Fresh public reads served · last second',
				value: completed ? (s.lastServed - stale) + ' / ' + completed : '—' },
			{ id: 'affected', label: 'Affected public reads · last second', value: failed + stale },
			{ id: 'health', label: 'Service health', value: serviceHealth(s.service, s.lastServed) },
			{ id: 'audience', label: 'Audience', value: s.product.users.toLocaleString() },
			{ id: 'served', label: 'Public replies', value: s.lastServed + '/s' },
			{ id: 'stale', label: 'Stale replies', value: s.lastStale ?? 0 },
			{ id: 'backlog', label: 'Click backlog', value: this.pendingClicks },
			{ id: 'lease', label: 'Lease', value: '$' + this.rent + '/hr' },
		], s.time);
	}
	private sampleMonitor(second: Totals, finished: NetworkTally, event: WorldIncident | null) {
		const s = this.state, time = s.time;
		s.lastStale = finished.stale;
		const offline = s.service.phase === 'offline';
		s.lastReadFailures = finished.failed + (offline ? second.web : 0);
		if (offline) this.monitor.observe(time, {
			key: 'service', message: 'Public service offline · ' + second.web + ' reads could not enter this second.',
			target: 'node:' + (s.board.nodes.find(n => n.kind === 'client')?.id ?? 'clients'), critical: true,
		});
		else if (second.served) this.monitor.resolve(time, 'service', 'The public service is serving reads again.');
		if (event) this.monitor.observe(time, {
			key: 'incident', message: faultNames[event.kind] + ' · ' + event.label,
			target: event.wireId ? 'wire:' + event.wireId : 'node:' + event.target,
			detail: Math.max(0, event.end - time) + 's until recovery.', critical: true,
		});
		else this.monitor.resolve(time, 'incident', 'The infrastructure incident ended.');

		if (finished.failed) {
			const readers = finished.failed - finished.failedShop;
			const affected = [readers ? readers + ' feed reads' : '', finished.failedShop ? finished.failedShop + ' marketplace reads' : ''].filter(Boolean).join(' and ');
			this.monitor.observe(time, {
				key: 'reads', message: affected + ' failed.',
				target: 'trace:request', detail: s.network.lastFailedRead?.failure,
			});
		} else if (second.served) this.monitor.resolve(time, 'reads', 'No public reads failed in the latest sample.');
		if (finished.stale) this.monitor.observe(time, {
			key: 'freshness', message: finished.stale + ' of ' + second.served + ' public replies returned stale data.',
			target: 'trace:stale', detail: 'Inspect the reply and its acknowledged version at request start.',
		});
		else if (second.served) this.monitor.resolve(time, 'freshness', 'The latest public replies were fresh.');

		const backlog = this.pendingClicks;
		if (backlog) this.monitor.observe(time, {
			key: 'backlog', message: backlog + ' accepted clicks still await advertiser accounting.',
			target: 'operations', detail: 'Inspect the reporting links and worker queue.',
		});
		else this.monitor.resolve(time, 'backlog', 'The click reporting backlog drained.');
		if (this.phase === 0 && s.growthFromWave !== null && this.wave - 1 >= s.growthFromWave) {
			const { product } = s;
			const affected = cohortKeys.filter(key => product.cohorts[key].atRisk).map(key => cohortNames[key]);
			if (product.change < 0 || affected.length) this.monitor.observe(time, {
				key: 'audience', message: product.change < 0 ? 'Audience shrank by ' + (-product.change) + ' users this wave.' : 'Customer cohorts are at risk.',
				target: 'services', detail: affected.length ? 'At risk · ' + affected.join(', ') : undefined,
			});
			else this.monitor.resolve(time, 'audience', 'The latest wave ended without audience loss or an at-risk cohort.');
		}
		s.monitor = this.monitor.save();
	}
	static restore(json: string | null) {
		const saved = readSave(json);
		try {
			return saved ? new Sandbox(saved.seed, saved) : null;
		} catch {
			return null;
		}
	}
	/** Requests, uploads and clicks as they cross the floor. Machines are granted work by the second, so they have no stays. */
	get traffic() { return this.engine.traffic; }
	/** The simulated clock in milliseconds. It stands still while the service is being prepared. */
	get now() { return this.engine.now; }
	/** The whole floor as plain data, with the clock and everything still in flight. It can be taken at any moment. */
	save(): Save {
		const s = this.state, clicks = this.clicks;
		if (!this.engine.opened || !clicks) return { ...s, clock: this.engine.checkpoint() };
		this.network.flush();
		s.outstandingClicks.length = 0;
		for (const id of this.accounting.outstanding) s.outstandingClicks.push(id);
		return { ...s, clock: this.engine.checkpoint(),
			clicking: { ...clicks.progress(), arrived: this.accounting.arrived, acknowledged: this.accounting.acknowledged } };
	}
	/**
	 * Runs the floor up to `target` simulated ms. While the service is being prepared the floor's clock stands
	 * still and the time counts as preparation.
	 */
	advanceTo(target: number) {
		const service = this.state.service;
		if (service.phase !== 'preparing') {
			this.engine.advanceTo(target);
			return;
		}
		this.preparedMs += Math.max(0, target - this.engine.now);
		for (; this.preparedMs >= 1000; this.preparedMs -= 1000) service.preparation++;
	}
	/**
	 * The floor or a setting changed while a second is under way: the routes, worker slots and click workers are read
	 * again at once, so an edit shows on the running floor without waiting for the next second.
	 */
	rewire() {
		if (this.engine.opened && this.clicks) this.wire(this.clicks.progress());
	}
	/** Puts the network and the click pipeline on the routes in force. `resume` continues the second under way. */
	private wire(resume?: ClickProgress) {
		const s = this.state, event = this.event, net = this.network,
			routes = new Connections(s.board, event),
			allocation = allocateWorkers(s, routes, event),
			online = s.service.phase === 'online';
		const setup = { board: s.board, time: s.time, incident: event, webSlots: allocation.webByApp, routes, online,
			responseTiming: s.waveMeter.timing, faultWindow: s.drillWindow ?? undefined };
		if (resume) {
			net.resume(setup);
			this.listen(beginClicks(s, this.accounting, routes, event, allocation.count, online && allocation.clickIngress, net.links, resume));
		} else net.open(setup);
		return { event, routes, allocation, online };
	}
	/**
	 * The second's renders as packets. A render worker is a slot of an app: the render comes to it from the store
	 * that app writes to, against the cable's direction, and the result goes back along it.
	 */
	private renderPackets(routes: Connections) {
		const hops = new Map<string, readonly [RenderHop[], RenderHop[]]>();
		const app = (worker: string) => worker.slice(0, worker.lastIndexOf('/'));
		return new RenderPackets<string>(this.traffic, {
			id: job => renderPacketId(job.upload, job.type),
			machine: app,
			route: (worker, result) => {
				const from = app(worker);
				let known = hops.get(from);
				if (!known) {
					const machine = this.state.board.nodes.find(node => node.id === from);
					const to = machine && writerFor(machine, routes.from(from))?.id;
					hops.set(from, known = to ? [[{ from, to, latency: messageHopMs, back: true }], [{ from, to, latency: messageHopMs }]] : [[], []]);
				}
				return known[result ? 1 : 0];
			},
		});
	}
	/** Campaign visits go to `clicks`, and so does the click every eighth public reply earns. */
	private listen(clicks: ClickSecond) {
		const s = this.state, net = this.network;
		this.clicks = clicks;
		net.onRead = at => { if ((s.total.served + net.tally.reads + 1) % 8 === 0) clicks.receive(at); };
	}

	get wave() { return this.economy.wave; }
	get phase() { return this.economy.phase; }
	get feature() { return this.economy.feature; }
	get current() { return this.economy.current; }
	get next() { return this.economy.next; }
	get event() {
		const s = this.state,
			e = s.incident;
		return e && (e.manual || s.incidents) && s.time >= e.start && s.time < e.end ? e : null;
	}
	promote(id: string) {
		const n = this.state.board.nodes.find(n => n.id === id);
		const storage = this.state.network.storage;
		if (!n || !storage) return false;
		const records = new Records(storage);
		const fault = this.event;
		if (fault?.kind === 'device-down' && fault.target === n.id) return false;
		const source = n.sourceId;
		const board = this.state.board;
		const replication = board.links.find(([from, to]) => from === source && to === id);
		const recovery = source && fault && ((fault.kind === 'device-down' && source === fault.target)
			|| (!!fault.wireId && fault.wireId === replication?.[2]));
		if (recovery) {
			const graph = new Connections(board, fault);
			const fiber = board.nodes.find(node => node.kind === 'client');
			const reachable = fiber && graph.reachableApps(fiber.id).some(app =>
				graph.from(app.id).includes(n) && !graph.repliesBlocked(app.id, id));
			if (!reachable || !records.failover(board, n, source)) return false;
			const lost = records.state.lastFailover!.lost;
			this.note(n.label + ' · Former writer fenced · ' + (lost.length
				? lost.map(row => 'key ' + row.key + ' recovered v' + row.recovered + ' of acknowledged v' + row.acknowledged).join(', ')
				: 'all acknowledged edits present'));
			this.rewire();
			return true;
		}
		const promoted = records.promote(n);
		if (promoted) this.rewire();
		return promoted;
	}
	inspectRouting(id: string) {
		const n = this.state.board.nodes.find(n => n.id === id);
		if (!n) return null;
		const storage = this.state.network.storage;
		return new Connections(this.state.board, this.event).inspect(n, n.kind === 'replica' && storage ? new Records(storage).read(n, 0)?.version : undefined);
	}
	condition(id: string) {
		const e = this.event;
		if (
			this.failedWire &&
			e?.link?.includes(id) &&
			this.state.board.nodes.find((n) => n.id === id)?.kind === 'router'
		)
			return 'Port down';
		if (
			e?.kind === 'sink-outage' &&
			this.state.board.nodes.some((n) => n.id === id && n.kind === 'report' && n.role !== 'mirror')
		)
			return 'Offline';
		if (e?.kind === 'storage-restart' && e.target === id)
			return storageRecovery(this.state.time - e.start).index
				? 'Reads restored · uploads paused'
				: 'Index offline';
		if (e?.kind === 'shard-scaleout' && e.target === id) {
			const n = this.state.board.nodes.find((n) => n.id === id);
			const r = shardRouting(this.state.time - e.start, n?.splitRouting ? 2 : 1);
			return r.offline
				? 'Shard map unavailable'
				: r.warming
					? 'Shard map warming'
					: 'Cells routing';
		}
		if (e?.kind === 'backbone-isolation') {
			const n = this.state.board.nodes.find((n) => n.id === id);
			if (n?.kind === 'router' && !n.independentTransit) return 'Main transit down';
			if (n?.kind === 'client' && !n.externalAuthority) return 'DNS route withdrawn';
		}
		if (e?.target !== id) return this.blocked[id] ? 'Saturated' : '';
		return e.kind === 'app-outage' || e.kind === 'device-down' ? 'Offline' : 'Throttled';
	}
	/** Requests waiting for `n`'s processor now. */
	queue(n: Machine) {
		return this.network.queued(n, this.engine.now);
	}
	get allocation() {
		return allocateWorkers(this.state, new Connections(this.state.board, this.event), this.event);
	}

	install(kind: Kind, x: number, y: number) {
		return place(this.state.board, kind, x, y);
	}
	connect(from: string, to: string, replace?: Connection, rims?: CableRims) {
		const b = this.state.board,
			a = b.nodes.find((n) => n.id === from),
			c = b.nodes.find((n) => n.id === to);
		const connected = !!a && !!c && link(b, a, c, replace, rims);
		if (connected) {
			if (replace?.[2] && !b.links.some(wire => wire[2] === replace[2])) delete this.state.network.wires[replace[2]];
			syncChannels(this.state);
			this.rewire();
		}
		return connected;
	}
	disconnect(from: string, to: string) {
		const b = this.state.board;
		const removed = b.links.find(([a, c]) => a === from && c === to)?.[2];
		if (removed) delete this.state.network.wires[removed];
		b.links = b.links.filter(([a, c]) => a !== from || c !== to);
		syncChannels(this.state);
		this.rewire();
	}
	remove(id: string) {
		const installed = this.state.board.links;
		if (!uninstall(this.state.board, id)) return;
		for (const [a, b, wire] of installed)
			if (wire && (a === id || b === id)) delete this.state.network.wires[wire];
		delete this.state.network.caches[id];
		delete this.state.network.machines[id];
		delete this.state.network.pools[id];
		delete this.state.network.poolLimits[id];
		if (this.state.network.forwardedByNode) delete this.state.network.forwardedByNode[id];
		syncChannels(this.state);
		this.rewire();
	}
	setMirror(enabled: boolean) {
		setReportingMirror(this.state.board, enabled);
		this.state.pipeline.mirror = enabled;
		syncChannels(this.state);
		this.rewire();
	}
	get pendingClicks() {
		return pendingClicks(this.state);
	}
	get reportingLinks() {
		return reportingWires(this.state).map((w) => ({
			...this.state.channels[w.id],
			id: w.id,
			label: w.store.label,
			down:
				this.event?.wireId === w.id ||
				(this.event?.kind === 'sink-outage' && w.store.role !== 'mirror'),
		}));
	}
	get linkInspectors() {
		const reporting = this.reportingLinks.map((w) => ({
			...w,
			reporting: true,
			queued: w.queue.length,
		}));
		const names = new Map(this.state.board.nodes.map((n) => [n.id, n.label]));
		const rest = this.state.board.links.flatMap(([a, b, id]) => {
			if (!id || reporting.some((w) => w.id === id)) return [];
			const w = this.state.network.wires[id] ?? newRequestLink();
			return [
				{
					...w,
					id,
					label: names.get(a) + ' → ' + names.get(b),
					queued: w.peakQueue,
					down: this.event?.wireId === id,
					reporting: false,
				},
			];
		});
		return [...reporting, ...rest];
	}
	tuneLink(id: string, field: 'bandwidth' | 'buffer', value: number) {
		if (!this.state.board.links.some((w) => w[2] === id)) return;
		const channel = this.state.channels[id] ?? (this.state.network.wires[id] ??= newRequestLink());
		if (
			!channel ||
			!Number.isInteger(value) ||
			value < (field === 'buffer' ? 0 : 1) ||
			value > (field === 'bandwidth' ? 1024 : 256)
		)
			return;
		channel[field] = value;
	}
	tunePool(id: string, limit: number) {
		const db = this.state.board.nodes.find(
			(n) => n.id === id && (n.kind === 'primary' || n.kind === 'replica'),
		);
		if (!db || !Number.isInteger(limit) || limit < 0 || limit > 64) return;
		this.state.network.poolLimits[id] = limit;
	}
	get databasePools() {
		return this.state.board.nodes
			.filter((n) => n.kind === 'primary' || n.kind === 'replica')
			.map((n) => {
				const { pools, poolLimits } = this.state.network, now = this.state.time * 1000;
				const pool = pools[n.id] && ConnectionPool.over(pools[n.id]), limit = poolLimits[n.id] ?? 0;
				return {
					id: n.id,
					label: n.label,
					/** The limit the player set, or 0 for the default at this size. */
					limit,
					capacity: limit || defaultLimit(n.level),
					occupied: pool?.inUse(now) ?? 0,
					waiting: pool?.queued(now) ?? 0,
					peakActive: pool?.peakBusy ?? 0,
					peakWaiting: pool?.peakQueued ?? 0,
					waited: pool?.waited ?? 0,
					timeouts: pool?.timeouts ?? 0,
					longestWait: pool?.longestWait ?? 0,
				};
			});
	}
	pinNext() {
		this.state.journeys.pinNext = true;
	}
	pinClick(id: number) {
		if (this.state.journeys.samples.some((t) => t.id === id)) {
			this.state.journeys.pinned = id;
			this.state.journeys.pinNext = false;
		}
	}
	get reportingPath() {
		const s = this.state;
		return (
			reportingDestination(s.board, new Connections(s.board, this.event), this.event)?.label ??
			'No route'
		);
	}
	get failedWire() {
		const e = this.event;
		return e?.wireId ? this.state.board.links.find((w) => w[2] === e.wireId) : undefined;
	}
	get rent() {
		const p = this.state.pipeline;
		return (
			hourly(this.state.board) +
			this.state.board.nodes.reduce(
				(sum, n) =>
					sum +
					(n.kind === 'router' && n.independentTransit ? 7 : 0) +
					(n.kind === 'client' && n.externalAuthority ? 5 : 0) +
					(n.kind === 'counter' && n.splitRouting ? 6 : 0),
				0,
			) +
			8 +
			(p.mode === 'buffered' ? 4 + p.buffer / 40 : 0) +
			(p.mirror ? 14 : 0)
		);
	}
	private note(text: string, time = this.state.time) {
		this.state.log.unshift({ time, text });
		this.state.log.length = Math.min(20, this.state.log.length);
	}
	launch(service: Service) {
		if (this.state.product.live[service]) return;
		this.state.product.live[service] = true;
		this.note(services[service] + ' launched to all users.');
	}
	private planNext() {
		const s = this.state;
		scheduleFault(s.faultClock, s.time, s.product.users, s.board);
	}
	setIncidents(enabled: boolean) {
		const s = this.state;
		if (enabled === s.incidents) return;
		s.incidents = enabled;
		if (!enabled) s.qualification.waveEligible = false;
		if (s.incident && !s.incident.manual) {
			this.note(s.incident.label + ' restored.');
			s.incident = null;
			this.rewire();
		}
		this.planNext();
	}
	setDemand(demand: number) {
		this.state.demand = demand;
		if (demand !== 1) this.state.qualification.waveEligible = false;
	}
	tripTarget(id:string) {
		const s=this.state;
		if (s.service.phase === 'preparing' || this.event) return false;
		const node=s.board.nodes.find(n=>n.id===id);
		const wire=s.board.links.find(l=>l[2]===id);
		if (!node && !wire) return false;
		const fault=targetFault(id,node?.label ?? wire![0]+' → '+wire![1],s.time);
		s.incident={...fault,seed:s.seed,kind:node?.kind==='app'?'app-outage':node?'device-down':'cable-down',manual:true,
			...(wire ? {wireId:id,link:[wire[0],wire[1]]} : {})};
		// The fault is in force at once. A drill tripped inside a second is scored from the next whole second: the
		// visitors of the one under way were partly answered before it.
		s.drillWindow = beginWindow(this.engine.opened ? { ...fault, start: fault.start + 1 } : fault);
		s.qualification.waveEligible=false;
		this.note('Drill · '+fault.label+' offline.');
		this.rewire();
		return true;
	}
	startFault(drill: boolean | WorldDrill = false) {
		const s = this.state;
		if (s.service.phase === 'preparing' || !s.incidents || this.event) return false;
		const assigned = new Set<string>();
		allocateWorkers(s, new Connections(s.board), null, assigned);
		s.incident = drawFault(
			s.faultClock,
			s.board,
			s.time,
			drill === true ? 'public' : drill,
			s.product.users >= 1000,
			assigned,
			s.hardwareFaults || s.qualification.achieved,
		);
		if (!s.incident) return false;
		this.note((drill ? 'Drill · ' : '') + faultNames[s.incident.kind] + ' · ' + s.incident.label);
		this.rewire();
		return true;
	}
	private updateFaults() {
		const s = this.state;
		if (s.incident && s.time >= s.incident.end) {
			this.note(s.incident.label + ' recovered.');
			s.incident = null;
			this.planNext();
		}
		if (s.incidents && !s.incident && s.time >= s.faultClock.nextAt && !this.startFault()) this.planNext();
	}
	private random() {
		const s = this.state;
		s.rng = nextRandomState(s.rng);
		return s.rng / 4294967296;
	}
	tick() {
		if (this.state.service.phase === 'preparing') {
			this.state.service.preparation++;
			return;
		}
		this.engine.advanceTo((this.state.time + 1) * 1000);
	}

	bench(seed: number) {
		const fresh = freshState(seed);
		fresh.board = structuredClone(this.state.board);
		fresh.policy = this.state.policy;
		fresh.pipeline = { ...this.state.pipeline };
		fresh.videoSlots = this.state.videoSlots;
		fresh.product.live = { ...this.state.product.live };
		fresh.incidents = this.state.incidents;
		fresh.hardwareFaults = this.state.hardwareFaults;
		fresh.demand = this.state.demand;
		return new Sandbox(seed, fresh);
	}
	testTraffic(role: string, count: 1 | 5) {
		const test = this.bench(this.state.seed);
		test.test = { role, count };
		test.engine.advanceTo(1000);
		test.test = { role, count: 0 };
		test.engine.advanceTo(9000);
		const result = test.state.total;
		const met = role === 'Author' ? result.fresh : role === 'Link visitor' ? result.accepted :
			role === 'Creator' ? result.timelyPreviews : role === 'Shopper' ? result.shopServed : result.served;
		return [role + ' · ' + met + '/' + count + (role === 'Author' ? ' fresh rereads' : role === 'Creator' ? ' timely previews' : ' served')];
	}
	/** A second begins: its visitors are scheduled, its uploads cross the cables and the render workers do their work. */
	private open(): SecondPlan {
		const s = this.state,
			test = this.test,
			phase = this.phase,
			feature = this.feature,
			net = this.network,
			{ event, routes, allocation, online } = this.wire();
		const live = s.product.live;
		s.qualification.waveEligible &&= !event?.manual && s.demand === 1 && s.incidents && live.feed && live.shop && live.video && live.links;
		const lease = this.rent;
		s.waveMeter.peakLease = Math.max(s.waveMeter.peakLease, lease);
		s.waveMeter.rentSeconds += lease;
		const amount =
			s.demand * (1 + Math.min(7, Math.max(0, Math.log2(s.product.users / 250)) * 0.36));
		const peak = phase >= 10 && phase < 43;
		const blog = test ? (test.role === 'Reader' ? test.count : 0) : Math.round(
			((feature === 0 || feature === 3 || feature === 4) && peak ? 94 : 14) * amount,
		);
		const catalog = test ? (test.role === 'Shopper' ? test.count : 0) : Math.round(
			(feature === 1 && peak ? 100 : 10) * amount * (s.product.live.shop ? 1 : 0.3),
		);
		const campaignClicks = test ? (test.role === 'Link visitor' ? test.count : 0) : Math.round(
			(feature === 5 && peak ? 19 : 4) * amount * (s.product.live.links ? 1 : 0.5),
		);
		const second = totals();
		let uploadReplies = 0;
		const renders = this.renderPackets(routes);
		if (test ? test.role === 'Author' && test.count : phase === 24 || phase === 54) {
			second.authors = test?.count ?? 1;
			if (s.service.phase === 'online') for (let i = 0; i < second.authors; i++) net.admit(0,s.time + i,'edit',0);
		}
		second.web = blog + catalog;
		second.shopReads = catalog;
		for (let i = 0; i < second.web; i++) {
			const isCatalog =
				Math.floor(((i + 1) * catalog) / second.web) > Math.floor((i * catalog) / second.web);
			const key = isCatalog
				? 400 + Math.floor(this.random() * 1600)
				: this.random() < 0.86
					? 0
					: 1 + Math.floor(this.random() * 250);
			if (s.service.phase === 'online') net.admit(key,s.total.web+i,'read',(i*1000)/second.web,isCatalog);
		}
		if (test ? test.role === 'Creator' && test.count : phase === 10 || phase === 40) {
			const uploads = test ? test.count :
				feature === 2 && phase === 10
					? 8
					: Math.max(1, Math.round(amount * (s.product.live.video ? 3 : 1)));
			if (feature === 2 && phase === 10) s.featuredStart = s.nextUpload;
			const handoff = s.board.nodes.find(n => n.kind === 'client');
			const paths = handoff && s.service.phase === 'online' && allocation.uploadIngress
				? routes.servicePaths(handoff, 'primary').filter(path =>
					!(event?.kind === 'app-outage' && event.target === path.at(-2)!.id) && placementReady(path.at(-1)!, event, s.time)) : [];
			let admitted = 0, lostAcks = 0;
			const deadline = (s.time + 1) * 1000;
			for (let i = 0; paths.length && i < uploads && s.jobs.length <= 254; i++) {
				const path = paths[i % paths.length];
				const record = { traffic: this.traffic, packet: { id: uploadPackets + s.nextUpload + i, kind: 'author' as const } };
				const arrival = net.links.traverse(path, s.time * 1000, deadline, false, record);
				if (arrival === null) continue;
				enqueueUploads(s.jobs, s.nextUpload + i, 1, arrival / 1000);
				// The upload's two renders wait at the store it reached until a worker takes each.
				for (let job = s.jobs.length - 2; job < s.jobs.length; job++) renders.waiting(s.jobs[job], path.at(-1)!.id, arrival);
				admitted++;
				if (net.links.traverse(path, arrival, deadline, true, record) === null) lostAcks++;
			}
			if (lostAcks) this.note(lostAcks + (lostAcks === 1 ? ' upload acknowledgement lost.' : ' upload acknowledgements lost.') + ' Accepted render jobs continue.');
			s.nextUpload += uploads;
			second.uploads = uploads;
			second.refused = uploads - admitted;
			uploadReplies = admitted - lostAcks;
		}
		for (const job of s.jobs) {
			if (job.worker === null || allocation.renderWorkers.includes(job.worker)) continue;
			job.worker = null;
			job.left = job.duration;
		}
		advanceRenderPool(s.jobs, allocation.renderWorkers, s.policy, s.time, s.time + 1, renders);
		s.jobs = s.jobs.filter((job) => {
			if (job.done === null) return true;
			if (job.type === 'Preview') {
				second.previews++;
				if (job.upload >= s.waveFirstUpload) second.timelyPreviews++;
			} else second.hd++;
			if (
				s.featuredStart &&
				job.upload >= s.featuredStart &&
				job.upload < s.featuredStart + 8 &&
				!s.openingChecked
			) {
				if (job.type === 'Preview') s.openingPreviews++;
				else s.openingHd++;
			}
			return false;
		});
		if (feature === 2 && phase === 15) {
			s.openingChecked = true;
			this.note(
				'Festival opening · ' + s.openingPreviews + '/8 playable, ' + s.openingHd + ' HD.',
				s.time + 1,
			);
		}
		// Campaign visits, earned clicks and web traffic share the installed cables. A visit that arrives at the
		// same moment as a web event follows it; every eighth public reply earns a click of its own.
		this.listen(beginClicks(s, this.accounting, routes, event, allocation.count, online && allocation.clickIngress, net.links));
		for (let i = 0; i < campaignClicks; i++)
			this.engine.schedule(s.time * 1000 + i * 1000 / campaignClicks, { kind: 'click' }, 'sample');
		return { second, uploadReplies, feature };
	}
	/** The second ends: the click workers deliver, and the economy reads what the second served. */
	private close({ second, uploadReplies, feature }: SecondPlan) {
		const s = this.state, net = this.network, event = this.event;
		if (s.drillWindow && s.time >= s.drillWindow.start && s.time < s.drillWindow.end)
			s.drillWindow.arrivals += second.web;
		const finished = net.close();
		const delivery = this.clicks!.finish();
		this.clicks = undefined;
		second.fresh = finished.fresh; second.served = finished.reads; second.shopServed = finished.shop;
		second.timelyClicks = delivery.timely;
		second.clicks = delivery.arrivals;
		second.accepted = delivery.accepted;
		second.counted = delivery.counted;
		this.blocked = net.blocked;
		s.outstandingClicks.length = 0;
		for (const id of this.accounting.outstanding) s.outstandingClicks.push(id);
		net.links.finish((s.time + 1) * 1000);
		this.flow = net.links.flow;
		this.replyFlow = net.links.replyFlow;
		// The economy reads the second's tallies. When the clock moves onto a new wave it settles the one that ended.
		this.economy.tally(second, finished, uploadReplies, this.pendingClicks);
		s.time++;
		if (this.phase === 0) this.economy.settle(feature);
		this.sampleMonitor(second, finished, event);
		this.updateFaults();
	}
}
