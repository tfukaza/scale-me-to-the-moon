import { ReturnDelivery } from '../return-delivery';
import { WebTransport } from './web-transport';
import type { RequestLinks } from './request-links';
import type { Connections, InstalledHop } from './connections';
import type { Machine } from './topology';
import type { Outcome, Trace } from './workload';
import type { StoredRecord } from './records';
import type { Traffic } from '../traffic';
import type { LinkLosses } from '../engine/link-loss';

export interface Hop {
	node: string;
	/** End of a reserved service with a separately timed outbound transfer. */
	replyAt?: number;
	/** For a hop to a connection pooler, the database its query is on its way to. */
	store?: string;
	/** For a hop to a database, the machine whose connection pool carries the query: the caller or its pooler. */
	via?: string;
	app?: string;
	reason: string;
}
type Cable = NonNullable<Trace['path']>[number];
/**
 * A row a database saved, on its way over an event cable to a trigger. `depth` counts the triggered saves that led to
 * it; `rows`, on a snapshot, carries every row the database holds instead of one.
 */
export interface RowChange {
	source: string;
	table?: string;
	key: number;
	record: StoredRecord;
	depth: number;
	rows?: Record<number, StoredRecord>;
}
/**
 * What a building reports to the triggers that listen to it, besides its row changes. `down` and `up`: it lost or
 * regained power. `busy` and `calm`: requests waiting at it rose to a trigger's threshold, or fell below it again.
 * `expired` and `evicted`: a cache discarded its copy of `key` because it went stale, or to make room.
 */
export type EventName = 'down' | 'up' | 'busy' | 'calm' | 'expired' | 'evicted';
/** One event on its way to a trigger. `depth` counts the triggered requests that led to it. */
export interface FloorEvent {
	source: string;
	name: EventName;
	key?: number;
	depth: number;
}
export type WebEvent =
	| { kind: 'arrival' | 'processed'; trace: Trace; hop: Hop }
	/** The machine holding the request lost power: the request ends there, with the reason already on it. */
	| { kind: 'failed'; trace: Trace }
	| { kind: 'wire-loss'; trace: Trace }
	/** `miss`: the store answered, without the key it was asked for. */
	| { kind: 'sendReply' | 'reply'; trace: Trace; index: number; miss?: boolean }
	| ({ kind: 'change'; change: RowChange; cable: Cable } & BackgroundLoss)
	| ({ kind: 'event'; event: FloorEvent; cable: Cable } & BackgroundLoss)
	/** Work a machine started for itself, such as a transcode on a worker slot, is due at `node`. */
	| { kind: 'due'; node: string };

interface BackgroundLoss { dropped?: boolean; droppedPacket?: number }

export interface RequestEquipment {
	graph: Connections;
	links: RequestLinks;
	online(id: string, at: number): boolean;
	deadline(trace: Trace): number;
	process(trace: Trace, node: Machine, at: number, hop: Hop): void;
	finish(trace: Trace, at: number, ok: boolean): void;
	schedule(at: number, event: WebEvent): void;
	sent?(cable: string): void;
	release?(t: Trace, at: number): void;
	/** A reply crossed `cable`. `trace` is the request it answers. */
	replied?(cable: InstalledHop, trace?: Trace): void;
	/** The shared record every crossing is written to. */
	traffic?: Traffic;
	linkLoss?: LinkLosses;
}
export type ReplyEvent = Extract<WebEvent, { index: number }>;
type ReplyContext = Pick<ReplyEvent, 'miss'> & { local?: boolean };
type Background = Extract<WebEvent, { cable: InstalledHop }>;
interface Application {
	connect?(t: Trace, caller: Machine, node: Machine, at: number, hop: Omit<Hop, 'node'>): boolean;
	processed(trace: Trace, node: Machine, at: number, hop: Hop): void;
	returned?(trace: Trace, at: number, event: ReplyContext, link: InstalledHop): boolean;
	background?(event: Background, at: number): void;
}

/** Owns admission to links, arrival at equipment and the complete return trip. Installed services
 * decide what the request does after processing. Replies retain the identity of every installation. */
export class RequestPath {
	readonly transport: WebTransport;
	private readonly returns: ReturnDelivery<Trace, InstalledHop, ReplyContext>;
	constructor(private readonly equipment: RequestEquipment, private readonly application: Application) {
		this.transport = new WebTransport(equipment.graph, equipment.links, equipment.traffic, equipment.linkLoss);
		this.returns = new ReturnDelivery({
			send: (t, wire, at) => this.transport.sendReply(t, wire, at, equipment.deadline(t)),
			receive: (t, wire, at) => {
				const online = equipment.online(wire.from, at) && equipment.online(wire.to, at);
				if (!this.transport.receiveReply(t, wire, at, online)) return false;
				equipment.release?.(t, at);
				equipment.replied?.(wire, t);
				return true;
			},
			schedule: (trace, index, at, context, dropped) => equipment.schedule(at, dropped
				? { kind: 'wire-loss', trace } : { kind: 'reply', trace, index, miss: context.miss }),
			consumed: (trace, wire, at, context) => application.returned?.(trace, at, context, wire) ?? false,
			finish: (trace, at, delivered) => equipment.finish(trace, at, delivered && !trace.failure),
		});
	}
	/** Sends the request over the cable from `a` to `b`. False when the cable cannot take it: `a` still holds the request. */
	offer(t: Trace, a: Machine, b: Machine, at: number, hop: Omit<Hop, 'node'>) {
		const arrival = this.transport.forward(t, a, b, at, this.equipment.deadline(t));
		if (arrival === null) return false;
		this.equipment.sent?.(a.id + '>' + b.id);
		this.equipment.schedule(arrival.due, arrival.dropped
			? { kind: 'wire-loss', trace: t } : { kind: 'arrival', trace: t, hop: { ...hop, node: b.id } });
		return true;
	}
	/** Sends the request from `a` to `b`. A cable that cannot take it loses the request. */
	hop(t: Trace, a: Machine, b: Machine, at: number, hop: Omit<Hop, 'node'>) {
		if (this.application.connect?.(t, a, b, at, hop)) return;
		if (!this.offer(t, a, b, at, hop)) this.fail(t, at, 'Cable buffer full or request deadline exceeded.', 'busy');
	}
	/** A caller that could not borrow a connection never sent a packet. */
	localFailure(t: Trace, at: number, wire: InstalledHop, reason: string, outcome: Outcome) {
		t.failure = reason;
		t.outcome = outcome;
		if (!this.application.returned?.(t, at, { local: true }, wire)) this.reject(t, at, reason, outcome);
	}
	fail(t: Trace, at: number, reason: string, outcome: Outcome = 'refused') {
		t.failure = reason;
		t.outcome = outcome;
		this.equipment.finish(t, at, false);
	}
	reply(t: Trace, at: number, miss = false, replyAt = at) {
		const path = t.path ?? [];
		if (replyAt > at) {
			this.equipment.schedule(replyAt, { kind: 'sendReply', trace: t, index: path.length - 1, miss });
			return;
		}
		this.returns.send(t, path, path.length - 1, at, { miss });
	}
	/** Answers the caller with a failure: why, and the kind of failure (`outcome`) a platform's Router can tell apart. */
	reject(t: Trace, at: number, reason: string, outcome: Outcome = 'refused') {
		t.failure = reason;
		t.outcome = outcome;
		this.reply(t, at);
	}
	/**
	 * The machine at the far end of the request's last cable is down and refuses the connection: the caller at the near
	 * end hears so at once, without a reply crossing the cable.
	 */
	refuse(t: Trace, at: number, reason: string) {
		t.failure = reason;
		t.outcome = 'down';
		const path = t.path ?? [], wire = path.at(-1);
		if (wire) this.equipment.release?.(t, at);
		if (wire && this.application.returned?.(t, at, {}, wire)) return;
		this.returns.send(t, path, path.length - 2, at, {});
	}
	dispatch(at: number, event: WebEvent) {
		if ('cable' in event) return this.application.background?.(event, at);
		// Work a machine started for itself belongs to its station, not to a request on this path.
		if (event.kind === 'due') return;
		const t = event.trace;
		if (event.kind === 'failed') return this.equipment.finish(t, at, false);
		if (event.kind === 'wire-loss') {
			this.equipment.traffic?.end(t.id, at, true);
			t.failure = t.committed ? 'Commit acknowledgement timed out after packet loss.' : 'Request timed out after packet loss.';
			const deadline = this.equipment.deadline(t);
			return this.equipment.schedule(Number.isFinite(deadline) ? Math.max(at, deadline) : at + 250, { kind: 'failed', trace: t });
		}
		if (at > this.equipment.deadline(t)) return this.fail(t, at, t.committed ? 'Commit acknowledgement timed out.' : 'Request timed out.');
		if (event.kind === 'sendReply') {
			const node = t.path?.[event.index]?.to;
			if (node && !this.equipment.online(node, at)) return this.fail(t, at, 'Machine offline before dispatch.', 'down');
			return this.returns.send(t, t.path ?? [], event.index, at, event);
		}
		if ('index' in event) return this.returns.arrive(t, t.path ?? [], event.index, at, event);
		const n = this.equipment.graph.machine(event.hop.node);
		if (!n) return this.fail(t, at, 'Machine removed before completion.');
		if (event.kind === 'arrival') {
			const wire = t.path?.at(-1);
			if (!wire || !this.equipment.graph.installed(wire))
				return this.fail(t, at, 'Cable cut during transmission.');
			return this.equipment.process(t, n, at, event.hop);
		}
		if (!this.equipment.online(n.id, at)) return this.fail(t, at, n.label + ' offline.');
		this.application.processed(t, n, at, event.hop);
	}
}
