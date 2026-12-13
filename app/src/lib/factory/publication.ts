import { Records, newStorage, streamedCopies } from './records';
import type { Board, Machine } from './topology';

/** How a publication protects its edits. Profile data. */
export interface PublicationRules {
	/** A copy takes over as writer when the writer is down. */
	readonly promote: boolean;
	/** An edit is acknowledged only once a copy has confirmed it. */
	readonly synchronous: boolean;
}
/** One set of changes on its way from the writer to a copy. */
export interface CopyShipment { writer: string; reader: string; sent: number; due: number }
export interface WriteConfirmation { writer: string; peers: string[]; version: number; start: number }
interface WriteResult { version: number; error?: string; confirmation?: WriteConfirmation }
interface PublicationHost {
	/** Whether machine `id` is without power at `at`. */
	down(id: string, at: number): boolean;
	/** Whether the replication cable between the first writer and `peer` carries messages at `at`. */
	cable(original: string, peer: string, at: number): boolean;
	/**
	 * A shipment leaves along its cable. The host records the crossing and calls `arrive` when it is due.
	 * Returning false means the cable refused it.
	 */
	sent(shipment: CopyShipment): boolean | void;
}

/** How long after its writer sends a change a copy shows it. */
export const copyLagMs = 350;
const key = 0;

/**
 * One publication kept in a `Records` store: a writer, the copies wired from it, and the rules that protect its
 * edits. The store holds every version; this class decides who writes, when a copy takes over and when an
 * edit counts as saved. Changes reach a copy as shipments over the replication cable.
 */
export class Publication {
	readonly original: string;
	writer: string;
	/** The newest version a client was told is saved. */
	acknowledged = 1;
	/** Edits a client was told are saved that the promoted copy does not hold. */
	lostEdits = 0;
	private readonly records = new Records(newStorage(), streamedCopies);
	/** The databases and their replication cables as the store sees them. A promotion rewires this, not the floor's board. */
	private readonly storage: Board;
	private readonly machines = new Map<string, Machine>();
	private readonly replicas: Machine[] = [];
	/** Acknowledged versions that a copy may not hold yet. */
	private readonly unsafe: number[] = [];
	private promotedFrom = 0;
	private lastOldVersion = 0;

	/** @param replicas the copies wired from the writer */
	constructor(writer: Machine, replicas: readonly Machine[], private readonly rules: PublicationRules,
		private readonly host: PublicationHost) {
		this.writer = this.original = writer.id;
		const first: Machine = { ...writer, kind: 'primary' };
		this.machines.set(first.id, first);
		for (const replica of replicas) {
			const copy: Machine = { ...replica, kind: 'replica', sourceId: first.id, replicationCable: true };
			this.replicas.push(copy);
			this.machines.set(copy.id, copy);
		}
		this.storage = {
			nodes: [first, ...this.replicas], links: this.replicas.map(copy => [first.id, copy.id]),
			authorPrimary: false, replicaShare: 0,
		};
		this.records.seed(first.id, key, { version: 1 });
	}

	get promoted() {
		return this.writer !== this.original;
	}

	/** The version machine `id` holds, or undefined while it holds none. */
	read(id: string) {
		const machine = this.machines.get(id);
		return machine && this.records.read(machine, key)?.version;
	}

	/** A client was told that `version` is saved. */
	acknowledge(version: number) {
		this.acknowledged = Math.max(this.acknowledged, version);
		this.records.acknowledge(key, this.original, version);
		if (!this.promoted) this.unsafe.push(version);
		// The reply to an edit the former writer took can still arrive after a copy has taken over without it.
		else if (version > this.promotedFrom && version <= this.lastOldVersion) this.lostEdits++;
	}

	private peers() {
		return this.promoted ? [this.machines.get(this.original)!] : this.replicas;
	}

	/**
	 * Whether changes can cross between the writer and copy `peer` at `at`. The replication cable always joins the
	 * first writer and a copy: once a copy has been promoted, the only one in use is theirs.
	 */
	private path(peer: string, at: number) {
		return this.host.cable(this.original, this.promoted ? this.writer : peer, at);
	}

	/**
	 * One round of replication at `at`: a copy takes over if the rules allow it and the writer is down, and the
	 * writer sends what its copies lack. `reachable` says whether clients could reach a copy if it wrote.
	 * Returns a notice when a copy was promoted.
	 */
	tick(at: number, mayPromote: boolean, reachable: (id: string) => boolean) {
		let notice = '';
		if (mayPromote && this.rules.promote && !this.promoted && this.host.down(this.original, at)) {
			let best: Machine | undefined, latest = 0;
			for (const replica of this.replicas) {
				const version = this.records.read(replica, key)?.version ?? 0;
				if (version <= latest || this.host.down(replica.id, at) || !reachable(replica.id)) continue;
				best = replica;
				latest = version;
			}
			const label = best?.label;
			const former = this.machines.get(this.original)!;
			const last = this.records.read(former, key)?.version ?? 1;
			if (best && this.records.failover(this.storage, best, this.original)) {
				this.promotedFrom = latest;
				this.lastOldVersion = last;
				for (const version of this.unsafe) if (version > latest) this.lostEdits++;
				this.unsafe.length = 0;
				this.writer = best.id;
				notice = label + ' promoted. Former primary fenced.';
			}
		}
		if (!this.promoted) this.forgetSafe();
		this.records.advance(at, this.storage, undefined, undefined, this.ship);
		return notice;
	}

	/** An acknowledged version every copy holds can no longer be lost to a promotion. */
	private forgetSafe() {
		let held = Infinity;
		for (const replica of this.replicas) held = Math.min(held, this.records.read(replica, key)?.version ?? 0);
		const unsafe = this.unsafe;
		let write = 0;
		for (const version of unsafe) if (version > held) unsafe[write++] = version;
		unsafe.length = write;
	}

	private readonly ship = (source: string, target: string, at: number) => {
		if (!this.path(target, at)) return null;
		const due = at + copyLagMs;
		return this.host.sent({ writer: source, reader: target, sent: at, due }) === false ? null : due;
	};

	/** A shipment reaches its copy. It is lost if its writer was replaced or its cable went down on the way. */
	arrive(shipment: CopyShipment, at: number) {
		return this.records.deliver(shipment.reader, at, shipment.writer === this.writer && this.path(shipment.reader, at));
	}

	/** An edit reaches machine `id`. Under synchronous rules the caller confirms it with the copies before acknowledging it. */
	write(id: string, at: number): WriteResult {
		if (id !== this.writer) return { version: 0, error: 'Writer fenced.' };
		const { version } = this.records.write(id, key, at);
		if (!this.rules.synchronous) return { version };
		const peers = this.peers();
		if (!peers.length) return { version, error: 'No wired replication peer.' };
		const live: string[] = [];
		for (const peer of peers) if (!this.host.down(peer.id, at)) live.push(peer.id);
		if (!live.length) return { version };
		return { version, confirmation: { writer: id, peers: live, version, start: at } };
	}

	/** The copies answer a synchronous edit at `at`. True when at least one of them holds it. */
	confirm(write: WriteConfirmation, at: number) {
		let copied = false;
		for (const peer of write.peers) {
			if (write.writer !== this.writer || !this.path(peer, write.start) || !this.path(peer, at)) continue;
			if (this.records.confirm(write.writer, peer, key)) copied = true;
		}
		return copied;
	}
}
