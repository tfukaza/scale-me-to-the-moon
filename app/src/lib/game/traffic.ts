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
	/** The machine whose connection or worker the packet is waiting for, when that is not `node` itself. */
	waitsAt?: string;
}
export interface TrafficView {
	readonly legs: readonly TrafficLeg[];
	readonly stays: readonly TrafficStay[];
	/** The simulated time up to which entries are complete. */
	readonly now: number;
	/** The records of floors mounted on this one, already in this floor's machine ids and on its clock. */
	readonly mounted?: readonly TrafficView[];
}
type Entry = TrafficLeg | TrafficStay;
const endOf = (e: Entry) => ('t1' in e ? e.t1 : e.end);

/** Models without their own cable timing move a message across a cable in about the time a web hop takes. */
export const messageHopMs = 4;

/** How long finished entries stay readable behind the latest simulated time, so playback can catch up. */
export const trafficRetentionMs = 2500;
const entryCap = 12000;

export class Traffic implements TrafficView {
	readonly legs: TrafficLeg[] = [];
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

	/** An id for a message that is not a customer request, such as a cache fill or a replication batch. */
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
	leg(packet: Packet, from: string, to: string, t0: number, t1: number, reply = false) {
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
		leg.lost = false;
		this.legs.push(leg);
		this.latest.set(packet.id, leg);
		this.added();
		return leg;
	}

	/** Time at machine `node`: waiting from `arrive`, served from `start`, done at `end`. */
	stay(packet: Packet, node: string, arrive: number, start = arrive, end = start,
		options?: { rejected?: boolean; waitsAt?: string }) {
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
		this.stays.push(stay);
		this.latest.set(packet.id, stay);
		this.added();
		return stay;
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
	}

	/** The queued packet left its queue at `at`, e.g. taken by a worker. */
	dequeue(id: number, at: number) {
		const stay = this.queued.get(id);
		if (!stay) return;
		this.queued.delete(id);
		this.settle(stay, at);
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

	/** Entries are complete up to `at`. */
	advance(at: number) {
		if (at > this.now) this.now = at;
	}

	/** Forgets every entry, e.g. when a run restarts on another board. */
	clear() {
		for (const leg of this.legs) this.spareLegs.push(leg);
		for (const stay of this.stays) this.spareStays.push(stay);
		this.legs.length = this.stays.length = 0;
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
		const n = Math.min(count, entries.length);
		for (let i = 0; i < n; i++) this.release(entries[i], spare);
		entries.copyWithin(0, n);
		entries.length -= n;
	}

	private release<E extends Entry>(entry: E, spare: E[]) {
		if (this.latest.get(entry.id) === entry) this.latest.delete(entry.id);
		spare.push(entry);
	}
}

/** `view` together with the records of the floors mounted on it. It stays live: it reads `view` each time. */
export function withMounted(view: TrafficView, mounted: readonly TrafficView[]): TrafficView {
	return {
		get legs() { return view.legs; },
		get stays() { return view.stays; },
		get now() { return view.now; },
		mounted,
	};
}

/** Packet ids of one mounted floor are set apart from every other floor's by a multiple of this. */
const mountedIdSpan = 2 ** 32;
/** Machine and cable names a mounted record keeps before it starts over. */
const keptNames = 8192;

/** Where a mounted floor's clock sits on its host's: its moment `since` is the host's `at`, and its ms last `scale` host ms. */
export interface MountTime {
	since: number;
	at: number;
	scale: number;
}

/** How a mounted floor's record reads on the board drawn for it, when the two name machines differently. */
export interface MountNames {
	/** The board's machine for the record's machine `id`. Nothing when the board does not draw it. */
	node(id: string): string | undefined;
	/** Machines the board draws between two machines of the record, in order, e.g. a balancer before the apps. */
	between?(from: string, to: string): readonly string[] | undefined;
}

/**
 * The records of several floors that stand on a larger one, e.g. the bays of the Everything Floor. Each floor
 * keeps its own record on its own clock; an assembly copies what is still to play into the host's machine ids and
 * onto the host's clock. It is assembled when a floor has played on, and never while the floors stand still.
 */
export class MountedTraffic implements TrafficView {
	readonly legs: TrafficLeg[] = [];
	readonly stays: TrafficStay[] = [];
	now = 0;
	private readonly spareLegs: TrafficLeg[] = [];
	private readonly spareStays: TrafficStay[] = [];
	/** Names built once and kept between assemblies: `prefix + id`, and `from>to` for a cable. */
	private readonly names = new Map<string, Map<string, string>>();
	private readonly cables = new Map<string, Map<string, string>>();
	private named = 0;
	private readonly path: string[] = [];

	/** Starts an assembly. The entries of the last one go back to the pool. */
	begin() {
		for (const leg of this.legs) this.spareLegs.push(leg);
		for (const stay of this.stays) this.spareStays.push(stay);
		this.legs.length = this.stays.length = 0;
		// Floors that keep making machines, such as a cluster starting Pods, would otherwise name them for ever.
		if (this.named > keptNames) {
			this.names.clear();
			this.cables.clear();
			this.named = 0;
		}
		this.now = 0;
	}

	/**
	 * Adds a floor's entries that end at or after `time.since` on its own clock. Its machines appear under `prefix`
	 * and `slot` (a whole number from 0, one per floor) keeps its packet ids apart from the other floors'.
	 */
	add(view: TrafficView, prefix: string, slot: number, time: MountTime, names?: MountNames) {
		const base = (slot + 1) * mountedIdSpan, { since, at, scale } = time;
		const path = this.path, own = this.under(this.names, prefix);
		if (!names) {
			// A floor whose machines keep their names keeps its cables too: each is named once, by the floor's own id.
			const cables = this.under(this.cables, prefix);
			for (const from of view.legs) {
				if (from.t1 < since) continue;
				const a = this.name(own, prefix, from.from), b = this.name(own, prefix, from.to);
				let cable = cables.get(from.cable);
				if (cable === undefined) {
					cables.set(from.cable, cable = a + '>' + b);
					this.named++;
				}
				const t0 = at + (from.t0 - since) * scale;
				this.leg(from, base, a, b, cable, t0, t0 + (from.t1 - from.t0) * scale);
			}
		} else for (const from of view.legs) {
			if (from.t1 < since) continue;
			const first = names.node(from.from), last = names.node(from.to);
			if (first === undefined || last === undefined) continue;
			path.length = 0;
			path.push(this.name(own, prefix, first));
			const between = names.between?.(from.from, from.to);
			if (between) for (const id of between) path.push(this.name(own, prefix, id));
			path.push(this.name(own, prefix, last));
			// A crossing the board draws through other machines is split evenly between its cables. A reply
			// crosses them backwards.
			const hops = path.length - 1, t0 = at + (from.t0 - since) * scale, each = (from.t1 - from.t0) * scale / hops;
			for (let hop = 0; hop < hops; hop++) {
				const cable = from.reply ? hops - 1 - hop : hop, a = path[cable], b = path[cable + 1];
				this.leg(from, base, a, b, this.name(this.under(this.cables, a), a + '>', b), t0 + each * hop, t0 + each * (hop + 1));
			}
		}
		for (const from of view.stays) {
			if (from.end < since) continue;
			const node = names ? names.node(from.node) : from.node;
			if (node === undefined) continue;
			const waitsAt = from.waitsAt === undefined ? undefined : names ? names.node(from.waitsAt) : from.waitsAt;
			const stay = this.spareStays.pop() ?? ({} as TrafficStay);
			stay.id = from.id + base;
			stay.kind = from.kind;
			stay.key = from.key;
			stay.node = this.name(own, prefix, node);
			stay.arrive = at + (from.arrive - since) * scale;
			stay.start = at + (from.start - since) * scale;
			stay.end = at + (from.end - since) * scale;
			stay.rejected = from.rejected;
			stay.lost = from.lost;
			stay.waitsAt = waitsAt === undefined ? undefined : this.name(own, prefix, waitsAt);
			this.stays.push(stay);
		}
		this.now = Math.max(this.now, at + (view.now - since) * scale);
	}

	private leg(from: TrafficLeg, base: number, a: string, b: string, cable: string, t0: number, t1: number) {
		const leg = this.spareLegs.pop() ?? ({} as TrafficLeg);
		leg.id = from.id + base;
		leg.kind = from.kind;
		leg.key = from.key;
		leg.from = a;
		leg.to = b;
		leg.cable = cable;
		leg.t0 = t0;
		leg.t1 = t1;
		leg.reply = from.reply;
		leg.lost = from.lost;
		this.legs.push(leg);
	}

	private under(known: Map<string, Map<string, string>>, first: string) {
		let under = known.get(first);
		if (!under) known.set(first, under = new Map());
		return under;
	}

	/** `first + second`, built once. */
	private name(under: Map<string, string>, first: string, second: string) {
		let name = under.get(second);
		if (name === undefined) {
			under.set(second, name = first + second);
			this.named++;
		}
		return name;
	}
}
