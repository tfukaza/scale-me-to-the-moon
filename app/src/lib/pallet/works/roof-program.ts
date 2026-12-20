import type { RoofSize } from '../../game/resources/node-program';
import type { ProductionTrace } from './production-trace';
import { coupling, exitFor, isRouter, opposite, tileOwners, type Block, type Grid, type GridProgram, type Step, type Trace } from '../../game/resources/module-grid';
import type { Demand, PacketLine, PairState, PairVisit, Route } from '../../game/resources/packet-line';
import { cacheVisits, cacheTrace, cacheNote, type CacheVisit } from './cache-visit';
import { recordAt } from '../../game/resources/recipe-line';
import type { Mark, RecordStroke } from '../../game/packet-mark';
import type { QueryTrip } from '../../game/resources/query-line';
import type { Port } from './fitting';
import { messageHopMs } from '../../game/traffic';

export type RowPackage = QueryTrip['packages'][number];
export interface RoofResize {
	plan(size: RoofSize, commit: boolean): { grid?: Grid; index?: number; issue?: string };
	begin(): void;
}

export type FollowRows = (trip: QueryTrip, item?: RowPackage) => void;

/** Rewatch the whole cable return or ride one new arrival to its stamp.
 * A row with a visible stamp is already inspectable at that exact tick. */
export function rowWindow(trip: QueryTrip, item?: RowPackage) {
	const first = trip.packages[0];
	if (!first || !trip.result) return;
	const target = item && trip.packages.find(p => p.row === item.row);
	const until = target?.review?.at ?? trip.result.at;
	const from = item ? item.review?.at ?? item.at : Math.max(trip.at, first.at - messageHopMs);
	return { trip, target, from, until, pace: Math.max(1 / 300, (until - from) / 12000) };
}

export type RowWindow = NonNullable<ReturnType<typeof rowWindow>>;

// A roof cell uses the same pin, undo and checkpoint protocol as a physical
// socket. Keep this catalog append-only. Pin zero is a vacant socket.
const directions = [0, 1, 2, 3] as const;
const blocks: (Block | null)[] = [null, { kind: 'reply', direction: 0 }];
for (const direction of directions) {
	blocks.push({ kind: 'in', direction }, { kind: 'turn', direction });
	for (const found of directions) for (const miss of directions) {
		if (found === opposite[direction] || miss === opposite[direction]) continue;
		blocks.push({ kind: 'filter', direction, found, miss },
			{ kind: 'read', source: 'storage', direction, found, miss });
	}
}
export interface QueryOptions {
	readonly fields: readonly { key: string; label: string; cargo?: string }[];
	readonly limits: readonly number[];
}
export type QueryBinding = NonNullable<Block['query']>;
export const allRows: QueryBinding = { field: '*', limit: 0 };

/** The two slots form one unordered AND. Tapping a fitted key removes it.
 * Dropping a key onto a query control always installs it. */
export function fitKey(binding: QueryBinding, key: string, remove = false): QueryBinding {
	const { field, and, limit } = binding;
	if (key === '*') return { field: '*', limit };
	if (key === field) return remove ? { field: and ?? '*', limit } : binding;
	if (key === and) return remove ? { field, limit } : binding;
	return field === '*' ? { field: key, limit } : { field, and: key, limit };
}

function sameQuery(a?: QueryBinding, b?: QueryBinding) {
	if (!a || !b) return a === b;
	return a.limit === b.limit && ((a.field === b.field && a.and === b.and) ||
		(a.field === b.and && a.and === b.field));
}
export interface TableReplay {
	readonly query: QueryOptions;
	readonly index: number;
	readonly indexPin: number;
	readonly indexPad: number;
	readonly indexKeys: readonly (string | undefined)[];
	readonly indexes: readonly string[];
	readonly trips: readonly QueryTrip[];
}

// SQL uses the Call transport. Both share one layout, save format and undo stack.
export interface RoofOptions {
	readonly cache?: boolean;
	readonly broker?: boolean;
	readonly standardLabel?: string;
	readonly paired?: boolean;
	readonly stamps?: readonly string[];
	readonly openService?: boolean;
	readonly showSettings?: boolean;
	/** Show these application sockets on the roof. Other controls stay on the service floor. */
	readonly settings?: readonly number[];
	readonly pack?: boolean;
}
const catalogs = new WeakMap<QueryOptions | RoofOptions, Grid>();
function catalog(query?: QueryOptions, options?: RoofOptions): Grid {
	const key = options ?? query;
	if (!key) return blocks;
	const cached = catalogs.get(key);
	if (cached && !(options && query)) return cached;
	const expanded: (Block | null)[] = query ? blocks.flatMap(b => b?.kind === 'read'
		? query.fields.flatMap(({ key }) => query.limits.map(limit => ({ ...b, query: { field: key, limit } })))
		: [b]) : [...blocks];
	if (options?.pack) for (const direction of directions) expanded.push({kind:'pack', direction});
	for (const b of [...expanded]) {
		if (b?.kind === 'read' && options?.paired) expanded.push({ ...b, source: 'paired' });
		if (b?.kind === 'filter') options?.stamps?.forEach((_, i) =>
			expanded.push({ ...b, source: 'stamp', match: String(i) }));
		if (b?.kind === 'read' && options?.cache) expanded.push({...b, source:'cache'});
		if (b?.kind === 'read' && options?.broker) expanded.push({...b, priority:true});
		if (b?.kind === 'filter' && options?.broker) expanded.push({...b, match:'0'}, {...b, match:'3'});
	}
	// Append pairs after *all* existing sockets so even downstream Turns,
	// Filters and Replies keep their saved pin numbers.
	if (query) {
		const fields = query.fields.filter(f => f.key !== '*');
		const sources = expanded.filter(b => b?.kind === 'read' && b.query?.field === '*');
		for (const block of sources) {
			if (!block?.query) continue;
			for (let i = 0; i < fields.length; i++) for (let j = i + 1; j < fields.length; j++) {
				expanded.push({ ...block, query: { field: fields[i].key, and: fields[j].key, limit: block.query.limit } });
			}
		}
		// Existing query Calls keep their exact pin IDs. New roofs fit a
		// separate query press and the original transport by themselves.
		for (const block of blocks) if (block?.kind === 'read') expanded.push(block);
		for (const direction of directions) {
			for (const tableLimit of query.limits) {
				for (const field of query.fields)
					expanded.push({ kind: 'query', direction, query: { field: field.key, limit: tableLimit } });
				for (let i = 0; i < fields.length; i++) for (let j = i + 1; j < fields.length; j++)
					expanded.push({ kind: 'query', direction, query: { field: fields[i].key, and: fields[j].key, limit: tableLimit } });
			}
		}
	}
	if (!(options && query)) catalogs.set(key, expanded);
	return expanded;
}

export function programSockets<T = Route>(pad: number, count: number, query?: QueryOptions, tools?: RoofOptions): Port<T>[] {
	const variants = catalog(query, tools);
	const options = variants.map(b => b?.kind ?? 'vacant');
	const parts = variants.map(() => ({}));
	return Array.from({ length: count }, () => ({
		pad, programCell: true, title: 'Server platform', help: 'Fit a module on the platform.', options, parts,
	}));
}

export function programPins(grid: Grid, query?: QueryOptions, tools?: RoofOptions) {
	const variants = catalog(query, tools);
	return grid.map(block => {
		if (!block) return 0;
		const index = variants.findIndex(b => b && b.kind === block.kind && b.direction === block.direction &&
			b.source === block.source && !!b.priority === !!block.priority && b.match === block.match &&
			sameQuery(b.query, block.query) &&
			(!isRouter(b) || (b.found === exitFor(block, true) && b.miss === exitFor(block, false))));
		if (index < 0) throw new RangeError('Unsupported roof module');
		return index;
	});
}

export interface Roof {
	readonly options?: RoofOptions;
	readonly offset: number;
	readonly width: number;
	readonly speed: number;
	readonly query?: QueryOptions;
}
/** The authored hardware keeps its pin identities across goals. Only the
 * trailing program sockets follow the installed footprint. */
export function roofInstallation<T extends { roof?: Roof; sockets: readonly { programCell?: boolean }[] }>(card: T, size?: RoofSize): T {
	const { roof, sockets } = card;
	if (!size || !roof || !sockets[roof.offset]?.programCell) return card;
	const count = size.width * size.height;
	if (size.width === roof.width && sockets.length - roof.offset === count) return card;
	return { ...card, roof: { ...roof, width: size.width },
		sockets: [...sockets.slice(0, roof.offset), ...Array.from({ length: count }, () => sockets[roof.offset])] };
}

export function programFor({ offset, width, speed, query, options: tools }: Roof, pins: readonly number[]): GridProgram {
	const variants = catalog(query, tools);
	const grid = pins.slice(offset).map(pin => variants[pin]);
	if (!grid.length || grid.length % width) throw new RangeError('Expected complete rows of sockets');
	return { grid, width, speed };
}

/** Keep the exact cells whenever a crop preserves every rim machine.
 * Wider circuits retain their compatible bindings on the new starter.
 * Progress remeasures a migrated build before accepting its old win. */
export function restoreRoof(roof: Roof, saved: readonly number[], start: readonly number[]) {
	const { offset, query, options, width } = roof;
	const pins = saved.slice(offset);
	const variants = catalog(query, options);
	if (pins.some(pin => !Number.isInteger(pin) || pin < 0 || pin >= variants.length)) return;
	const old = pins.map(pin => variants[pin]);
	if (saved.length === start.length) return tileOwners(old, width) ? saved : undefined;
	if (offset > 0 && saved.length === offset) return [...saved, ...start.slice(offset)];
	if (![8, 12, 16, 24, 36].includes(old.length)) return;
	const oldWidth = old.length === 36 ? 6 : 4;
	const height = (start.length - offset) / width;
	// Try each possible translation. Never silently crop a fitted cell or
	// the landing tiles of a Call that spans the edge of the old roof.
	if (tileOwners(old, oldWidth)) {
		for (let y = 0; y <= Math.max(0, old.length / oldWidth - height); y++) {
			for (let x = 0; x <= oldWidth - width; x++) {
				const crop: (Block | null)[] = Array(width * height).fill(null);
				const fits = old.every((block, i) => {
					if (!block) return true;
					const col = i % oldWidth - x, row = Math.floor(i / oldWidth) - y;
					if (col < 0 || col >= width || row < 0 || row >= height) return false;
					crop[row * width + col] = block;
					return true;
				});
				if (fits && tileOwners(crop, width))
					return [...saved.slice(0, offset), ...programPins(crop, query, options)];
			}
		}
	}
	const base = programFor(roof, start).grid;
	const calls = old.filter(b => b?.kind === 'read');
	const filter = old.find(b => b?.kind === 'filter');
	const pack = old.some(b => b?.kind === 'pack');
	const grid = base.map((block): Block | null => {
		if (block?.kind === 'read') {
			const index = calls.findIndex(c => c?.source === block.source);
			const fitted = calls.splice(Math.max(0, index), 1)[0];
			return fitted ? { ...block, priority: fitted.priority, query: fitted.query, source: fitted.source } : block;
		}
		if (block?.kind === 'filter' && filter) {
			const same = filter.found === filter.miss;
			return { ...block, source: filter.source, match: filter.match,
				miss: same ? block.found : block.miss };
		}
		if (pack && options?.pack && block?.kind === 'turn') return { ...block, kind: 'pack' };
		return block;
	});
	// In old footprints that cannot be cropped, retain the saved query
	// on the starter's Builder when it physically feeds the migrated Call.
	for (const [index, builder] of grid.entries()) {
		if (builder?.kind !== 'query') continue;
		let slot = index;
		for (let visited = 0; visited < grid.length; visited++) {
			const next = coupling(grid, width, slot, grid[slot]!.direction);
			if (typeof next !== 'number') break;
			const target = grid[next];
			if (target?.kind === 'read' && target.query) {
				grid[index] = { ...builder, query: target.query };
				grid[next] = { ...target, query: undefined };
			}
			if (target?.kind !== 'turn') break;
			slot = next;
		}
	}
	return [...saved.slice(0, offset), ...programPins(grid, query, options)];
}

/** All branches of one record lookup share the same transaction. The
 * ticket can seek directly to the write or final receiving stroke. */
export interface RecordVisit {
	readonly input: Mark;
	readonly disk?: Mark;
	readonly preparation?: Mark;
	readonly lastAdmission?: number;
	readonly focusAt: number;
}
export type ProgramTrace = Trace & {
	/** Live floor projection of the measured trays admitted to a Pack. */
	readonly parkedAtPack?: boolean;
	readonly packInputs?: readonly Trace[];
	/** A recorded rejection remains on the floor only during its clearance stroke. */
	readonly packRefusal?: { readonly clearAt: number; readonly until: number };
	readonly mergeLane?: 0 | 1;
	readonly parkedAtMerge?: boolean;
	readonly mergeInputs?: readonly Trace[];
	readonly entered?: number;
	/** Absolute deadline of the requested output, independent of queue acceptance. */
	readonly due?: number;
	readonly customer?: { readonly id: string; readonly name: string };
	readonly expectsRefusal?: boolean;
	readonly expectsReplica?: boolean;
	readonly pair?: PairVisit;
	outcome?: Mark;
	records?: RecordVisit;
	cache?: CacheVisit;
	submission?: Mark['request'];
	/** Display copy belongs to the replay, never to the processing payload. */
	jobName?: string;
};

export const packRefusalDuration = 2.5;

/** Use only the free part of the die after a refused reservation. A booking
 * already present at rejection can shorten the stroke. A later arrival can
 * take the die when its work begins without retiming the earlier frames. */
export function packRefusalWindow(trace: Trace, active: readonly Trace[], now: number): ProgramTrace['packRefusal'] {
	const step = trace.steps.at(-1);
	if (!step || now < trace.end || now >= trace.end + packRefusalDuration) return;
	let clearAt = trace.end + 1.75, until = trace.end + packRefusalDuration;
	for (const ticket of active) for (const visit of ticket.steps) {
		if (ticket.id === trace.id || visit.index !== step.index || visit.end <= trace.end) continue;
		until = Math.min(until, visit.start);
		if (visit.arrive <= trace.end) clearAt = Math.min(clearAt, visit.start);
	}
	if (now < until) return { clearAt, until };
}
export interface ProgramReplay {
	readonly options?: RoofOptions;
	readonly pair?: PairState;
	/** The physical record reader remains fitted if an upstream route breaks. */
	readonly recordPad?: number;
	readonly table?: TableReplay;
	readonly grid: Grid;
	readonly width: number;
	readonly offset: number;
	readonly storage: 'SQLite' | 'Postgres' | 'RabbitMQ' | 'Unwired';
	/** Each host's own surface. A shared program gives every host `grid`. */
	readonly hosts: readonly { pad: number; grid: Grid; width: number; traces: readonly ProgramTrace[]; tickets?: readonly ProgramTrace[] }[];
}

export type TicketHolder = Pick<ProgramTrace, 'customer' | 'due' | 'expectsRefusal' | 'expectsReplica'>;

/** `program` is the one program every host runs, or each host's own by pad. */
export function programReplay(roof: Roof, program: GridProgram | ((pad: number) => GridProgram | undefined), route: Route,
	run: PacketLine, pads: number[], holders?: ReadonlyMap<Demand, TicketHolder>): ProgramReplay {
	const traces = roof.options?.cache ? run.traces.map(cacheVisits(run)) : run.traces;
	const visits = holders?.size ? traces.map((trace, i) => ({ ...trace, ...holders.get(run.traces[i].demand) })) : traces;
	const of = typeof program === 'function' ? program : () => program;
	const first = of(pads[0]) ?? { grid: [], width: roof.width };
	return {
		...(run.pair && { pair: run.pair }),
		options: roof.options, offset: roof.offset, grid: first.grid, width: first.width,
		storage: route.embedded ? 'SQLite' : route.db ? 'Postgres' : 'Unwired',
		hosts: pads.map(pad => {
			const own = of(pad) ?? first;
			return { pad, grid: own.grid, width: own.width, traces: visits.filter((_, i) => run.traces[i].pad === pad) };
		}),
	};
}

// A request on a machine is identified by the work it carries. The
// Customers view owns the person, who can make many such requests.
export function ticketName(trace: ProgramTrace, options?: RoofOptions) {
	if (trace.jobName) return trace.jobName;
	if (options?.broker) return trace.initial === '0' ? 'Preview' : options.standardLabel ?? 'HD';
	if (trace.records?.input.request) return trace.records.input.request.address;
	const action = trace.initial !== undefined ? 'Save' : 'Read';
	if (options?.stamps && trace.stamp !== undefined)
		return action + ' · ' + (options.stamps[Number(trace.stamp)] ?? 'Kit');
	return action;
}

export function failedTicket(trace: ProgramTrace) {
	const slip = trace.outcome?.slip;
	return !!trace.stop || (!!slip && (!slip.complete || slip.late));
}

// A Call may fork several returning rows. Follow the actual receiving
// stroke, then the lift or disk, ahead of newer tickets still at Intake.
export function recordTrace(traces: readonly ProgramTrace[], time: number) {
	let held: ProgramTrace | undefined;
	let pack: ProgramTrace | undefined, lift: ProgramTrace | undefined, work: ProgramTrace | undefined;
	let moving: ProgramTrace | undefined, waiting: ProgramTrace | undefined;
	for (const trace of traces) {
		const visit = trace.records;
		if (!visit || time < trace.at) continue;
		// Between cars the carrier has left but its sheet is still in
		// the die. Keep the count and highlight there until the next
		// arrival instead of flashing back to Call for a single frame.
		if (time >= trace.end && visit.lastAdmission !== undefined && time < visit.lastAdmission) {
			const filed = trace.steps.at(-1)?.pack;
			if (filed && filed.received < filed.total && (!held || held.end < trace.end)) held = trace;
		}
		if (time > trace.end) continue;
		if (time === trace.outcome?.at) return trace;
		const step = trace.steps.findLast(s => s.arrive <= time);
		if (!step || time >= trace.end) continue;
		const { preparation, disk } = visit;
		if (step.pack) pack ??= trace;
		else if (step.call && time >= step.call.liftAt) lift ??= trace;
		else if ((preparation && time >= preparation.at && time < preparation.until!)
			|| (disk && time >= disk.at && time < disk.until!)) work ??= trace;
		else if (step.call && time >= step.call.depart) waiting ??= trace;
		else moving ??= trace;
	}
	return pack ?? held ?? lift ?? work ?? moving ?? waiting;
}

function recordName(row: RecordStroke) {
	return row.kind + (row.prepared ? ' snapshot' : row.cargo.startsWith('plan:') ? ' plan' : '');
}

function recordNote(records: RecordVisit, trace: ProgramTrace, step: Step, time: number) {
	const { disk, preparation } = records;
	const save = trace.initial !== undefined;
	const work = disk?.recordWork;
	const call = trace.steps.find(s => s.call)?.call;
	const row = call?.row !== undefined && time >= call.liftAt ? work?.reads[call.row] : undefined;
	const packed = trace.steps.findLast(s => s.packed && s.end <= time)?.packed;
	if (step.pack) {
		const { total, received, products } = step.pack;
		if (!total) return save ? 'Receipt' : packed ?? (row && recordName(row)) ?? 'Already assembled';
		const part = total === 1 ? 'embedded parts' : row ? recordName(row) : 'row';
		return received + '/' + total + (products.length ? ' · ' + part + ' → ' + products.join(' → ') : ' held · ' + part);
	}
	if (packed) return 'Returning ' + packed;
	if (row) return (call?.row ? 'By key · ' : '') + recordName(row);
	if (preparation && time >= preparation.at && time < preparation.until!) return preparation.text;
	const active = work && recordAt(work, time);
	if (active && work) {
		const writing = work.writes.indexOf(active);
		if (writing >= 0) return 'Write ' + (writing + 1) + '/' + work.writes.length + ' · ' + recordName(active);
		return (!save && work.reads[0] !== active ? 'By key · ' : 'Read · ') + recordName(active);
	}
	if (disk?.until !== undefined && time >= disk.until) return save ? 'Saved · returning receipt' : 'Rows on the way';
	return step.call && time >= step.call.depart ? 'Waiting for Postgres' : save ? 'Sending edit' : 'Pickup';
}

export function roofCursor(traces: readonly ProgramTrace[], time: number, options?: RoofOptions, focus?: Mark, production?: ProductionTrace) {
	// A burst can have identical dispatch times. Keep the highlight on the
	// tray admitted to the roof, even when more tickets wait at the dock.
	const active = (t: ProgramTrace) => (t.steps[0]?.arrive ?? t.at) <= time && t.end > time;
	// Once the last machine settles, show the first missed ticket. A
	// subsequent success must not hide an earlier bad copy.
	const settled = traces.every(t => time >= (t.outcome?.at ?? t.end));
	const records = traces[0]?.records;
	const trace = production ? production.current?.trace : (traces[0]?.cache && cacheTrace(traces, time, focus))
		|| (records && recordTrace(traces, time))
		|| (settled && traces.find(t => failedTicket(t) && (!records || t.end === t.outcome?.at)))
		|| traces.findLast(active)
		|| traces.findLast(t => (t.steps[0]?.arrive ?? t.at) <= time);
	if (!trace) return;
	const step = trace.steps.findLast(s => s.arrive <= time);
	const done = time >= (trace.outcome?.at ?? trace.end);
	const failed = done && failedTicket(trace);
	const save = trace.initial !== undefined;
	const waiting = step?.call && time >= step.call.depart && time < step.call.liftAt;
	let note = '';
	if (production && done && !trace.stop) note = production.note(time) ?? trace.outcome?.text ?? '';
	else if (trace.cache) note = cacheNote(trace, step, time, done);
	else if (done) {
		if (options && trace.outcome) note = trace.outcome.diagnosis?.summary ?? trace.outcome.text;
		else if (trace.stop === 'no-value') note = 'Did this ticket reach Call before Reply?';
		else if (failed) note = trace.outcome?.text ?? 'The ticket stopped here.';
		else note = save ? 'Receipt delivered.' : 'Copy delivered.';
	} else if (waiting && step.call?.source === 'paired' && save) {
		note = ticketName(trace, options) + ' · Waiting for both sites';
	} else if (options?.broker) {
		const job = ticketName(trace, options);
		note = job + ' #' + trace.key + (waiting ? ' · Waiting for RabbitMQ' : step?.call && time >= step.call.liftAt ? ' · Returning from RabbitMQ' : ' · Dispatch');
	} else if (trace.records && step) {
		note = '#' + (trace.records.input.key + 1) + ' · ' + recordNote(trace.records, trace, step, time);
	} else if (step?.call?.source === 'cache') {
		note = waiting ? 'Checking the cache' : time < step.call.liftAt ? 'Sending to cache' :
			step.call.found === false ? 'Cache bypass · pass the edit on' : step.call.value === undefined ? 'Cache miss' : 'Cache hit';
	} else if (waiting) note = save ? 'Saving the kit…' : 'Looking up the kit…';
	else if (step) {
		const answered = trace.steps.some(s => s.call && s.call.found !== false && s.call.value !== undefined && time >= s.call.liftAt);
		note = answered ? save ? 'Returning the receipt' : 'Returning the copy'
			: save ? 'Save · loaded tray' : 'Read · empty ticket';
	}
	return { trace, step: production && done && !trace.stop ? undefined : step, failed, note };
}
