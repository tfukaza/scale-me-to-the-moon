import { ConnectionPool, connectionEfficiency } from '../../factory/connection-pool';
import type { Processor } from '../../factory/machine-service';
import { Engine } from '../engine/engine';
import { serveProcessor } from '../stations/processor';
import { messageHopMs as hop } from '../traffic';
import { CacheService, fill, live, lookup } from './cache';
import { RowStore } from './rows';
import { valueMs } from './storage-access';
import { ModuleLine, type ModuleStage } from './module-line';
import type { Mark } from '../packet-mark';
import type { Supply } from './packing-slip';

export interface Demand {
	/** A compact payload. The stamp is on the address label, even for an empty tray. */
	parcel?: { load?: number; stamp: number };
	at: number;
	key: number;
	put?: number;
	/** Edition printed on a saved ticket. Ordinary reads open the initial address. */
	ticket?: number;
	/** Only used to check the reply. It never selects a row or a cache key. */
	expect?: number;
	editor?: boolean;
}
export interface PathLoad {
	requests: readonly Demand[];
	/** Initial stock belongs to the warehouse. An empty read carries only its address. */
	initial?: readonly { key: number; contents: number; stamp?: number }[];
	appMs?: number;
	diskMs?: number;
	/** Outbound replication backlog before the log record can enter the fiber. */
	lag?: number;
	partition?: readonly [number, number];
	loss?: number;
	down?: number;
	double?: number;
	/** Optional individually provisioned hosts, in dispatch order. */
	hostPads?: readonly number[];
	secondary?: number;
	edge?: number;
}
export interface Route {
	/** Installed serial CPUs on each host, in execution order. Otherwise
	 * the configured slots serve independent copies of the same app. */
	localStages?: readonly ModuleStage[];
	echoLoaded?: boolean;
	echoEmpty?: boolean;
	writeToB?: number;
	readToB?: number;
	inlet: boolean;
	db: boolean;
	replies: boolean;
	embedded: boolean;
	api: number;
	/** Relative processor speed per floor, separate from the number of app slots. */
	cpuSpeed?: number;
	hostSlots?: readonly number[];
	/** Includes the pallet currently being serialized. */
	sendSlots?: number;
	disks: number;
	apps: number;
	buffer: number;
	transfer: number;
	pool: number;
	cache: number;
	purge: boolean;
	ttl: number;
	fifo: boolean;
	versioned: boolean;
	shards: number;
	copy: boolean;
	publicCopy: boolean;
	/** No override means a pallet with a save receipt follows the normal read route. */
	editorCopy?: boolean;
	sync: boolean;
	decline: boolean;
	fence: boolean;
	promote: boolean;
}
export const stockRoute: Route = {
	inlet: true,
	db: true,
	replies: true,
	embedded: false,
	api: 1,
	disks: 1,
	apps: 1,
	buffer: 64,
	transfer: 0,
	pool: 100,
	cache: 0,
	purge: false,
	ttl: 10000,
	fifo: false,
	versioned: false,
	shards: 1,
	copy: false,
	publicCopy: false,
	editorCopy: false,
	sync: false,
	decline: false,
	fence: false,
	promote: false,
};

type Event = { fire: () => void };
type RecordItem = { code: string; version: number; key: number; contents: number };
type Removal = { reason: 'expired' | 'evicted' | 'purged'; at: number };
interface Probe {
	at: number;
	/** Live entries in eviction order immediately before the lookup touches a row. */
	stock: readonly RecordItem[];
	removed?: Removal;
}
const table = () => new RowStore<RecordItem>({ id: 'code', group: 'code', order: [], buckets: 1 });
const cpu = (n: number): Processor => ({ free: 0, lanes: Array(n).fill(0) });
const ms = (n: number) => Math.round(n * 100) / 100;
type Reading = {
	demand: Demand;
	at: number;
	version: number;
	row?: RecordItem;
	via: Supply;
	origin: number;
	mark: Mark;
	echoed: boolean;
};
/** One reservation path for keyed reads and writes. Processor slots and connection
 * grants reserve time. Only the event at the end of service may mutate storage. */
export class PacketLine {
	readonly marks: Mark[] = [];
	readonly initialShelves: readonly (readonly { key: number; version: number }[])[];
	readonly received: Reading[] = [];
	readonly blocked = new Map<Demand, Mark>();
	readonly sends = new Map<Demand, Mark>();
	/** One lookup per demand. Busy is sampled at admission, before any disk wait. */
	readonly queries = new Map<
		Demand,
		{ busy: number; serviceMs: number; appWait: number; poolWait: number; diskWait: number }
	>();
	private readonly appWait = new Map<Demand, number>();
	readonly probes = new Map<Demand, Probe>();
	private readonly removals = new Map<string, Removal>();
	readonly confirmed: Demand[] = [];
	readonly remote = new Map<Demand, number>();
	unsafePromotion?: Mark;
	readonly appliedAtReply = new Map<Demand, RecordItem>();
	readonly declined = new Set<Demand>();
	readonly stats = {
		synced: 0,
		hits: 0,
		fetches: 0,
		poolWait: 0,
		appWait: 0,
		diskWait: 0,
		declined: 0,
		timedOut: 0,
		unsafe: 0,
		refused: 0,
		overflow: 0,
		peak: 0,
		unavailable: 0,
		lost: 0,
		committed: 0,
	};
	private readonly processors: Processor[];
	private readonly lines?: readonly ModuleLine[];
	private readonly disks: Processor[];
	private readonly capacity: readonly number[];
	private readonly stores: ReturnType<typeof table>[];
	private readonly pools: ConnectionPool[];
	private readonly port = new CacheService();
	private readonly copies = new Map<string, RecordItem & { expires: number }>();
	private readonly engine: Engine<Event>;
	private readonly adapter = cpu(1);
	private writer = 0;
	private readonly ready: number[];
	constructor(
		private readonly load: PathLoad,
		private readonly plan: Route,
		seed: number,
	) {
		this.engine = new Engine<Event>({ open() {}, close() {}, handle: (_, e) => e.fire() }, seed);
		this.capacity = plan.hostSlots ?? Array(plan.apps).fill(plan.api);
		this.processors = this.capacity.map(cpu);
		const speed = plan.cpuSpeed ?? 1;
		const stages = speed === 1 ? plan.localStages : plan.localStages?.map(s => ({ serviceMs: s.serviceMs / speed }));
		if (stages) this.lines = this.capacity.map(() => new ModuleLine(stages));
		this.disks = [cpu(plan.disks), cpu(plan.disks)];
		this.stores = Array.from({ length: Math.max(2, this.capacity.length) }, table);
		this.pools = [new ConnectionPool(plan.pool, Infinity), new ConnectionPool(plan.pool, Infinity)];
		this.ready = this.capacity.flatMap((n, i) => (n && i !== load.down ? [i] : []));
		// The original abstract boards use a v1 placeholder per key.
		const initial =
			load.initial ??
			Array.from(new Set(load.requests.map((d) => d.key)), (key) => ({
				key,
				contents: 0,
				stamp: undefined,
			}));
		for (const { key, contents, stamp } of initial) {
			const row = { code: this.code(key, 1), version: 1, key, contents };
			if (plan.embedded) {
				// Local files start from the same snapshot. A later commit only
				// replaces the row in the file on the host serving the request.
				for (let i = 0; i < this.capacity.length; i++) this.stores[i].seed({ ...row });
			} else {
				this.stores[this.owner(key, stamp, true)].seed(row);
				if (plan.copy) this.stores[1].seed(row);
			}
		}
		// Capture exposed rows after routing the seed data, before any
		// request has a chance to replace them. No synthetic write or trip.
		this.initialShelves = this.stores.map((_, disk) => this.exposed(disk));
		for (const d of load.requests) this.at(d.at, () => this.send(d));
		if (load.down !== undefined && this.capacity[load.down])
			this.mark(this.appPad(load.down), 'off', 0, 'App offline for this wave.');
		if (load.partition) {
			const [start, end] = load.partition;
			this.at(start, () => {
				this.mark(load.secondary!, 'off', 0, 'Replication link lost.', undefined, end).cutFrom = 2;
			});
			this.at(end, () => {
				this.mark(load.secondary!, 'work', 0, 'Replication link restored.').completesService = true;
			});
		}
		if (load.loss !== undefined) this.at(load.loss, () => this.failover());
	}
	private horizon = 1;
	private at(at: number, fire: () => void) {
		this.horizon = Math.max(this.horizon, Math.ceil(at) + 1);
		this.engine.schedule(at, { fire });
	}
	private get now() {
		return this.engine.now;
	}
	private mark(
		pad: number,
		op: Mark['op'],
		key: number,
		text: string,
		from?: number,
		until?: number,
		version?: number,
	) {
		const mark: Mark = { at: this.now, pad, op, key, text, from, until, version };
		this.marks.push(mark);
		return mark;
	}
	private owner(key: number, stamp: number | undefined, writing: boolean) {
		const filter = writing ? this.plan.writeToB : this.plan.readToB;
		if (filter !== undefined && stamp !== undefined && this.plan.shards > 1)
			return Number(!!(filter & (1 << stamp)));
		return key % this.plan.shards;
	}
	private code(key: number, edition: number) {
		return '/' + (key + 1) + (this.plan.versioned ? '/v' + edition : '');
	}
	/** One address for the request, the edge lookup and the origin lookup. */
	address(d: Demand) {
		return this.code(d.key, d.put ?? d.ticket ?? 1);
	}
	private appPad(i: number) {
		return this.load.hostPads?.[i] ?? (i === 1 ? this.load.double! : 1);
	}
	private diskPad(i: number) {
		return this.plan.embedded ? this.appPad(i) : i === 1 ? this.load.secondary! : 2;
	}
	/** The two front pockets face the lift. Keep the admission snapshot
	 * in its existing pocket where possible, even for matching silhouettes. */
	private exposed(disk: number, focus?: RecordItem) {
		const rows: { key: number; version: number }[] = [];
		for (const row of this.stores[disk].primary.values()) {
			if (rows[0]?.key === row.key) continue;
			const item = row.key === focus?.key ? focus : row;
			rows.push({ key: item.key, version: item.version });
			if (rows.length === 2) break;
		}
		if (focus && !rows.some((row) => row.key === focus.key))
			rows[1] = { key: focus.key, version: focus.version };
		return rows;
	}
	private nextSendSlot = 0;
	private send(d: Demand) {
		const { plan: p, now: t } = this;
		const input = this.mark(
			0,
			d.put ? 'write' : 'read',
			d.key,
			'Pallet ' +
				(d.key + 1) +
				' · ' +
				(d.put
					? 'Send edition ' + d.put + '.'
					: d.ticket !== undefined
						? 'Open saved link.'
						: 'Ask for a copy.') +
				(this.load.edge !== undefined ? ' ' + this.address(d) : ''),
			undefined,
			t + p.transfer + hop,
			d.put,
		);
		if (!p.inlet || !this.ready.length) {
			this.stats.unavailable++;
			input.until = t;
			const mark = this.mark(0, 'drop', d.key, p.inlet ? 'No healthy app can take this pallet.' : 'No outbound fiber.');
			mark.loss = { kind: 'unsent', at: t, from: 0 };
			const down = this.load.down;
			if (p.inlet && down !== undefined && this.capacity[down]) {
				const count = this.capacity[down];
				mark.loss = { kind: 'offline', at: t, from: 0, to: this.appPad(down) };
				mark.diagnosis = {
					pad: this.appPad(down),
					summary: 'Host ' + String.fromCharCode(65 + down) + ' offline · ' + count +
						(count === 1 ? ' CPU' : ' CPUs') + ' lost · no standby',
				};
			}
			this.blocked.set(d, mark);
			return;
		}
		// A departure at t frees its place for an arrival at t. The adapter
		// serializes one equal-size parcel at a time, independent of fiber delay.
		if (p.transfer && p.sendSlots !== undefined && this.adapter.free - t > (p.sendSlots - 1) * p.transfer) {
			this.stats.overflow++;
			input.until = t;
			const drop = this.mark(0, 'drop', d.key, 'Send buffer full · this pallet never entered the fiber.');
			drop.bufferFull = 'sender';
			drop.version = d.put;
			this.blocked.set(d, drop);
			return;
		}
		const i = this.ready[this.turn++ % this.ready.length];
		const end = serveProcessor(this.adapter, t, 1000 / (p.transfer || 1), Infinity);
		const finish = p.transfer && end !== 'queue' ? end.end : t;
		// All parcels on one adapter take the same time, so accepted
		// requests free their slots in order. A refusal never advances it.
		if (p.transfer && p.sendSlots && end !== 'queue') {
			input.until = finish;
			input.adapter = { slot: this.nextSendSlot, start: end.start, end: finish };
			this.sends.set(d, input);
			this.nextSendSlot = (this.nextSendSlot + 1) % p.sendSlots;
		}
		if (finish > t + p.transfer)
			this.mark(
				0,
				'wait',
				d.key,
				'The adapter is still sending another image.',
				undefined,
				finish - p.transfer,
			);
		this.at(finish + hop, () => this.enter(d, i));
	}
	private turn = 0;
	private enter(d: Demand, i: number) {
		const { plan: p, now: t } = this,
			pad = this.appPad(i);
		const slots = this.capacity[i];
		const line = this.lines?.[i];
		const visit = line?.hasRoom(t, p.buffer) ? line.reserve(t) : undefined;
		const slot = line ? visit : serveProcessor(
			this.processors[i], t, (slots * 1000 * (p.cpuSpeed ?? 1)) / (this.load.appMs ?? 5), Infinity, slots + p.buffer,
		);
		if (!slot || slot === 'queue') {
			this.stats.refused++;
			const drop = this.mark(pad, 'drop', d.key, 'All slots and waiting sockets are full.', 0);
			drop.bufferFull = 'intake';
			drop.waitingFor = d.put ? 'write' : 'read';
			drop.version = d.put;
			this.blocked.set(d, drop);
			return;
		}
		const waited = visit?.waitMs ?? slot.start - t;
		this.stats.appWait = Math.max(this.stats.appWait, waited);
		if (waited) this.appWait.set(d, waited);
		if (slot.start > t) {
			// Keep the reservation for this call, even if later calls reuse its key.
			const label = 'Pallet ' + (d.key + 1) + ' · Wait ' + ms(slot.start - t) + ' ms for an app slot.';
			const wait = this.mark(pad, 'wait', d.key, label, 0, slot.start);
			wait.workerSlot = slot.lane;
			wait.waitingFor = d.put ? 'write' : 'read';
			wait.version = d.put;
		}
		let service: Mark;
		this.at(slot.start, () => {
			service = this.mark(
				pad,
				d.put ? 'write' : 'read',
				d.key,
				'App takes pallet ' + (d.key + 1) + '.',
				slot.start === t ? 0 : undefined,
				slot.end,
				d.put,
			);
			service.workerSlot = slot.lane;
			if (visit) service.localWork = visit.localWork;
		});
		this.at(slot.end, () => {
			if (d.put ? p.echoLoaded : p.echoEmpty) {
				const row = d.put
					? { code: this.code(d.key, d.put), key: d.key, version: d.put, contents: d.parcel?.load ?? 0 }
					: undefined;
				this.returnTo(d, pad, pad, row, 'primary', true);
				return;
			}
			if (!d.put && !d.editor && p.cache)
				this.cacheVisit(d, pad, 'lookup', (slot, from) => this.probe(d, pad, slot, from));
			else this.route(d, pad, pad, service);
		});
	}
	private edgeStock(mark: Mark, address: string) {
		const items: { key: number; version: number; expires: number }[] = [];
		mark.stockKey = mark.key;
		mark.cacheSlot = -1;
		for (const item of this.copies.values()) {
			if (!live(item.expires, this.now)) continue;
			if (item.code === address) mark.cacheSlot = items.length;
			items.push({ key: item.key, version: item.version, expires: item.expires });
		}
		mark.shelf = items;
	}
	/** Travel ends at admission. Reads observe the entry at service start.
	 * Writes change the shelf only on completion. No port is held while
	 * an origin answers a miss, so another miss can race the fill. */
	private cacheVisit(
		d: Demand,
		from: number,
		operation: 'lookup' | 'fill' | 'purge',
		serve: (slot: { start: number; end: number }, source?: number) => void,
	) {
		this.at(this.now + hop, () => {
			const arrival = this.now;
			const slot = this.port.reserve(arrival);
			const queued = slot.start > arrival;
			if (queued) {
				const wait = this.mark(this.load.edge!, 'wait', d.key, 'Waiting for cache port.', from, slot.start);
				wait.waitingFor = operation === 'fill' ? 'write' : 'read';
			}
			this.at(operation === 'lookup' ? slot.start : slot.end, () => serve(slot, queued ? undefined : from));
		});
	}
	private probe(d: Demand, pad: number, slot: { start: number; end: number }, source?: number) {
		const address = this.address(d);
		const stock: RecordItem[] = [];
		for (const row of this.copies.values()) {
			if (live(row.expires, this.now)) stock.push(row);
			else this.removals.set(row.code, { reason: 'expired', at: row.expires });
		}
		this.probes.set(d, { at: this.now, stock, removed: this.removals.get(address) });
		const saved = lookup(this.copies, address, this.now, this.plan.fifo);
		const edge = this.load.edge!;
		if (saved) {
			this.stats.hits++;
			const hit = this.mark(
				edge,
				'read',
				d.key,
				'Hit ' + address + ' · return v' + saved.version,
				source,
				slot.end,
				saved.version,
			);
			hit.cacheWork = slot;
			this.edgeStock(hit, address);
			this.at(slot.end, () => this.returnTo(d, pad, edge, saved, 'cache'));
		} else {
			const miss = this.mark(edge, 'read', d.key, 'Miss ' + address + ' · fetch from owner', source, slot.end);
			miss.cacheWork = slot;
			this.edgeStock(miss, address);
			this.at(slot.end, () => this.route(d, pad, edge));
		}
	}
	private route(d: Demand, pad: number, source: number, service?: Mark) {
		const p = this.plan;
		if (p.embedded) {
			const local = pad === this.load.double ? 1 : 0;
			this.at(this.now, () => this.query(d, pad, source, local));
			return;
		}
		if (!p.db) {
			const stopped = this.mark(pad, 'drop', d.key, 'No database connection.');
			stopped.routeFault = { kind: 'unwired', pad };
			stopped.loss = { kind: 'unsent', at: this.now, from: source };
			this.blocked.set(d, stopped);
			return;
		}
		const useCopy = !d.put && (d.editor ? (p.editorCopy ?? p.publicCopy) : p.publicCopy);
		if (useCopy && !p.copy) {
			const to = this.load.secondary;
			const stopped = this.mark(to ?? source, 'drop', d.key, 'No replication feed has supplied this shelf.');
			stopped.loss = { kind: 'unsent', at: this.now, from: source, to };
			this.blocked.set(d, stopped);
			return;
		}
		const disk = useCopy ? 1 : this.writer || this.owner(d.key, d.parcel?.stamp, d.put !== undefined);
		// Annotate the exact reservation which sent this call. A later disk
		// queue or missing row cannot change the destination already chosen.
		if (service) {
			service.routeTo = this.diskPad(disk);
			if (d.parcel) service.routeStamp = d.parcel.stamp;
		}
		this.at(this.now + hop, () => this.query(d, pad, source, disk));
	}
	private disconnected() {
		const gap = this.load.partition;
		return !!gap && this.now >= gap[0] && this.now < gap[1];
	}
	private failed(disk: number) {
		return disk === 0 && this.load.loss !== undefined && this.now >= this.load.loss;
	}
	private query(d: Demand, pad: number, source: number, disk: number) {
		const { now: t, plan: p } = this,
			target = this.diskPad(disk);
		if (this.failed(disk)) {
			const stopped = this.mark(target, 'drop', d.key, 'Writer unavailable.', source);
			stopped.loss = { kind: 'offline', at: t, from: source, to: target };
			this.blocked.set(d, stopped);
			return;
		}
		if (d.put && p.decline && this.disconnected()) {
			this.stats.declined++;
			this.declined.add(d);
			this.blocked.set(
				d,
				this.mark(target, 'drop', d.key, 'Refused before commit. The other site is unreachable.', source),
			);
			return;
		}
		const pool = this.pools[disk],
			grant = pool.reserve(t)!;
		const busy = pool.inUse(grant.start) + 1;
		const slot = serveProcessor(
			this.disks[disk],
			grant.start,
			(p.disks * 1000 * connectionEfficiency(busy, p.disks)) / (this.load.diskMs ?? 32),
			Infinity,
		);
		if (slot === 'queue') return;
		pool.commit(grant, slot.end);
		this.stats.peak = Math.max(this.stats.peak, pool.peakBusy);
		this.stats.poolWait = Math.max(this.stats.poolWait, grant.start - t);
		this.stats.diskWait = Math.max(this.stats.diskWait, slot.start - grant.start);
		const service = ms(slot.end - slot.start);
		const operation = d.put ? 'write' : 'read';
		// Keep the reserved deadline for the caller, but the writer's queue
		// and active lane disappear as soon as the machine loses power.
		const outage = disk === 0 ? (this.load.loss ?? Infinity) : Infinity;
		if (slot.start > t) {
			const pool = ms(grant.start - t),
				processor = ms(slot.start - grant.start);
			const label = 'Pallet ' + (d.key + 1) + ' · Pool wait ' + pool + ' ms. Disk wait ' + processor + ' ms.';
			const waiting = this.mark(
				pool ? pad : target,
				'wait',
				d.key,
				label,
				pool ? undefined : source,
				Math.min(outage, pool ? grant.start : slot.start),
				d.put,
			);
			waiting.queue = { pool, processor, service };
			waiting.waitingFor = operation;
			if (pool && processor && grant.start < outage)
				this.at(grant.start, () => {
					this.mark(target, 'wait', d.key, label, source, Math.min(outage, slot.start), d.put).waitingFor = operation;
				});
		}
		const code = this.address(d);
		let snapshot: RecordItem | undefined;
		this.at(slot.start, () => {
			if (this.failed(disk)) return;
			const stored = this.stores[disk].primary.get(code);
			// The clone on the lift is the row this reader found when its
			// lane started. Another lane may finish a write before pickup.
			snapshot = stored;
			this.queries.set(d, {
				busy,
				serviceMs: service,
				appWait: this.appWait.get(d) ?? 0,
				poolWait: grant.start - t,
				diskWait: slot.start - grant.start,
			});
			const mark = this.mark(
				target,
				operation,
				d.key,
				'Pallet ' +
					(d.key + 1) +
					' · ' +
					(p.embedded ? 'Local file' : busy + ' busy at admission') +
					' · ' +
					service +
					' ms service.',
				slot.start === grant.start ? source : undefined,
				Math.min(outage, slot.end),
				d.put ?? stored?.version,
			);
			// The sled exposes the requested row. A write carries its new edition
			// on the lift until its commit actually changes the row below.
			if (!p.embedded) mark.diskLane = slot.lane;
			else mark.localWorkKind = 'sqlite';
			mark.stockKey = d.key;
			mark.shelf = stored ? this.exposed(disk, stored) : [];
		});
		this.at(slot.end, () => {
			if (this.failed(disk)) {
				const text = slot.start < outage ? 'The writer failed during service.' : 'The writer failed while waiting.';
				const stopped = this.mark(target, 'drop', d.key, text);
				stopped.loss = { kind: 'interrupted', at: outage, from: source, to: target };
				this.blocked.set(d, stopped);
				return;
			}
			if (d.put)
				this.write(d, pad, disk, { code, version: d.put, key: d.key, contents: d.parcel?.load ?? 0 });
			else {
				this.stats.fetches++;
				const row = snapshot;
				const version = row?.version ?? 0;
				const via = disk && !p.embedded ? 'secondary' : 'primary';
				if (source !== pad && row)
					this.cacheVisit(d, target, 'fill', (slot, from) => {
						// Observe the actual removals made by fill. A TTL can expire between
						// a miss and the reply that displaces a still-live entry.
						const previous = Array.from(this.copies.values());
						fill(this.copies, code, { ...row, expires: this.now + p.ttl }, this.now, p.cache);
						this.removals.delete(code);
						for (const old of previous) {
							if (this.copies.has(old.code)) continue;
							this.removals.set(
								old.code,
								live(old.expires, this.now)
									? { reason: 'evicted', at: this.now }
									: { reason: 'expired', at: old.expires },
							);
						}
						const fillMark = this.mark(
							source,
							'copy',
							d.key,
							'File v' + version + ' at ' + code,
							from,
							undefined,
							version,
						);
						fillMark.cacheWork = slot;
						fillMark.arrived = slot.start;
						this.edgeStock(fillMark, code);
						this.returnTo(d, pad, source, row, via);
					});
				else if (source !== pad)
					this.at(this.now + hop, () => {
						const empty = this.mark(source, 'reply', d.key, 'No matching edition at ' + code, target);
						this.edgeStock(empty, code);
						this.returnTo(d, pad, source, undefined, via);
					});
				else this.returnTo(d, pad, target, row, via);
			}
		});
	}
	private write(d: Demand, pad: number, disk: number, row: RecordItem) {
		const { plan: p, now: t } = this,
			target = this.diskPad(disk);
		this.stores[disk].seed(row);
		this.stats.committed++;
		const commit = this.mark(
			target,
			'write',
			d.key,
			'Committed edition ' + row.version + '.',
			undefined,
			undefined,
			row.version,
		);
		commit.completesService = true;
		commit.stockKey = d.key;
		if (p.purge && p.cache)
			this.cacheVisit(d, target, 'purge', (slot, from) => {
				const old = this.copies.get(row.code);
				this.copies.delete(row.code);
				if (old)
					this.removals.set(
						row.code,
						live(old.expires, this.now)
							? { reason: 'purged', at: this.now }
							: { reason: 'expired', at: old.expires },
					);
				const outcome = old && this.now < old.expires ? 'removed v' + old.version : 'no copy here';
				const purge = this.mark(
					this.load.edge!,
					'work',
					d.key,
					'Purge ' + row.code + ' · ' + outcome,
					from,
				);
				purge.cacheWork = slot;
				purge.arrived = slot.start;
				purge.purge = true;
				this.edgeStock(purge, row.code);
			});
		if (p.embedded || !p.copy || disk || !p.sync)
			this.returnTo(d, pad, target, row, disk && !p.embedded ? 'secondary' : 'primary');
		if (p.copy && !p.embedded && !disk) this.replicate(d, pad, row, t);
	}
	/** Inspect the whole hop, including outages shorter than a hop. Only an
	 * actual departure has a partial fiber crossing. An ACK cannot be lost
	 * before the replica has applied the record. */
	private interrupted(sent: number, from: number, to: number, queuedAt?: number): Mark['loss'] {
		const gap = this.load.partition;
		const cut = gap && gap[0] <= this.now && gap[1] > sent ? Math.max(gap[0], sent) : Infinity;
		const power = this.load.loss ?? Infinity;
		if (power > this.now && cut > this.now) return;
		const at = Math.max(queuedAt ?? sent, Math.min(cut, power));
		const kind = cut < power ? 'link' : queuedAt === undefined && power <= sent ? 'offline' : 'interrupted';
		return at > sent ? { kind, at, from, to, departed: sent, due: this.now } : { kind, at, from, to };
	}
	private replicate(d: Demand, pad: number, row: RecordItem, commit: number) {
		const source = this.diskPad(0), target = this.diskPad(1);
		const ship = commit + (this.load.lag ?? 80);
		const isolated = this.disconnected();
		const until = Math.min(ship, this.load.loss ?? Infinity);
		if (until > commit && !isolated) {
			const wait = this.mark(source, 'wait', d.key, 'Queued for replication', undefined, until, row.version);
			wait.stockKey = d.key;
			wait.waitingFor = 'replication';
		}
		// A failed send does not retry after recovery. A lost confirmation
		// leaves the remote commit intact. Neither can print a synchronous receipt.
		const timeout = (applied: boolean, loss?: Mark['loss']) => {
			const text = applied ? 'Replica saved · confirmation lost' : 'Local commit only · copy lost';
			const drop = this.mark(source, 'drop', d.key, text);
			if (loss) drop.loss = loss;
			if (this.plan.sync) {
				this.stats.timedOut++;
				this.blocked.set(d, drop);
			}
		};
		this.at(ship + hop, () => {
			if (isolated) return timeout(false, { kind: 'link', at: commit, from: source, to: target });
			const loss = this.interrupted(ship, source, target, commit);
			if (loss) return timeout(false, loss);
			// Replay already has the value and key. It shares a physical
			// drive with readers without borrowing an app pool connection.
			const slot = serveProcessor(this.disks[1], this.now, (this.plan.disks * 1000) / valueMs, Infinity);
			if (slot === 'queue') return timeout(false);
			const queued = slot.start > this.now;
			if (queued) {
				const wait = this.mark(target, 'wait', d.key, 'Replica drive busy', source, slot.start, row.version);
				wait.waitingFor = 'write';
				wait.stockKey = d.key;
				this.stats.diskWait = Math.max(this.stats.diskWait, slot.start - this.now);
			}
			this.at(slot.start, () => {
				const apply = this.mark(target, 'copy', d.key, 'Apply v' + row.version + ' · ' + valueMs + ' ms',
					queued ? undefined : source, slot.end, row.version);
				apply.diskLane = slot.lane;
				apply.stockKey = d.key;
				apply.shelf = this.exposed(1, this.stores[1].primary.get(row.code));
			});
			this.at(slot.end, () => {
				this.stores[1].seed(row);
				this.remote.set(d, this.now);
				const copied = this.mark(target, 'copy', d.key, 'Applied edition ' + row.version + ' on the replica.',
					undefined, undefined, row.version);
				copied.stockKey = d.key;
				copied.completesService = true;
				if (!this.plan.sync) return;
				this.at(slot.end + hop, () => {
					const loss = this.interrupted(slot.end, target, source);
					if (loss) return timeout(true, loss);
					this.mark(source, 'reply', d.key, 'Replica confirmed v' + row.version, target).completesService = true;
					this.returnTo(d, pad, source, row, 'primary');
				});
			});
		});
	}
	private returnTo(
		d: Demand,
		pad: number,
		source: number,
		row: RecordItem | undefined,
		via: Supply,
		echoed = false,
	) {
		const version = row?.version ?? 0;
		this.at(this.now + (pad === source ? 0 : hop), () => {
			const reply = this.mark(
				pad,
				'reply',
				d.key,
				echoed
					? 'Echo the incoming pallet without touching storage.'
					: version
						? 'Return edition ' + version + '.'
						: 'Record missing.',
				source,
			);
			// The store confirms the committed revision to this processor.
			// A blocked client link can still prevent the receipt reaching its
			// caller. An echo has the same payload but never committed it.
			if (d.put && row && !echoed) {
				reply.stage = 'Save receipt';
				reply.version = version;
				reply.text = 'Save receipt · edition ' + version + '.';
			}
			if (!this.plan.replies) {
				const stopped = this.mark(pad, 'drop', d.key, 'Reply blocked at the app.');
				stopped.routeFault = { kind: 'reply', pad };
				this.blocked.set(d, stopped);
				return;
			}
			this.at(this.now + hop, () => {
				if (d.put && !echoed) {
					this.confirmed.push(d);
					if (this.remote.has(d)) {
						this.stats.synced++;
						const applied = this.stores[1].primary.get(this.address(d));
						if (applied) this.appliedAtReply.set(d, applied);
					} else if (source === 2 && this.failed(0)) this.stats.lost++;
				}
				const wrong = d.expect !== undefined && version !== d.expect;
				const mark = this.mark(
					0,
					wrong ? 'drop' : 'reply',
					d.key,
					(wrong ? 'Expected ' + d.expect + ', got ' + version : 'Received edition ' + version) +
						' in ' +
						ms(this.now - d.at) +
						' ms.',
					pad,
					undefined,
					version,
				);
				this.received.push({
					demand: d,
					at: this.now,
					version,
					row,
					via,
					origin:
						via === 'cache'
							? this.load.edge!
							: echoed || this.plan.embedded
								? pad
								: this.diskPad(via === 'secondary' ? 1 : 0),
					mark,
					echoed,
				});
			});
		});
	}
	private failover() {
		this.mark(2, 'off', 0, 'Lost contact with the writer.');
		for (const d of this.confirmed) if (!this.remote.has(d)) this.stats.lost++;
		if (!this.plan.promote) return;
		this.at(this.now + (this.plan.fence ? 60 : 5), () => {
			this.writer = 1;
			const promotion = this.mark(
				this.diskPad(1),
				'work',
				0,
				this.plan.fence
					? 'Old lease expired. Replica took the write lease.'
					: 'Promoted while the old write lease is valid.',
			);
			if (!this.plan.fence) {
				this.stats.unsafe++;
				this.unsafePromotion = promotion;
			}
		});
	}
	finish() {
		while (this.now < this.horizon) this.engine.advanceTo(this.horizon);
		return this;
	}
}
