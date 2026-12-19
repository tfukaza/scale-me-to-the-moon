import { FiniteRun } from '../engine/finite-run';
import { messageHopMs as hop } from '../traffic';
import type { Mark } from '../packet-mark';
import type { AssemblyCatalog, Part } from './assembly';
import { gridHost, type GridProgram, type GridIO, type Trace, type Stop } from './module-grid';
import { QueryTable, type TableBatch, type TableRow } from './query-table';
import { Reservations } from './reservations';

/** The caller supplies a drawing and the slots that matter, never the expected rows. */
export interface TableRequest {
	readonly at: number;
	readonly drawing: Part;
	readonly match: readonly string[];
	readonly take: number;
	readonly save?: Pick<TableRow, 'id' | 'saved' | 'cargo'>;
}
export interface TableRoute {
	readonly linkLoss?: readonly import('../engine/link-loss').LinkLoss[];
	readonly program: GridProgram;
	readonly catalog: AssemblyCatalog;
	readonly kind: string;
	readonly columns: readonly string[];
	readonly index?: string;
	readonly packetMs: number;
}
interface Package {
	readonly at: number;
	readonly row: TableRow;
	readonly wireMs: number;
	review?: { at: number; index?: number; rejected?: string; cause?: 'limit' | 'mismatch'; field?: string };
}
export interface QueryTrip {
	readonly at: number;
	readonly input: Mark;
	readonly traces: Trace[];
	readonly fields: Readonly<Record<string, string>>;
	readonly packages: Package[];
	readonly accepted: TableRow[];
	readonly checks: { start: number; at: number; count: number }[];
	fault?: Stop;
	result?: Mark;
}

/** One table and one Node.js host. Each request has a single final response.
 * The database return link and host contacts are shared by every stream. */
export function runQueries(route: TableRoute, initial: readonly TableRow[], requests: readonly TableRequest[], seed: number) {
	const run = new FiniteRun(seed, undefined, route.linkLoss);
	const table = new QueryTable(run, initial, route.index);
	const host = gridHost(run, route.program);
	const lanes = new Reservations<'cpu' | 'wire'>();
	const marks: Mark[] = [];
	const now = () => run.engine.now;
	const log = (mark: Mark) => {
		marks.push(mark);
		return mark;
	};
	function submit(request: TableRequest, key: number): QueryTrip {
		const { at, save } = request;
		const op = save ? 'write' : 'read';
		const input = log({ at, pad: 0, key, op, text: save ? 'Save drawing' : 'Find compatible drawings' });
		const root: Trace = {
			id: run.engine.allocateId(), key: String(key), at, end: at, initial: save?.cargo, steps: [],
		};
		const pieces = route.catalog.disassemble(route.kind, request.drawing);
		const fields: Record<string, string> = {};
		const trip: QueryTrip = { at, input, fields, traces: [root], accepted: [], packages: [], checks: [] };
		if (pieces.ok) for (const { name, part } of pieces.outputs)
			if (part && 'variant' in part && route.columns.includes(name)) fields[name] = part.variant;
		const valid = pieces.ok && (save ? route.columns : request.match).every(field => Object.hasOwn(fields, field));
		const returned = new Map<Trace, Package>();
		let pending = 1;
		function loss(from: number, to: number, depart: number, due: number) {
			trip.fault ??= 'packet-loss';
			return log({ at: due, pad: to, from, key, op: 'drop', text: 'Packet lost on the fiber',
				loss: { kind: 'link', at: due, from, to, departed: depart, due } });
		}

		function settle() {
			if (--pending) return;
			// Reply checks the public request and closes the page only after
			// every package has passed through the application.
			const lost = !!trip.fault;
			const end = now() + (lost ? 0 : hop);
			const close = () => {
				trip.result = log({
					at: end, pad: lost ? 1 : 0, from: lost ? undefined : 1, key,
					op: lost ? 'drop' : 'reply', roundTripMs: end - at, text: lost ? 'Request stopped' : 'Delivered',
				});
			};
			if (lost) run.schedule(end, close);
			else run.arrival('1', '0', end, close, () => { trip.result = loss(1, 0, end - hop, end); });
		}

		function send(id: number, batch: TableBatch, arrive: number, respond: Parameters<GridIO['call']>[3]) {
			const { start, end, rows, examined } = batch;
			if (start > arrive) log({ at: arrive, pad: 2, key, op: 'wait', from: 1, until: start,
				tableInput: save?.cargo, waitingFor: op, text: 'Waiting for storage' });
			log({ at: start, pad: 2, key, op, until: end, from: start === arrive ? 1 : undefined,
				diskLane: 0, tableChecks: examined, tableInput: save?.cargo, text: save ? 'Save row' : examined + ' rows checked' });
			if (!save) trip.checks.push({ start, at: end, count: examined });
			// Even an empty result sends one control envelope. It contains
			// no row and exits by Miss. It never produces a phantom package.
			const count = Math.max(1, rows.length);
			pending += count - 1;
			for (let i = 0; i < count; i++) {
				const row = rows[i];
				const sent = lanes.reserve('wire', end, route.packetMs);
				const delivered = sent + route.packetMs + hop;
				run.arrival('2', '1', delivered, () => {
					const value = save ? 'receipt' : row?.cargo;
					log({ at: delivered, pad: 1, from: 2, key, op: 'work', returnOf: id, departed: sent + route.packetMs,
						adapter: { slot: 0, start: sent, end: sent + route.packetMs },
						tableReturn: save ? { kind: 'receipt' } : row ? { kind: 'row', cargo: row.cargo } : { kind: 'empty' },
						text: save ? 'Save receipt' : row ? 'Result #' + row.id : 'No rows' });
					// Cargo is presentation. Even identical boxes can carry distinct records.
					const branch = respond({ arrive, start, end, value, emptyPage: !row, row: row && !save ? i : undefined });
					if (row) {
						const item = { at: delivered, row, wireMs: route.packetMs };
						returned.set(branch, item);
						if (!save) trip.packages.push(item);
					}
				}, () => { loss(2, 1, sent + route.packetMs, delivered); respond('packet-loss'); });
			}
		}

		const io: GridIO = {
			work(arrive, duration, index) {
				const start = lanes.reserve('cpu', arrive, duration);
				log({ at: start, pad: 1, key, op: 'work', until: start + duration,
					workerSlot: 0, text: 'Module ' + (index + 1) });
				return start;
			},
			call(id, source, release, respond, _index, _value, trace, prepared) {
				const query = prepared ?? { field: '*', limit: 0 };
				if (source !== 'storage' || !valid || returned.has(trace)
					|| (!save && query.field !== '*' && !Object.hasOwn(fields, query.field))
					|| (!save && query.and !== undefined && !Object.hasOwn(fields, query.and))) {
					release();
					return respond(source !== 'storage' ? 'no-source' : save && returned.has(trace) ? 'already-saved' : 'schema');
				}
				const arrive = now() + hop;
				run.arrival('1', '2', arrive, () => {
					release();
					const ready = (batch: TableBatch) => send(id, batch, arrive, respond);
					if (save) table.write(arrive, { ...fields, ...save }, ready);
					else table.read(arrive, query.field, fields[query.field], query.limit, ready,
						query.and === undefined ? undefined : { field: query.and, value: fields[query.and] });
				}, () => { release(); loss(1, 2, arrive - hop, arrive); respond('packet-loss'); });
			},
			fork(child) { trip.traces.push(child); },
			reply(value, delivered, trace) {
				const item = value === undefined ? undefined : returned.get(trace);
				if (item) {
					const wrong = request.match.find(field => item.row[field] !== fields[field]);
					const rejected = save ? undefined : wrong ? 'Wrong ' + wrong :
						trip.accepted.length >= request.take ? 'List full' : undefined;
					item.review = { at: now(), index: trace.steps.at(-1)?.index, rejected, field: wrong,
						cause: !rejected ? undefined : wrong ? 'mismatch' : 'limit' };
					if (!rejected) trip.accepted.push(item.row);
				}
				delivered(true);
				settle();
			},
			stop(reason) {
				trip.fault ??= reason;
				settle();
			},
		};
		run.arrival('0', '1', at + hop, () => {
			log({ at: now(), pad: 1, key, op, from: 0, text: 'Ticket received' });
			host.receive(root, io);
		}, () => { trip.result = loss(0, 1, at, at + hop); });
		return trip;
	}
	const trips = requests.map(submit);
	run.finish();
	return { trips, marks: marks.sort((a, b) => a.at - b.at), duration: run.engine.now };
}

// The tray changes only at a package arrival or a Reply decision. A seek
// to the same pair of counts sees the same events, in either direction.
const racks = new WeakMap<QueryTrip, {
	received: number; inspected: number; page: Package[]; rows: Package[]; skippedWireMs: number;
}>();

function rackAt(trip: QueryTrip, received: number, inspected: number, time: number) {
	const current = racks.get(trip);
	if (current && current.received === received && current.inspected === inspected) return current;
	const page: Package[] = [], rows: Package[] = [];
	let skippedWireMs = 0;
	for (let i = 0; i < received; i++) {
		const item = trip.packages[i];
		// Keep the train in arrival order. Do not move a row under the
		// player's finger or reveal its verdict before it reaches Reply.
		if (!item.review || item.review.at > time) rows.push({ at: item.at, row: item.row, wireMs: item.wireMs });
		else {
			rows.push(item);
			if (item.review.rejected) skippedWireMs += item.wireMs;
			else page.push(item);
		}
	}
	// A branch may reach Reply ahead of a row that arrived before it.
	page.sort((a, b) => a.review!.at - b.review!.at);
	const rack = { received, inspected, page, rows, skippedWireMs };
	racks.set(trip, rack);
	return rack;
}

function writeCall(trip: QueryTrip) {
	return trip.traces[0].steps.find(step => step.call)?.call;
}

function saveAt(trip: QueryTrip, time: number) {
	const call = writeCall(trip);
	const result = trip.result && trip.result.at <= time ? trip.result : undefined;
	const receipt = !!result && result.op === 'reply' && trip.accepted.length > 0;
	const committed = call && call.end <= time ? call.end : undefined;
	const writing = !!call && call.start <= time && time < call.end;
	return { trip, result, receipt, committed, writing };
}

/** Replay the measured stream for one ticket without revealing future work. */
export function querySnapshot(trips: readonly QueryTrip[], time: number, focus?: QueryTrip) {
	// Follow the last visible event. A newer dispatch must not obscure a
	// package or receipt from an earlier ticket when seeking through a burst.
	let trip = trips[0], latest = -Infinity;
	let train: QueryTrip | undefined, lastCar = -Infinity;
	let failed: QueryTrip | undefined;
	let settled = true;
	// The physical reader can be working on the next lookup while the
	// return tray is still showing an earlier pilot's packages.
	let reader: QueryTrip | undefined, read: QueryTrip['checks'][number] | undefined;
	for (const candidate of trips) {
		const result = candidate.result;
		if (!result || result.at >= time) settled = false;
		else if (result.op === 'drop' || (result.slip && (!result.slip.complete || result.slip.late)))
			failed ??= candidate;
		if (candidate.at > time) continue;
		let at = candidate.at;
		if (candidate.input.op === 'write') {
			const call = writeCall(candidate);
			if (call && call.end <= time) at = call.end;
		}
		for (const check of candidate.checks) {
			if (check.start > time) break;
			if (!read || check.start > read.start) {
				read = check;
				reader = candidate;
			}
			if (check.at <= time) at = Math.max(at, check.at);
		}
		for (const item of candidate.packages) {
			if (item.at > time) break;
			const event = item.review && item.review.at <= time ? item.review.at : item.at;
			at = Math.max(at, event);
			if (event > lastCar && (!result || result.at > time)) {
				train = candidate;
				lastCar = event;
			}
		}
		if (candidate.result && candidate.result.at <= time) at = candidate.result.at;
		if (at > latest || result?.at === time) {
			latest = at;
			trip = candidate;
		}
	}
	// Only the settled recap follows the first missed promise. Seeking
	// directly to a later delivery must still reveal that delivery.
	const dock = settled && failed && trip !== failed && trip.result?.op === 'reply'
		? trip.result : undefined;
	if (focus && time >= focus.at && trips.includes(focus)) trip = focus;
	else if (settled && failed) trip = failed;
	else if (train && trip.result?.at !== time) trip = train;
	let examined = 0, received = 0, inspected = 0, lastReview = -Infinity;
	let reviewed: Package | undefined;
	const outcome = trip.result && time >= trip.result.at ? trip.result : undefined;
	for (const check of trip.checks) examined += QueryTable.checkedAt(check.start, check.count, time);
	for (const entry of trip.packages) {
		if (entry.at > time) break;
		received++;
		const review = entry.review;
		if (!review || review.at > time) continue;
		inspected++;
		if (!outcome && review.at > lastReview) {
			lastReview = review.at;
			reviewed = entry;
		}
	}
	const { page, rows, skippedWireMs } = rackAt(trip, received, inspected, time);
	const kept = page.length;
	const saves: ReturnType<typeof saveAt>[] | undefined = trip.input.op === 'write' ? [] : undefined;
	let receipts = 0, late = 0;
	if (saves) for (const candidate of trips) {
		if (candidate.input.op !== 'write' || candidate.at > time) continue;
		const save = saveAt(candidate, time);
		saves.push(save);
		if (save.receipt) receipts++;
		if (save.result?.slip?.late) late++;
	}
	// Leave the last count in the reader through the return flight.
	const diskRows = read && QueryTable.checkedAt(read.start, read.count, time);
	return { trip, diskRows, reading: !!read && time < read.at, reader: reader?.input.request?.recipient,
		examined, received, kept, reviewed, outcome, page, rows, skippedWireMs, skipped: inspected - kept,
		saves, receipts, late, settled, dock };
}
