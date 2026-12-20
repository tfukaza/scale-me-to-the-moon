import { ReturnDelivery } from '../game/return-delivery';
import { WebTransport, type CableProfile } from './web-transport';
import type { RequestLinks } from './request-links';
import type { Connections, InstalledHop } from './connections';
import type { Machine } from './topology';
import type { Trace } from './workload';
import type { StoredRecord } from './records';
import type { Traffic } from '../game/traffic';
import type { LinkLosses } from '../game/engine/link-loss';

export interface Hop {
	node: string;
	/** `pool` carries a query through a connection pooler on its way to the `store` named in `store`. */
	role: 'web' | 'lookup' | 'pool' | 'store';
	store?: string;
	/** For a `store` hop, the machine whose connection pool carries the query: the caller or its pooler. */
	via?: string;
	app?: string;
	cache?: string;
	aside?: Cable;
	/** The caller hands a cache the record the request carries, to keep. */
	set?: boolean;
	reason: string;
}
type Cable = NonNullable<Trace['path']>[number];
export interface CacheFill {
	cache: string;
	dataset: string;
	key: number;
	record: StoredRecord;
	aside?: Cable;
}
/** An edit a write-behind cache has acknowledged but not yet written to database `writer`. */
export interface BufferedWrite {
	writer: string;
	dataset: string;
	key: number;
	record: StoredRecord;
	/** When the cache accepted the edit, in simulated milliseconds. */
	since: number;
}
export type WebEvent =
	| { kind: 'arrival' | 'processed'; trace: Trace; hop: Hop }
	/** The machine holding the request lost power: the request ends there, with the reason already on it. */
	| { kind: 'failed'; trace: Trace }
	| { kind: 'wire-loss'; trace: Trace }
	| { kind: 'sendReply' | 'reply'; trace: Trace; index: number; miss?: boolean; fill?: CacheFill }
	| ({ kind: 'fill' | 'fillAck' | 'evict'; fill: CacheFill; cable: Cable; deadline?: number } & BackgroundLoss)
	| ({ kind: 'flush'; write: BufferedWrite; cache: string; cable: Cable } & BackgroundLoss)
	/** Work a machine started for itself, such as a transcode on a worker slot, is due at `node`. */
	| { kind: 'due'; node: string };

interface BackgroundLoss { dropped?: boolean; droppedPacket?: number }

export interface RequestEquipment {
	graph: Connections;
	links: RequestLinks;
	online(id: string, at: number): boolean;
	cableOnline?(link: InstalledHop, at: number): boolean;
	deadline(trace: Trace): number;
	process(trace: Trace, node: Machine, at: number, hop: Hop): void;
	finish(trace: Trace, at: number, ok: boolean): void;
	schedule(at: number, event: WebEvent): void;
	sent?(cable: string): void;
	/** A reply crossed `cable`. `trace` is the request it answers; a cache fill's acknowledgement has none. */
	replied?(cable: InstalledHop, trace?: Trace): void;
	/** The shared record every crossing is written to. */
	traffic?: Traffic;
	linkLoss?: LinkLosses;
	/** Where the level's cables differ from the usual: distance, message size, a visible send buffer. */
	cables?: CableProfile;
}
export type ReplyEvent = Extract<WebEvent, { index: number }>;
type ReplyContext = Pick<ReplyEvent, 'fill' | 'miss'>;
type Background = Extract<WebEvent, { cable: InstalledHop }>;
interface Application {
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
		this.transport = new WebTransport(equipment.graph, equipment.links, equipment.traffic, equipment.cables, equipment.linkLoss);
		this.returns = new ReturnDelivery({
			send: (t, wire, at) => this.transport.sendReply(t, wire, at, equipment.deadline(t)),
			receive: (t, wire, at) => {
				const online = equipment.online(wire.from, at) && equipment.online(wire.to, at)
					&& (equipment.cableOnline?.(wire, at) ?? true);
				if (!this.transport.receiveReply(t, wire, at, online)) return false;
				equipment.replied?.(wire, t);
				return true;
			},
			schedule: (trace, index, at, context, dropped) => equipment.schedule(at, dropped
				? { kind: 'wire-loss', trace } : { kind: 'reply', trace, index, fill: context.fill, miss: context.miss }),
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
		if (!this.offer(t, a, b, at, hop)) this.fail(t, at, 'Cable buffer full or request deadline exceeded.');
	}
	fail(t: Trace, at: number, reason: string) {
		t.failure = reason;
		this.equipment.finish(t, at, false);
	}
	reply(t: Trace, at: number, fill?: CacheFill, miss = false) {
		const path = t.path ?? [];
		this.returns.send(t, path, path.length - 1, at, { fill, miss });
	}
	reject(t: Trace, at: number, reason: string) {
		t.failure = reason;
		this.reply(t, at);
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
		if (event.kind === 'sendReply') return this.returns.send(t, t.path ?? [], event.index, at, event);
		if ('index' in event) return this.returns.arrive(t, t.path ?? [], event.index, at, event);
		const n = this.equipment.graph.machine(event.hop.node);
		if (!n) return this.fail(t, at, 'Machine removed before completion.');
		if (event.kind === 'arrival') {
			const wire = t.path?.at(-1);
			if (!wire || !this.equipment.graph.installed(wire) || this.equipment.cableOnline?.(wire, at) === false)
				return this.fail(t, at, 'Cable cut during transmission.');
			return this.equipment.process(t, n, at, event.hop);
		}
		if (!this.equipment.online(n.id, at)) return this.fail(t, at, n.label + ' offline.');
		this.application.processed(t, n, at, event.hop);
	}
}
