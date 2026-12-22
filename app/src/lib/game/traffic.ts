/**
 * The shared record of where every simulated request, reply, job and background message is. Every model writes
 * to one of these instead of keeping its own counters; the floor renderer only reads it.
 *
 * A packet's life is a chain of entries: a `leg` while it crosses a cable and a `stay` while it is at a machine.
 * A stay splits into waiting (`arrive` → `start`) and service (`start` → `end`). All times are simulated ms.
 */
export type PacketKind = 'read' | 'edit' | 'author' | 'job' | 'background';
export interface Packet {
	readonly id: number;
	readonly kind: PacketKind;
	/** The record or job key, so the floor can tell packets for the same data apart. */
	readonly key?: number | string;
}
export interface TrafficLeg {
	id: number;
	kind: PacketKind;
	key: number | string;
	/** `from>to`, the id the floor uses for the cable. */
	cable: string;
	from: string;
	to: string;
	t0: number;
	t1: number;
	reply: boolean;
	cargo?: string;
	lost: boolean;
}
export interface TrafficStay {
	id: number;
	kind: PacketKind;
	key: number | string;
	node: string;
	arrive: number;
	/** `Infinity` while the packet is still waiting for service it has not been granted yet. */
	start: number;
	/** `Infinity` while the packet is still waiting or being served for an unknown time. */
	end: number;
	rejected: boolean;
	lost: boolean;
	/** The caller holds this request until its connection is free. Further waiting is at the store. */
	waitsAt?: { readonly node: string; readonly until: number };
	store?: StoreStroke;
	/** A pool wait below the caller's Query. */
	query?: { cell: number; storey: number };
	/** CPU and row-lock timing, which can overlap the disk stroke. */
	sql?: { cpu?: number; processed?: number; locked?: number; ready?: number };
}

/** Where the packet waits at the playhead. A single query can queue at both the pool and the database. */
export function waitingAt(stay: TrafficStay, now: number) {
	if (now < stay.arrive || now >= stay.start || now >= stay.end) return;
	return stay.waitsAt && now < stay.waitsAt.until ? stay.waitsAt.node : stay.node;
}

export interface StoreLoad {
	readonly key: number;
	readonly version: number;
	readonly part?: string;
}

export interface StoreWork {
	/** Performance at admission, retained if the player upgrades during the trip. */
	readonly level: number;
	readonly operation: 'read' | 'write' | 'copy' | 'delete';
	readonly load?: StoreLoad;
}

export interface StoreStroke extends StoreWork {
	readonly plannedEnd: number;
	/** Duration of each lift transfer when the station records it separately from work at the spindle. */
	readonly transit?: number;
	result?: StoreLoad;
}
export interface TrafficView {
	readonly legs: readonly TrafficLeg[];
	readonly stays: readonly TrafficStay[];
	/** The simulated time up to which entries are complete. */
	readonly now: number;
	/** Trays crossing server platforms' modules: each walk's cells and times, by the platform it crosses. */
	readonly walks?: readonly TrafficWalk[];
}
/** One request's walk across a platform's modules, in the module grid's trace shape. */
export interface TrafficWalk {
	readonly node: string;
	readonly trace: import('./resources/module-grid').Trace;
}
type Entry = TrafficLeg | TrafficStay;
const endOf = (e: Entry) => ('t1' in e ? e.t1 : e.end);

/** Models without their own cable timing move a message across a cable in about the time a web hop takes. */
export const messageHopMs = 4;

/** Equal inbound and outbound transfers share the reserved service window.
 * A long query spends the remaining time working inside the store. */
export function storeTransitMs(start: number, end: number) {
	return Math.min(12, (end - start) / 2);
}

/** How long finished entries stay readable behind the latest simulated time, so playback can catch up. */
const trafficRetentionMs = 2500;
const entryCap = 12000;
/** Platform walks kept for playback. */
const walkCap = 400;
/** However many trays wait for their platforms, the record holds no more walks than this. */
const walkLimit = 4000;

export class Traffic implements TrafficView {
	readonly legs: TrafficLeg[] = [];
	readonly walks: TrafficWalk[] = [];
	readonly stays: TrafficStay[] = [];
	now = 0;
	/** Messages sent on each cable in the last metered interval. */
	flow = new Map<string, number>();
	/** Replies carried on each cable in the last metered interval. */
	replyFlow = new Map<string, number>();
	private pendingFlow = new Map<string, number>();
	private pendingReplies = new Map<string, number>();
	private readonly latest = new Map<number, Entry>();
	private readonly queued = new Map<number, TrafficStay>();
	private readonly spareLegs: TrafficLeg[] = [];
	private readonly spareStays: TrafficStay[] = [];
	private nextBackground = -1;
	private nextPrune = 512;

	constructor(private readonly retainMs = trafficRetentionMs) {}

	/** An id for a message that is not a customer request, such as a cache fill or a row a trigger copies. */
	background(): Packet {
		return { id: this.nextBackground--, kind: 'background' };
	}

	/** A separate physical piece of the same customer message. */
	fragment(packet: Packet): Packet {
		return { ...packet, id: this.nextBackground--, key: packet.id };
	}

	get nextMessageId() { return this.nextBackground; }
	restoreMessageIds(next: number | undefined) {
		if (next !== undefined && Number.isSafeInteger(next) && next < 0) this.nextBackground = next;
	}

	/** One crossing of cable `from>to`, sent at `t0` and delivered at `t1`. */
	leg(packet: Packet, from: string, to: string, t0: number, t1: number, reply = false, cargo?: string) {
		const leg = this.spareLegs.pop() ?? ({} as TrafficLeg);
		leg.id = packet.id;
		leg.kind = packet.kind;
		leg.key = packet.key ?? 0;
		leg.cable = from + '>' + to;
		leg.from = from;
		leg.to = to;
		leg.t0 = t0;
		leg.t1 = Math.max(t0, t1);
		leg.reply = reply;
		leg.cargo = cargo;
		leg.lost = false;
		this.legs.push(leg);
		this.latest.set(packet.id, leg);
		this.added();
		return leg;
	}

	/** Time at machine `node`: waiting from `arrive`, served from `start`, done at `end`. */
	stay(packet: Packet, node: string, arrive: number, start = arrive, end = start,
		options?: { rejected?: boolean; waitsAt?: TrafficStay['waitsAt']; store?: StoreWork; plannedEnd?: number }) {
		const stay = this.spareStays.pop() ?? ({} as TrafficStay);
		stay.id = packet.id;
		stay.kind = packet.kind;
		stay.key = packet.key ?? 0;
		stay.node = node;
		stay.arrive = arrive;
		stay.start = Math.max(arrive, start);
		stay.end = Math.max(stay.start, end);
		stay.rejected = !!options?.rejected;
		stay.lost = stay.rejected;
		stay.waitsAt = options?.waitsAt;
		stay.query = undefined;
		stay.sql = undefined;
		stay.store = options?.store && end > start ? { ...options.store, plannedEnd: options.plannedEnd ?? end } : undefined;
		this.stays.push(stay);
		this.latest.set(packet.id, stay);
		this.added();
		return stay;
	}

	/** The station has answered, before the request starts its return trip. */
	storeResult(id: number, result: StoreLoad) {
		const stay = this.latest.get(id);
		if (stay && 'store' in stay && stay.store) stay.store.result = result;
	}

	/** Keep unfinished visits and crossings. The trays themselves already live in the station and event queue. */
	saveActive(now: number) {
		return { stays: this.stays.filter(s => s.end > now), legs: this.legs.filter(l => l.t1 >= now) };
	}

	restoreActive(active: ReturnType<Traffic['saveActive']>, now: number) {
		this.now = now;
		for (const leg of active.legs) {
			this.legs.push(leg);
			this.latest.set(leg.id, leg);
		}
		for (const stay of active.stays) {
			// JSON encodes the unknown times of queued requests as null.
			stay.start ??= Infinity;
			stay.end ??= Infinity;
			if (stay.end === Infinity) this.queued.set(stay.id, stay);
			this.stays.push(stay);
			this.latest.set(stay.id, stay);
		}
	}

	/** Reattach the live view so the next admission, lift or step updates the same record the floor paints. */
	restoreWalk(walk?: { node: string; view: TrafficWalk['trace'] }) {
		if (!walk || Number.isFinite(walk.view.end)) return;
		const trace = walk.view;
		trace.end = Infinity;
		const last = trace.steps.at(-1);
		if (last) {
			last.start ??= Infinity;
			last.moved ??= Infinity;
			last.worked ??= Infinity;
			last.end ??= Infinity;
			if (last.call) {
				last.call.liftAt ??= Infinity;
				last.call.resume ??= Infinity;
			}
		}
		this.walk(walk.node, trace);
	}

	/** Grants service to a stay that was waiting with an unknown start, or closes one with an unknown end. */
	settle(stay: TrafficStay, start: number, end = start) {
		stay.start = Math.max(stay.arrive, start);
		stay.end = Math.max(stay.start, end);
	}

	/**
	 * For models that only know when a packet leaves a machine: if its last entry is a leg into `node`, records
	 * its time at `node` from that arrival until `at`.
	 */
	stayBefore(packet: Packet, node: string, at: number) {
		const last = this.latest.get(packet.id);
		if (!last || !('t1' in last) || last.t1 >= at) return;
		// A reply crosses its cable backwards, arriving at the cable's `from` end.
		if ((last.reply ? last.from : last.to) === node) this.stay(packet, node, last.t1, last.t1, at);
	}

	/** The packet waits in `node`'s queue from `at` until `dequeue`. Does nothing if it is already queued. */
	enqueue(packet: Packet, node: string, at: number) {
		if (!this.queued.has(packet.id)) this.queued.set(packet.id, this.stay(packet, node, at, Infinity, Infinity));
		return this.queued.get(packet.id)!;
	}

	/** The machine starts on the queued packet at `at`, and holds it until `dequeue`. */
	serve(id: number, at: number) {
		const stay = this.queued.get(id);
		if (stay && stay.start > at) stay.start = Math.max(stay.arrive, at);
	}

	/** The queued packet left the machine at `at`: taken from its queue by a worker, or done with after `serve`. */
	dequeue(id: number, at: number) {
		const stay = this.queued.get(id);
		if (!stay) return;
		this.queued.delete(id);
		this.settle(stay, Math.min(stay.start, at), at);
	}

	queuedStay(id: number) { return this.queued.get(id); }

	activeStay(id: number) {
		const entry = this.latest.get(id);
		return entry && 'start' in entry ? entry : undefined;
	}

	startDisk(id: number, at: number, end: number, work: StoreWork, transit: number) {
		const stay = this.queued.get(id);
		if (!stay) return;
		this.queued.delete(id);
		this.settle(stay, at, end);
		stay.store = { ...work, plannedEnd: end, transit };
	}

	isQueued(id: number) { return this.queued.has(id); }

	/**
	 * Records one call from `from` to `to` and its reply: out along the cable, `serviceMs` at `to`, and back.
	 * Returns when the reply is back at `from`.
	 */
	visit(packet: Packet, from: string, to: string, at: number, serviceMs = 10) {
		const cable = from + '>' + to;
		this.count(cable);
		this.leg(packet, from, to, at, at + messageHopMs);
		const done = at + messageHopMs + serviceMs;
		this.stay(packet, to, at + messageHopMs, at + messageHopMs, done);
		this.countReply(cable);
		this.leg(packet, from, to, done, done + messageHopMs, true);
		return done + messageHopMs;
	}

	/**
	 * Records a whole round trip for a model that decides a request's path at once: out along `path`, a stay of
	 * `serviceMs` at each machine after the first, and back as replies. Returns when the reply reaches `path[0]`.
	 */
	trip(packet: Packet, path: readonly string[], at: number, serviceMs = 10, lost = false) {
		let t = at;
		for (let i = 1; i < path.length; i++) {
			this.count(path[i - 1] + '>' + path[i]);
			this.leg(packet, path[i - 1], path[i], t, t + messageHopMs);
			t += messageHopMs;
			this.stay(packet, path[i], t, t, t + serviceMs);
			t += serviceMs;
		}
		if (lost) {
			this.end(packet.id, t, true);
			return t;
		}
		for (let i = path.length - 1; i > 0; i--) {
			this.countReply(path[i - 1] + '>' + path[i]);
			this.leg(packet, path[i - 1], path[i], t, t + messageHopMs, true);
			t += messageHopMs;
		}
		this.end(packet.id, t, false);
		return t;
	}

	/** The packet finished at `at`. A lost packet's last entry is cut short there and marked lost. */
	end(id: number, at: number, lost: boolean) {
		this.dequeue(id, at);
		const last = this.latest.get(id);
		this.latest.delete(id);
		if (!last || !lost) return;
		last.lost = true;
		if ('t1' in last) {
			if (last.t1 > at) last.t1 = Math.max(last.t0, at);
		} else {
			if (last.start > at) last.start = Math.max(last.arrive, at);
			if (last.end > at) last.end = Math.max(last.start, at);
		}
	}

	/** Counts a message on cable `cable` toward the current interval's meter. */
	count(cable: string) {
		this.pendingFlow.set(cable, (this.pendingFlow.get(cable) ?? 0) + 1);
	}

	countReply(cable: string) {
		this.pendingReplies.set(cable, (this.pendingReplies.get(cable) ?? 0) + 1);
	}

	/** Publishes the meters for the interval that just ended and starts the next one. */
	roll() {
		const flow = this.flow, replies = this.replyFlow;
		flow.clear();
		replies.clear();
		this.flow = this.pendingFlow;
		this.replyFlow = this.pendingReplies;
		this.pendingFlow = flow;
		this.pendingReplies = replies;
	}

	/** The counts of the interval under way, which `roll()` has not published yet, and the next background id. */
	counting() {
		return { flow: [...this.pendingFlow], replies: [...this.pendingReplies], background: this.nextBackground };
	}

	/**
	 * Restores the published meters, e.g. from a saved game. With `counting`, also the counts of the interval
	 * under way, and background ids carry on where the saved run left off.
	 */
	restoreMeters(flow: Iterable<[string, number]>, replies: Iterable<[string, number]>, counting?: ReturnType<Traffic['counting']>) {
		this.flow = new Map(flow);
		this.replyFlow = new Map(replies);
		this.pendingFlow = new Map(counting?.flow);
		this.pendingReplies = new Map(counting?.replies);
		this.restoreMessageIds(counting?.background);
	}

	/**
	 * A request reaches a platform and will cross its modules. Its trace is filled in as the walk goes on. Past the cap
	 * the oldest finished trays are forgotten first: one still on its platform, or waiting for it, stays on record.
	 */
	walk(node: string, trace: TrafficWalk['trace']) {
		const before = this.now - this.retainMs;
		let write = 0, finished = 0;
		for (const w of this.walks) {
			if (w.trace.end < before) continue;
			if (w.trace.end <= this.now) finished++;
			this.walks[write++] = w;
		}
		this.walks.length = write;
		let drop = Math.max(finished - walkCap, 0);
		if (drop || write >= walkLimit) {
			const hard = Math.max(write - walkLimit + 1, 0);
			write = 0;
			for (let read = 0; read < this.walks.length; read++) {
				const w = this.walks[read];
				if (read < hard || (drop && w.trace.end <= this.now && drop--)) continue;
				this.walks[write++] = w;
			}
			this.walks.length = write;
		}
		this.walks.push({ node, trace });
	}

	/** Entries are complete up to `at`. */
	advance(at: number) {
		if (at > this.now) this.now = at;
	}

	/** Forgets every entry, e.g. when a run restarts on another board. */
	clear() {
		for (const leg of this.legs) this.spareLegs.push(leg);
		for (const stay of this.stays) this.spareStays.push(stay);
		this.legs.length = this.stays.length = this.walks.length = 0;
		this.latest.clear();
		this.queued.clear();
		this.flow.clear();
		this.replyFlow.clear();
		this.pendingFlow.clear();
		this.pendingReplies.clear();
		this.now = 0;
	}

	private added() {
		if (this.legs.length + this.stays.length < this.nextPrune) return;
		this.prune(this.now - this.retainMs);
		const size = this.legs.length + this.stays.length;
		if (size > entryCap) {
			this.drop(this.legs, this.spareLegs, Math.ceil((size - entryCap / 2) * this.legs.length / size));
			this.drop(this.stays, this.spareStays, Math.ceil((size - entryCap / 2) * this.stays.length / size));
		}
		this.nextPrune = Math.max(512, 2 * (this.legs.length + this.stays.length));
	}

	private prune(before: number) {
		this.compact(this.legs, this.spareLegs, before);
		this.compact(this.stays, this.spareStays, before);
	}

	private compact<E extends Entry>(entries: E[], spare: E[], before: number) {
		let write = 0;
		for (let read = 0; read < entries.length; read++) {
			const entry = entries[read];
			if (endOf(entry) < before) this.release(entry, spare);
			else entries[write++] = entry;
		}
		entries.length = write;
	}

	/** Drops the oldest entries when a flood outruns the retention window. */
	private drop<E extends Entry>(entries: E[], spare: E[], count: number) {
		// A long wait can outlive thousands of later visits. Its slot still belongs to the station.
		let write = 0;
		for (const entry of entries) {
			if (count > 0 && endOf(entry) <= this.now) {
				this.release(entry, spare);
				count--;
			} else entries[write++] = entry;
		}
		entries.length = write;
	}

	private release<E extends Entry>(entry: E, spare: E[]) {
		if (this.latest.get(entry.id) === entry) this.latest.delete(entry.id);
		if (this.queued.get(entry.id) === entry) this.queued.delete(entry.id);
		spare.push(entry);
	}
}
