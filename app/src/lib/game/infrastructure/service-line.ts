import type { TrafficStay } from '../traffic';
import { live } from '../resources/cache';
import { missedDeadline } from '../resources/deadline';
import { coresPerLevel } from '../../factory/connection-pool';
import type { Disk, Instance, PodCopy } from './controller';
import type { NodeCapacity } from './capacity';
import { host, workload, type Demand, type Infrastructure } from './plan';
import { InfrastructureRun, type CopyFailure } from './runtime';
import type { AdmissionRefusal } from './services';
import { count, TripRecorder, type LineSamples } from './line-trip';

export type ReadRoute = { first: 'db' | 'replica'; fallback?: 'db' | 'replica'; coalesce?: boolean; balance?: boolean };
export type LineProgram = Record<'api' | 'render', ReadRoute & { maxAgeMs?: number }>;

export interface LineHost {
	id: string;
	x: number;
	y: number;
	role: 'api' | 'render' | 'db' | 'replica';
	lease: 'warm' | 'reserved' | 'elastic';
	zone: 'A' | 'B';
}

export interface LineFill {
	key: string;
	version: number;
	filledAt: number;
	expiresAt: number;
}

export interface LineState {
	pod?: number;
	/** Warm means unexpired. It need not match a more recent save. */
	memory?: 'cold' | 'warm' | 'expired';
	/** Latest fill on this Pod, across keys. Never shown past its expiry. */
	copy?: LineFill;
	/** Table calls awaiting a reply, independent of CPU occupancy. */
	fetching?: number;
	/** Primary if both sources are in flight. Standby calls are a subset of fetching. */
	fetchSource?: 'db' | 'replica';
	replicaFetching?: number;
	/** Other requests waiting for the result of a call already in flight. */
	waiting?: number;
	/** Replay navigation, including later samples in this same lifetime. */
	hasReadSample?: boolean;
	hasHitSample?: boolean;
	hasSharedSample?: boolean;
	hasRefusalSample?: boolean;
	phase: 'idle' | 'offline' | 'unavailable' | 'starting' | 'warming' | 'ready' | 'busy' | 'overload';
	active: boolean;
	write: boolean;
	/** Completed table reads at this host, including calls whose reply never arrives. */
	tableReads?: number;
	/** Latest commit on this volume, retained during a power cut. */
	storedRevision?: number;
	/** Payload of the active write, or the active read's row at this instant. */
	forkRevision?: number;
	since?: number;
	until?: number;
	progress: number;
	accepted: number;
	refused: number;
	lastRefusalAt?: number;
	/** Waiting for a CPU slot at close and high water during the interval. */
	queue: number;
	peakQueue: number;
	peakAt: number;
	/** Fraction of this interval for which the single CPU was serving. */
	utilization: number;
}

export interface LineFrame {
	at: number;
	sent: number;
	served: number;
	missed: number;
	hits: number;
	shared: number;
	lookups: number;
	reads: number;
	/** Delivered revisions differing from the one requested, including newer copies. */
	stale: number;
	writes: number;
	saveMisses: number;
	revision?: number;
	replicaRevision?: number;
	bill: number;
	/** Successful returns this second, and best second so far. */
	rate: number;
	peak: number;
	/** Service responsible for the most misses this second, if known. */
	limit?: LineHost['role'];
	top?: { host: string; queue: number; at: number };
	hosts: LineState[];
}

export interface LineLeg {
	from: string;
	to: string;
	start: number;
	end: number;
	reply: boolean;
	id: number;
	lost?: boolean;
	write?: boolean;
	copy?: boolean;
	payload?: number;
	/** Full traversal end when an interruption cuts the flight short. */
	due?: number;
}

/** Each second points to a resident, shared until removal or restart. */
interface Resident {
	index: number;
	pod: number;
	enabled: boolean;
	fills: LineFill[];
	first?: number;
	hit?: number;
	shared?: number;
	refusal?: boolean;
}

interface Volume {
	mounts: { at: number; index: number }[];
	commits: { at: number; key: string; revision?: number }[];
}

interface Vault<Times extends ArrayLike<number> = ArrayLike<number>> {
	volume: Volume;
	reads: Times;
	/** Indexed by CPU admission. Reads carry a key, writes carry a revision. */
	slots: (string | number | undefined)[];
}

interface LineHistory {
	vault?: Vault<Float64Array<ArrayBuffer>>;
	interrupted?: Map<number, number>;
	edits: readonly number[];
	id: string;
	role: LineHost['role'];
	placement: LineState['phase'][];
	residents: (Resident | undefined)[];
	fetches: Float64Array<ArrayBuffer>;
	returns: Float64Array<ArrayBuffer>;
	replicaFetches: Float64Array<ArrayBuffer>;
	replicaReturns: Float64Array<ArrayBuffer>;
	joins: Float64Array<ArrayBuffer>;
	resumes: Float64Array<ArrayBuffer>;
	arrivals: Float64Array<ArrayBuffer>;
	starts: Float64Array<ArrayBuffer>;
	ends: Float64Array<ArrayBuffer>;
	refusals: Float64Array<ArrayBuffer>;
	lanes: number;
	finished?: Float64Array<ArrayBuffer>;
}

export interface LineSave {
	at: number;
	due: number;
	key: string;
	id?: number;
	revision?: number;
	commit?: number;
	publication?: number;
	end: number;
	ok: boolean;
	cause?: string;
	causeAt?: number;
	role?: LineHost['role'];
}

export interface LineCopy {
	owner: number;
	at: number;
	id: number;
	key: string;
	revision?: number;
	apply?: number;
	failed?: number;
	cause?: CopyFailure;
	leg?: LineLeg;
	pod?: number;
	/** One-based index in the standby's admissions, or a negative refusal index. */
	slot?: number;
}

export interface ServiceLine {
	refusals: ReadonlyMap<number, AdmissionRefusal>;
	samples: LineSamples;
	saveSamples: LineSamples;
	frames: LineFrame[];
	legs: LineLeg[];
	history: LineHistory[];
	sent: Float64Array<ArrayBuffer>;
	served: Float64Array<ArrayBuffer>;
	missed: Float64Array<ArrayBuffer>;
	hits: Float64Array<ArrayBuffer>;
	shared: Float64Array<ArrayBuffer>;
	lookups: Float64Array<ArrayBuffer>;
	reads: Float64Array<ArrayBuffer>;
	stale: Float64Array<ArrayBuffer>;
	writes: Float64Array<ArrayBuffer>;
	saveMisses: Float64Array<ArrayBuffer>;
	saves: LineSave[];
	copies: LineCopy[];
}

/** The sorted time series on a host are views of the same allocation. */
export function lineBuffers(line: ServiceLine): ArrayBuffer[] {
	return [...line.history.map(h => h.arrivals.buffer), line.sent.buffer, line.served.buffer, line.missed.buffer,
		line.samples.rows.buffer, line.saveSamples.rows.buffer, line.hits.buffer, line.lookups.buffer, line.reads.buffer, line.stale.buffer,
		line.writes.buffer, line.saveMisses.buffer, line.shared.buffer];
}

/** Count outcomes through the cursor. Only the rate uses a sliding second.
 * Completed-interval records, including the bill, stay on the last close. */
export function lineTotals(line: ServiceLine, now: number): LineFrame {
	const last = line.frames[line.frames.length - 1];
	if (now >= last.at) return last;
	const at = Math.max(0, now);
	const served = count(line.served, at);
	let latest: LineSave | undefined;
	for (const s of line.saves)
		if (s.commit !== undefined && s.commit <= at && (latest?.commit ?? -Infinity) <= s.commit) latest = s;
	let replicaRevision: number | undefined;
	for (const copy of line.copies)
		if (copy.apply !== undefined && copy.apply <= at) replicaRevision = copy.revision;
	return {
		...line.frames[Math.floor(at / 1000)], at, served,
		sent: count(line.sent, at), missed: count(line.missed, at),
		hits: count(line.hits, at), shared: count(line.shared, at), lookups: count(line.lookups, at), reads: count(line.reads, at),
		stale: count(line.stale, at), writes: count(line.writes, at), saveMisses: count(line.saveMisses, at),
		revision: latest?.revision, replicaRevision,
		rate: served - count(line.served, at - 1000),
	};
}

/** A write on either CPU core takes the head on the shared disk.
 * Otherwise use the most recently started slot that's still running. */
function activeSlot(s: LineState, edits: readonly number[], starts: ArrayLike<number>, ends: ArrayLike<number>,
	at: number, started: number, focus?: number) {
	s.write = false;
	if (!s.active) return -1;
	// A traced crew keeps its own continuous stroke on a multi-core
	// host. This affects the sampled pose only, never service ordering.
	if (focus !== undefined && starts[focus] <= at && at < ends[focus]) {
		s.write = edits.includes(focus);
		return focus;
	}
	for (let i = edits.length - 1; i >= 0; i--) {
		const slot = edits[i];
		if (starts[slot] <= at && at < ends[slot]) {
			s.write = true;
			return slot;
		}
	}
	let slot = started - 1;
	while (slot >= 0 && ends[slot] <= at) slot--;
	return slot;
}

/** Commit order is authoritative on both primary and standby. A read
 * resolves at service completion, so an active fork can show only what
 * is already on disk for its key, never a future answer or a request. */
function vaultAt(s: LineState, vault: Vault, index: number, at: number, slot: number) {
	s.tableReads = count(vault.reads, at);
	const { mounts, commits } = vault.volume;
	let mount = mounts.length - 1;
	while (mount >= 0 && mounts[mount].at > at) mount--;
	if (mount < 0 || mounts[mount].index !== index) return;
	let i = commits.length - 1;
	while (i >= 0 && commits[i].at > at) i--;
	s.storedRevision = commits[i]?.revision;
	if (slot < 0) return;
	const payload = vault.slots[slot];
	if (typeof payload === 'string') {
		while (i >= 0 && commits[i].key !== payload) i--;
		s.forkRevision = commits[i]?.revision;
	} else s.forkRevision = payload;
}

function memoryAt(state: LineState, pod: Resident | undefined, at: number, primary: number, replica: number) {
	state.pod = pod?.pod;
	state.hasReadSample = pod?.first !== undefined;
	state.hasHitSample = pod?.hit !== undefined;
	state.hasSharedSample = pod?.shared !== undefined;
	state.hasRefusalSample = !!pod?.refusal;
	state.fetching = primary + replica;
	state.replicaFetching = replica;
	state.fetchSource = primary ? 'db' : replica ? 'replica' : undefined;
	state.memory = state.copy = undefined;
	if (!pod?.enabled) return;
	// Every key in one Pod has the same TTL. If its newest fill has
	// expired, every older fill has expired too. Hits never renew it.
	const fills = pod.fills;
	let lo = 0, hi = fills.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (fills[mid].filledAt <= at) lo = mid + 1;
		else hi = mid;
	}
	const copy = fills[lo - 1];
	if (copy && live(copy.expiresAt, at)) state.copy = copy;
	state.memory = state.copy ? 'warm' : copy ? 'expired' : 'cold';
}

/** Instantaneous queue and CPU, plus admissions and peak so far this
 * second. The utilization needle covers the last 100 ms of real work. */
export function lineAt(line: ServiceLine, index: number, now: number, out?: LineState, focus?: number): LineState {
	const h = line.history[index];
	const at = Math.max(0, Math.min(now, line.frames[line.frames.length - 1].at));
	const second = Math.min(h.placement.length - 1, Math.floor(at / 1000));
	const from = second * 1000;
	const arrived = count(h.arrivals, at), started = count(h.starts, at);
	const first = count(h.arrivals, from, false);
	const s = out ?? { ...line.frames[0].hosts[index] };
	memoryAt(s, h.residents[second], at, count(h.fetches, at) - count(h.returns, at),
		count(h.replicaFetches, at) - count(h.replicaReturns, at));
	s.waiting = count(h.joins, at) - count(h.resumes, at);
	s.accepted = arrived - first;
	const refused = count(h.refusals, at);
	s.refused = refused - count(h.refusals, from, false);
	s.lastRefusalAt = h.refusals[refused - 1];
	s.queue = arrived - started;
	s.active = h.finished ? started > count(h.finished, at) : started > 0 && h.ends[started - 1] > at;
	s.phase = h.placement[second];
	s.since = s.until = undefined;
	s.progress = 0;
	const slot = activeSlot(s, h.edits, h.starts, h.ends, at, started, focus);
	if (s.active) {
		s.since = h.starts[slot];
		s.until = h.interrupted?.get(slot) ?? h.ends[slot];
	} else if (s.phase === 'starting' || s.phase === 'warming') {
		const placement = line.frames[second + 1]?.hosts[index];
		s.since = placement?.since;
		s.until = placement?.until;
	}
	s.tableReads = s.storedRevision = s.forkRevision = undefined;
	if (h.vault) vaultAt(s, h.vault, index, at, slot);
	if (s.since !== undefined && s.until !== undefined && s.until > s.since)
		s.progress = Math.min(1, (at - s.since) / (s.until - s.since));
	if (s.active) s.phase = s.queue ? 'overload' : 'busy';
	let busy = 0;
	if (h.finished) {
		// A query can finish ahead of work on a different core. Integrate
		// concurrent slots from the separately sorted starts and finishes.
		const ended = count(h.finished, at);
		busy = (started - ended) * 100;
		for (let i = started - 1; i >= 0 && h.starts[i] > at - 100; i--)
			busy -= h.starts[i] - (at - 100);
		for (let i = ended - 1; i >= 0 && h.finished[i] > at - 100; i--)
			busy += h.finished[i] - (at - 100);
	} else for (let i = started - 1; i >= 0 && h.ends[i] > at - 100; i--)
		busy += Math.min(h.ends[i], at) - Math.max(h.starts[i], at - 100);
	s.utilization = Math.min(1, Math.max(0, busy / (100 * h.lanes)));
	let released = count(h.starts, from);
	s.peakQueue = Math.max(0, first - released);
	s.peakAt = from;
	for (let i = first; i < arrived; i++) {
		while (released < started && h.starts[released] <= h.arrivals[i]) released++;
		if (i + 1 - released > s.peakQueue) {
			s.peakQueue = i + 1 - released;
			s.peakAt = h.arrivals[i];
		}
	}
	return s;
}

/** Replay navigation for an unoccupied socket or an interrupted Pod.
 * The placement track already accounts for rent, boot and readiness. */
export function nextReady(line: ServiceLine, index: number, now: number) {
	const phases = line.history[index]?.placement;
	if (!phases) return;
	const second = Math.max(0, Math.floor(now / 1000));
	if (phases[second] === 'ready') return;
	const next = phases.indexOf('ready', second + 1);
	if (next !== -1) return next * 1000;
}

/** Placement precedes admission. A busy Pod remains ready, while booting
 * hardware has no Pod to count until its container starts warming. */
export function linePods(line: ServiceLine, at: number, role: 'api' | 'render') {
	const second = Math.floor(Math.max(0, at) / 1000);
	let ready = 0, starting = 0;
	for (const h of line.history) {
		if (h.role !== role) continue;
		const phase = h.placement[Math.min(second, h.placement.length - 1)];
		if (phase === 'ready') ready++;
		else if (phase === 'warming') starting++;
	}
	return { ready, starting };
}

function storage(role: LineHost['role']) { return role === 'db' || role === 'replica'; }

/** The services share a region but run on disjoint one-unit machines.
 * A reservation secures a cold machine. Only an always-on host starts warm. */
export function linePlan(hosts: readonly LineHost[], program?: LineProgram): Infrastructure {
	const region = 'West';
	const standby = hosts.some(h => h.role === 'replica') ? 'replica' : undefined;
	const plan: Infrastructure = {
		regions: [{ id: region, weight: 1, managed: 0, control: { x: 0, y: 0 } }],
		links: [], routing: 'weighted', ttl: 0, workloads: [],
		hosts: hosts.map(h => ({
			...host(h.id, region, { x: h.x, y: h.y, width: 1, height: 1 },
				h.lease === 'reserved' && !storage(h.role) ? 'reserved' : 'on-demand'),
			pool: h.role, zone: h.zone, start: h.lease === 'warm' || storage(h.role) ? 'always' : 'automatic',
		})),
	};
	for (const role of ['api', 'render'] as const) {
		const pool = hosts.filter(h => h.role === role);
		if (!pool.length) continue;
		const route = program?.[role];
		plan.workloads.push({
			...workload(role, region, 'nodejs'), selector: role, service: role,
			lookup: { service: 'db', maxAgeMs: route?.maxAgeMs ?? 0,
				first: route?.first, standby: route?.fallback, coalesce: route?.coalesce, balance: route?.balance },
			calls: role === 'api' ? 'render' : '', autoscale: true, spread: 'zone',
			replicas: Math.max(1, pool.filter(h => h.lease !== 'elastic').length), max: pool.length,
		});
	}
	if (hosts.some(h => h.role === 'db'))
		plan.workloads.push({ ...workload('db', region, 'postgresql'), selector: 'db', volume: true, replicateTo: standby });
	if (standby)
		plan.workloads.push({ ...workload(standby, region, 'postgresql'), service: standby, selector: standby,
			volume: true, readOnly: true });
	return plan;
}

/** One FIFO queue. Each dispatch contributes at most one admission or
 * refusal per service. A replacement Pod cannot inherit another's queue. */
class LineMeter {
	private vault?: Vault<number[]>;
	private interrupted?: Map<number, number>;
	private readonly edits: number[] = [];
	private readonly placement: LineState['phase'][] = [];
	private readonly residents: (Resident | undefined)[] = [];
	private readonly fetches: number[] = [];
	private readonly returns: number[] = [];
	private readonly replicaFetches: number[] = [];
	private readonly replicaReturns: number[] = [];
	private readonly joins: number[] = [];
	private readonly resumes: number[] = [];
	private resident?: Resident;
	private readonly arrivals: number[] = [];
	private readonly starts: number[] = [];
	private readonly ends: number[] = [];
	private readonly refusals: number[] = [];
	private head = 0;
	private epoch?: number;
	private busyUntil = 0;
	private handoff = 0;
	private busy = 0;
	private close = 0;
	private state!: LineState;
	private pod?: Instance;

	private readonly release: number[];
	constructor(readonly node: NodeCapacity, private readonly index: number, private readonly lanes = 1) {
		this.release = new Array(lanes).fill(0);
	}

	private waiting(at: number) {
		while (this.head < this.starts.length && this.starts[this.head] <= at) this.head++;
		return this.starts.length - this.head;
	}

	open(at: number, pod: Instance | undefined, volumes: Map<Disk, Volume>) {
		if (pod !== this.pod || pod?.epoch !== this.epoch) {
			if (pod?.disk) {
				let volume = volumes.get(pod.disk);
				if (!volume) {
					volume = { mounts: [], commits: [] };
					volumes.set(pod.disk, volume);
				}
				if (volume.mounts.at(-1)?.index !== this.index) volume.mounts.push({ at, index: this.index });
				this.vault ??= { volume, slots: [], reads: [] };
			}
			// Discard the caller's outstanding waits on a power loss or restart.
			while (this.returns.length < this.fetches.length) this.returns.push(at);
			while (this.replicaReturns.length < this.replicaFetches.length) this.replicaReturns.push(at);
			this.resident = pod && { index: this.index, pod: pod.id,
				enabled: (pod.group.spec.lookup?.maxAgeMs ?? 0) > 0, fills: [] };
			this.pod = pod;
			this.epoch = pod?.epoch;
			this.handoff = this.busyUntil = at;
			this.release.fill(at);
			// Retain the wait before a fault but cancel unworked CPU time.
			for (let i = this.ends.length - 1; i >= 0; i--) {
				if (this.ends[i] <= at) {
					if (this.lanes === 1) break;
					continue;
				}
				this.starts[i] = Math.min(this.starts[i], at);
				(this.interrupted ??= new Map()).set(i, this.ends[i]);
				this.ends[i] = at;
			}
			this.head = this.starts.length;
		}
		this.close = at + 1000;
		this.busy = 0;
		for (const until of this.release) this.busy += Math.max(0, Math.min(until, this.close) - at);
		const previous = this.state;
		this.state = {
			phase: this.node.phase !== 'ready' ? this.node.phase :
				pod?.phase === 'ready' ? 'ready' : pod?.phase === 'starting' ? 'warming' : 'idle',
			active: false, write: false, progress: 0, accepted: 0, refused: 0, utilization: 0, queue: 0,
			peakQueue: this.starts.length - this.head, peakAt: at,
		};
		const s = this.state;
		if (s.phase === 'starting' || s.phase === 'warming') {
			s.until = s.phase === 'starting' ? this.node.until : pod?.until;
			s.since = previous?.phase === s.phase && previous.until === s.until ? previous.since : at;
		}
		this.placement[at / 1000] = this.state.phase;
		this.residents[at / 1000] = this.resident;
	}

	lookup(at: number, kind: 'memory' | 'shared' | 'db' | 'replica', ordinal?: number) {
		const resident = this.resident!;
		resident.first ??= ordinal;
		if (kind === 'memory') resident.hit ??= ordinal;
		else if (kind === 'shared') {
			resident.shared ??= ordinal;
			this.joins.push(at);
		} else if (kind === 'replica') this.replicaFetches.push(at);
		else this.fetches.push(at);
		return resident;
	}

	resume(at: number) {
		this.resumes.push(at);
	}

	settle(resident: Resident, at: number, replica: boolean, key?: string, copy?: Readonly<PodCopy>) {
		// An interrupted call can report failure after a new Pod has booted.
		if (this.resident !== resident) return;
		if (replica) this.replicaReturns.push(at);
		else this.returns.push(at);
		if (copy && key !== undefined) resident.fills.push({
			key, version: copy.revision, filledAt: copy.available, expiresAt: copy.expires,
		});
	}

	completeRead(at: number) {
		this.vault!.reads.push(at);
	}

	commit(at: number, key: string, revision?: number) {
		this.vault!.volume.commits.push({ at, key, revision });
	}

	sampledRefusal() {
		if (this.resident) this.resident.refusal = true;
	}

	admit(stay: Readonly<TrafficStay>, lane = 0, revision?: number) {
		const s = this.state;
		if (stay.rejected) {
			s.refused++;
			this.refusals.push(stay.arrive);
			// A request can reach a completely idle CPU too late to fit.
			// Show the refusal there without inventing local congestion.
			const blocked = this.lanes > 1 ? Math.max(0, Math.min(...this.release) - stay.arrive)
				: missedDeadline(this.handoff, stay.arrive) ? this.busyUntil - stay.arrive : 0;
			if (blocked) s.phase = 'overload';
			return blocked;
		}
		s.accepted++;
		// Repeated additions of a fractional slot can drift away from the
		// independently scheduled arrivals. Re-anchor only a tied handoff
		// to its arrival and keep using the measured duration for the next
		// comparison. Neither the CPU reservation nor the wire time changes.
		let start = stay.start;
		if (this.lanes === 1 && start > stay.arrive && start === this.busyUntil && !missedDeadline(this.handoff, stay.arrive)) {
			start = stay.arrive;
			this.ends[this.ends.length - 1] = start;
		}
		this.handoff = start + (stay.end - stay.start);
		if (this.vault) this.vault.slots.push(stay.kind === 'edit' ? revision :
			typeof stay.key === 'string' ? stay.key : undefined);
		if (stay.kind === 'edit') this.edits.push(this.starts.length);
		this.arrivals.push(stay.arrive);
		this.starts.push(start);
		this.ends.push(stay.end);
		this.release[lane] = stay.end;
		this.busyUntil = Math.max(this.busyUntil, stay.end);
		this.busy += Math.min(stay.end, this.close) - Math.min(stay.start, this.close);
		if (start <= stay.arrive) return 0;
		const count = this.waiting(stay.arrive);
		if (count > s.peakQueue) {
			s.peakQueue = count;
			s.peakAt = stay.arrive;
		}
		return start - stay.arrive;
	}

	read(at: number) {
		const s = this.state;
		memoryAt(s, this.resident, at, this.fetches.length - this.returns.length,
			this.replicaFetches.length - this.replicaReturns.length);
		s.waiting = this.joins.length - this.resumes.length;
		s.lastRefusalAt = this.refusals.at(-1);
		s.queue = this.waiting(at);
		s.active = this.busyUntil > at;
		const slot = activeSlot(s, this.edits, this.starts, this.ends, at, this.head);
		if (this.vault) vaultAt(s, this.vault, this.index, at, slot);
		s.utilization = Math.min(1, this.busy / (1000 * this.lanes));
		if (s.peakQueue) s.phase = 'overload';
		else if (this.busy && s.phase === 'ready') s.phase = 'busy';
		return s;
	}

	/** Positive offsets identify accepted slots, negative ones a refusal. */
	contact(rejected: boolean) {
		return rejected ? -this.refusals.length : this.arrivals.length;
	}

	history(host: LineHost): LineHistory {
		const n = this.arrivals.length;
		const fetch = (this.lanes > 1 ? 4 : 3) * n + this.refusals.length;
		const data = new Float64Array(fetch + this.fetches.length + this.returns.length +
			this.replicaFetches.length + this.replicaReturns.length + this.joins.length + this.resumes.length +
			(this.vault?.reads.length ?? 0));
		data.set(this.arrivals);
		data.set(this.starts, n);
		data.set(this.ends, 2 * n);
		data.set(this.refusals, 3 * n);
		let next = fetch;
		function append(events: number[]) {
			const offset = next;
			data.set(events, offset);
			next += events.length;
			return data.subarray(offset, next);
		}
		const finished = this.lanes > 1 ? data.subarray(fetch - n, fetch) : undefined;
		if (finished) { finished.set(this.ends); finished.sort(); }
		return { id: host.id, role: host.role, lanes: this.lanes, finished, placement: this.placement, interrupted: this.interrupted,
			edits: this.edits, vault: this.vault && { ...this.vault, reads: append(this.vault.reads) },
			residents: this.residents, fetches: append(this.fetches), returns: append(this.returns),
			replicaFetches: append(this.replicaFetches), replicaReturns: append(this.replicaReturns),
			joins: append(this.joins), resumes: append(this.resumes),
			arrivals: data.subarray(0, n), starts: data.subarray(n, 2 * n),
			ends: data.subarray(2 * n, 3 * n), refusals: data.subarray(3 * n, 3 * n + this.refusals.length) };
	}
}

/** Meter every admission and outcome. Only replay traffic is sampled.
 * The floor receives a structured-cloneable result with no live simulator. */
export function runLine(hosts: readonly LineHost[], demand: Demand, seed: number, program?: LineProgram): ServiceLine {
	const run = new InfrastructureRun(linePlan(hosts, program), demand, seed);
	const { nodes, ledger } = run.controller;
	const meters = nodes.map((n, i) => new LineMeter(n, i, storage(hosts[i].role) ? coresPerLevel : 1));
	const volumes = new Map<Disk, Volume>();
	const index = new Map(nodes.map((n, i) => [n.spec.id, i]));
	const occupants: (Instance | undefined)[] = [];
	const frames: LineFrame[] = [];
	const legs: LineLeg[] = [];
	const sampleRate = 1200;
	const rates = new Array<number>(demand.duration).fill(0);
	for (const wave of demand.requests ?? [])
		for (let i = Math.max(0, Math.ceil(wave.at)); i < Math.min(demand.duration, wave.until); i++)
			rates[i] += Math.ceil(wave.rate);
	const trips = new TripRecorder(rates.reduce((sum, n) => sum + Math.min(n, sampleRate), 0));
	const originals = new TripRecorder(demand.records?.length ?? 0);
	const delays = new Map<number, { role: LineHost['role']; wait: number }>();
	const jitter = run.engine.stream('wire-sample');
	const sent: number[] = [], served: number[] = [], missed: number[] = [];
	const hits: number[] = [], lookups: number[] = [], reads: number[] = [], stale: number[] = [];
	const shared: number[] = [];
	const writes: number[] = [], saves: LineSave[] = [];
	const pending = new Map<number, LineSave>();
	const sources = new Map<number, LineHost['role']>();
	const fetching = new Map<number, Resident>();
	const copies: LineCopy[] = [];
	const publishing = new Map<number, LineCopy>();
	const refusals = new Map<number, AdmissionRefusal>();
	run.refusals = {
		tracks: id => trips.tracks(id) || pending.has(id) || publishing.has(id),
		record: (id, info) => refusals.set(id, info),
	};
	let revision: number | undefined;
	let replicaRevision: number | undefined;
	let api = 0, render = 0, db = 0, replica = 0;
	let first = 0, bucket = 0, rate = 0, next = 0;

	function sample() {
		if (rate <= sampleRate) return first + bucket++;
		const start = Math.floor((bucket * rate) / sampleRate);
		const end = Math.floor((++bucket * rate) / sampleRate);
		return first + start + Math.floor(jitter() * (end - start));
	}

	function open(at: number) {
		occupants.fill(undefined);
		for (const pod of run.controller.pods.values()) occupants[index.get(pod.node.spec.id)!] = pod;
		for (let i = 0; i < meters.length; i++) meters[i].open(at, occupants[i], volumes);
		api = render = db = replica = 0;
		rate = rates[at / 1000];
		// One stratified draw per bucket avoids locking to every nth Pod in
		// round-robin routing. Preserve the same sample across all four legs.
		first = sent.length;
		bucket = 0;
		next = sample();
	}

	run.onPlacement = open;
	run.onCopy = (stage, id, at, key, version, owner, failure) => {
		if (stage === 'publish') {
			const copy: LineCopy = { at, id, key, revision: version, owner: owner! };
			const original = pending.get(copy.owner);
			if (original) original.publication = copies.length;
			copies.push(copy);
			publishing.set(id, copy);
		} else {
			const copy = publishing.get(id)!;
			if (stage === 'apply') {
				copy.apply = at;
				meters[index.get(copy.leg!.to)!].commit(at, key, version);
				replicaRevision = version;
			} else {
				copy.failed = at;
				copy.cause = failure;
			}
			publishing.delete(id);
		}
	};
	run.onRecordDispatch = (row, due, id, pod) => {
		if (row.action !== 'write') return;
		const save: LineSave = { at: row.at * 1000, due, id, key: row.key, revision: row.version,
			end: Math.min(due, run.engine.durationMs!), ok: false, cause: pod === undefined ? 'unavailable' : 'timeout' };
		saves.push(save);
		originals.send(-saves.length, due, row.via ?? row.service, id);
		// The first leg is recorded synchronously by route(), before the
		// dispatch observer receives the selected Pod and request ID.
		const inbound = legs.at(-1);
		if (inbound?.write && inbound.id === id) originals.flight(inbound.id, legs.length - 1);
		if (pod === undefined) {
			save.causeAt = save.at;
			save.role = row.via ? 'api' : 'db';
		} else if (id !== undefined) pending.set(id, save);
	};
	run.onRecordFailure = (id, at, cause, service) => {
		const save = pending.get(id);
		if (!save) return;
		save.cause = cause;
		save.causeAt = at;
		save.role = service === 'db' || service === 'replica' ? service : 'api';
		pending.delete(id);
	};
	run.onRecord = (id, write, at, pod, key) => {
		const save = pending.get(id);
		if (save) {
			save.commit = at;
			meters[index.get(pod.node.spec.id)!].commit(at, key, save.revision);
			revision = save.revision;
		} else if (id !== write) {
			meters[index.get(pod.node.spec.id)!].completeRead(at);
			reads.push(at);
		}
	};
	run.onRecordReply = (id, at) => {
		const save = pending.get(id);
		if (!save) return;
		save.end = at;
		save.ok = true;
		save.cause = undefined;
		writes.push(at);
		pending.delete(id);
	};
	run.onLookupRead = (id, at, caller, target, copy, leader) => {
		const reader = caller.group.spec.service;
		if (reader !== 'api' && reader !== 'render') return;
		const table = target === 'replica' ? 'replica' : 'db';
		const source = copy ? 'memory' : leader !== undefined ? 'shared' : table;
		const ordinal = trips.lookup(id, at, reader, source, copy, leader);
		const resident = meters[index.get(caller.node.spec.id)!].lookup(at, source, ordinal);
		sources.set(id, copy ? reader : table);
		if (copy) hits.push(at);
		else if (leader !== undefined) shared.push(at);
		else {
			lookups.push(at);
			fetching.set(id, resident);
		}
	};
	run.onWaitEnd = (at, caller) => meters[index.get(caller.node.spec.id)!].resume(at);
	function settleRead(id: number, at: number, key?: string, copy?: Readonly<PodCopy>) {
		const resident = fetching.get(id);
		if (!resident) return;
		fetching.delete(id);
		meters[resident.index].settle(resident, at, sources.get(id) === 'replica', key, copy);
	}
	run.onLookupReturn = settleRead;
	run.onDispatch = (at, due, service, id, _host, _pod, request) => {
		sent.push(at);
		if (sent.length - 1 !== next) return;
		trips.send(sent.length, due, service, id, request);
		next = sample();
	};
	run.onLeg = (leg, flight, copy, payload?: number) => {
		if (leg.kind !== 'edit' && !trips.flight(leg.id, legs.length)) return;
		const origin = index.has(leg.from) ? leg.from : 'crews';
		const trace: LineLeg = {
			id: leg.id, reply: leg.reply, start: leg.t0, end: flight.interrupted ?? leg.t1,
			from: leg.reply ? leg.to : origin, to: leg.reply ? origin : leg.to,
			lost: flight.interrupted !== undefined,
		};
		if (trace.lost) trace.due = leg.t1;
		if (payload !== undefined) trace.payload = payload;
		if (copy) {
			trace.copy = true;
			publishing.get(leg.id)!.leg = trace;
		}
		else if (leg.kind === 'edit') {
			trace.write = true;
			originals.flight(leg.id, legs.length);
		}
		legs.push(trace);
	};
	run.onRecordAdmission = (stay, pod, lane) => {
		const i = index.get(stay.node)!;
		const copy = publishing.get(stay.id);
		meters[i].admit(stay, lane, copy?.revision ?? pending.get(stay.id)?.revision);
		const slot = meters[i].contact(stay.rejected);
		if (copy) {
			copy.pod = pod;
			copy.slot = slot;
		} else originals.admit(stay.id, hosts[i].role, i, pod, slot);
	};
	run.onAdmission = (stay, _region, _entry, pod, lane) => {
		const i = index.get(stay.node)!;
		const wait = meters[i].admit(stay, lane);
		trips.admit(stay.id, hosts[i].role, i, pod, meters[i].contact(stay.rejected));
		if (stay.rejected && trips.tracks(stay.id)) meters[i].sampledRefusal();
		if (wait > (delays.get(stay.id)?.wait ?? 0)) delays.set(stay.id, { role: hosts[i].role, wait });
	};
	run.onResponse = (_origin, at, version, _home, _logged, want, id, _cached, _path,
		_entry, refused, _lookup, miss, service) => {
		if (id !== undefined && version === undefined) settleRead(id, at);
		if (id !== undefined && version !== undefined && want !== undefined && version !== want)
			service = sources.get(id) ?? service;
		const failed = service;
		if (id !== undefined) {
			// A reply can run out of time on its last hop. Attribute time
			// pressure to the longest queue, not the returning wire.
			if (miss === 'deadline' || refused) service = delays.get(id)?.role ?? service;
			delays.delete(id);
			sources.delete(id);
		}
		const correct = version !== undefined && (want === undefined || version === want);
		const outcome = correct ? 'served' : version !== undefined ? 'incorrect' : refused ? 'refused'
			: miss && miss !== 'skipped' ? miss : 'unavailable';
		trips.finish(id, at, outcome, failed, correct ? undefined : service, version);
		if (correct) served.push(at);
		else {
			missed.push(at);
			if (version !== undefined) stale.push(at);
			if (service === 'render') render++;
			else if (service === 'db') db++;
			else if (service === 'replica') replica++;
			else api++;
		}
	};
	function snapshot(at: number) {
		const prior = frames.at(-1);
		const rate = served.length - (prior?.served ?? 0);
		let saveMisses = 0;
		for (const save of saves) if (!save.ok && save.end <= at) saveMisses++;
		let top = prior?.top;
		const states = meters.map(meter => {
			const s = meter.read(at);
			if (s.peakQueue && (!top || s.peakQueue > top.queue || (s.peakQueue === top.queue && s.peakAt < top.at)))
				top = { host: meter.node.spec.id, queue: s.peakQueue, at: s.peakAt };
			return s;
		});
		frames.push({
			at, sent: sent.length, served: served.length, missed: run.engine.done ? sent.length - served.length : missed.length,
			hits: hits.length, shared: shared.length, lookups: lookups.length, reads: reads.length, stale: stale.length,
			writes: writes.length, saveMisses, revision, replicaRevision,
			rate, peak: Math.max(rate, prior?.peak ?? 0), top,
			limit: replica > Math.max(render, api, db) ? 'replica' : db > Math.max(render, api) ? 'db'
				: api || render ? (render > api ? 'render' : 'api') : undefined,
			bill: Math.round(ledger.total(run.network) * 100) / 100, hosts: states,
		});
	}
	open(0);
	snapshot(0);
	for (let second = 1; second <= demand.duration; second++) {
		run.advanceTo(second * 1000);
		snapshot(run.now);
	}
	return {
		frames, legs, refusals, samples: trips.samples, saveSamples: originals.samples, history: meters.map((m, i) => m.history(hosts[i])),
		sent: new Float64Array(sent), served: new Float64Array(served), missed: new Float64Array(missed),
		hits: new Float64Array(hits), shared: new Float64Array(shared), lookups: new Float64Array(lookups), reads: new Float64Array(reads),
		stale: new Float64Array(stale), writes: new Float64Array(writes), saves, copies,
		saveMisses: Float64Array.from(saves.filter(s => !s.ok), s => s.end),
	};
}
