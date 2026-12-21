import type { Board, Machine } from './topology';
import type { RequestLink } from './request-links';
import type { Trace } from './workload';
import type { Row } from '../resources/rows';

export interface StoredRecord {
	version: number;
	/** The row's values, on a floor whose databases hold real rows. Unset, the row still holds what it started with. */
	values?: Row;
	/** Rows a cached copy of a list page holds. Unset, the copy is one row. */
	rows?: number;
}
type Table = Record<number, StoredRecord>;
interface Database {
	records: Table;
	versionFloor?: Record<number, number>;
}
export interface StorageState {
	databases: Record<string, Database>;
	acknowledged?: Record<number, Readonly<Record<string, number>>>;
	wires?: Record<string, RequestLink>;
}
export const newStorage = (): StorageState => ({ databases: {} });
const initial: StoredRecord = { version: 1 };

const isShard = (n: Machine) => n.kind === 'primary' && !!n.shard;
const isCache = (n: Machine) => n.kind === 'cache';
/**
 * The database `node` writes to. When `node` reaches primaries that each hold a shard, the shard that owns `key`;
 * otherwise the primary it is configured for.
 */
export function writerFor(node: Machine, targets: readonly Machine[], key?: number) {
	const shard = key === undefined ? undefined : ownerOf(targets, key, isShard);
	return shard ?? targets.find((n) => n.kind === 'primary' && !n.readOnly && (!node.writerId || n.id === node.writerId));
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
/** The data a database holds: on a floor that declares tables, its table, wherever it is kept; otherwise its own. */
export function machineDataset(node: Machine, _board: Board) {
	return node.kind === 'primary' ? node.table ?? node.id : undefined;
}
export function datasetFor(source: Machine, targets: readonly Machine[], board: Board, key?: number) {
	const reader = targets.find((n) => n.kind === 'primary');
	const shard = key === undefined ? undefined : ownerOf(targets, key, isShard);
	const named = source.writerId ? board.nodes.find((n) => n.id === source.writerId) : undefined;
	const writer = shard ?? named ?? writerFor(source, targets);
	if (writer) return machineDataset(writer, board);
	return source.writerId || (reader && machineDataset(reader, board));
}
export class Records {
	private readonly eligible: Machine[] = [];
	constructor(readonly state: StorageState) {}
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
		return (this.state.databases[id] ??= { records: {} });
	}
	write(id: string, key: number, _now: number, values?: Row) {
		const record: StoredRecord = { version: this.nextVersion(id, key), ...(values ? { values } : {}) };
		this.database(id).records[key] = record;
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
	/** Every row database `id` holds that was ever saved, as plain data to send elsewhere. */
	snapshot(id: string): Record<number, StoredRecord> {
		return { ...this.database(id).records };
	}
	/** Stores an edit made earlier elsewhere (flushed by a write-behind cache, copied by a trigger). An older version than the stored one is ignored. */
	put(id: string, key: number, record: StoredRecord, _now: number) {
		const db = this.database(id);
		if ((db.records[key]?.version ?? 1) >= record.version) return false;
		db.records[key] = record;
		return true;
	}
	/**
	 * The database among `targets` that answers `key` for `source`: the writer for a save; for a read, the
	 * databases that hold the same data (the writer and the read-only copies a trigger keeps) in turn.
	 */
	target(source: Machine, targets: readonly Machine[], board: Board, op: 'read' | 'author' | 'edit', key: number, sequence: number) {
		const writer = writerFor(source, targets, key);
		if (op === 'edit' || (op === 'author' && board.authorPrimary && writer)) return writer;
		const copies = this.copiesOf(targets, board, key, writer);
		return copies.length ? copies[sequence % copies.length] : writer;
	}
	/** The databases among `targets` that hold `key` of the writer's data set, the writer and its read-only copies alike. */
	private copiesOf(targets: readonly Machine[], board: Board, key: number, writer?: Machine) {
		this.eligible.length = 0;
		const shard = ownerOf(targets, key, isShard);
		let dataset = writer && machineDataset(writer, board);
		for (const n of targets) {
			if (n.kind !== 'primary' || (n.shard && n !== shard)) continue;
			dataset ??= machineDataset(n, board);
			if (machineDataset(n, board) === dataset) this.eligible.push(n);
		}
		return this.eligible;
	}
	read(node: Machine, key: number): StoredRecord | undefined {
		if (node.kind !== 'primary') return undefined;
		return this.database(node.id).records[key] ?? initial;
	}
}
