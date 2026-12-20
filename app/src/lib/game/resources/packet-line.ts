import { ConnectionPool, connectionEfficiency } from '../../factory/connection-pool';
import type { Processor } from '../../factory/machine-service';
import { FiniteRun } from '../engine/finite-run';
import type { LinkLoss } from '../engine/link-loss';
import { serveProcessor } from '../stations/processor';
import { messageHopMs as hop } from '../traffic';
import { CacheService, fill, live, lookup } from './cache';
import { kitInsert } from './order';
import { RowStore } from './rows';
import { valueMs } from './storage-access';
import { ModuleLine, type ModuleStage } from './module-line';
import { gridHost, type GridProgram, type Stop, type Trace } from './module-grid';
export type { GridProgram } from './module-grid';
import type { Mark, CacheChange } from '../packet-mark';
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
	readonly linkLoss?: readonly LinkLoss[];
	requests: readonly Demand[];
	/** Initial stock belongs to the warehouse. An empty read carries only its address. */
	initial?: readonly { key: number; contents: number; stamp?: number }[];
	/** Catalog labels for scalar payloads. Address-only requests have no cargo. */
	valueLabels?: readonly string[];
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
	/** A load balancer pad. When present, only the balancer reaches the
	 * hosts after the first: the dock feeds it, and it alternates between
	 * the live hosts wired to it. Replies return through the same gate. */
	balancer?: number;
	/** Timed outages, such as a restart for a deploy. A host (index in
	 * dispatch order) takes no new requests while its window is open. */
	outages?: readonly { host: number; start: number; end: number }[];
	/** The primary store's pad. Defaults to pad 2 on fixed decks. */
	primary?: number;
	secondary?: number;
	edge?: number;
}
export interface PairState {
	readonly writer: number;
	readonly replica: number;
	lostAt?: number;
	leaseUntil?: number;
	promotedAt?: number;
}
/** A copy can outlive its receipt. Record each completed step on that
 * request, including a send cut short or an apply whose ACK never arrives. */
export interface PairVisit {
	target?: number;
	local?: number;
	sending?: number;
	remote?: number;
	ack?: number;
	/** Defined only on a delivered save. Equal event times can occur in either order. */
	replicatedAtReceipt?: boolean;
}
export interface GridTrace extends Trace {
	/** A host can accept a request before its intake contact is free. */
	readonly entered: number;
	readonly pad: number;
	readonly demand: Demand;
	readonly pair?: PairVisit;
	/** The actual client delivery or the mark where this request stopped. */
	outcome?: Mark;
}
export const stopText: Record<Stop, string> = {
	'packet-loss': 'The packet was lost on the fiber.',
	schema: 'Call received a package of the wrong type.',
	'no-input': 'Add an intake to receive requests.',
	'multiple-inputs': 'Keep just one intake.',
	unwired: 'The outgoing belt has no connection.',
	backwards: 'The belt meets an output. Turn the inlet toward it.',
	'no-source': 'Connect the Call to storage.',
	cycle: 'A loop sent the pallet back to the same module.',
	'no-value': 'Reply has no receipt or copy.',
	'already-saved': 'Already saved. Send the receipt to Reply.',
};
export interface Route {
	/** A connected local program replaces the fixed application stages. */
	program?: GridProgram;
	/** One program per host, in host order, when each platform carries its
	 * own modules. A host without an entry runs `program`. */
	programs?: readonly GridProgram[];
	/** Installed serial CPUs on each host, in execution order. Otherwise
	 * the configured slots serve independent copies of the same app. */
	localStages?: readonly ModuleStage[];
	echoLoaded?: boolean;
	echoEmpty?: boolean;
	writeToB?: number;
	readToB?: number;
	/** Fiber from the dock to the first host. */
	inlet: boolean;
	/** Fiber from the dock to the load balancer. */
	balanced?: boolean;
	/** Fiber from the load balancer to the first host. Later hosts are
	 * provisioned through their own balancer fiber. */
	balancedFirst?: boolean;
	/** Hosts (dispatch indices) the dock reaches by its own fiber. Without
	 * this list the dock reaches every live host, or only the first when the
	 * deck has a load balancer. */
	direct?: readonly number[];
	/** Hosts (dispatch indices) wired to the load balancer. Without this list
	 * the balancer reaches every host after the first, and the first only
	 * with `balancedFirst`. */
	behind?: readonly number[];
	/** Hosts (dispatch indices) with a fiber to the primary store. Without
	 * this list every host shares the store connection. */
	dbHosts?: readonly number[];
	/** Rented stores beside the modeled primary. They cost disk lanes but serve nothing. */
	spareStores?: number;
	/** With `embedded`, which hosts (dispatch indices) have a local file fitted.
	 * Without this list every host has one. A Call on a host without one finds no storage. */
	localStores?: readonly boolean[];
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

type RecordItem = { code: string; version: number; key: number; contents: number; kitPart?: number };
type Pocket = Pick<RecordItem, 'key' | 'code' | 'version' | 'kitPart'> & { cargo?: string };
function pocket({ key, code, version, kitPart, contents }: RecordItem, labels?: readonly string[]): Pocket {
	return { key, code, version, kitPart, ...(labels && { cargo: labels[contents] }) };
}

function payload(d: Demand) {
	return d.put === undefined ? undefined : kitInsert(d.parcel?.load, d.parcel?.stamp);
}
type StoreReply = { rejected?: boolean; source: number; row?: RecordItem; via: Supply };
interface PendingCall {
	/** A writer can be asked for a stronger acknowledgement on a single call. */
	paired?: boolean;
	pair?: PairVisit;
	release?: () => void;
	service?: { arrive: number; start: number; end: number };
	/** Only a miss on this request asks the origin to refill that shelf. */
	fill?: number;
	finish: (result?: StoreReply, failure?: Mark) => void;
}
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
	/** The pad of the host that served the request. */
	host: number;
};
/** Observe the client's two endpoints, including any wait for the outbound link. */
interface PacketObserver {
	send(demand: Readonly<Demand>, at: number, input: Mark): void;
	deliver(reply: Readonly<Reading>): void;
}
/** One reservation path for keyed reads and writes. Processor slots and connection
 * grants reserve time. Only the event at the end of service may mutate storage. */
export class PacketLine {
	readonly pair?: PairState;
	readonly marks: Mark[] = [];
	readonly traces: GridTrace[] = [];
	private readonly hosts?: readonly ReturnType<typeof gridHost>[];
	readonly initialShelves: readonly (readonly Pocket[])[];
	readonly received: Reading[] = [];
	readonly blocked = new Map<Demand, Mark>();
	/** Accepted inputs, including direct dispatches without a sender buffer. */
	readonly sends = new Map<Demand, Mark>();
	/** Per demand, total the service and waits across calls. Busy is the
	 * highest concurrency sampled at admission, before any disk wait. */
	readonly queries = new Map<
		Demand,
		{ busy: number; serviceMs: number; appWait: number; poolWait: number; diskWait: number }
	>();
	private readonly appWait = new Map<Demand, number>();
	readonly probes = new Map<Demand, Probe>();
	/** Physical contacts indexed by the incoming request, even when an
	 * independent invalidation arrives after its acknowledgement. */
	readonly contacts = new Map<Demand, Mark[]>();
	private contact(d: Demand, m: Mark) {
		if (!this.hosts) return;
		const list = this.contacts.get(d);
		if (list) list.push(m);
		else this.contacts.set(d, [m]);
	}
	private readonly removals = new Map<string, Removal>();
	readonly confirmed: Demand[] = [];
	readonly remote = new Map<Demand, number>();
	unsafePromotion?: Mark;
	readonly appliedAtReply = new Map<Demand, RecordItem>();
	matchesReplica(d: Demand, row: RecordItem | undefined) {
		const copy = this.appliedAtReply.get(d);
		return !!copy && !!row && copy.code === row.code && copy.version === row.version && copy.contents === row.contents;
	}
	readonly declined = new Set<Demand>();
	readonly refusals = new Map<Demand, Mark>();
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
	private readonly run: FiniteRun;
	private readonly adapter = cpu(1);
	private writer = 0;
	private readonly ready: number[];
	constructor(
		private readonly load: PathLoad,
		private readonly plan: Route,
		seed: number,
		private readonly observer?: PacketObserver,
	) {
		this.run = new FiniteRun(seed, undefined, load.linkLoss);
		if (plan.copy && !plan.embedded && load.secondary !== undefined)
			this.pair = { writer: this.diskPad(0), replica: this.diskPad(1) };
		this.capacity = plan.hostSlots ?? Array(plan.apps).fill(plan.api);
		this.processors = this.capacity.map(cpu);
		const speed = plan.cpuSpeed ?? 1;
		const stages = speed === 1 ? plan.localStages : plan.localStages?.map(s => ({ serviceMs: s.serviceMs / speed }));
		if (plan.program || plan.programs) {
			const scaled = (p: GridProgram) => ({ ...p, speed: (p.speed ?? 1) * speed });
			const shared = plan.program && scaled(plan.program);
			this.hosts = this.capacity.map((_, i) => {
				const own = plan.programs?.[i];
				const program = own ? scaled(own) : shared;
				if (!program) throw new RangeError('Host ' + (i + 1) + ' has no program');
				return gridHost(this.run, program);
			});
		} else if (stages) this.lines = this.capacity.map(() => new ModuleLine(stages));
		const diskCount = plan.embedded ? Math.max(2, this.capacity.length) : 2;
		this.disks = Array.from({ length: diskCount }, () => cpu(plan.disks));
		this.stores = Array.from({ length: Math.max(2, this.capacity.length) }, table);
		this.pools = this.disks.map(() => new ConnectionPool(plan.pool, Infinity));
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
			const row = { code: this.code(key, 1), version: 1, key, contents, kitPart: kitInsert(contents, stamp) };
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
		for (const { host, start, end } of load.outages ?? []) {
			if (!this.capacity[host]) continue;
			this.at(start, () => { this.mark(this.appPad(host), 'off', 0, 'Restarting for a deploy.', undefined, end); });
			this.at(end, () => { this.mark(this.appPad(host), 'work', 0, 'Back online.').completesService = true; });
		}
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
	private at(at: number, fire: () => void) {
		this.run.schedule(at, fire);
	}
	get now() {
		return this.run.engine.now;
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
	private cargo(value?: number) {
		return value === undefined ? undefined : this.load.valueLabels?.[value];
	}
	private appPad(i: number) {
		return this.load.hostPads?.[i] ?? (i === 1 ? this.load.double! : 1);
	}
	private diskPad(i: number) {
		return this.plan.embedded ? this.appPad(i) : i === 1 ? this.load.secondary! : this.load.primary ?? 2;
	}
	/** The two front pockets face the lift. Keep the admission snapshot
	 * in its existing pocket where possible, even for matching silhouettes. */
	private exposed(disk: number, focus?: RecordItem) {
		const rows: Pocket[] = [];
		for (const row of this.stores[disk].primary.values()) {
			rows.push(pocket(row.code === focus?.code ? focus : row, this.load.valueLabels));
			if (rows.length === 2) break;
		}
		if (focus && !rows.some((row) => row.code === focus.code)) rows[1] = pocket(focus, this.load.valueLabels);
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
		input.kitPart = payload(d);
		input.cargo = this.cargo(d.parcel?.load);
		this.observer?.send(d, t, input);
		const targets = this.targets();
		if (!targets.length) {
			this.stats.unavailable++;
			input.until = t;
			const wired = p.inlet || this.gate !== undefined;
			const mark = this.mark(0, 'drop', d.key, wired ? 'No healthy app can take this pallet.' : 'No outbound fiber.');
			mark.loss = { kind: 'unsent', at: t, from: 0 };
			const restarting = this.restarting(t)[0];
			const down = restarting ?? this.load.down;
			if (wired && down !== undefined && this.capacity[down]) {
				const count = this.capacity[down];
				mark.loss = { kind: 'offline', at: t, from: 0, to: this.appPad(down) };
				mark.diagnosis = {
					pad: this.appPad(down),
					summary: 'Host ' + (down + 1) + (restarting !== undefined ? ' restarting · ' : ' offline · ') + count +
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
			drop.kitPart = payload(d);
			this.blocked.set(d, drop);
			return;
		}
		const i = targets[this.turn++ % targets.length];
		const end = serveProcessor(this.adapter, t, 1000 / (p.transfer || 1), Infinity);
		const finish = p.transfer && end !== 'queue' ? end.end : t;
		// All parcels on one adapter take the same time, so accepted
		// requests free their slots in order. A refusal never advances it.
		if (p.transfer && p.sendSlots && end !== 'queue') {
			input.until = finish;
			input.adapter = { slot: this.nextSendSlot, start: end.start, end: finish };
			this.nextSendSlot = (this.nextSendSlot + 1) % p.sendSlots;
		}
		this.sends.set(d, input);
		if (finish > t + p.transfer)
			this.mark(
				0,
				'wait',
				d.key,
				'Waiting for the adapter to finish the previous pallet.',
				undefined,
				finish - p.transfer,
			);
		const gate = this.gate;
		if (gate === undefined) {
			this.cross(d, 0, this.appPad(i), () => this.enter(d, i), undefined, finish, input.cargo);
			return;
		}
		this.cross(d, 0, gate, () => {
			const pad = this.appPad(i);
			const routed = this.mark(gate, 'copy', d.key, 'Forward to host ' + (i + 1) + '.', 0);
			routed.gate = 'forward';
			routed.departed = finish;
			routed.version = d.put;
			routed.kitPart = payload(d);
			routed.cargo = input.cargo;
			this.cross(d, gate, pad, () => this.enter(d, i), undefined, this.now, input.cargo);
		}, undefined, finish, input.cargo);
	}
	/** The load balancer, if the deck has one and the dock is wired to it. */
	private get gate() {
		return this.load.balancer !== undefined && this.plan.balanced ? this.load.balancer : undefined;
	}
	/** Hosts the dock can reach right now, in dispatch order. */
	private targets() {
		const { plan: p } = this;
		const off = this.restarting(this.now);
		const live = off.length ? this.ready.filter(i => !off.includes(i)) : this.ready;
		const { direct, behind } = p;
		if (this.gate !== undefined) return live.filter(i => behind ? behind.includes(i) : i > 0 || p.balancedFirst);
		if (!p.inlet) return [];
		if (direct) return live.filter(i => direct.includes(i));
		return this.load.balancer === undefined ? live : live.filter(i => i === 0);
	}
	/** Hosts inside a timed outage window at this instant. */
	private restarting(at: number) {
		const out: number[] = [];
		for (const { host, start, end } of this.load.outages ?? [])
			if (start <= at && at < end && this.capacity[host]) out.push(host);
		return out;
	}
	/** A reply crosses back through the balancer when the dock is wired to it. */
	private homeward(d: Demand, pad: number, arrive: (from: number) => void, lost: (mark: Mark) => void, cargo?: string) {
		const gate = this.gate;
		if (gate === undefined || pad === 0) return this.cross(d, pad, 0, () => arrive(pad), lost, this.now, cargo);
		const departed = this.now;
		this.cross(d, pad, gate, () => {
			const back = this.mark(gate, 'reply', d.key, 'Return to the dock.', pad);
			back.gate = 'return';
			back.departed = departed;
			back.cargo = cargo;
			this.cross(d, gate, 0, () => arrive(gate), lost, this.now, cargo);
		}, lost, departed, cargo);
	}
	private cross(d: Demand, from: number, to: number, arrive: () => void, lost?: (mark: Mark) => void, depart = this.now, cargo?: string) {
		if (from === to) return this.at(depart, arrive);
		const due = depart + hop;
		this.run.arrival(String(from), String(to), due, arrive, () => {
			const mark = this.mark(to, 'drop', d.key, 'Packet lost on the fiber.', from);
			mark.loss = { kind: 'link', at: due, from, to, departed: depart, due };
			mark.cargo = cargo;
			if (lost) lost(mark);
			else this.blocked.set(d, mark);
		});
	}
	private turn = 0;
	private refuse(d: Demand, pad: number) {
		this.stats.refused++;
		const drop = this.mark(pad, 'drop', d.key, 'All slots and waiting sockets are full.', 0);
		drop.bufferFull = 'intake';
		drop.waitingFor = d.put ? 'write' : 'read';
		drop.version = d.put;
		drop.kitPart = payload(d);
		this.blocked.set(d, drop);
	}
	/** The grid owns the contacts and continuation. Its CPU work, disk
	 * service and final delivery run on the same host as ordinary requests. */
	private program(d: Demand, i: number, host: ReturnType<typeof gridHost>) {
		const pad = this.appPad(i), arrival = this.now, lanes = this.capacity[i];
		const intake = host.intake();
		if (intake >= lanes + this.plan.buffer) return this.refuse(d, pad);
		// Record the arrival now. The contact opens later, possibly after
		// other requests have already contributed marks to the journal.
		const waiting = intake ? this.mark(pad, 'wait', d.key, 'Waiting for the inlet.', 0) : undefined;
		const trace: GridTrace = {
			...(this.pair && { pair: {} }),
			id: this.run.engine.allocateId(), key: this.address(d), at: d.at, end: arrival,
			pad, entered: arrival, demand: d, stamp: d.parcel?.stamp.toString(), steps: [],
			initial: d.put === undefined ? undefined : String(d.parcel?.load ?? 0),
			initialCargo: this.cargo(d.parcel?.load),
		};
		this.traces.push(trace);
		let service: Mark | undefined;
		let result: StoreReply | undefined;
		host.receive(trace, {
			work: (at, duration, index) => {
				const first = trace.steps.length === 0;
				const slot = serveProcessor(this.processors[i], at, lanes * 1000 / duration, Infinity);
				if (slot === 'queue') throw new Error('An admitted program needs a live CPU');
				const since = first ? arrival : at;
				if (slot.start > since) {
					const waited = (this.appWait.get(d) ?? 0) + slot.start - since;
					this.appWait.set(d, waited);
					this.stats.appWait = Math.max(this.stats.appWait, waited);
					const queued = (first && waiting) || this.mark(pad, 'wait', d.key, 'Wait for module ' + (index + 1), first ? 0 : undefined);
					queued.until = slot.start;
					queued.workerSlot = slot.lane;
					queued.waitingFor = d.put ? 'write' : 'read';
					if (first) {
						queued.version = d.put;
						queued.kitPart = payload(d);
						queued.cargo = trace.initialCargo;
					}
				}
				this.at(slot.start, () => {
					service = this.mark(pad, first ? (d.put ? 'write' : 'read') : 'work', d.key,
						'Module ' + (index + 1), first && slot.start === arrival ? 0 : undefined, slot.end, d.put);
					service.workerSlot = slot.lane;
					if (first) {
						service.kitPart = payload(d);
						service.cargo = this.cargo(d.parcel?.load);
					}
				});
				return slot.start;
			},
			call: (_, source, release, respond) => {
				// A second save would replay this customer's old payload over
				// any newer write that arrived after the first commit.
				if ((result?.row || result?.rejected) && d.put !== undefined) {
					release();
					return respond('already-saved');
				}
				if (source !== 'storage' && source !== 'cache' && source !== 'paired') {
					release();
					return respond('no-source');
				}
				const pending: PendingCall = {
					paired: source === 'paired',
					pair: trace.pair,
					release,
					fill: source === 'storage' && d.put === undefined && result?.via === 'cache' && !result.row
						? result.source : undefined,
					finish: (reply, failure) => {
						pending.release?.();
						result = reply;
						if (!reply || !pending.service) {
							trace.outcome = failure;
							return respond('no-source');
						}
						if (reply.rejected) return respond({ ...pending.service, value: 'refused', found: false, rejected: true });
						// A save passes through a read shelf on the Miss belt.
						// Its original payload is still loaded, but it has no receipt.
						if (source === 'cache' && d.put !== undefined)
							return respond({ ...pending.service, value: trace.initial, found: false });
						respond({ ...pending.service, value: reply.row && String(reply.row.contents), cargo: this.cargo(reply.row?.contents) });
					},
				};
				if (source === 'cache') {
					const edge = this.load.edge;
					if (!this.plan.cache || edge === undefined) {
						const mark = this.mark(pad, 'drop', d.key, 'Connect the cache shelf before calling it.');
						mark.diagnosis = { pad: edge ?? pad, summary: mark.text };
						return this.rejectCall(d, mark, pending);
					}
					if (service) service.routeTo = edge;
					return this.lookupShelf(d, pad, pending);
				}
				this.route(d, pad, pad, service, pending);
			},
			reply: (value, delivered) => {
				if (result?.rejected && value !== undefined) {
					this.deliverRefusal(d, pad, (ok, mark) => {
						trace.outcome = mark;
						delivered(ok);
					});
					return;
				}
				const row = value === undefined ? undefined : result?.row;
				this.deliver(d, pad, result?.source ?? pad, row, result?.via ?? 'primary', !result, (ok, mark) => {
					if (ok && trace.pair && d.put !== undefined && row)
						trace.pair.replicatedAtReceipt = this.matchesReplica(d, row);
					trace.outcome = mark;
					delivered(ok);
				});
			},
			stop: reason => {
				if (trace.outcome) return;
				const text = reason === 'no-value' && result?.via === 'cache'
					? d.put !== undefined ? 'The cache cannot confirm a save.' : 'Cache miss at ' + trace.key + ' · no copy to send.'
					: stopText[reason];
				const mark = this.mark(pad, 'drop', d.key, text, trace.steps.length ? undefined : 0);
				mark.diagnosis = { pad, summary: mark.text };
				trace.outcome = mark;
				this.blocked.set(d, mark);
			},
		});
	}
	private enter(d: Demand, i: number) {
		const { plan: p, now: t } = this,
			pad = this.appPad(i);
		if (this.hosts) return this.program(d, i, this.hosts[i]);
		const slots = this.capacity[i];
		const line = this.lines?.[i];
		const visit = line?.hasRoom(t, p.buffer) ? line.reserve(t) : undefined;
		const slot = line ? visit : serveProcessor(
			this.processors[i], t, (slots * 1000 * (p.cpuSpeed ?? 1)) / (this.load.appMs ?? 5), Infinity, slots + p.buffer,
		);
		if (!slot || slot === 'queue') return this.refuse(d, pad);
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
			wait.kitPart = payload(d);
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
			service.kitPart = payload(d);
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
			if (!d.put && !d.editor && p.cache) this.lookupShelf(d, pad);
			else this.route(d, pad, pad, service);
		});
	}
	private edgeStock(d: Demand, mark: Mark, address: string, action?: CacheChange['action'], removed?: CacheChange['removed']) {
		if (action) {
			mark.cacheChange = { capacity: this.plan.cache, address, action, removed };
			this.contact(d, mark);
		}
		mark.stockCode = address;
		const items: (Pocket & { expires: number })[] = [];
		mark.stockKey = mark.key;
		mark.cacheSlot = -1;
		for (const item of this.copies.values()) {
			if (!live(item.expires, this.now)) continue;
			if (item.code === address) {
				mark.cacheSlot = items.length;
				mark.kitPart = item.kitPart;
			}
			items.push({ ...pocket(item), expires: item.expires });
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
		call?: PendingCall,
	) {
		this.cross(d, from, this.load.edge!, () => {
			const arrival = this.now;
			const slot = this.port.reserve(arrival);
			if (call) {
				call.release?.();
				call.release = undefined;
				call.service = { arrive: arrival, ...slot };
			}
			const queued = slot.start > arrival;
			if (queued) {
				const wait = this.mark(this.load.edge!, 'wait', d.key, 'Waiting for cache port.', from, slot.start);
				wait.waitingFor = operation === 'fill' ? 'write' : 'read';
			}
			this.at(operation === 'lookup' ? slot.start : slot.end, () => serve(slot, queued ? undefined : from));
		}, mark => this.rejectCall(d, mark, call));
	}
	private lookupShelf(d: Demand, pad: number, call?: PendingCall) {
		this.cacheVisit(d, pad, 'lookup', (slot, from) => this.probe(d, pad, slot, from, call), call);
	}
	private probe(d: Demand, pad: number, slot: { start: number; end: number }, source?: number, call?: PendingCall) {
		const address = this.address(d);
		const edge = this.load.edge!;
		if (call && d.put !== undefined) {
			const pass = this.mark(edge, 'work', d.key, 'Save ' + address + ' needs the origin.', source, slot.end);
			pass.cacheWork = slot;
			this.edgeStock(d, pass, address, 'pass');
			// A loaded edit cannot collect a clone of the old shelf contents.
			pass.version = d.put;
			pass.kitPart = payload(d);
			pass.cacheSlot = -1;
			this.at(slot.end, () => this.returnTo(d, pad, edge, undefined, 'cache', false, call));
			return;
		}
		const stock: RecordItem[] = [];
		for (const row of this.copies.values()) {
			if (live(row.expires, this.now)) stock.push(row);
			else this.removals.set(row.code, { reason: 'expired', at: row.expires });
		}
		this.probes.set(d, { at: this.now, stock, removed: this.removals.get(address) });
		const saved = lookup(this.copies, address, this.now, this.plan.fifo);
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
			this.edgeStock(d, hit, address, 'hit');
			this.at(slot.end, () => this.returnTo(d, pad, edge, saved, 'cache', false, call));
		} else {
			const miss = this.mark(edge, 'read', d.key, 'Miss ' + address + (call ? '' : ' · fetch from owner'), source, slot.end);
			miss.cacheWork = slot;
			this.edgeStock(d, miss, address, 'miss');
			this.at(slot.end, () => call
				? this.returnTo(d, pad, edge, undefined, 'cache', false, call)
				: this.route(d, pad, edge));
		}
	}
	private rejectCall(d: Demand, mark: Mark, call?: PendingCall) {
		this.blocked.set(d, mark);
		call?.finish(undefined, mark);
	}
	private route(d: Demand, pad: number, source: number, service?: Mark, call?: PendingCall) {
		const p = this.plan;
		if (p.embedded) {
			const local = this.load.hostPads?.indexOf(pad) ?? (pad === this.load.double ? 1 : 0);
			if (p.localStores && !p.localStores[local]) {
				const stopped = this.mark(pad, 'drop', d.key, 'No storage. Fit SQLite on the platform or wire it to PostgreSQL.');
				stopped.routeFault = { kind: 'unwired', pad };
				stopped.loss = { kind: 'unsent', at: this.now, from: source };
				this.rejectCall(d, stopped, call);
				return;
			}
			this.at(this.now, () => this.query(d, pad, source, local, call));
			return;
		}
		if (!p.db || (p.dbHosts && !p.dbHosts.includes(this.load.hostPads?.indexOf(pad) ?? -1))) {
			const stopped = this.mark(pad, 'drop', d.key, 'No database connection.');
			stopped.routeFault = { kind: 'unwired', pad };
			stopped.loss = { kind: 'unsent', at: this.now, from: source };
			this.rejectCall(d, stopped, call);
			return;
		}
		const useCopy = !d.put && (d.editor ? (p.editorCopy ?? p.publicCopy) : p.publicCopy);
		if (useCopy && !p.copy) {
			const to = this.load.secondary;
			const stopped = this.mark(to ?? source, 'drop', d.key, 'No replication feed has supplied this shelf.');
			stopped.loss = { kind: 'unsent', at: this.now, from: source, to };
			this.rejectCall(d, stopped, call);
			return;
		}
		const disk = useCopy ? 1 : this.writer || this.owner(d.key, d.parcel?.stamp, d.put !== undefined);
		if (call?.pair) call.pair.target = this.diskPad(disk);
		// Annotate the exact reservation which sent this call. A later disk
		// queue or missing row cannot change the destination already chosen.
		if (service) {
			service.routeTo = this.diskPad(disk);
			if (d.parcel) service.routeStamp = d.parcel.stamp;
		}
		this.cross(d, source, this.diskPad(disk), () => this.query(d, pad, source, disk, call),
			mark => this.rejectCall(d, mark, call), this.now, this.cargo(d.parcel?.load));
	}
	private disconnected() {
		const gap = this.load.partition;
		return !!gap && this.now >= gap[0] && this.now < gap[1];
	}
	private failed(disk: number) {
		return disk === 0 && this.load.loss !== undefined && this.now >= this.load.loss;
	}
	private query(d: Demand, pad: number, source: number, disk: number, call?: PendingCall) {
		const { now: t, plan: p } = this,
			target = this.diskPad(disk);
		if (call) {
			call.release?.();
			call.release = undefined;
		}
		if (this.failed(disk)) {
			const stopped = this.mark(target, 'drop', d.key, 'Writer unavailable.', source);
			stopped.loss = { kind: 'offline', at: t, from: source, to: target };
			this.rejectCall(d, stopped, call);
			return;
		}
		if (d.put !== undefined && call?.paired && (!p.copy || disk !== 0 || p.embedded)) {
			this.rejectCall(d, this.mark(target, 'drop', d.key, 'No replica available to confirm a copy.', source), call);
			return;
		}
		if (d.put && p.decline && this.disconnected()) {
			this.stats.declined++;
			this.declined.add(d);
			// Declining a write does not deliver a refusal. The store still
			// owes the app a response and the app still owes its caller one.
			this.mark(target, 'work', d.key, 'Refused before commit. The other site is unreachable.', source).stage = 'Refused';
			if (call) call.service = { arrive: t, start: t, end: t };
			this.cross(d, target, pad, () => {
				this.mark(pad, 'reply', d.key, 'Write refused.', target).stage = 'Refused';
				if (call) call.finish({ source: target, via: 'primary', rejected: true });
				else this.deliverRefusal(d, pad);
			}, mark => this.rejectCall(d, mark, call));
			return;
		}
		const pool = this.pools[disk];
		const grant = pool.size > 0 ? pool.reserve(t) : null;
		if (!grant) {
			this.rejectCall(d, this.mark(pad, 'drop', d.key, 'No database connection available.'), call);
			return;
		}
		const busy = pool.inUse(grant.start) + 1;
		const slot = serveProcessor(
			this.disks[disk],
			grant.start,
			(p.disks * 1000 * connectionEfficiency(busy, p.disks)) / (this.load.diskMs ?? 32),
			Infinity,
		);
		if (slot === 'queue') {
			if (call) this.rejectCall(d, this.mark(target, 'drop', d.key, 'Storage unavailable.', source), call);
			return;
		}
		if (call) call.service = { arrive: t, start: slot.start, end: slot.end };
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
			waiting.kitPart = payload(d);
			waiting.cargo = this.cargo(d.parcel?.load);
			if (pool && processor && grant.start < outage)
				this.at(grant.start, () => {
					const wait = this.mark(target, 'wait', d.key, label, source, Math.min(outage, slot.start), d.put);
					wait.waitingFor = operation;
					wait.kitPart = payload(d);
					wait.cargo = this.cargo(d.parcel?.load);
				});
		}
		const code = this.address(d);
		let snapshot: RecordItem | undefined;
		let admission: Mark | undefined;
		this.at(slot.start, () => {
			if (this.failed(disk)) return;
			const stored = this.stores[disk].primary.get(code);
			// The clone on the lift is the row this reader found when its
			// lane started. Another lane may finish a write before pickup.
			snapshot = stored;
			const prior = call && this.queries.get(d);
			this.queries.set(d, {
				busy: Math.max(busy, prior?.busy ?? 0),
				serviceMs: (prior?.serviceMs ?? 0) + service,
				appWait: this.appWait.get(d) ?? 0,
				poolWait: (prior?.poolWait ?? 0) + (grant.start - t),
				diskWait: (prior?.diskWait ?? 0) + (slot.start - grant.start),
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
			mark.kitPart = d.put === undefined ? stored?.kitPart : payload(d);
			mark.cargo = this.cargo(d.put === undefined ? stored?.contents : d.parcel?.load);
			mark.stockCode = code;
			mark.shelf = this.exposed(disk, stored);
			if (!stored && d.put === undefined) mark.readMiss = true;
			admission = mark;
			this.contact(d, mark);
		});
		this.at(slot.end, () => {
			if (this.failed(disk)) {
				const text = slot.start < outage ? 'The writer failed during service.' : 'The writer failed while waiting.';
				const stopped = this.mark(target, 'drop', d.key, text);
				stopped.loss = { kind: 'interrupted', at: outage, from: source, to: target };
				this.rejectCall(d, stopped, call);
				return;
			}
			if (d.put)
				this.write(d, pad, disk, { code, version: d.put, key: d.key, contents: d.parcel?.load ?? 0, kitPart: payload(d) }, call);
			else {
				this.stats.fetches++;
				if (admission) admission.originRead = this.stats.fetches;
				const row = snapshot;
				const version = row?.version ?? 0;
				const via = disk && !p.embedded ? 'secondary' : 'primary';
				const shelf = call?.fill ?? (source !== pad ? source : undefined);
				if (shelf !== undefined && row)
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
							shelf,
							'copy',
							d.key,
							'File v' + version + ' at ' + code,
							from,
							undefined,
							version,
						);
						fillMark.cacheWork = slot;
						fillMark.arrived = slot.start;
						const victim = previous.find(old => !this.copies.has(old.code) && live(old.expires, this.now));
						this.edgeStock(d, fillMark, code, 'fill', victim ? { code: victim.code, reason: 'evicted' } : undefined);
						this.returnTo(d, pad, shelf, row, via, false, call);
					});
				else if (source !== pad)
					this.at(this.now + hop, () => {
						const empty = this.mark(source, 'reply', d.key, 'No matching edition at ' + code, target);
						this.edgeStock(d, empty, code);
						this.returnTo(d, pad, source, undefined, via);
					});
				else this.returnTo(d, pad, target, row, via, false, call);
			}
		});
	}
	private write(d: Demand, pad: number, disk: number, row: RecordItem, call?: PendingCall) {
		const { plan: p, now: t } = this,
			target = this.diskPad(disk);
		this.stores[disk].seed(row);
		if (call?.pair) call.pair.local = t;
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
		commit.kitPart = row.kitPart;
		commit.cargo = this.cargo(row.contents);
		commit.stockCode = row.code;
		if (p.versioned || this.load.valueLabels) commit.shelf = this.exposed(disk, row);
		this.contact(d, commit);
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
				const outcome = old && live(old.expires, this.now) ? 'removed v' + old.version : 'no copy here';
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
				this.edgeStock(d, purge, row.code, 'purge',
					old && live(old.expires, this.now) ? { code: old.code, reason: 'purged' } : undefined);
			});
		if (p.embedded || !p.copy || disk || !(p.sync || call?.paired))
			this.returnTo(d, pad, target, row, disk && !p.embedded ? 'secondary' : 'primary', false, call);
		if (p.copy && !p.embedded && !disk) this.replicate(d, pad, row, t, call);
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
	private replicate(d: Demand, pad: number, row: RecordItem, commit: number, call?: PendingCall) {
		const source = this.diskPad(0), target = this.diskPad(1);
		const ship = commit + (this.load.lag ?? 80);
		const isolated = this.disconnected();
		const until = Math.min(ship, this.load.loss ?? Infinity);
		if (until > commit && !isolated) {
			const wait = this.mark(source, 'wait', d.key, 'Queued for replication', undefined, until, row.version);
			wait.stockKey = d.key;
			wait.kitPart = row.kitPart;
			wait.waitingFor = 'replication';
		}
		// A failed send does not retry after recovery. A lost confirmation
		// leaves the remote commit intact. Neither can print a synchronous receipt.
		const timeout = (applied: boolean, loss?: Mark['loss']) => {
			const text = applied ? 'Replica saved · confirmation lost' : 'Local commit only · copy lost';
			const drop = this.mark(source, 'drop', d.key, text);
			if (loss) drop.loss = loss;
			if (this.plan.sync || call?.paired) {
				this.stats.timedOut++;
				this.rejectCall(d, drop, call);
			}
		};
		const dropsCopy = !isolated && this.run.engine.linkLoss.drops(String(source), String(target));
		this.at(ship + hop, () => {
			if (isolated) return timeout(false, { kind: 'link', at: commit, from: source, to: target });
			const loss = this.interrupted(ship, source, target, commit);
			if (call?.pair && (!loss || loss.departed !== undefined)) call.pair.sending = ship;
			if (loss) return timeout(false, loss);
			if (dropsCopy) return timeout(false, { kind: 'link', at: this.now, from: source, to: target, departed: ship, due: this.now });
			// Replay already has the value and key. It shares a physical
			// drive with readers without borrowing an app pool connection.
			const slot = serveProcessor(this.disks[1], this.now, (this.plan.disks * 1000) / valueMs, Infinity);
			if (slot === 'queue') return timeout(false);
			const queued = slot.start > this.now;
			if (queued) {
				const wait = this.mark(target, 'wait', d.key, 'Replica drive busy', source, slot.start, row.version);
				wait.waitingFor = 'write';
				wait.stockKey = d.key;
				wait.kitPart = row.kitPart;
				this.stats.diskWait = Math.max(this.stats.diskWait, slot.start - this.now);
			}
			this.at(slot.start, () => {
				const apply = this.mark(target, 'copy', d.key, 'Apply v' + row.version + ' · ' + valueMs + ' ms',
					queued ? undefined : source, slot.end, row.version);
				apply.diskLane = slot.lane;
				apply.stockKey = d.key;
				apply.kitPart = row.kitPart;
				apply.shelf = this.exposed(1, this.stores[1].primary.get(row.code));
			});
			this.at(slot.end, () => {
				this.stores[1].seed(row);
				this.remote.set(d, this.now);
				if (call?.pair) call.pair.remote = this.now;
				const copied = this.mark(target, 'copy', d.key, 'Applied edition ' + row.version + ' on the replica.',
					undefined, undefined, row.version);
				copied.stockKey = d.key;
				copied.kitPart = row.kitPart;
				copied.completesService = true;
				if (!this.plan.sync && !call?.paired) return;
				const dropsAck = this.run.engine.linkLoss.drops(String(target), String(source));
				this.at(slot.end + hop, () => {
					const loss = this.interrupted(slot.end, target, source);
					if (loss) return timeout(true, loss);
					if (dropsAck) return timeout(true, { kind: 'link', at: this.now, from: target, to: source, departed: slot.end, due: this.now });
					if (call?.pair) call.pair.ack = this.now;
					this.mark(source, 'reply', d.key, 'Replica confirmed v' + row.version, target).completesService = true;
					this.returnTo(d, pad, source, row, 'primary', false, call);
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
		call?: PendingCall,
	) {
		const version = row?.version ?? 0;
		this.cross(d, source, pad, () => {
			const reply = this.mark(
				pad,
				'reply',
				d.key,
				echoed
					? 'Echo the incoming pallet without touching storage.'
					: version
						? 'Return edition ' + version + '.'
						: via === 'cache' ? (d.put ? 'Save still needs the origin.' : 'Cache miss.') : 'Record missing.',
				source,
			);
			if (!d.put && row) {
				reply.kitPart = row.kitPart;
				reply.cargo = this.cargo(row.contents);
				reply.version = row.version;
			}
			// The store confirms the committed revision to this processor.
			// A blocked client link can still prevent the receipt reaching its
			// caller. An echo has the same payload but never committed it.
			if (d.put && row && !echoed) {
				reply.stage = 'Save receipt';
				reply.version = version;
				reply.text = 'Save receipt · edition ' + version + '.';
			}
			if (call) return call.finish({ source, row, via });
			this.deliver(d, pad, source, row, via, echoed);
		}, mark => this.rejectCall(d, mark, call), this.now, d.put ? undefined : this.cargo(row?.contents));
	}
	private replyOpen(d: Demand, pad: number, delivered?: (ok: boolean, mark: Mark) => void) {
		if (this.plan.replies) return true;
		const stopped = this.mark(pad, 'drop', d.key, 'Reply blocked at the app.');
		stopped.routeFault = { kind: 'reply', pad };
		this.blocked.set(d, stopped);
		delivered?.(false, stopped);
		return false;
	}
	private deliverRefusal(d: Demand, pad: number, delivered?: (ok: boolean, mark: Mark) => void) {
		if (!this.replyOpen(d, pad, delivered)) return;
		this.homeward(d, pad, (from) => {
			const mark = this.mark(0, 'reply', d.key, 'Edit refused before saving. The original is intact.', from);
			mark.stage = 'Refused';
			mark.roundTripMs = this.now - d.at;
			this.refusals.set(d, mark);
			delivered?.(true, mark);
		}, mark => { this.blocked.set(d, mark); delivered?.(false, mark); });
	}
	private deliver(
		d: Demand, pad: number, source: number, row: RecordItem | undefined,
		via: Supply, echoed: boolean, delivered?: (ok: boolean, outcome: Mark) => void,
	) {
		const version = row?.version ?? 0;
		if (!this.replyOpen(d, pad, delivered)) return;
		this.homeward(d, pad, (from) => {
			if (d.put && row && !echoed) {
				this.confirmed.push(d);
				if (this.remote.has(d)) {
					this.stats.synced++;
					const applied = this.stores[1].primary.get(this.address(d));
					if (applied) this.appliedAtReply.set(d, applied);
				} else if (source === (this.load.primary ?? 2) && this.failed(0)) this.stats.lost++;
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
				from,
				undefined,
				version,
			);
			if (!d.put && row) {
				mark.kitPart = row.kitPart;
				mark.cargo = this.cargo(row.contents);
			}
			const reading: Reading = {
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
				host: pad,
			};
			this.received.push(reading);
			this.observer?.deliver(reading);
			delivered?.(true, mark);
		}, mark => { this.blocked.set(d, mark); delivered?.(false, mark); }, d.put ? undefined : this.cargo(row?.contents));
	}
	private failover() {
		const leaseUntil = this.now + 60;
		if (this.pair) {
			this.pair.lostAt = this.now;
			this.pair.leaseUntil = leaseUntil;
		}
		this.mark(this.diskPad(0), 'off', 0, 'Lost contact with the writer.');
		for (const d of this.confirmed) if (!this.remote.has(d)) this.stats.lost++;
		if (!this.plan.promote) return;
		this.at(this.plan.fence ? leaseUntil : this.now + 5, () => {
			this.writer = 1;
			if (this.pair) this.pair.promotedAt = this.now;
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
	/** Inspect committed data without exposing the mutable index or issuing a read. */
	storedRows(disk: number) {
		return Array.from(this.stores[disk].primary.values(), row => ({ ...row }));
	}
	finish() {
		this.run.finish();
		return this;
	}
}
