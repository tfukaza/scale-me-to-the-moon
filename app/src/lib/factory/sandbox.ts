import { shardRouting } from './components/shard-routing';
import { storageRecovery } from './components/storage-recovery';
import { drawFault, scheduleFault, faultNames, type WorldDrill } from './world-events';
import { grow, services, type Service } from './app-growth';
import { newRequestLink } from './request-links';
import { pendingClicks, runClicks, syncChannels, reportingWires } from './sandbox-clicks';
import { newPool, defaultLimit } from './database-pool';
import { NetworkSecond } from './sandbox-network';
import { Connections } from './connections';
import { ClickLedger, setReportingMirror, reportingDestination } from './reporting';
import { hourly, place, link, uninstall, type Kind, type Machine } from './topology';
import { advanceRenders, enqueueUploads } from './video';
import { freshState, readSave, totals, waveSeconds, type Save, type Totals } from './sandbox-state';
import { allocateWorkers } from './worker-pool';
const waves = [
	{ name: 'The viral blog', detail: 'A front-page feature concentrates reads on the same post.' },
	{ name: 'Catalog launch', detail: 'A product launch spreads reads across the catalog.' },
	{ name: 'Premiere night', detail: 'Eight festival uploads arrive together at 00:10.' },
	{ name: 'Orbital relay', detail: 'Broadcast viewers arrive together to follow the live feed.' },
	{
		name: 'Archive night',
		detail: 'Readers rediscover a popular dispatch in the archive.',
	},
	{
		name: 'Clickstream relay',
		detail: 'A link campaign sends a burst of events to the reporting store.',
	},
];
export { waveSeconds } from './sandbox-state';
export function featureAt(wave: number, seed: number) {
	const cycle = Math.floor(wave / waves.length);
	// Rotate and reverse later tours. Every six-wave tour still visits every customer.
	const offset = cycle ? (Math.imul(cycle, 2654435761) ^ seed) >>> 0 : 0;
	return ((offset % 6) + (cycle % 2 ? 5 : 1) * (wave % 6)) % 6;
}
export class Sandbox {
	readonly trial = false;
	flow = new Set<string>();
	private blocked: Record<string, number> = {};
	readonly state: Save;
	private accounting = new ClickLedger();
	constructor(seed: number, saved?: Save) {
		this.state = saved ?? freshState(seed);

		syncChannels(this.state);
		this.accounting.queue = this.state.clickQueue;
		this.accounting.arrived = this.state.total.clicks;
		if (!saved) this.beginWave();
	}
	static restore(json: string | null) {
		const saved = readSave(json);
		return saved ? new Sandbox(saved.seed, saved) : null;
	}

	get wave() {
		return Math.floor(this.state.time / waveSeconds);
	}
	get phase() {
		return this.state.time % waveSeconds;
	}
	get feature() {
		return featureAt(this.wave, this.state.seed);
	}
	get current() {
		return waves[this.feature];
	}
	get next() {
		return waves[featureAt(this.wave + 1, this.state.seed)];
	}
	get event() {
		const s = this.state,
			e = s.incident;
		return s.incidents && e && s.time >= e.start && s.time < e.end ? e : null;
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
		return e.kind === 'app-outage' ? 'Offline' : 'Throttled';
	}
	queue(n: Machine) {
		return this.blocked[n.id] ?? 0;
	}
	get allocation() {
		return allocateWorkers(this.state, new Connections(this.state.board, this.event), this.event);
	}

	install(kind: Kind, x: number, y: number) {
		return place(this.state.board, kind, x, y);
	}
	connect(from: string, to: string) {
		const b = this.state.board,
			a = b.nodes.find((n) => n.id === from),
			c = b.nodes.find((n) => n.id === to);
		const connected = !!a && !!c && link(b, a, c);
		if (connected) syncChannels(this.state);
		return connected;
	}
	disconnect(from: string, to: string) {
		const b = this.state.board;
		const removed = b.links.find(([a, c]) => a === from && c === to)?.[2];
		if (removed) delete this.state.network.wires[removed];
		b.links = b.links.filter(([a, c]) => a !== from || c !== to);
		syncChannels(this.state);
	}
	remove(id: string) {
		for (const [a, b, wire] of this.state.board.links)
			if (wire && (a === id || b === id)) delete this.state.network.wires[wire];
		uninstall(this.state.board, id);
		delete this.state.network.caches[id];
		delete this.state.network.pools[id];
		syncChannels(this.state);
	}
	setMirror(enabled: boolean) {
		setReportingMirror(this.state.board, enabled);
		this.state.pipeline.mirror = enabled;
		syncChannels(this.state);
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
		(this.state.network.pools[id] ??= newPool()).limit = limit;
	}
	get databasePools() {
		return this.state.board.nodes
			.filter((n) => n.kind === 'primary' || n.kind === 'replica')
			.map((n) => {
				const pool = this.state.network.pools[n.id] ?? newPool();
				return {
					...pool,
					id: n.id,
					label: n.label,
					capacity: pool.limit || defaultLimit(n.level),
					occupied: pool.leases.filter(
						(l) => l.start <= this.state.time * 1000 && l.end > this.state.time * 1000,
					).length,
					waiting: pool.leases.filter((l) => l.start > this.state.time * 1000).length,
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
	private beginWave() {
		const s = this.state;
		s.since = totals();
		s.waveFirstUpload = s.nextUpload;
		s.featuredStart = 0;
		s.openingPreviews = 0;
		s.openingHd = 0;
		s.openingChecked = false;
		this.note('Wave ' + (this.wave + 1) + ' · ' + this.current.name);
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
		if (s.incident) this.note(s.incident.label + ' restored.');
		s.incident = null;
		this.planNext();
	}
	startFault(drill: boolean | WorldDrill = false) {
		const s = this.state;
		if (!s.incidents || this.event) return false;
		s.incident = drawFault(
			s.faultClock,
			s.board,
			s.time,
			drill === true ? 'public' : drill,
			s.product.users >= 1000,
		);
		if (!s.incident) return false;
		this.note((drill ? 'Drill · ' : '') + faultNames[s.incident.kind] + ' · ' + s.incident.label);
		return true;
	}
	private updateFaults() {
		const s = this.state;
		if (!s.incidents) return;
		if (s.incident && s.time >= s.incident.end) {
			this.note(s.incident.label + ' recovered.');
			s.incident = null;
			this.planNext();
		}
		if (!s.incident && s.time >= s.faultClock.nextAt) this.startFault();
	}
	private random() {
		const s = this.state;
		s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
		return s.rng / 4294967296;
	}
	tick() {
		const s = this.state,
			phase = this.phase,
			feature = this.feature,
			event = this.event,
			routes = new Connections(s.board, event),
			allocation = allocateWorkers(s, routes, event);
		const amount =
			s.demand * (1 + Math.min(7, Math.max(0, Math.log2(s.product.users / 250)) * 0.36));
		const peak = phase >= 10 && phase < 43;
		const blog = Math.round(
			((feature === 0 || feature === 3 || feature === 4) && peak ? 94 : 14) * amount,
		);
		const catalog = Math.round(
			(feature === 1 && peak ? 100 : 10) * amount * (s.product.live.shop ? 1 : 0.3),
		);
		const campaignClicks = Math.round(
			(feature === 5 && peak ? 19 : 4) * amount * (s.product.live.links ? 1 : 0.5),
		);
		const second = totals();
		const net = new NetworkSecond(s.board, s.network, s.time, event, allocation.web * 88, routes);
		if (phase === 24 || phase === 54) {
			second.authors = 1;
			if (net.request(0, s.time, 'edit') && net.request(0, s.time + 1, 'author')) second.fresh = 1;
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
			if (net.request(key, s.total.web + i, 'read', (i * 1000) / second.web)) {
				second.served++;
				if (isCatalog) second.shopServed++;
			}
		}
		this.flow = net.flow;
		this.blocked = net.blocked;
		s.lastWeb = second.web;
		s.lastServed = second.served;
		if (phase === 10 || phase === 40) {
			const uploads =
				feature === 2 && phase === 10
					? 8
					: Math.max(1, Math.round(amount * (s.product.live.video ? 3 : 1)));
			if (feature === 2 && phase === 10) s.featuredStart = s.nextUpload;
			const admitted = allocation.uploadIngress
				? Math.min(uploads, Math.floor((256 - s.jobs.length) / 2))
				: 0;
			enqueueUploads(s.jobs, s.nextUpload, admitted);
			s.nextUpload += uploads;
			second.uploads = uploads;
			second.refused = uploads - admitted;
		}
		for (let i = 1; i <= 4; i++) advanceRenders(s.jobs, allocation.video, s.policy, s.time + i / 4);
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
		// Each eight successful page views produce an ad click, alongside the independent campaign.
		const clicks =
			campaignClicks +
			Math.floor((s.total.served + second.served) / 8) -
			Math.floor(s.total.served / 8);
		const delivery = runClicks(
			s,
			this.accounting,
			routes,
			event,
			clicks,
			allocation.count,
			allocation.clickIngress,
			net.links,
		);
		for (const wire of delivery.flowing) this.flow.add(wire);
		second.timelyClicks = delivery.timely;
		second.clicks = clicks;
		second.accepted = delivery.accepted;
		second.counted = delivery.counted;
		for (const k of Object.keys(second) as (keyof Totals)[]) {
			s.total[k] += second[k];
			s.since[k] += second[k];
		}
		s.trend.push(second.served);
		if (s.trend.length > 60) s.trend.shift();
		if (phase === 59) {
			s.recent.unshift({
				wave: this.wave + 1,
				name: this.current.name,
				served: s.since.served,
				reads: s.since.web,
				previews: s.since.previews,
				hd: s.since.hd,
				accepted: s.since.accepted,
				counted: s.since.counted,
				backlog: this.pendingClicks,
				lateDelivered: 0,
				lastLateWave: 0,
			});
			const openWaves = new Set(Object.values(s.journeys.origins));
			s.recent = s.recent.filter(
				(r, i) =>
					i < 8 || openWaves.has(r.wave) || (r.lastLateWave >= this.wave && r.lastLateWave > 0),
			);
		}
		s.time++;
		if (this.phase === 0) {
			const achieved = s.product.achieved;
			grow(s.product, s.since);
			if (!achieved && s.product.achieved)
				this.note('Everything app milestone · 10,000 users and all four services live.');
			this.beginWave();
		}
		this.updateFaults();
	}
}
