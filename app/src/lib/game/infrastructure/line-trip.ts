import type { LineCopy, LineHost, LineLeg, LineSave, ServiceLine } from './service-line';
import type { PodCopy } from './controller';
import type { AdmissionRefusal, Visit } from './services';

type Role = LineHost['role'];
const outcomes = ['cutoff', 'served', 'refused', 'offline', 'interrupted', 'unavailable', 'deadline', 'incorrect', 'empty'] as const;
type Outcome = typeof outcomes[number];
const roles = [undefined, 'api', 'render', 'db', 'replica'] as const;
const sources = [undefined, 'memory', 'db', 'replica', 'shared'] as const;
const roleCode = (name?: string) => name === 'api' ? 1 : name === 'render' ? 2 : name === 'db' ? 3
	: name === 'replica' ? 4 : 0;

export interface LineStage {
	kind: 'send' | 'flight' | 'queue' | 'wait' | 'cpu' | 'commit' | 'apply' | Outcome;
	at: number;
	end: number;
	role?: Role;
	host?: string;
	index?: number;
	pod?: number;
	leg?: LineLeg;
	position?: number;
	/** Scheduled CPU finish, even if a cut or the end of a run stops work early. */
	serviceUntil?: number;
	/** Zero-based index in this host’s service history, independent of concurrent work. */
	serviceSlot?: number;
	refusal?: AdmissionRefusal;
}

export interface LineTrip {
	/** Dispatch order survives a refit even if Pod and packet IDs change. */
	ordinal: number;
	mode: 'open' | 'preview' | 'save';
	key?: string;
	wanted?: number;
	revision?: number;
	cached?: boolean;
	/** Visible at the caller's decision, independently of eventual delivery. */
	lookup?: {
		at: number;
		pod: number;
		host: string;
		role: 'api' | 'render';
		source: 'db' | 'replica' | 'memory' | 'shared';
		/** Dispatch ordinal, only when the caller owning the read was sampled. */
		leader?: number;
		version?: number;
		filledAt?: number;
		expiresAt?: number;
	};
	id?: number;
	at: number;
	due: number;
	end: number;
	result: 'served' | 'missed';
	limit?: Role;
	stages: LineStage[];
	copy?: LineCopy & { end: number; lag?: number; stages: LineStage[] };
	/** Distinct seek stops on the client and publication tracks. */
	times: number[];
}

// Contacts point into existing histories. Legs stay in playback order.
const enum Field {
	Ordinal, Packet, Outcome, Role, Limit,
	Open, Key, Wanted, Revision, Source, Reader, CachedVersion, Leader,
	Api, ApiPod, ApiSlot, Render, RenderPod, RenderSlot, Db, DbPod, DbSlot,
	FirstLeg, SecondLeg, ThirdLeg, FourthLeg, FifthLeg, SixthLeg, Width,
}
const contact = (role?: Role) => role === 'db' || role === 'replica' ? Field.Db : role === 'api' ? Field.Api : Field.Render;
export interface LineSamples {
	keys: string[];
	length: number;
	rows: Int32Array<ArrayBuffer>;
	due: Float64Array<ArrayBuffer>;
	end: Float64Array<ArrayBuffer>;
	decision: Float64Array<ArrayBuffer>;
	filled: Float64Array<ArrayBuffer>;
	expires: Float64Array<ArrayBuffer>;
}

export class TripRecorder {
	private readonly names = new Map<string, number>();
	readonly samples: LineSamples;
	// A dispatch without an address also receives an immediate, synchronous
	// failure. It has no packet ID and no physical flight.
	private readonly pending = new Map<number | undefined, number>();

	constructor(capacity: number) {
		const buffer = new ArrayBuffer(capacity * (Field.Width * 4 + 40));
		this.samples = {
			length: 0, keys: [], rows: new Int32Array(buffer, capacity * 40),
			due: new Float64Array(buffer, 0, capacity), end: new Float64Array(buffer, capacity * 8, capacity),
			decision: new Float64Array(buffer, capacity * 16, capacity),
			filled: new Float64Array(buffer, capacity * 24, capacity),
			expires: new Float64Array(buffer, capacity * 32, capacity),
		};
	}

	send(ordinal: number, due: number, service: string, id?: number, request?: Pick<Visit, 'key' | 'want' | 'via'>) {
		const { rows } = this.samples;
		const i = this.samples.length++, row = i * Field.Width;
		rows[row + Field.Ordinal] = ordinal;
		rows[row + Field.Packet] = id ?? 0;
		rows[row + Field.Role] = roleCode(service);
		if (request?.key !== undefined) {
			const key = String(request.key);
			let code = this.names.get(key);
			if (!code) this.names.set(key, code = this.samples.keys.push(key));
			rows[row + Field.Key] = code;
			rows[row + Field.Open] = Number(request.via === 'db');
			rows[row + Field.Wanted] = request.want ?? -1;
		}
		this.samples.due[i] = due;
		this.pending.set(id, i);
	}

	lookup(id: number, at: number, reader: 'api' | 'render', source: NonNullable<LineTrip['lookup']>['source'],
		copy?: Readonly<PodCopy>, leader?: number) {
		const i = this.pending.get(id);
		if (i === undefined) return;
		const { rows, decision, filled, expires } = this.samples;
		const row = i * Field.Width;
		decision[i] = at;
		rows[row + Field.Reader] = roleCode(reader);
		rows[row + Field.Source] = sources.indexOf(source);
		if (leader !== undefined) {
			const owner = this.pending.get(leader);
			if (owner !== undefined) rows[row + Field.Leader] = rows[owner * Field.Width + Field.Ordinal];
		}
		if (copy) {
			rows[row + Field.CachedVersion] = copy.revision;
			filled[i] = copy.available;
			expires[i] = copy.expires;
		}
		return rows[row + Field.Ordinal];
	}

	tracks(id: number) { return this.pending.has(id); }

	flight(id: number, index: number) {
		const i = this.pending.get(id);
		if (i === undefined) return false;
		const { rows } = this.samples;
		let field = i * Field.Width + Field.FirstLeg;
		while (field < (i + 1) * Field.Width && rows[field]) field++;
		if (field === (i + 1) * Field.Width) return false;
		rows[field] = index + 1;
		return true;
	}

	admit(id: number, role: Role, index: number, pod: number, slot: number) {
		const i = this.pending.get(id);
		if (i === undefined) return;
		const { rows } = this.samples;
		const offset = i * Field.Width + contact(role);
		rows[offset] = index + 1;
		rows[offset + 1] = pod;
		rows[offset + 2] = slot;
	}

	finish(id: number | undefined, at: number, outcome: Outcome, service?: string, limit?: string, version?: number) {
		const i = this.pending.get(id);
		if (i === undefined) return;
		this.pending.delete(id);
		const { rows, end } = this.samples;
		const row = i * Field.Width;
		end[i] = at;
		rows[row + Field.Outcome] = outcomes.indexOf(outcome);
		rows[row + Field.Revision] = version ?? -1;
		if (service) rows[row + Field.Role] = roleCode(service);
		rows[row + Field.Limit] = roleCode(limit);
	}
}

/** Count entries in a sorted timeline through the cursor. */
export function count(times: ArrayLike<number>, at: number, inclusive = true) {
	let lo = 0, hi = times.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (times[mid] < at || (inclusive && times[mid] === at)) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** One-based FIFO position, excluding the running job. */
export function tripPlace(line: ServiceLine, stage: LineStage, now: number) {
	if (stage.kind !== 'queue' || now < stage.at || now >= stage.end) return 0;
	const { starts } = line.history[stage.index!];
	return stage.position! - (count(starts, now) - count(starts, stage.at));
}

export function tripAt(trip: LineTrip, now: number) {
	if (trip.mode === 'save') {
		const commit = trip.stages.find(stage => stage.kind === 'commit' && stage.at === now);
		if (commit) return commit;
	}
	return trip.stages.findLast(s => s.at <= now);
}

/** A table lookup that never reached a reader. A refused admission,
 * empty row or lost reply is a different failure even if no data came back. */
export function unavailableRead(trip: LineTrip, now: number) {
	const read = trip.lookup;
	if (!read || read.source === 'memory' || read.source === 'shared' || now < trip.end) return;
	const failure = tripAt(trip, now);
	if (failure?.kind !== 'unavailable' || (failure.role !== 'db' && failure.role !== 'replica')) return;
	if (!trip.stages.some(s => s.kind === 'cpu' && (s.role === 'db' || s.role === 'replica'))) return read;
}

export function copyAt(trip: LineTrip, now: number) {
	return trip.copy?.stages.findLast(stage => stage.at <= now);
}

/** Reconstruct a selected dispatch only. Rows and legs can be interleaved
 * arbitrarily with other requests, even with exactly matching timestamps. */
export function lineTrip(line: ServiceLine, ordinal: number): LineTrip | undefined {
	if (ordinal < 0) return saveTrip(line, -ordinal - 1);
	const { rows, length } = line.samples;
	let lo = 0, hi = length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (rows[mid * Field.Width + Field.Ordinal] < ordinal) lo = mid + 1;
		else hi = mid;
	}
	const row = lo * Field.Width;
	if (lo === length || rows[row + Field.Ordinal] !== ordinal) return;
	return reconstruct(line, line.samples, lo);
}

/** Save originals are always recorded and never consume a read ordinal. */
export function saveTrip(line: ServiceLine, index: number): LineTrip | undefined {
	const save = line.saves[index];
	if (save) return reconstruct(line, line.saveSamples, index, save);
}

function residentAt(host: ServiceLine['history'][number], now: number) {
	const second = Math.min(host.residents.length - 1, Math.floor(Math.max(0, now) / 1000));
	return host.residents[second];
}

/** Explicit seek within the current Pod's lifetime, even if its first
 * recorded lookup is ahead of the cursor. A restart also clears RAM. */
export function findRead(line: ServiceLine, hostId: string, now: number, filter: 'first' | 'hit' | 'shared') {
	const host = line.history.find(h => h.id === hostId);
	if (!host) return;
	const ordinal = residentAt(host, now)?.[filter];
	if (ordinal !== undefined) return lineTrip(line, ordinal);
}

function work(stages: LineStage[], line: ServiceLine, index: number, pod: number | undefined,
	slot: number, close: number, commit?: number) {
	if (slot < 1) return;
	const h = line.history[index];
	const place = { host: h.id, index, role: h.role, pod };
	const arrive = h.arrivals[slot - 1];
	const start = Math.min(close, h.starts[slot - 1]), until = Math.min(close, h.ends[slot - 1]);
	if (arrive < start) stages.push({
		kind: 'queue', at: arrive, end: start, ...place, position: slot - count(h.starts, arrive),
	});
	if (start < until) stages.push({
		kind: 'cpu', at: start, end: until, ...place,
		serviceSlot: slot - 1, serviceUntil: h.interrupted?.get(slot - 1) ?? h.ends[slot - 1],
	});
	if (commit === until && (h.role === 'db' || h.role === 'replica'))
		stages.push({ kind: 'commit', at: until, end: until, ...place });
}

function accountForCut(stages: LineStage[], stop: number) {
	// A lost Pod releases its lane on the cut. The engine detects the
	// failure when the outstanding operation would have completed.
	const last = stages.at(-1);
	if (last && last.end < stop && (last.kind === 'queue' || last.kind === 'cpu'))
		stages.push({ ...last, kind: 'interrupted', at: last.end, end: stop });
}

function publication(line: ServiceLine, save?: LineSave): LineTrip['copy'] {
	if (save?.publication === undefined) return;
	const copy = line.copies[save.publication];
	const end = copy.apply ?? copy.failed ?? line.frames[line.frames.length - 1].at;
	const lag = copy.apply === undefined ? undefined : copy.apply - save.end;
	const stages: LineStage[] = [];
	const { leg, pod } = copy;
	const index = leg ? line.history.findIndex(h => h.id === leg.to) : undefined;
	if (leg && index !== undefined) {
		stages.push({ kind: 'flight', at: leg.start, end: Math.min(end, leg.end), leg,
			host: leg.to, role: 'replica', index });
		work(stages, line, index, pod, copy.slot ?? 0, end);
		accountForCut(stages, end);
	}
	const kind = copy.apply !== undefined ? 'apply' : copy.cause ?? 'cutoff';
	stages.push({ kind, at: end, end, host: leg?.to, role: 'replica', index, pod, refusal: line.refusals.get(copy.id) });
	return { ...copy, end, lag, stages };
}

function reconstruct(line: ServiceLine, samples: LineSamples, i: number, save?: LineSave): LineTrip {
	const { rows, due, end } = samples;
	const row = i * Field.Width, ordinal = rows[row + Field.Ordinal];
	const kind = save ? (save.ok ? 'served' : save.end < save.due ? 'cutoff' : 'deadline')
		: outcomes[rows[row + Field.Outcome]];
	const close = save?.end ?? (kind === 'cutoff' ? line.frames[line.frames.length - 1].at : end[i]);
	const at = save?.at ?? line.sent[ordinal - 1];
	const source = sources[rows[row + Field.Source]];
	const reader = roles[rows[row + Field.Reader]];
	const stages: LineStage[] = [{ kind: 'send', at, end: at }];
	for (let j = Field.FirstLeg; j < Field.Width; j++) {
		const leg = line.legs[rows[row + j] - 1];
		if (!leg) break;
		const host = leg.reply ? leg.from : leg.to;
		const index = line.history.findIndex(h => h.id === host);
		const h = line.history[index];
		const role = h.role;
		const offset = row + contact(role);
		const pod = rows[offset + 1] || undefined;
		stages.push({ kind: 'flight', at: leg.start, end: Math.min(close, leg.end), leg, host, index, role });
		if (!leg.reply) work(stages, line, index, pod, rows[offset + 2], close, save?.commit);
		if (!leg.reply && source === 'shared' && role === reader) {
			const next = j + 1 < Field.Width ? line.legs[rows[row + j + 1] - 1] : undefined;
			stages.push({ kind: 'wait', at: samples.decision[i], end: next?.start ?? close, host, index, role, pod });
		}
	}
	const stop = save?.causeAt ?? close;
	accountForCut(stages, stop);
	const role = kind === 'served' ? undefined : save ? save.role : roles[rows[row + Field.Role]];
	const offset = row + contact(role);
	const index = role ? rows[offset] - 1 : -1;
	const place = index >= 0 ? { host: line.history[index].id, index, pod: rows[offset + 1] } : {};
	if (save?.causeAt !== undefined && stop < close) {
		const failure = save.cause === 'unrouted' || save.cause === 'unavailable' ? 'unavailable'
			: save.cause === 'interrupted' ? 'interrupted' : 'refused';
		stages.push({ kind: failure, at: stop, end: close, role, ...place, refusal: line.refusals.get(rows[row + Field.Packet]) });
	}
	stages.push({ kind, at: close, end: close, role, ...place,
		refusal: kind === 'refused' ? line.refusals.get(rows[row + Field.Packet]) : undefined });
	const key = samples.keys[rows[row + Field.Key] - 1];
	const want = rows[row + Field.Wanted], version = rows[row + Field.Revision];
	let lookup: LineTrip['lookup'];
	if (source && (reader === 'api' || reader === 'render')) {
		const caller = row + contact(reader);
		lookup = { source, role: reader, at: samples.decision[i], pod: rows[caller + 1],
			host: line.history[rows[caller] - 1].id };
		if (source === 'shared' && rows[row + Field.Leader]) lookup.leader = rows[row + Field.Leader];
		if (source === 'memory') {
			lookup.version = rows[row + Field.CachedVersion];
			lookup.filledAt = samples.filled[i];
			lookup.expiresAt = samples.expires[i];
		}
	}
	const copy = publication(line, save);
	const stops = new Set(stages.map(stage => stage.at));
	if (lookup) stops.add(lookup.at);
	if (copy) for (const stage of copy.stages) stops.add(stage.at);
	return {
		copy, times: [...stops].sort((a, b) => a - b),
		ordinal, id: rows[row + Field.Packet] || undefined, at, due: due[i], end: close,
		mode: save ? 'save' : rows[row + Field.Open] ? 'open' : 'preview', key: save?.key ?? key,
		wanted: save ? save.revision : key !== undefined && want >= 0 ? want : undefined,
		revision: save ? (save.ok ? save.revision : undefined)
			: key !== undefined && version >= 0 && kind !== 'cutoff' ? version : undefined,
		lookup, cached: source && source === 'memory',
		result: kind === 'served' ? 'served' : 'missed', limit: save?.role ?? roles[rows[row + Field.Limit]], stages,
	};
}

export interface TripFilter {
	host?: string;
	result?: LineTrip['result'];
	stale?: boolean;
	forward?: boolean;
	/** Only a negative admission slot at the selected host qualifies.
	 * An earlier queue may have consumed most of the crew’s deadline. */
	refusedHere?: boolean;
}

/** A host focus follows admissions. A result filter additionally requires
 * an observed outcome. Looking ahead requires an explicit request. */
export function findTrip(line: ServiceLine, now: number, filter: TripFilter = {}): LineTrip | undefined {
	const { rows, length, end } = line.samples;
	const host = filter.host === undefined ? -1 : line.history.findIndex(h => h.id === filter.host);
	if (filter.host !== undefined && host < 0) return;
	const h = line.history[host];
	const field = contact(h?.role);
	// A host can retain the same Pod number across a restart. Match
	// the actual lifetime as well as the number when seeking a visit.
	const current = h && residentAt(h, now);
	if (h && !current) return;
	const close = line.frames[line.frames.length - 1].at;
	let prior = -1, future = -1, recent = -Infinity, next = Infinity;
	for (let i = 0; i < length; i++) {
		const row = i * Field.Width;
		if (h && rows[row + field] !== host + 1) continue;
		const kind = outcomes[rows[row + Field.Outcome]];
		if (filter.stale && (kind !== 'incorrect' || rows[row + Field.Revision] < 0)) continue;
		if (filter.result && (filter.result === 'served') !== (kind === 'served')) continue;
		const done = kind === 'cutoff' ? close : end[i];
		const slot = rows[row + field + 2];
		if (filter.refusedHere && (!h || slot >= 0 || kind !== 'refused')) continue;
		const at = !h ? done : slot < 0 ? h.refusals[-slot - 1] : h.arrivals[slot - 1];
		if (h && (rows[row + field + 1] !== current?.pod || h.residents[Math.floor(at / 1000)] !== current)) continue;
		if (at <= now && ((!filter.result && !filter.stale) || done <= now)) {
			if (at >= recent) { recent = at; prior = row; }
		} else if (filter.forward && at < next) {
			next = at;
			future = row;
		}
	}
	// An explicit search for a refusal at a rush may land just after
	// the peak. Ordinary host traces continue to prefer the last visit.
	const nearest = filter.refusedHere && future >= 0 && next - now < now - recent;
	const selected = prior < 0 || nearest ? future : prior;
	if (selected >= 0) return lineTrip(line, rows[selected + Field.Ordinal]);
}
