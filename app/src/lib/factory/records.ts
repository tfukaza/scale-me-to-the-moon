import type { Board, Machine } from './topology';
import type { RequestLink } from './request-links';
import type { Trace } from './workload';

export interface StoredRecord {
	version: number;
	headline?: string;
	/** Rows a cached copy of a list page holds. Unset, the copy is one row. */
	rows?: number;
}
type Table = Record<number, StoredRecord>;
interface Database {
	records: Table;
	mature: Table;
	generation: number;
	versionFloor?: Record<number, number>;
}
interface Transfer { installation?: string; due: number; generation: number; records: Table }
interface Reader {
	source: string;
	generation: number;
	records: Table;
	readyAt: number;
	transfer?: Transfer;
}
/** How a database's copies trail it. Profile data. */
export interface CopyTiming {
	/** How long an edit stays out of what is sent to the copies. */
	readonly settleMs: number;
	/** How long a new copy prepares before its first transfer. */
	readonly warmupMs: number;
}
/** A replica that copies what is two seconds old, two seconds after it is installed. */
const snapshotCopies: CopyTiming = { settleMs: 2000, warmupMs: 2000 };
/** A copy that follows its writer as fast as its cable carries the changes. */
export const streamedCopies: CopyTiming = { settleMs: 0, warmupMs: 0 };
export interface StorageState {
	databases: Record<string, Database>;
	readers: Record<string, Reader>;
	acknowledged?: Record<number, Readonly<Record<string, number>>>;
	wires?: Record<string, RequestLink>;
	pending: { source: string; key: number; record: StoredRecord; due: number }[];
}
export const newStorage = (): StorageState => ({ databases: {}, readers: {}, pending: [] });
const initial: StoredRecord = { version: 1 };

const isShard = (n: Machine) => n.kind === 'primary' && !!n.shard;
const isCache = (n: Machine) => n.kind === 'cache';
/**
 * The database `node` writes to. When `node` reaches primaries that each hold a shard, the shard that owns `key`;
 * otherwise the primary it is configured for.
 */
export function writerFor(node: Machine, targets: readonly Machine[], key?: number) {
	const shard = key === undefined ? undefined : ownerOf(targets, key, isShard);
	return shard ?? targets.find((n) => n.kind === 'primary' && (!node.writerId || n.id === node.writerId));
}
function sourceFor(replica: Machine, board: Board) {
	return replica.sourceId ?? board.nodes.find((n) => n.kind === 'primary')?.id;
}
/** The cache among `targets` that keeps `key`. */
export const cacheFor = (targets: readonly Machine[], key: number) => ownerOf(targets, key, isCache);
/**
 * The machine among those of `targets` that `shares` allows which owns `key`. Rendezvous hashing: the owner does
 * not depend on cable order, and when a machine joins or leaves only the keys it takes or held change owner.
 */
export function ownerOf(targets: readonly Machine[], key: number, shares: (n: Machine) => boolean) {
	let selected: Machine | undefined;
	let best = -1;
	for (const target of targets) {
		if (!shares(target)) continue;
		let hash = 2166136261 ^ Math.imul(key, 2654435761);
		for (let i = 0; i < target.id.length; i++)
			hash = Math.imul(hash ^ target.id.charCodeAt(i), 16777619);
		hash = Math.imul(hash ^ (hash >>> 16), 2246822507) >>> 0;
		if (hash > best || (hash === best && target.id < selected!.id)) {
			selected = target;
			best = hash;
		}
	}
	return selected;
}
interface ReadPromise {
	dataset?: string;
	version: number;
}
export function machineDataset(node: Machine, board: Board) {
	return node.kind === 'primary' ? node.id : sourceFor(node, board);
}
export function datasetFor(source: Machine, targets: readonly Machine[], board: Board, key?: number) {
	const reader = targets.find((n) => n.kind === 'replica');
	const shard = key === undefined ? undefined : ownerOf(targets, key, isShard);
	const writer = shard?.id ?? source.writerId ?? writerFor(source, targets)?.id;
	return writer || (reader && machineDataset(reader, board));
}
export class Records {
	private readonly eligible: Machine[] = [];
	constructor(readonly state: StorageState, private readonly timing: CopyTiming = snapshotCopies) {}
	trackRead(trace: Trace) {
		trace.acknowledgedVersions = this.state.acknowledged?.[trace.key];
	}
	observeReply(trace: Trace) {
		if (trace.kind === 'edit' && trace.committed && trace.ok && trace.dataset) {
			this.acknowledge(trace.key, trace.dataset, trace.version);
		} else if (trace.kind === 'read') {
			const source = trace.expectedDataset ?? trace.dataset;
			trace.expectedDataset = source;
			trace.expected = (source && trace.acknowledgedVersions?.[source]) || 1;
			// A key's rows live on one shard. A shard that never got them answers behind whatever another one acknowledged.
			if (trace.shard) for (const dataset in trace.acknowledgedVersions)
				trace.expected = Math.max(trace.expected, trace.acknowledgedVersions[dataset]);
			delete trace.acknowledgedVersions;
			// Only a read of a database row has a version to fall behind; a file from object storage has none.
			trace.stale = !!source && trace.ok && (trace.dataset !== source || trace.version < trace.expected);
		}
	}
	/** A client was told that `version` of `key` is saved in `dataset`. An older version than one already acknowledged changes nothing. */
	acknowledge(key: number, dataset: string, version: number) {
		const acknowledged = this.state.acknowledged ??= {};
		const previous = acknowledged[key];
		if ((previous?.[dataset] ?? 1) >= version) return;
		acknowledged[key] = { ...previous, [dataset]: version };
	}
	private database(id: string) {
		return (this.state.databases[id] ??= { records: {}, mature: {}, generation: 0 });
	}
	write(id: string, key: number, now: number, headline?: string) {
		const record = { version: this.nextVersion(id, key), headline };
		this.database(id).records[key] = record;
		this.state.pending.push({ source: id, key, record, due: now + this.timing.settleMs });
		return record;
	}
	/** The version the next edit of `key` in database `id` receives. Versions handed out are never reused. */
	nextVersion(id: string, key: number) {
		const db = this.database(id);
		return Math.max(db.records[key]?.version ?? 1, db.versionFloor?.[key] ?? 1) + 1;
	}
	/**
	 * Hands out the next version of `key` to an edit that will reach database `id` later (a write-behind cache),
	 * so no other edit is given the same version, whether or not this one ever arrives.
	 */
	reserveVersion(id: string, key: number) {
		const version = this.nextVersion(id, key);
		(this.database(id).versionFloor ??= {})[key] = version;
		return version;
	}
	/** Stores an edit made earlier elsewhere (flushed by a write-behind cache). An older version than the stored one is ignored. */
	put(id: string, key: number, record: StoredRecord, now: number) {
		const db = this.database(id);
		if ((db.records[key]?.version ?? 1) >= record.version) return false;
		db.records[key] = record;
		this.state.pending.push({ source: id, key, record, due: now + this.timing.settleMs });
		return true;
	}
	advance(now: number, board: Board, send?: (source: string, target: string, at: number) => number | null) {
		let remaining = 0;
		for (const change of this.state.pending) {
			if (change.due > now) this.state.pending[remaining++] = change;
			else {
				const db = this.database(change.source);
				db.mature[change.key] = change.record;
				db.generation++;
			}
		}
		this.state.pending.length = remaining;
		for (const node of board.nodes) {
			if (node.kind !== 'replica') continue;
			const source = sourceFor(node, board);
			if (!source || !board.nodes.some((n) => n.id === source && n.kind === 'primary')) continue;
			const db = this.database(source);
			let reader = this.state.readers[node.id];
			if (reader?.source !== source)
				reader = this.state.readers[node.id] = {
					source,
					generation: -1,
					records: {},
					readyAt: now + this.timing.warmupMs,
				};
			const wire = node.replicationCable
				? board.links.find(([from, to]) => from === source && to === node.id)
				: undefined;
			const live = !node.replicationCable || !!wire;
			if (!live) {
				delete reader.transfer;
				if (reader.generation < 0) reader.readyAt = now + this.timing.warmupMs;
				continue;
			}
			const transfer = reader.transfer;
			if (transfer) {
				if (transfer.installation !== wire?.[2]) delete reader.transfer;
				else {
					if (transfer.due > now) continue;
					this.land(reader, transfer);
				}
			}
			if (now < reader.readyAt || reader.generation === db.generation) continue;
			if (wire && send) {
				const due = send(source, node.id, now);
				if (due !== null) reader.transfer = { installation: wire[2], due, generation: db.generation, records: { ...db.mature } };
			} else {
				reader.records = { ...db.mature };
				reader.generation = db.generation;
			}
		}
	}
	/** A transfer reaches its copy, which now holds what the writer sent. */
	private land(reader: Reader, transfer: Transfer) {
		reader.records = transfer.records;
		reader.generation = transfer.generation;
		delete reader.transfer;
	}
	target(
		source: Machine,
		targets: readonly Machine[],
		board: Board,
		op: 'read' | 'author' | 'edit',
		key: number,
		sequence: number,
		promise?: ReadPromise,
	) {
		const writer = writerFor(source, targets, key);
		const requireFresh = op === 'author' && board.authorPrimary;
		if (op === 'edit' || (writer && (requireFresh || (sequence * 37) % 100 >= board.replicaShare)))
			return writer;
		const dataset = datasetFor(source, targets, board, key);
		this.eligible.length = 0;
		for (const n of targets) {
			if (n.kind !== 'replica' || machineDataset(n, board) !== dataset) continue;
			const record = this.read(n, key);
			if (
				!record ||
				(requireFresh &&
					promise &&
					((promise.dataset && promise.dataset !== dataset) || record.version < promise.version))
			)
				continue;
			this.eligible.push(n);
		}
		return this.eligible.length ? this.eligible[sequence % this.eligible.length] : writer;
	}
	read(node: Machine, key: number): StoredRecord | undefined {
		if (node.kind === 'primary') return this.database(node.id).records[key] ?? initial;
		const reader = this.state.readers[node.id];
		if (!reader || reader.generation < 0 || (node.sourceId && node.sourceId !== reader.source))
			return undefined;
		return reader.records[key] ?? initial;
	}
}
