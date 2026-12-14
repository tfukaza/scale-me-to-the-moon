import { messageHopMs } from '../game/traffic';
import { Engine } from '../game/engine/engine';
import { BrokerQueue, QueueLine, type Delivery } from '../game/resources/broker';
import { admitToBuffer, fifo, type Discipline } from '../game/work-queue';
import { fill, lookup } from '../game/resources/cache';
import { RowStore } from '../game/resources/rows';
// Fixed costs of staging a tray, serialization, and reception. Only the middle
// four milliseconds of each send belong to the fiber, regardless of placement.
export const timings = {
	dock: 24,
	receive: 8,
	sort: 16,
	unload: 20,
	pack: 14,
	relay: 12,
	collect: 14,
	upstream: 16,
	stage: 18,
	copy: 206,
	purge: 28,
	apply: 10,
};
const ingress = timings.dock + messageHopMs + timings.receive;
const routed = timings.sort + messageHopMs + timings.unload;
const response = timings.pack + messageHopMs + timings.relay + messageHopMs + timings.collect;
const fetchMs = timings.upstream + messageHopMs + timings.stage;
export type Machine = 'empty' | 'primary' | 'replica' | 'edge';
export type Track = 'none' | 'copy' | 'purge' | 'fetch';
export type Side = 0 | 1;
export type Ticket = 'write' | 'read' | 'editor' | 'diamond' | 'orange' | 'save0' | 'save1';
export interface Layout {
	pads: [Machine, Machine];
	paths: Partial<Record<Ticket, Side>>;
	track: Track;
	policy: Discipline;
	turns?: boolean[];
}
export interface Item {
	key: number;
	version: number;
}
export interface Order extends Item {
	at: number;
	write?: boolean;
	editor?: boolean;
	urgent?: boolean;
	limit: number;
	min?: number;
}
export interface Level {
	title: string;
	intro: string;
	lesson: string;
	hint: string;
	start: Layout;
	machines: Machine[];
	links: Track[];
	orders: Order[];
	interval?: number;
	buffer?: number;
	records: Item[];
	duration: number;
}
export const names = {
	diamond: 'Read ◆',
	orange: 'Read ●',
	read: 'Read',
	write: 'Write',
	editor: 'Editor',
	save0: 'Save ◆',
	save1: 'Save ●',
};
export const machines = { empty: 'Empty pad', primary: 'PostgreSQL', replica: 'Read replica', edge: 'CDN cache' };
export const tracks = { none: 'No link', copy: 'Copy', purge: 'Purge', fetch: 'Fetch' };
export function ticketName(o: Order, decks: boolean) {
	return o.urgent ? 'Rush' : decks ? 'Regular' : o.editor ? 'Editor' : o.write ? 'Write' : 'Read';
}
export const policies = { fifo: 'Arrival order', strict: 'Rush first', weighted: 'Pickup wheel' };
export function ticket(paths: Layout['paths'], o: Order): Ticket {
	const special: Ticket = o.write
		? o.key === 0
			? 'save0'
			: 'save1'
		: o.editor
			? 'editor'
			: o.key === 0
				? 'diamond'
				: 'orange';
	return special in paths ? special : o.write ? 'write' : 'read';
}
interface Job extends Delivery {
	order: Order;
}
export type Leg = 'arrive' | 'sort' | 'forward' | 'wait' | 'service' | 'return' | 'miss' | 'fill' | 'done';
export interface Tray {
	order: Order;
	id: number;
	side: Side;
	stage: Leg;
	start: number;
	end: number;
	actual: number;
	reason: string;
	turn: number;
	/** Ticket at the front of the other eligible line during a contested dispatch. */
	passed?: number;
	queued: number;
	fetched: boolean;
	dispatched: number;
	droppedAt?: number;
	landing: Side;
}
export function dispatchWait(t: Tray) {
	return t.dispatched - t.order.at - ingress;
}
export interface Transfer extends Item {
	at: number;
	end: number;
	remove: boolean;
	done: boolean;
}
type Event =
	| { act: 'admit' | 'complete' | 'home' | 'arrive' | 'refill'; tray: Tray }
	| { act: 'dispatch' }
	| { act: 'transfer'; item: Transfer };
type Stored = { key: number; version: number; expires: number };
const rack = () => new RowStore<Stored>({ id: 'key', group: 'key', order: [], buckets: 1 });
export class Yard {
	readonly engine: Engine<Event>;
	readonly trays: Tray[] = [];
	readonly transfers: Transfer[] = [];
	readonly line = new QueueLine();
	readonly shelves: Item[][] = [[], []];
	readonly overflowAt = [-Infinity, -Infinity];
	readonly waiting: Tray[][] = [[], []];
	readonly busy: (Tray | undefined)[] = [undefined, undefined];
	private readonly stores = [rack(), rack()];
	private readonly copies = new Map<number, Stored>();
	private readonly broker: BrokerQueue<Job>;
	private dispatchAt = 0;
	private pending = false;
	get nextTurn() {
		return this.broker.nextTurn;
	}
	get nextPickup() {
		if (this.pending) return this.dispatchAt;
		let soonest = Infinity;
		for (const t of this.trays) if (t.stage === 'arrive') soonest = Math.min(soonest, t.end);
		return Math.max(this.dispatchAt, soonest);
	}
	routed?: Tray;
	readonly racks: Job[][] = [[], []];
	readonly decks = [new QueueLine(), new QueueLine()];
	private readonly seen = new Map<number, Tray>();
	readonly result = {
		good: 0,
		bad: 0,
		overflow: '',
		late: 0,
		stale: 0,
		hits: 0,
		peak: 0,
		first: '',
		last: '',
		lastAt: -Infinity,
	};
	constructor(
		readonly level: Level,
		readonly layout: Layout,
		seed = 7143,
	) {
		this.engine = new Engine<Event>({ open() {}, close() {}, handle: (at, e) => this.handle(at, e) }, seed, {
			durationMs: level.duration,
		});
		this.broker = new BrokerQueue({
			capacity: 32,
			policy: { ...fifo, discipline: layout.policy, preferred: 'urgent', turns: layout.turns },
			ack: 'commit',
			deliveries: 1,
		});
		for (const deck of this.decks) deck.policy = this.broker.rules.policy;
		for (const row of level.records) {
			if (layout.pads[0] === 'primary') this.put(0, row, 0);
			if (layout.pads[1] === 'replica' && layout.track === 'copy' && layout.pads[0] === 'primary')
				this.put(1, row, 0);
		}
		for (const order of level.orders) {
			const tray: Tray = {
				order,
				id: this.engine.allocateId(),
				side: layout.paths[ticket(layout.paths, order)] ?? 0,
				stage: 'arrive',
				start: order.at,
				end: order.at + ingress,
				actual: 0,
				reason: '',
				turn: -1,
				queued: 0,
				fetched: false,
				dispatched: Infinity,
				landing: 0,
			};
			this.trays.push(tray);
			this.seen.set(tray.id, tray);
			this.engine.schedule(tray.end, { act: 'admit', tray });
		}
	}
	private put(side: Side, r: Item, at: number) {
		const record = { key: r.key, version: r.version, expires: Infinity };
		if (this.layout.pads[side] === 'edge') fill(this.copies, r.key, record, at, 2);
		else this.stores[side].seed(record);
		this.display(side);
	}
	private display(side: Side) {
		const out = this.shelves[side];
		out.length = 0;
		const rows = this.layout.pads[side] === 'edge' ? this.copies.values() : this.stores[side].primary.values();
		for (const r of rows) out.push(r);
	}
	private move(t: Tray, stage: Leg, at: number, ms: number, act: 'complete' | 'home' | 'arrive' | 'refill') {
		t.stage = stage;
		t.start = at;
		t.end = at + ms;
		this.engine.schedule(t.end, { act, tray: t });
	}
	private handle(at: number, e: Event) {
		if (e.act === 'transfer') {
			e.item.done = true;
			if (e.item.remove) {
				this.copies.delete(e.item.key);
				this.display(1);
			} else this.put(1, e.item, at);
			return;
		}
		if (e.act === 'dispatch') {
			this.pending = false;
			this.dispatch(at);
			return;
		}
		const t = e.tray,
			o = t.order;
		switch (e.act) {
			case 'admit': {
				t.stage = 'sort';
				t.start = at;
				t.end = Infinity;
				const row = o.urgent ? 1 : 0;
				const delivery: Job = {
					id: t.id,
					key: o.key,
					order: o,
					kind: o.urgent ? 'urgent' : 'regular',
					state: 'waiting',
					attempts: 0,
					eligible: at,
				};
				this.broker.admit(delivery);
				this.racks[row].push(delivery);
				this.decks[row].recordAdmission(at);
				this.decks[row].sample(at, this.broker.rules.capacity, this.racks[row]);
				this.line.recordAdmission(at);
				this.broker.readLine(at, this.line);
				this.dispatch(at);
				break;
			}
			case 'arrive': {
				const side: Side = t.stage === 'miss' ? 0 : t.side;
				const q = this.waiting[side];
				t.landing = side;
				if (!admitToBuffer(q, t, !!this.busy[side], this.level.buffer)) {
					t.droppedAt = this.overflowAt[side] = at;
					t.reason = 'Dropped · buffer full';
					this.result.overflow ||=
						'Ticket ' + t.id + ' dropped at ' + (side ? 'B' : 'A') + ' · buffer full at ' + at + ' ms';
					this.move(t, 'return', at, response, 'home');
					break;
				}
				t.stage = 'wait';
				t.start = at;
				t.end = Infinity;
				this.start(side, at);
				this.result.peak = Math.max(this.result.peak, q.length);
				break;
			}
			case 'complete':
				this.finish(at, t);
				break;
			case 'refill':
				this.put(1, { key: o.key, version: t.actual }, at);
				this.move(t, 'return', at, response, 'home');
				break;
			case 'home': {
				t.stage = 'done';
				t.end = at;
				const ms = at - o.at;
				if (!t.reason && !t.actual) t.reason = 'Empty shelf';
				if (!t.reason && t.actual < (o.min ?? o.version)) {
					t.reason = 'Old copy';
					this.result.stale++;
				}
				if (!t.reason && ms > o.limit) {
					t.reason = 'Late';
					this.result.late++;
				}
				const text =
					ticketName(o, !!this.level.interval) +
					' #' +
					t.id +
					' · ' +
					(t.reason || 'OK') +
					' · ' +
					ms +
					' / ' +
					o.limit +
					' ms';
				this.result.last = text;
				this.result.lastAt = at;
				if (t.reason) {
					this.result.bad++;
					this.result.first ||= text;
				} else this.result.good++;
				break;
			}
		}
	}
	private dispatch(at: number) {
		if (this.pending) return;
		if (at >= this.dispatchAt) {
			const job = this.broker.take(at);
			if (!job) return;
			const t = this.seen.get(job.id)!;
			this.routed = t;
			t.dispatched = at;
			t.queued = dispatchWait(t);
			t.turn = this.broker.lastTurn;
			this.line.recordDispatch(job.id, at);
			const row = t.order.urgent ? 1 : 0;
			if (t.turn >= 0) t.passed = this.racks[1 - row][0].id;
			const deck = this.decks[row];
			if (t.queued > 0) deck.recordDispatch(job.id, at);
			this.racks[row].shift();
			deck.sample(at, this.broker.rules.capacity, this.racks[row]);
			this.broker.settle(job);
			this.broker.readLine(at, this.line);
			this.move(t, 'forward', at, routed, 'arrive');
			this.dispatchAt = at + (this.level.interval ?? 1);
		}
		if (this.broker.depth) {
			this.pending = true;
			this.engine.schedule(this.dispatchAt, { act: 'dispatch' });
		}
	}
	private start(side: Side, at: number) {
		if (this.busy[side]) return;
		const q = this.waiting[side],
			t = q.shift();
		if (!t) return;
		t.queued += at - t.start;
		this.busy[side] = t;
		const machine = this.layout.pads[side];
		this.move(t, 'service', at, machine === 'edge' || machine === 'empty' ? 12 : 60, 'complete');
	}
	private finish(at: number, t: Tray) {
		const side = this.busy[0] === t ? 0 : 1;
		const m = this.layout.pads[side],
			o = t.order;
		this.busy[side] = undefined;
		this.start(side, at);
		if (m === 'empty') t.reason = 'No warehouse';
		else if (o.write) {
			if (m !== 'primary') t.reason = 'Read only';
			else {
				this.put(side, o, at);
				t.actual = o.version;
				const { pads, track } = this.layout;
				if (
					side === 0 &&
					((track === 'copy' && (pads[1] === 'replica' || pads[1] === 'edge')) ||
						(track === 'purge' && pads[1] === 'edge'))
				) {
					const item = {
						at,
						end: at + (track === 'purge' ? timings.purge : timings.copy) + messageHopMs + timings.apply,
						key: o.key,
						version: o.version,
						remove: track === 'purge',
						done: false,
					};
					this.transfers.push(item);
					this.engine.schedule(item.end, { act: 'transfer', item });
				}
			}
		} else if (m === 'edge') {
			const saved = lookup(this.copies, o.key, at);
			if (saved) {
				t.actual = saved.version;
				this.result.hits++;
			} else if (this.layout.track !== 'none' && this.layout.pads[0] === 'primary') {
				t.fetched = true;
				this.move(t, 'miss', at, fetchMs, 'arrive');
				return;
			} else t.reason = 'Cache isolated';
		} else {
			t.actual = this.stores[side].primary.get(o.key)?.version ?? 0;
			if (t.actual && side !== t.side) {
				this.move(t, 'fill', at, fetchMs, 'refill');
				return;
			}
		}
		this.move(t, 'return', at, response, 'home');
	}
	get won() {
		return this.engine.done && this.result.good === this.trays.length;
	}
}
