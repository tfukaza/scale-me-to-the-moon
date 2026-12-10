import type { Connections } from '../factory/connections';
import type { Machine } from '../factory/topology';
import type { Design } from './scenarios';

export interface ReplicaCopy { writer: string; peer: string; version: number }
export interface WriteConfirmation { writer: string; peers: string[]; version: number; start: number }
interface WriteResult { version: number; error?: string; confirmation?: WriteConfirmation }
/** One publication, its applied versions, and the writer that owns the current term. */
export class Publication {
	readonly original: string;
	writer: string;
	acknowledged = 1;
	lostEdits = 0;
	private serial = 1;
	private promotedFrom = 0;
	private lastOldVersion = 0;
	private readonly versions = new Map<string, number>();
	private readonly acknowledgements = new Set<number>();
	private readonly replicas: Machine[];

	constructor(
		private readonly design: Design,
		private readonly graph: Connections,
		private readonly scheduleCopy: (at: number, copy: ReplicaCopy) => void,
		private readonly down: (id: string, at: number) => boolean,
		private readonly cable: (a: string, b: string, at: number) => boolean,
	) {
		this.writer = this.original = design.board.nodes.find((n) => n.kind === 'primary')!.id;
		this.versions.set(this.writer, 1);
		this.replicas = graph.from(this.original).filter((n) => n.kind === 'replica');
	}
	get promoted() {
		return this.writer !== this.original;
	}
	read(id: string) {
		return this.versions.get(id);
	}
	acknowledge(version: number) {
		this.acknowledged = Math.max(this.acknowledged, version);
		this.acknowledgements.add(version);
		if (this.promoted && version > this.promotedFrom && version <= this.lastOldVersion) this.lostEdits++;
	}
	private peers() {
		return this.promoted ? [this.graph.machine(this.original)!] : this.replicas;
	}
	private replicationPath(peer: string, at: number) {
		return this.cable(this.original, this.promoted ? this.writer : peer, at);
	}
	tick(sec: number, mayPromote: boolean, reachable: (id: string) => boolean) {
		const at = sec * 1000;
		let notice = '';
		if (mayPromote && this.design.promote && !this.promoted && this.down(this.original, at)) {
			let copy: Machine | undefined;
			let latest = 0;
			for (const replica of this.replicas) {
				const version = this.versions.get(replica.id) ?? 0;
				if (version <= latest || this.down(replica.id, at) || !reachable(replica.id)) continue;
				copy = replica;
				latest = version;
			}
			if (copy) {
				this.promotedFrom = latest;
				this.lastOldVersion = this.serial;
				for (const version of this.acknowledgements) if (version > this.promotedFrom) this.lostEdits++;
				this.writer = copy.id;
				notice = copy.label + ' promoted. Former primary fenced.';
			}
		}
		const writer = this.writer,
			version = this.versions.get(writer)!;
		for (const peer of this.peers())
			if (this.replicationPath(peer.id, at)) {
				this.scheduleCopy(at + 350, { writer, peer: peer.id, version });
			}
		return notice;
	}
	applyCopy(copy: ReplicaCopy, at: number) {
		if (this.writer !== copy.writer || !this.replicationPath(copy.peer, at)) return;
		// A returning former writer discards edits outside the current term.
		const version = copy.peer === this.original ? copy.version : Math.max(copy.version, this.versions.get(copy.peer) ?? 0);
		this.versions.set(copy.peer, version);
	}
	write(id: string, at: number): WriteResult {
		if (id !== this.writer) return { version: 0, error: 'Writer fenced.' };
		const version = ++this.serial;
		this.versions.set(id, version);
		if (!this.design.synchronous) return { version };
		const peers = this.peers();
		if (!peers.length) return { version, error: 'No wired replication peer.' };
		const live = peers.filter(p => !this.down(p.id, at)).map(p => p.id);
		if (!live.length) return { version };
		return { version, confirmation: { writer: id, peers: live, version, start: at } };
	}
	confirm(write: WriteConfirmation, at: number) {
		let copied = false;
		for (const peer of write.peers) {
			if (write.writer !== this.writer || !this.replicationPath(peer, write.start) || !this.replicationPath(peer, at)) continue;
			this.versions.set(peer, Math.max(write.version, this.versions.get(peer) ?? 0));
			copied = true;
		}
		return copied;
	}
}
