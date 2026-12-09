import { storageRecovery } from './components/storage-recovery';
import { RequestLinks, type RequestLink } from './request-links';
import { Connections } from './connections';
import { machines, type Board, type Machine } from './topology';
import type { WorldIncident } from './world-events';
import { newPool, beginPoolSecond, acquire, type DatabasePool } from './database-pool';
export interface RecordCopy {
	key: number;
	version: number;
	expires: number;
}
export interface NetworkMemory {
	caches: Record<string, RecordCopy[]>;
	pools: Record<string, DatabasePool>;
	wires: Record<string, RequestLink>;
	version: number;
	replicaVersion: number;
	replicateAt: number;
}
export const emptyNetwork = (): NetworkMemory => ({
	caches: {},
	pools: {},
	wires: {},
	version: 1,
	replicaVersion: 1,
	replicateAt: -1,
});
/** Per-second service budgets. Requests exceeding a node's budget miss this interval's deadline. */
export class NetworkSecond {
	flow = new Set<string>();
	blocked: Record<string, number> = {};
	private remaining = new Map<string, number>();

	private client: Machine | undefined;
	readonly links: RequestLinks;
	private arrival = 0;

	constructor(
		private board: Board,
		private memory: NetworkMemory,
		private time: number,
		incident: WorldIncident | null,
		private webSlots: number,
		private routes = new Connections(board, incident),
	) {
		this.links = new RequestLinks(board, memory.wires, (time + 1) * 1000);
		this.client = board.nodes.find((n) => n.kind === 'client');
		for (const n of board.nodes) {
			if (n.kind === 'primary' || n.kind === 'replica')
				beginPoolSecond((memory.pools[n.id] ??= newPool()), time * 1000);
			let cap = machines[n.kind].capacity * n.level;
			if (incident?.target === n.id) {
				if (incident.kind === 'storage-restart')
					cap = storageRecovery(time - incident.start).index ? cap : 0;
				else if (incident.kind === 'disk-pressure') cap /= 4;
				else if (incident.kind === 'app-outage') cap = 0;
			}
			this.remaining.set(n.id, Math.floor(cap));
		}
		if (memory.replicateAt >= 0 && time >= memory.replicateAt) {
			memory.replicaVersion = memory.version;
			memory.replicateAt = -1;
		}
	}
	private targets(n: Machine) {
		return this.routes.from(n.id);
	}
	private take(n: Machine, from: Machine) {
		const end = this.links.send(from.id, n.id, this.arrival);
		if (end === null) return false;
		this.arrival = end;
		this.flow.add(from.id + '>' + n.id);
		const left = this.remaining.get(n.id) ?? 0;
		const pool = this.memory.pools[n.id];
		if (left < 1 || (pool && !acquire(pool, n.level, this.arrival))) {
			this.block(n);
			return false;
		}
		this.remaining.set(n.id, left - 1);
		return true;
	}
	private block(n: Machine) {
		this.blocked[n.id] = (this.blocked[n.id] ?? 0) + 1;
	}
	request(key: number, sequence: number, op: 'read' | 'edit' | 'author' = 'read', offsetMs = 0) {
		this.arrival = this.time * 1000 + offsetMs;
		if (!this.client) return false;
		let parent = this.client;
		let app: Machine | undefined;
		let routeIndex = sequence;
		while (parent.kind !== 'app') {
			const next = this.routes.next(parent.id);
			if (!next.length) return false;
			app = next[routeIndex % next.length];
			routeIndex = Math.floor(routeIndex / next.length);
			if (app.kind === 'app') break;
			if (!this.take(app, parent)) return false;
			parent = app;
		}
		if (!app || app.kind !== 'app') return false;
		if (this.webSlots <= 0) {
			this.block(app);
			return false;
		}
		if (!this.take(app, parent)) return false;
		this.webSlots--;
		const safe = op === 'edit' || (op === 'author' && this.board.authorPrimary);
		let routes = this.targets(app),
			source = app;
		let entries: RecordCopy[] | undefined;
		const caches = routes.filter((n) => n.kind === 'cache');
		const cache = caches[sequence % caches.length];
		if (!safe && cache) {
			if (!this.take(cache, app)) return false;
			entries = this.memory.caches[cache.id] ??= [];
			const i = entries.findIndex((e) => e.key === key);
			if (i >= 0) {
				const entry = entries.splice(i, 1)[0];
				if (entry.expires > this.time) {
					entries.push(entry);
					return op !== 'author' || entry.version === this.memory.version;
				}
			}
			routes = this.targets(cache);
			source = cache;
		}
		const replicas = routes.filter((n) => n.kind === 'replica');
		const replica = replicas[sequence % replicas.length];
		const db =
			!safe && replica && (sequence * 37) % 100 < this.board.replicaShare
				? replica
				: routes.find((n) => n.kind === 'primary');
		if (!db || !this.take(db, source)) return false;
		if (op === 'edit') {
			this.memory.version++;
			this.memory.replicateAt = this.time + 2;
			return true;
		}
		const version =
			key === 0 ? (db.kind === 'replica' ? this.memory.replicaVersion : this.memory.version) : 1;
		if (entries) {
			entries.push({ key, version, expires: this.time + 8 });
			if (entries.length > 32) entries.shift();
		}
		return op !== 'author' || version === this.memory.version;
	}
}
