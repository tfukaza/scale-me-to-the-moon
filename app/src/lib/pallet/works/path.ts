import { ClientAgent, type ClientReading } from '../../game/resources/client';
import { missedDeadline } from '../../game/resources/deadline';
import {
	PacketLine,
	stockRoute,
	type Demand,
	type PathLoad,
	type Route,
} from '../../game/resources/packet-line';
import { fit, wired, type Port } from './fitting';
import { programFor, programReplay, type Roof, type TicketHolder } from './roof-program';
import { explainExitHold } from './roof-hold';
import type { Application, Line, Mark, OrderCard, Pad, Check, Receipt } from './types';

export type PathSettings = Route;
type Part = Port<PathSettings>;
type Limit = { metric: keyof typeof measures; target: number; max?: boolean };
export interface PathCard extends OrderCard {
	roof?: Roof;
	sockets: readonly Part[];
	fixed: Partial<Route>;
	load: PathLoad;
	/** Explicit sender for each order. A data key can be shared by several people. */
	callers?: readonly ({ id: string; name: string; subject: string; withinMs?: number; replicated?: boolean; refusal?: boolean } | undefined)[];
	openReturn?: boolean;
	startWithCache?: boolean;
	limit: number;
	/** Follow the final revisit on both sides of the cache comparison. */
	revisit?: boolean;
	check: readonly Limit[];
}
const measures = {
	good: 'Correct in time',
	fresh: 'Fresh readbacks',
	saved: 'Saved links correct',
	hits: 'Shelf hits',
	writes: 'Writes confirmed',
	synced: 'Confirmed after remote apply',
	fetches: 'Origin reads',
	budget: 'Lease credits',
	pool: 'Peak connections',
	declined: 'Rejected before commit',
	refusals: 'Refusals on time',
	lost: 'Confirmed edits lost',
	unsafe: 'Overlapping leases',
	timeout: 'Commit timeouts',
	refused: 'Intake drops',
	overflow: 'Send buffer drops',
	stale: 'Wrong replies',
	rent: 'Remote stores',
	worst: 'Worst wave on time',
};

export function measurePath(
	c: Application<PathCard>,
	pins: readonly number[],
	seed: number,
	inspect?: (run: PacketLine) => ReadonlySet<Demand>,
) {
	const p = fit<PathSettings>({ ...stockRoute, ...c.fixed }, c.sockets, pins);
	if (c.roof && !p.programs) p.program = programFor(c.roof, pins);
	const hosts = c.load.hostPads;
	// Each platform's own modules, or the one program every host shares.
	const programOf = (pad: number) => (p.programs && hosts ? p.programs[hosts.indexOf(pad)] : p.program);
	const primary = c.load.primary ?? 2;
	// A built installation supplies its hosts' slots with the topology.
	if (hosts && c.fixed.hostSlots === undefined) {
		p.hostSlots = hosts.map((pad) => {
			const i = c.sockets.findIndex((s) => s.pad === pad && s.parts.some((part) => part.api !== undefined));
			return i < 0 ? 0 : (c.sockets[i].parts[pins[i]].api ?? 0);
		});
	}
	const trial = new PacketLine(c.load, p, seed).finish();
	const { stats: s, received, marks } = trial;
	const clients: ClientReading[] = [];
	let lastCutoff = 0;
	const holders = new Map<Demand, TicketHolder>();
	const callers = new Map(c.load.requests.map((d, i) => [d, c.callers?.[i]]));
	const due = (d: Demand) => d.at + (callers.get(d)?.withinMs ?? c.limit);
	const judge = (line: PacketLine, offset = 0) => {
		const complete = inspect?.(line);
		for (const trace of line.traces) {
			const program = programOf(trace.pad);
			if (program) explainExitHold(trace, program.grid);
		}
		const correct = ({ demand: d, version, row }: (typeof received)[number]) => {
			const caller = callers.get(d);
			if (caller?.refusal || (complete && !complete.has(d))) return false;
			if (caller?.replicated && !line.matchesReplica(d, row)) return false;
			return d.put === undefined && d.expect === undefined ? version > 0 : version === (d.put ?? d.expect);
		};
		if (c.callers) {
			const people = new Map<string, ClientAgent>();
			const deliveries = new Map(line.received.map(reply => [reply.demand, reply]));
			for (const [i, demand] of c.load.requests.entries()) {
				const caller = c.callers[i];
				if (!caller) continue;
				let person = people.get(caller.id);
				if (!person) {
					person = new ClientAgent(caller.id);
					people.set(caller.id, person);
				}
				const at = demand.at + offset;
				const limit = caller.withinMs ?? c.limit;
				if (line === trial && line.pair && (p.program || p.programs)) holders.set(demand, {
					customer: { id: caller.id, name: caller.name },
					due: at + limit,
					expectsRefusal: !!caller.refusal,
					expectsReplica: !!caller.replicated,
				});
				const dispatch = line.sends.get(demand);
				if (dispatch?.adapter) dispatch.responseDueAt = at + limit;
				const visit = person.begin(at, { due: at + limit });
				const reply = deliveries.get(demand);
				const refusal = line.refusals.get(demand);
				const blocked = line.blocked.get(demand);
				const terminal = reply?.mark ?? refusal ?? blocked;
				// A pickup and an edit can share both the caller and the timestamp.
				// Use the offer ordinal even when admission never allocated a trace.
				const identity = { id: caller.id, start: at, submission: i };
				if (dispatch) dispatch.visit = identity;
				if (terminal) terminal.visit = identity;
				const contacts = line.contacts.get(demand);
				if (contacts) for (const contact of contacts) contact.visit = identity;
				const unsent = !dispatch && blocked?.pad === 0;
				if (reply) visit.finish(reply.at + offset, correct(reply));
				else if (refusal) visit.finish(refusal.at + offset, !!caller.refusal);
				else if (unsent) visit.close(blocked.at + offset, 'rejected');
				else {
					// A silent drop sends no refusal back to the customer. Their own
					// deadline ends the wait, independently of the last machine event.
					const cutoff = Number.isFinite(limit) ? at + limit : line.now + offset;
					visit.close(cutoff);
					lastCutoff = Math.max(lastCutoff, cutoff);
				}
				const action = caller.refusal ? 'Refuse the change to ' : demand.put !== undefined ? 'Confirm my change to ' : 'Send my copy of ';
				const expectation = action + caller.subject + ' within ' + limit + ' ms.';
				let result: string | undefined, missed: string | undefined;
				if (unsent) {
					missed = blocked.bufferFull === 'sender' ? 'The send buffer was full.' : 'I could not send my request.';
				} else if (refusal) {
					if (!caller.refusal) missed = 'My save was refused.';
					else if (missedDeadline(refusal.at, due(demand))) missed = 'My refusal arrived late.';
					else result = 'My edit was refused before saving.';
				} else if (caller.refusal) {
					missed = reply?.row && !reply.echoed
						? 'I got a receipt for an edit that should have been refused.' : 'I never got a refusal.';
				} else if (caller.replicated && reply?.row && !reply.echoed) {
					if (!line.matchesReplica(demand, reply.row)) missed = 'The second site lacked my change when I got the receipt.';
					else if (missedDeadline(reply.at, due(demand))) missed = 'Both sites saved it, but the receipt was late.';
					else result = 'Both sites had my change when I got the receipt.';
				} else if (reply?.row && !reply.echoed && demand.expect !== undefined && reply.version !== demand.expect) {
					missed = 'I got v' + reply.version + ' instead of v' + demand.expect + '.';
				}
				clients.push({ ...visit.reading(caller.name, expectation, result, missed), submission: i });
			}
		}
		return (reply: (typeof received)[number]) =>
			!missedDeadline(reply.at, due(reply.demand)) && correct(reply);
	};
	const good = judge(trial);
	const count = received.filter(good).length;
	let worst = count;
	let worstStart = 0;
	const waves: string[] = [];
	if (c.load.down !== undefined) {
		const summarize = (down: number, served: number) =>
			waves.push('Host ' + (down + 1) + ' off · ' + served + '/' + c.load.requests.length);
		summarize(c.load.down, count);
		let waveStart = 0;
		let traceId = trial.traces.reduce((n, trace) => Math.max(n, trace.id), 0);
		for (let down = 0; down < (hosts?.length ?? 2); down++) {
			if (down === c.load.down) continue;
			const other = new PacketLine({ ...c.load, down }, p, seed).finish();
			const offset = (marks.at(-1)?.at ?? 0) + 50;
			const result = other.received.filter(judge(other, offset)).length;
			summarize(down, result);
			if (result < worst) worstStart = marks.length;
			worst = Math.min(worst, result);
			// Each replay is a fresh outage. Restore the old host before the
			// next dispatch, even when it has no work in the new wave.
			for (let i = waveStart; i < marks.length; i++) {
				const m = marks[i];
				if (m.op === 'off' && m.until === undefined) m.until = offset;
			}
			waveStart = marks.length;
			marks.push({
				at: offset,
				pad: 0,
				op: 'work',
				key: 0,
				text: 'Repeat the same crowd with host ' + (down + 1) + ' offline.',
			});
			// Offset both ends of a dispatch together. Simultaneous requests
			// for the same key still have distinct tickets in this wave.
			const tickets = new Map<NonNullable<Mark['request']>, NonNullable<Mark['request']>>();
			const copied = new Map<Mark, Mark>();
			for (const m of other.marks) {
				if (m.request && !tickets.has(m.request))
					tickets.set(m.request, { ...m.request, at: m.request.at + offset });
				marks.push({
					...m,
					at: m.at + offset,
					arrived: m.arrived === undefined ? undefined : m.arrived + offset,
					cacheWork: m.cacheWork && { start: m.cacheWork.start + offset, end: m.cacheWork.end + offset },
					shelf: m.shelf?.map((item) => item.expires === undefined ? item : { ...item, expires: item.expires + offset }),
					adapter: m.adapter && { slot: m.adapter.slot, start: m.adapter.start + offset, end: m.adapter.end + offset },
					loss: m.loss && {
						...m.loss,
						at: m.loss.at + offset,
						departed: m.loss.departed === undefined ? undefined : m.loss.departed + offset,
						due: m.loss.due === undefined ? undefined : m.loss.due + offset,
					},
					until: m.until === undefined ? undefined : m.until + offset,
					localWork: m.localWork?.map(({ start, end }) => ({ start: start + offset, end: end + offset })),
					request: m.request && tickets.get(m.request),
					responseDueAt: m.responseDueAt === undefined ? undefined : m.responseDueAt + offset,
				});
				copied.set(m, marks[marks.length - 1]);
			}
			// The roof and service view must describe the same outage wave.
			for (const trace of other.traces) {
				trial.traces.push({
					...trace, id: ++traceId, at: trace.at + offset, entered: trace.entered + offset,
					end: trace.end + offset, outcome: trace.outcome && copied.get(trace.outcome),
					steps: trace.steps.map(step => {
						const { call, unanswered, blockedAt } = step;
						return {
							...step, arrive: step.arrive + offset, start: step.start + offset, end: step.end + offset,
							blockedAt: blockedAt === undefined ? undefined : blockedAt + offset,
							belt: step.belt?.map(m => ({ start: m.start + offset, end: m.end + offset })),
							unanswered: unanswered && { ...unanswered,
								depart: unanswered.depart + offset, arrive: unanswered.arrive + offset },
							call: call && {
								...call, depart: call.depart + offset, arrive: call.arrive + offset,
								start: call.start + offset, end: call.end + offset, returned: call.returned + offset,
								liftAt: call.liftAt + offset, resume: call.resume + offset,
								cleared: call.cleared === undefined ? undefined : call.cleared + offset,
							},
						};
					}),
				});
			}
		}
	}
	const synced = inspect || c.callers
		? received.filter((v) => good(v) && trial.matchesReplica(v.demand, v.row)).length
		: s.synced;
	// The run pays for installed capacity, including idle equipment.
	// Keep each amount next to the computation used for the grade.
	const lease = [
		['App', (p.hostSlots?.reduce((total, n) => total + n, 0) ?? p.api * p.apps) * (p.cpuSpeed ?? 1) * 2],
		['Disk', p.db ? p.disks * 3 * (p.shards + (p.spareStores ?? 0)) : 0],
		['Cache', p.cache ? 2 : 0],
		['Adapter', p.transfer ? 48 / p.transfer : 0],
		['Rack', p.buffer < 64 ? p.buffer : 0],
		['Send buffer', p.sendSlots ?? 0],
	] as const;
	const values: Record<keyof typeof measures, number> = {
		good: count,
		worst,
		fresh: received.filter((v) => v.demand.editor && good(v)).length,
		saved: received.filter((v) => v.demand.ticket !== undefined && good(v)).length,
		hits: s.hits,
		fetches: s.fetches,
		writes: trial.confirmed.length,
		synced,
		declined: s.declined,
		refusals: Array.from(trial.refusals).filter(([d, mark]) =>
			(!c.callers || callers.get(d)?.refusal) && !missedDeadline(mark.at, due(d))).length,
		lost: s.lost,
		unsafe: s.unsafe,
		timeout: s.timedOut,
		refused: s.refused,
		overflow: s.overflow,
		pool: s.peak,
		stale: received.filter((v) => v.demand.expect !== undefined && v.version !== v.demand.expect).length,
		rent: +p.db,
		budget: lease.reduce((sum, [, cost]) => sum + cost, 0),
	};
	const checks: Check[] = c.check.map(({ metric, target, max }) => ({
		name: measures[metric],
		resource: metric === 'fetches' ? 'origin' : undefined,
		value: values[metric],
		target,
		max,
		bill:
			metric === 'budget'
				? {
						text:
							lease
								.filter(([, cost]) => cost > 0)
								.map(([part, cost]) => part + ' ' + cost)
								.join(' · ') + ' cr',
					}
				: metric === 'rent' && p.db
					? {
							text: p.embedded ? 'Remote store rented · SQLite handled the work' : 'Remote store rented',
							pad: primary,
						}
					: undefined,
	}));
	// A busy app can reject an earlier pallet than the sender does.
	// Trace the event that actually contributed to the selected count.
	for (const [i, { metric }] of c.check.entries()) {
		if (metric === 'refusals') {
			for (const [d, caller] of callers) {
				if (!caller?.refusal) continue;
				const refusal = trial.refusals.get(d);
				if (refusal && !missedDeadline(refusal.at, due(d))) continue;
				const actual = refusal ?? trial.blocked.get(d) ?? received.find(r => r.demand === d)?.mark;
				if (actual) checks[i].focus = marks.indexOf(actual);
				break;
			}
		}
		if (metric === 'unsafe' && trial.unsafePromotion) {
			const promotion = trial.unsafePromotion;
			promotion.diagnosis = { pad: promotion.pad, summary: 'Promoted at ' + promotion.at + ' ms · old lease still active' };
			checks[i].focus = marks.indexOf(promotion);
		}
		if ((metric !== 'overflow' && metric !== 'refused') || !checks[i].value) continue;
		const buffer = metric === 'overflow' ? 'sender' : 'intake';
		const first = marks.findIndex((m) => m.bufferFull === buffer);
		if (first >= 0) checks[i].focus = first;
	}
	const fitted = c.pads.map((pad, i) => {
		if (i === 0 && p.transfer && p.sendSlots) return { sendSlots: p.sendSlots };
		const host = hosts?.indexOf(i) ?? -1;
		if (host >= 0 && p.hostSlots) return {
			tier: p.hostSlots[host], offline: !p.hostSlots[host],
			initialShelf: p.embedded && (!p.localStores || p.localStores[host]) ? trial.initialShelves[host] : undefined,
		};
		if (i === c.load.balancer) return { offline: !p.balanced };
		if (i === 1 || i === c.load.double) {
			return {
				tier: p.api,
				offline: i !== 1 && p.apps === 1,
				initialShelf: p.embedded ? trial.initialShelves[i === 1 ? 0 : 1] : undefined,
			};
		}
		if (i === primary)
			return {
				tier: p.disks,
				diskLanes: p.db && !p.embedded ? p.disks : 0,
				offline: !p.db,
				initialShelf: p.db && !p.embedded ? trial.initialShelves[0] : undefined,
			};
		if (i === c.load.edge) return { offline: !p.cache };
		if (i === c.load.secondary)
			return {
				offline: !p.copy && p.shards === 1,
				copyOnly: p.copy && !p.publicCopy && !p.editorCopy &&
					c.sockets.some((s) => s.parts.some((part) => part.publicCopy !== undefined)),
				tier: p.disks,
				diskLanes: p.copy || p.shards > 1 ? p.disks : 0,
				initialShelf: p.copy || p.shards > 1 ? trial.initialShelves[1] : undefined,
			};
		return {};
	});
	const review: Receipt['review'] = (() => {
		if (!c.cargo) return;
		if (waves.length) {
			const first = marks.findIndex((m, i) => i >= worstStart && m.slip && (!m.slip.complete || m.slip.late));
			const check = checks[c.check.findIndex((v) => v.metric === 'worst')];
			if (first >= 0 && check) check.focus = first;
			const box = first >= 0 ? marks[first] : marks.find((m) => m.slip);
			if (box) return { box, note: waves.join(' · ') };
		}
		const sync = checks[c.check.findIndex((v) => v.metric === 'synced')];
		if (sync) {
			const local = received.filter((r) => r.demand.put && r.origin === 2);
			const unprotected = local.find((r) => !trial.appliedAtReply.has(r.demand) || !good(r));
			if (unprotected) {
				sync.focus = marks.indexOf(unprotected.mark);
				const applied = trial.remote.get(unprotected.demand);
				if (applied !== undefined && applied > unprotected.at)
					unprotected.mark.diagnosis = {
						pad: unprotected.origin,
						summary: 'Receipt ' + unprotected.at + ' ms · replica ' + applied + ' ms',
					};
			}
			const box = unprotected ?? local[0];
			if (box)
				return { box: box.mark, onlyHere: true, note: synced + '/' + local.length + ' confirmed in time with both copies' };
		}
		const editor = received.find((r) => r.demand.editor);
		if (editor) return { box: editor.mark };
		if (c.load.edge === undefined) return;
		const save = received.find((r) => r.demand.put);
		const sample = c.revisit
			? received.at(-1)
			: save
				? received.find((r) => !r.demand.put && r.demand.at > save.at)
				: received.find((r) => r.via === 'cache');
		// A stale pickup can return before the save receipt. Show the
		// actual failed visit even if the next scan already sees the edit.
		const box = received.find((r) => !good(r)) ?? sample ?? received[0];
		if (!box) return;
		if (c.revisit) {
			const index = c.check.findIndex((c) => c.metric === 'hits');
			if (index >= 0) checks[index].focus = marks.indexOf(box.mark);
		}
		const originCap = checks[c.check.findIndex((v) => v.metric === 'fetches')];
		if (originCap) {
			const repeated = c.revisit ? box : received.find((r) => !r.demand.put && r.via !== 'cache' && r.demand.at > 0);
			if (repeated) originCap.focus = marks.indexOf(repeated.mark);
		}
		const purge = marks.find((m) => m.purge);
		const counts =
			s.fetches +
			' origin ' +
			(s.fetches === 1 ? 'read' : 'reads') +
			' · ' +
			s.hits +
			(s.hits === 1 ? ' hit' : ' hits');
		return { box: box.mark, note: (purge ? purge.text + ' · ' : '') + counts };
	})();
	return {
		...(c.roof && (p.program || p.programs) && {
			program: programReplay(c.roof, programOf, p, trial,
				c.pads.flatMap((pad, i) => pad.kind === 'app' && i !== c.load.balancer && (!hosts || hosts.includes(i)) &&
					!fitted[i].offline && programOf(i) ? [i] : []), holders),
		}),
		...(clients.length && { clients }),
		marks,
		checks,
		fitted,
		duration: Math.ceil(Math.max(marks.at(-1)!.at + 35, lastCutoff)),
		review,
	};
}
const min = (metric: Limit['metric'], target: number): Limit => ({ metric, target });
const max = (metric: Limit['metric'], target: number): Limit => ({ metric, target, max: true });
const all = (n: number) => min('good', n);
const lease = (n: number) => max('budget', n);
const client: Pad = { name: 'Customers', kind: 'client' },
	app: Pad = { name: 'Server platform', kind: 'app', type: 'nodejs' as const },
	db: Pad = { name: 'PostgreSQL', kind: 'store', type: 'postgresql' as const },
	other: Pad = { name: 'PostgreSQL B', kind: 'store', type: 'postgresql' as const },
	copy: Pad = { name: 'Replica', kind: 'replica', type: 'postgresql-replica' as const },
	edge: Pad = { name: 'CDN', kind: 'cache' },
	redis: Pad = { name: 'Redis', kind: 'cache', type: 'redis' as const };
const pads = [client, app, db];
const part = (pad: number, title: string, help: string, choices: Record<string, Partial<Route>>): Part => ({
	pad,
	title,
	help,
	options: Object.keys(choices),
	parts: Object.values(choices),
});
const cores = part(1, 'App slots', 'Each slot can run one request at a time.', {
	'1 slot': { api: 1 },
	'2 slots': { api: 2 },
	'4 slots': { api: 4 },
});
cores.coreSizes = cores.parts.map((part) => part.api!);
const disks = part(2, 'Disk lanes', 'Each lane can run one query. An extra lane costs three credits.', {
	'1 lane': { disks: 1 },
	'2 lanes': { disks: 2 },
	'4 lanes': { disks: 4 },
});
const pool = part(
	1,
	'PgBouncer',
	'Once the connections fill, further requests wait outside the database. Too many active connections slow queries.',
	{ Bypass: { pool: 100 }, '1 open': { pool: 1 }, '4 open': { pool: 4 }, '10 open': { pool: 10 } },
);
// A bypass is a physical position on the pool lever, before the finite limits.
for (const socket of [cores, disks, pool]) socket.dial = true;
pool.dialLabel = true;
const feed = wired(
	2,
	part(3, 'Copy feed', 'Connect the replica to the writer. Updates travel after each commit.', {
		Unwired: { copy: false },
		Replicate: { copy: true },
	}),
	'source',
);
const browse = wired(
	3,
	part(1, 'Public reads', 'Send an empty tray to its owner or the copy.', {
		Primary: { publicCopy: false },
		Replica: { publicCopy: true },
	}),
);
const editor = part(1, 'Editor reads', 'The person who just saved the edit checks again.', {
	Primary: { editorCopy: false },
	Replica: { editorCopy: true },
});
const split = wired(
	1,
	part(
		3,
		'Ownership',
		'Send matching reads and writes to the same owner. A second disk can run in parallel.',
		{
			'One store': { shards: 1 },
			'Split by key': { shards: 2 },
		},
	),
	'source',
);
const shelf = (pad = 3) =>
	wired(
		1,
		part(pad, 'Read shelf', 'Keep the last two boxes here. A miss goes to the origin.', {
			Bypass: { cache: 0 },
			'2 places': { cache: 2 },
		}),
		'source',
	);
const purge = (pad = 3) =>
	part(pad, 'On write', 'Send a signal to evict an entry when its owner commits.', {
		Keep: { purge: false },
		Purge: { purge: true },
	});
const ttl = part(3, 'Expiry', 'Count from when the shelf receives the copy.', {
	'10 s': { ttl: 10000 },
	'120 ms': { ttl: 120 },
	'20 ms': { ttl: 20 },
});
const order = part(
	3,
	'Evict',
	'When both slots fill, choose the oldest arrival or least recently used copy.',
	{
		FIFO: { fifo: true },
		LRU: { fifo: false },
	},
);
const gate = part(2, 'Confirmation', 'Which commit releases the receipt?', {
	Local: { sync: false },
	'Both sites': { sync: true },
});
const decline = part(2, 'If link down', 'A rejected edit has no local effect. A timeout may have one.', {
	Accept: { decline: false },
	Decline: { decline: true },
});
const lock = part(3, 'Write lease', 'The old lease has 60 ms left when contact fails.', {
	Ignore: { fence: false },
	'Wait for expiry': { fence: true },
});
const switcher = part(3, 'After loss', 'Promotion sends writer traffic to the surviving database, including reads.', {
	'No takeover': { promote: false },
	Promote: { promote: true },
});
const line = part(
	0,
	'Adapter',
	'Time to serialize one image. Faster ports cost more. Fiber still takes 4 ms.',
	{
		'24 ms': { transfer: 24 },
		'12 ms': { transfer: 12 },
		'6 ms': { transfer: 6 },
	},
);
export const buffer = part(1, 'Waiting rack', 'Waiting pallets take space but no CPU slot until admitted.', {
	'No rack': { buffer: 0 },
	'2 places': { buffer: 2 },
	'6 places': { buffer: 6 },
});
buffer.waitingRack = true;
const rd = (at: number, key = 0, expect = 1, editor = false): Demand => ({ at, key, expect, editor });
const wr = (at: number, key = 0, put = 2): Demand => ({ at, key, put });
const wave = (n: number, gap: number, keys = n, start = 0) =>
	Array.from({ length: n }, (_, i) => rd(start + i * gap, i % keys));
const archive = [rd(0), rd(75, 1), rd(150), rd(225, 2), rd(300)];
const hot = [
	rd(0),
	...wave(9, 8, 1, 70),
	wr(160),
	rd(240, 0, 2),
	...wave(9, 8, 1, 310).map((d) => ({ ...d, expect: 2 })),
];
const cards: PathCard[] = [];
function batch(
	id: string,
	equipment: Pad[],
	sockets: Part[],
	fixed: Partial<Route>,
	base: Omit<PathLoad, 'requests'> = {},
) {
	let goal = 0;
	return (
		title: string,
		brief: string,
		lesson: string,
		start: number[],
		requests: Demand[],
		limit: number,
		check: Limit[],
		extra: Partial<PathLoad> = {},
	) =>
		cards.push({
			id,
			goal: ++goal,
			title,
			brief,
			lesson,
			start,
			pads: equipment,
			sockets,
			fixed,
			load: { ...base, requests, ...extra },
			limit,
			check,
		});
}
batch(
	'first-server',
	pads,
	[
		wired(
			1,
			part(0, 'Outbound', 'Connect the launch dock to the server platform.', {
				Loose: { inlet: false },
				Fiber: { inlet: true },
			}),
			'both',
		),
		wired(
			2,
			part(1, 'Store', 'Connect the server platform to the database.', { Loose: { db: false }, Fiber: { db: true } }),
			'both',
		),
		part(1, 'Return', 'Allow the reply to leave the app.', {
			Blocked: { replies: false },
			Open: { replies: true },
		}),
	],
	{},
)(
	'The return trip',
	'Rae saves an edit and reads it back. Return all three pallets within 80 ms each.',
	'A committed write can still leave its sender waiting. Follow the reply back to Rae.',
	[0, 0, 0],
	[wr(0), rd(75, 0, 2, true), rd(140, 0, 2)],
	80,
	[all(3), min('fresh', 1)],
);
const launch = batch('catalog', pads, [disks, pool], { api: 4 });
launch(
	'Opening hour',
	'Twelve product pages need an answer within 90 ms each.',
	'More lanes ran independent queries together. The latency of one query stayed the same.',
	[0, 0],
	wave(12, 15),
	90,
	[all(12)],
);
launch(
	'Every shopper at once',
	'Serve twenty simultaneous lookups in 200 ms. Hold at most six connections.',
	'A pool shifts waiting upstream. Too few connections can also leave lanes idle.',
	[2, 0],
	wave(20, 0),
	200,
	[all(20), max('pool', 6)],
);
batch(
	'guestbook',
	pads,
	[
		part(1, 'Notes', 'Attach a local file to the app or query the server.', {
			Remote: { embedded: false },
			SQLite: { embedded: true },
		}),
		part(2, 'Lease', 'A connected or idle server costs the same.', {
			Rented: { db: true },
			Return: { db: false },
		}),
	],
	{},
)(
	'One quiet inn',
	'Save and read a note on one host within 70 ms each. Release the rented database.',
	'Both visits reached one local file. A different host would need access to that same data.',
	[0, 0],
	[wr(0), rd(90, 0, 2)],
	70,
	[all(2), max('rent', 0)],
);
const morning = batch(
	'morning-edition',
	[...pads, copy],
	[feed, browse, editor],
	{ api: 2 },
	{ secondary: 3, lag: 180 },
);
const rush = [wr(0), ...wave(6, 32, 1, 5).map((d) => ({ ...d, expect: undefined }))];
morning(
	'Newsstand',
	'A correction shares a disk with six visitors. Public readers can see yesterday’s news. Return each tray within 64 ms.',
	'Replicas offload reads. They need both a copy source and a query route.',
	[0, 0, 0],
	rush,
	64,
	[all(7)],
);
morning(
	'The editor checks',
	'Keep public reads under 65 ms. Rae also needs the correction on her first check.',
	'Rae read her own write at its source while the public used the lagging copy.',
	[1, 1, 1],
	[...rush, rd(75, 0, 2, true)],
	64,
	[all(8), min('fresh', 1)],
);
const poster = batch(
	'edge-cdn',
	[...pads, edge],
	[
		shelf(),
		purge(),
		part(
			2,
			'URL',
			'Reusing the same key replaces the original. With edition keys a saved ticket always keeps its old address.',
			{ Shared: { versioned: false }, 'Per edition': { versioned: true } },
		),
	],
	{},
	{ edge: 3 },
);
poster(
	'Festival gates',
	'Six visitors scan one poster. Fetch from origin at most once.',
	'The first miss filled a shelf. The next scan could take a local copy.',
	[0, 0, 0],
	wave(6, 70, 1),
	75,
	[all(6), max('fetches', 1)],
);
poster(
	'Stage change',
	'The printed URL has to show the corrected stage. Serve four reads with only two origin reads.',
	'Purging a shared URL lets the next visitor refill it from the origin.',
	[1, 0, 0],
	[rd(0), rd(80), wr(155), rd(225, 0, 2), rd(300, 0, 2)],
	75,
	[all(5), max('fetches', 2)],
);
poster(
	'Saved posters',
	'The gallery needs both editions after the correction. Return each saved ticket’s own poster within 80 ms.',
	'Distinct keys preserve history. Evicting a cache entry cannot undo an overwrite.',
	[1, 1, 0],
	[wr(0), { ...rd(85), ticket: 1 }, { ...rd(170, 0, 2), ticket: 2 }, { ...rd(250), ticket: 1 }],
	80,
	[all(4), min('saved', 3)],
);
batch('sharding', [...pads, other], [split], { api: 2 }, { secondary: 3 })(
	'Parallel studios',
	'Keep eight publishes and four redirects within 72 ms. Every redirect must find its own studio’s edit.',
	'A shard owns different records. Adding a replica would copy every write.',
	[0],
	[...wave(8, 16).map((d) => wr(d.at, d.key)), ...wave(4, 16, 4, 200).map((d) => ({ ...d, expect: 2 }))],
	72,
	[all(12)],
);
const viral = batch('blog', [...pads, redis], [cores, shelf(), ttl, order], {}, { edge: 3, appMs: 12 });
viral(
	'The front page',
	'Return each tray within 85 ms. Readers arrive in waves and the second wave needs a correction. Use at most four origin reads.',
	'A fast reply can still be stale. The expiry must span nearby visits and end before the next edition.',
	[0, 0, 0, 0],
	hot,
	85,
	[all(hot.length), max('fetches', 4)],
);
viral(
	'Two shelf slots',
	'Readers open A, B, A, C, A. Keep two hits in a two-place shelf.',
	'A second visit renewed A’s place under LRU. FIFO would have kept B instead.',
	[1, 1, 0, 0],
	archive,
	90,
	[all(5), min('hits', 2)],
);
// A load balancer takes turns between the live Node.js platforms. A
// second platform is a separate instance that survives the first.
const balancer: Pad = { name: 'Load balancer', kind: 'app', type: 'nginx' };
const outage = batch(
	'app-outages',
	[...pads, { name: 'Server platform 2', kind: 'app', type: 'nodejs' as const }, balancer],
	[
		part(3, 'Instances', 'The load balancer routes to healthy platforms. One platform is offline in each wave.', {
			One: { apps: 1 },
			Pair: { apps: 2 },
		}),
		cores,
		disks,
	],
	{ balanced: true, balancedFirst: true },
	{ double: 3, down: 0, appMs: 30, balancer: 4 },
);
outage(
	'One outage at a time',
	'Either app can disappear. Replay five seat checks twice and meet 95 ms even in the weaker wave.',
	'More CPU in one process disappears with it. A separate instance took over.',
	[0, 0, 0],
	wave(5, 40),
	95,
	[min('worst', 5)],
);
outage(
	'Opening rush',
	'Survive either outage when twelve fans arrive 10 ms apart. Meet 130 ms per request.',
	'Both the remaining app and the shared database need room for the full crowd.',
	[1, 0, 0],
	wave(12, 10),
	130,
	[min('worst', 12)],
);
const news = batch(
	'breaking-news',
	[...pads, copy],
	[gate, decline, lock, switcher],
	{ copy: true },
	{ secondary: 3 },
);
news(
	'Two confirmed edits',
	'For each reporter, apply the copy before returning a confirmation.',
	'A local acknowledgement can precede the remote commit. Synchronous confirmation includes the copy delay.',
	[0, 0, 0, 0],
	[wr(0), wr(65, 1)],
	180,
	[min('synced', 2), min('writes', 2)],
);
news(
	'Cut fiber',
	'The link fails from 75–250 ms. Refuse the isolated write before commit, and confirm both healthy edits at both sites.',
	'Declining before commit avoids a local change hidden behind a timeout.',
	[1, 0, 0, 0],
	[wr(0), wr(105, 1), wr(285, 2)],
	180,
	[min('synced', 2), min('declined', 1), max('timeout', 0)],
	{ partition: [75, 250], lag: 18 },
);
news(
	'Lease handoff',
	'Confirm the first edit at both sites. Refuse an isolated edit during the 150–230 ms cut. At 260 ms the writer vanishes. Preserve its edit and resume writes without competing leases.',
	'A surviving copy can take writes once the earlier writer is fenced. Replication alone does not elect it.',
	[1, 1, 0, 0],
	[wr(0), wr(167, 2), rd(335, 0, 2), wr(395, 1)],
	180,
	[all(3), min('synced', 1), min('declined', 1), max('unsafe', 0), max('lost', 0)],
	{ loss: 260, partition: [150, 230] },
);
const frames = (n: number, gap: number) => wave(n, gap).map((d) => wr(d.at, d.key));
const images = batch('request-path', pads, [line, cores, buffer], {}, { appMs: 26, diskMs: 5 });
images(
	'Camera uplink',
	'Move ten frames 12 ms apart through the uplink and CPU within 85 ms each.',
	'Serialization competes for the link. A faster link can expose a busy processor.',
	[0, 0, 0],
	frames(10, 12),
	85,
	[all(10)],
);
images(
	'The burst',
	'Save every image from one burst of eight. The rack can hold work until a slot frees. Allow 150 ms.',
	'A deeper rack absorbs a short burst. It cannot increase sustained service capacity.',
	[2, 1, 0],
	frames(8, 0),
	150,
	[all(8), max('refused', 0)],
);
images(
	'Grant renewal',
	'Meet 150 ms for eight frames at 15 ms intervals. Spend at most 12 credits. The disk costs 3, each CPU slot 2, each waiting space 1 and ports 2, 4 or 8.',
	'A slower link still met the steady arrival rate and freed enough budget.',
	[2, 2, 2],
	frames(8, 15),
	150,
	[all(8), lease(12)],
);
const sale = batch(
	'midnight-drop',
	[...pads, redis],
	[disks, pool, shelf(), purge()],
	{ api: 4 },
	{ edge: 3 },
);
sale(
	'Full catalog',
	'Twenty visitors each want a different product within 210 ms. Keep peak connections at ten or fewer.',
	'The wide set never hit the shelf. Disk lanes and a bounded pool handled the cold burst.',
	[0, 0, 1, 0],
	wave(20, 0),
	210,
	[all(20), max('pool', 10)],
);
sale(
	'Doorbusters',
	'Now the crowd wants one corrected deal. Meet 85 ms and use at most three origin reads.',
	'The hot set changed which work could be reused. Hits after a price change must be fresh.',
	[2, 3, 0, 0],
	hot,
	85,
	[all(hot.length), max('fetches', 3), max('stale', 0)],
);
const popular = batch(
	'viral-link',
	[...pads, other, redis],
	[split, disks, shelf(4), purge(4)],
	{ api: 3 },
	{ secondary: 3, edge: 4 },
);
popular(
	'One busy publisher',
	'Eight codes from one publisher are written 16 ms apart. Confirm each within 72 ms.',
	'More lanes or splitting ownership by code let separate records proceed together.',
	[0, 0, 0, 0],
	wave(8, 16).map((d) => wr(d.at, d.key)),
	72,
	[all(8)],
);
const mixedTraffic = [...hot, ...wave(7, 16, 7, 70).map((d) => wr(d.at, d.key + 1))].sort(
	(a, b) => a.at - b.at,
);
popular(
	'One busy code',
	'A hot link changes destination while seven other codes publish. Meet 95 ms and three origin reads. Spend 14 credits including 6 for the app, 3 per disk lane and 2 for Redis.',
	'One hot key still maps to one owner. Copies help if they follow the edit.',
	[1, 0, 0, 0],
	mixedTraffic,
	95,
	[all(mixedTraffic.length), max('fetches', 3), lease(14)],
);
const call = batch('on-call', pads, [cores, disks], {});
call(
	'Weekday schedule',
	'Find the wait. Return ten class lookups in 82 ms each. Lease at most 8 credits. App slots cost 2 and disk lanes cost 3.',
	'The app queue grew while the disk waited. A second app slot cleared the backlog.',
	[0, 0],
	wave(10, 18),
	82,
	[all(10), lease(8)],
	{ appMs: 30, diskMs: 7 },
);
call(
	'Saturday schedule',
	'Serve ten lookups within 82 ms each. Spend at most 8 credits, 2 per app slot and 3 per disk lane. Try the weekday fix first.',
	'Now the processor was free while queries waited on storage. Follow the queue before scaling.',
	[1, 0],
	wave(10, 18),
	82,
	[all(10), lease(8)],
	{ appMs: 7, diskMs: 30 },
);
// The dock feeds the load balancer, which is wired to both platforms.
// Lay the floor out left to right in the same order: dock, balancer,
// the platforms, then the database.
for (const [i, card] of cards.entries()) {
	const gate = card.load.balancer;
	if (gate === undefined) continue;
	const second = card.load.double ?? 3;
	cards[i] = {
		...card,
		links: card.links ?? [[0, gate], [gate, 1], [gate, second]],
		aisles: card.aisles ?? (card.pads.length === 5 ? [[0], [gate], [1, second], [2]] : undefined),
	};
}
export const path: Line<PathCard> = { cards, run: measurePath };
