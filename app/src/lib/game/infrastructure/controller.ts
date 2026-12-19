import { ConnectionPool, coresPerLevel, appPoolSize } from '../../factory/connection-pool';
import type { Processor } from '../../factory/machine-service';
import type { MediaJob } from '../../factory/media-jobs';
import { Records, newStorage, streamedCopies } from '../../factory/records';
import type { Board, Machine } from '../../factory/topology';
import { InfrastructureLedger, NodeCapacity, unitsOf, excluded, placementRank } from './capacity';
import { host, type Infrastructure, type WorkloadPlan, type Demand } from './plan';
import { RegionalNetwork } from './regions';

export class Disk {
	private readonly keys = new Map<string, number>();
	private readonly store = new Records(newStorage(), streamedCopies);
	private readonly writer: Machine = { id: 'writer', label: 'PostgreSQL', kind: 'primary', level: 1, x: 0, y: 0 };
	private readonly board: Board = { nodes: [this.writer], links: [], authorPrimary: true, replicaShare: 0 };
	attached?: number;
	size = 0;
	constructor(
		readonly zone: string,
		readonly capacity = 1000,
	) {}
	write(key: string, value: number, at: number) {
		let index = this.keys.get(key);
		if (index === undefined) {
			if (this.size >= this.capacity) return false;
			index = ++this.size;
			this.keys.set(key, index);
		}
		this.store.write(this.writer.id, index, at, String(value));
		this.store.advance(at, this.board);
		return true;
	}
	read(key: string) {
		const index = this.keys.get(key);
		return index === undefined ? undefined : Number(this.store.read(this.writer, index)?.headline);
	}
}
function processor(w: WorkloadPlan, at: number) {
	return { free: at, lanes: Array<number>(w.units * (w.image === 'postgresql' ? coresPerLevel : 1)).fill(at) };
}
export interface PodCopy {
	available: number;
	expires: number;
	revision: number;
}
export class Instance {
	phase: 'starting' | 'ready' | 'failed' | 'draining' = 'starting';
	cache?: Map<string, PodCopy>;
	standbyNext = false;
	until: number;
	job?: MediaJob;
	processor: Processor;
	pool: ConnectionPool;
	epoch = 0;
	restarts = 0;
	restartedAt = -1;
	readonly createdAt: number;
	finished = 0;
	constructor(
		readonly id: number,
		readonly group: Group,
		readonly node: NodeCapacity,
		readonly version: number,
		readonly disk: Disk | undefined,
		at: number,
	) {
		this.createdAt = at;
		this.until = at + 1000;
		this.processor = processor(group.spec, at);
		this.pool = new ConnectionPool(group.spec.units * appPoolSize, 100);
		if (disk) disk.attached = id;
	}
}
export class Group {
	readonly pods = new Map<number, Instance>();
	desired: number;
	version: number;
	disk?: Disk;
	completed = 0;
	due = 0;
	quiet = 0;
	readonly pending: string[] = [];
	requests = 0;
	/** Last sampled scaling signal, before the floor, ceiling and downscale delay. */
	loadTarget?: number;
	cursor = 0;
	constructor(readonly spec: WorkloadPlan) {
		this.desired = spec.replicas;
		this.version = spec.version;
		if (spec.controller === 'Job') this.due = spec.completions;
	}
	get batch() {
		return this.spec.controller === 'CronJob' || this.spec.controller === 'Job';
	}
	get ready() {
		let count = 0;
		for (const p of this.pods.values()) if (p.phase === 'ready') count++;
		return count;
	}
	rescale(second: number, depth: number) {
		const w = this.spec;
		this.loadTarget = undefined;
		if (w.controller === 'Deployment' && !w.standalone && w.rollAt && second >= w.rollAt) this.version = w.nextVersion;
		if (w.standalone || w.controller === 'StatefulSet') this.desired = 1;
		else if (this.batch) {
			if (w.controller === 'CronJob' && second % w.every === 0) this.due += w.completions;
			this.desired = Math.min(w.replicas, this.due - this.completed);
		} else if (w.autoscale && second > 0) {
			const load = w.image === 'ffmpeg' ? depth + this.busy : Math.ceil(this.requests / (w.units * 66));
			this.loadTarget = load;
			const target = Math.max(w.replicas, Math.min(w.max, load));
			if (target >= this.desired || ++this.quiet >= 4) {
				this.desired = target;
				this.quiet = 0;
			}
		}
		this.requests = 0;
	}
	get busy() {
		let n = 0;
		for (const p of this.pods.values()) if (p.job) n++;
		return n;
	}
}

/** A placement is atomic. No Pod is split, and redrawing a footprint never changes its identity. */
export class ClusterController {
	readonly nodes: NodeCapacity[];
	readonly groups: Group[];
	readonly pods = new Map<number, Instance>();
	readonly ledger: InfrastructureLedger;
	readonly pool = new Map<string, NodeCapacity>();
	replacements = 0;
	crashes = 0;
	maxPending = 0;
	constructor(
		readonly plan: Infrastructure,
		readonly network: RegionalNetwork,
		private readonly allocate: () => number,
		private readonly interrupt: (p: Instance, at: number) => void,
		prices?: Demand['prices'],
	) {
		this.nodes = plan.hosts.map((h) => new NodeCapacity(h));
		this.ledger = new InfrastructureLedger(plan, prices);
		for (const r of plan.regions)
			if (r.managed) {
				const managed = new NodeCapacity(
					host(r.id + ' managed', r.id, { x: 0, y: 0, width: 140, height: 1 }, 'on-demand'),
					true,
				);
				this.nodes.push(managed);
				this.pool.set(r.id, managed);
			}
		this.groups = plan.workloads.map((w) => new Group(w));
	}
	remove(p: Instance, at: number) {
		if (!this.pods.delete(p.id)) return;
		this.interrupt(p, at);
		if (p.disk) p.disk.attached = undefined;
		p.node.change(p.group.spec, -1, at);
		p.group.pods.delete(p.id);
	}
	private updatePod(p: Instance, at: number) {
		const w = p.group.spec;
		if (
			p.node.phase !== 'ready' ||
			excluded(p.node.taint, w.tolerate, true) ||
			this.network.faults.some(
				(f) => f.at * 1000 === at && f.kind === 'delete' && (f.target === w.id || f.target === w.service),
			)
		) {
			this.remove(p, at);
			this.replacements++;
			return;
		}
		if (
			this.network.faults.some(
				(f) => f.at * 1000 === at && f.kind === 'crash' && (f.target === w.id || f.target === w.service),
			)
		) {
			this.interrupt(p, at);
			p.phase = 'starting';
			p.epoch++;
			p.cache = undefined;
			p.standbyNext = false;
			this.crashes++;
			p.restarts++;
			p.restartedAt = at;
			p.until = at + 1000;
			p.processor = processor(w, at);
			p.pool = new ConnectionPool(w.units * appPoolSize, 100);
		}
		if (p.until > at) return;
		if (p.phase === 'starting' && p.version !== 3) p.node.acknowledgedAt = at;
		if (p.phase === 'draining') this.remove(p, at);
		else if (p.phase === 'starting') p.phase = p.version === 3 ? 'failed' : 'ready';
	}
	private place(g: Group, at: number, pin?: NodeCapacity) {
		const w = g.spec;
		const region = this.plan.regions.find((r) => r.id === w.region)!;
		if (!w.standalone && !region.control) {
			g.pending.push('Install a control plane in ' + region.id);
			return;
		}
		let best: NodeCapacity | undefined,
			boot: NodeCapacity | undefined,
			lowest = Infinity;
		let reasons = '';
		for (const n of this.nodes) {
			const h = n.spec;
			if (h.region !== w.region || (pin && n !== pin)) continue;
			let why = n.reason(w, g.disk?.zone);
			if (
				!why &&
				n.managed &&
				(this.ledger.poolSpend.get(w.region) ?? 0) + ((n.used + unitsOf(w)) * this.ledger.prices.managed) / 100 >
					region.managed
			)
				why = 'Spending limit reached';
			if (!why && n.phase !== 'ready') {
				if (
					!pin &&
					(n.phase === 'starting' || (n.phase === 'idle' && h.start === 'automatic')) &&
					(!boot || n.phase === 'starting')
				)
					boot = n;
				why = n.phase === 'unavailable' ? 'No cloud capacity' : n.phase;
			}
			if (why) {
				reasons += (reasons ? ' · ' : '') + h.id + ' — ' + why;
				continue;
			}
			const peers = n.peers.get(w.id) ?? 0;
			let zone = 0;
			if (w.spread === 'zone') for (const pod of g.pods.values()) if (pod.node.spec.zone === h.zone) zone++;
			const preference =
				w.prefer === 'managed'
					? Number(!n.managed)
					: n.managed
						? 2
						: w.prefer === 'owned'
							? Number(h.purchase !== 'owned')
							: w.prefer === 'cloud'
								? Number(h.purchase === 'owned')
								: 0;
			const score = placementRank(n.used, peers, w.spread === 'pack', zone, preference);
			if (score < lowest || (score === lowest && best && h.id < best.spec.id)) {
				best = n;
				lowest = score;
			}
		}
		if (!best) {
			if (boot) {
				if (boot.phase === 'idle') boot.start(at);
				boot.planned += unitsOf(w);
			}
			g.pending.push(reasons || 'No hosts in ' + w.region);
			return;
		}
		const disk =
			w.image !== 'postgresql'
				? undefined
				: w.volume
					? (g.disk ??= new Disk(best.spec.zone))
					: new Disk(best.spec.zone);
		if (disk?.attached !== undefined) {
			g.pending.push('Volume is in use');
			return;
		}
		const pod = new Instance(this.allocate(), g, best, g.version, disk, at);
		best.change(w, 1, at);
		this.pods.set(pod.id, pod);
		g.pods.set(pod.id, pod);
	}
	private reconcile(g: Group, at: number) {
		const w = g.spec;
		g.pending.length = 0;
		if (w.controller === 'DaemonSet' && !w.standalone) {
			g.desired = 0;
			for (const n of this.nodes)
				if (
					n.spec.joined &&
					n.spec.region === w.region &&
					!n.managed &&
					n.phase === 'ready' &&
					(!w.requiredHost || w.requiredHost === n.spec.id) &&
					(!w.selector || n.spec.pool === w.selector) &&
					(!w.gpu || n.spec.gpu) &&
					!excluded(n.taint, w.tolerate)
				) {
					g.desired++;
					if (!n.peers.get(w.id)) this.place(g, at, n);
				}
			return;
		}
		let live = 0,
			old: Instance | undefined,
			spare: Instance | undefined;
		for (const p of g.pods.values()) {
			if (p.phase === 'draining') continue;
			live++;
			if (p.version !== g.version) old = p;
			if (!p.job) spare = p;
		}
		const scalingDown = live > g.desired && (!old || g.ready > g.desired);
		const replaceFirst = old && (w.volume || old.phase === 'failed');
		if (scalingDown || replaceFirst) {
			const retire = old ?? spare;
			if (retire && !retire.job) {
				retire.phase = 'draining';
				retire.until = at + 1000;
			}
			return;
		}
		if (g.pods.size !== live) return;
		const wanted = g.desired + Number(!!old && g.ready === g.desired && !w.volume);
		for (let i = live; i < wanted; i++) this.place(g, at);
	}
	step(second: number, depth: (s: string, region: string) => number) {
		const at = second * 1000;
		for (const n of this.nodes) {
			const before = n.phase;
			n.update(at, this.network);
			if (before !== n.phase) n.signalAt = at;
			if (n.managed) {
				const r = this.plan.regions.find((r) => r.id === n.spec.region)!;
				if ((this.ledger.poolSpend.get(r.id) ?? 0) + (n.used * this.ledger.prices.managed) / 100 > r.managed)
					n.phase = 'offline';
			}
		}
		for (const p of this.pods.values()) this.updatePod(p, at);
		let pending = 0;
		for (const g of this.groups) {
			g.rescale(second, depth(g.spec.service, g.spec.region));
			this.reconcile(g, at);
			pending += g.pending.length;
		}
		this.maxPending = Math.max(this.maxPending, pending);
		for (const n of this.nodes) n.billableUnits = n.used;
	}
	charge() {
		for (const n of this.nodes) this.ledger.charge(n);
		for (const g of this.groups) if (g.disk) this.ledger.storage += 0.02;
	}
}
