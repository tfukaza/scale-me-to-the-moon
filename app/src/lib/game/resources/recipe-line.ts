import { FiniteRun } from '../engine/finite-run';
import { messageHopMs as hop } from '../traffic';
import type { Mark, RecordStroke } from '../packet-mark';
import { gridHost, type GridProgram, type GridIO, type Stop, type Trace } from './module-grid';
import { RecipeStore, type Ingredient, type Assembly } from './recipe-store';
import { LockTable } from './locks';
import { Reservations } from './reservations';

export interface RecipeBatch<K extends string> {
	readonly linkLoss?: readonly import('../engine/link-loss').LinkLoss[];
	stock: readonly Ingredient<K>[];
	recipes: Readonly<Partial<Record<K, readonly [K, K]>>>;
	linked: ReadonlySet<K>;
	materialized: ReadonlySet<K>;
	program: GridProgram;
	edit: { at: number; changes: ReadonlyMap<number, number> };
	pickups: readonly { at: number; id: number }[];
}
export interface RecipeTrip<K extends string> {
	input: Mark;
	traces: (Trace & { outcome?: Mark })[];
	result?: Mark;
	fault?: Stop;
	rows: number;
	product?: Assembly<K>;
	delivered?: Assembly<K>;
}

/** A working row is distinct from a committed edit. The entire staged
 * set becomes visible to the next reader at the end of the reservation. */
export function recordAt(work: NonNullable<Mark['recordWork']>, time: number): RecordStroke | undefined {
	const lane = work.reads.length && time < work.reads[work.reads.length - 1].end ? work.reads : work.writes;
	let low = 0, high = lane.length;
	while (low < high) {
		const mid = (low + high) >>> 1;
		if (time >= lane[mid].end) low = mid + 1;
		else high = mid;
	}
	const row = lane[low];
	return row && time >= row.start ? row : undefined;
}

// A batch publishes a single atomic revision to an installed catalog. A
// pickup takes its snapshot when it acquires the disk, even during a recall.
export function runRecipes<K extends string>(batch: RecipeBatch<K>, seed: number) {
	const { stock, recipes, linked, materialized, program, edit } = batch;
	const run = new FiniteRun(seed, undefined, batch.linkLoss);
	const store = new RecipeStore(stock, recipes, linked, materialized);
	const items = new Map(stock.map(s => [s.id, s]));
	// Revision edits change content, never the installed record layout.
	const references = new Map(stock.map(s => [s.id, store.references(s.id)]));
	const host = gridHost(run, program);
	const lanes = new Reservations<'cpu' | 'wire' | 'press'>();
	const disk = new LockTable<() => void>();
	const marks: Mark[] = [];
	const log = (mark: Mark) => { marks.push(mark); return mark; };
	const now = () => run.engine.now;
	// The separate preparation press seals a saved assembly as well as
	// building it. Orders can still reach the disk while the press works.
	const stroke = 32;
	const seal = 8;
	const packet = 3;
	function submit(at: number, key: number, item?: number) {
		const op = item === undefined ? 'write' : 'read';
		const input = log({ at, key, pad: 0, op, text: item === undefined ? 'Publish revision' : 'Request ' + items.get(item)?.kind });
		const root: Trace = {
			id: run.engine.allocateId(), at, end: at, steps: [], key: String(key),
			initial: item === undefined ? items.get(edit.changes.keys().next().value!)?.kind : undefined,
		};
		const trip: RecipeTrip<K> = { input, rows: 0, traces: [root] };
		let called = false;
		let products: readonly string[] = [];
		let remaining = 0;
		let complete = false;
		function loss(from: number, to: number, depart: number) {
			if (trip.result) return;
			finish('packet-loss');
			Object.assign(trip.result!, { pad: to, from, text: 'Packet lost on the fiber',
				loss: { kind: 'link', at: now(), from, to, departed: depart, due: now() } });
		}
		function finish(fault?: Stop) {
			if (trip.result) return;
			trip.fault = fault;
			const result = trip.result = log({ at: now(), key, pad: fault ? 1 : 0, from: fault ? undefined : 1,
				op: fault ? 'drop' : 'reply', roundTripMs: now() - at, text: fault ?? 'Delivered' });
			for (const t of trip.traces) t.outcome = result;
		}
		const io: GridIO = {
			work(arrive, duration, index) {
				const start = lanes.reserve('cpu', arrive, duration);
				log({ at: start, key, pad: 1, op: 'work', until: start + duration, workerSlot: 0, text: 'Module ' + (index + 1) });
				return start;
			},
			call(id, source, release, respond) {
				if (called || source !== 'storage') {
					release();
					return respond(source !== 'storage' ? 'no-source' : item === undefined ? 'already-saved' : 'schema');
				}
				called = true;
				const update = item === undefined ? store.prepare(edit.changes) : undefined;
				let depart = now();
				if (update?.refresh.length) {
					const cost = update.refresh.length * (stroke + seal) / (program.speed ?? 1);
					const start = lanes.reserve('press', depart, cost);
					depart = start + cost;
					log({ at: start, key, pad: 1, op: 'work', workerSlot: 1, until: depart,
						text: 'Prepare ' + update.refresh.length + (update.refresh.length === 1 ? ' assembly' : ' assemblies') });
				}
				run.schedule(now() + hop, release);
				run.arrival('1', '2', depart + hop, arrive => {
					const serve = () => {
						const start = now();
						if (start > arrive) log({ at: arrive, key, pad: 2, from: 1, op: 'wait', until: start,
							tableInput: root.initial, waitingFor: op, text: 'Waiting for disk' });
						const read = item === undefined ? undefined : store.read(item);
						// The same serial reservations set the disk release, the row
						// identities on the wire and the visible rewrite sequence.
						let end = start;
						const reserve = (id: number, duration: number): RecordStroke => {
							const { kind, inputs } = items.get(id)!;
							const prepared = !!inputs && materialized.has(kind);
							const links = references.get(id)!;
							const cargo = inputs && !prepared ? 'plan:' + kind + ':' + links.length : kind;
							const from = end;
							end += duration;
							return { id, kind, prepared, references: links, cargo, start: from, end };
						};
						const reads = read ? read.keys.map(k => reserve(k, 14)) : update!.reads.map(k => reserve(k, 5));
						const writes = update ? update.writes.map(k => reserve(k, 7)) : [];
						trip.rows = read ? reads.length : writes.length;
						trip.product = read?.product;
						products = read?.strokes.map(s => s.kind) ?? [];
						remaining = read?.keys.length ?? 1;
						complete = !products.length && remaining === 1;
						log({ at: start, key, pad: 2, from: start === arrive ? 1 : undefined, op, until: end,
							diskLane: 0, recordWork: { reads, writes }, tableInput: root.initial,
							text: trip.rows + (read ? ' rows read' : ' rows rewritten') });
						run.schedule(end, () => {
							update?.commit();
							disk.release('table')?.();
							for (let i = 0; i < (read?.keys.length ?? 1); i++) {
								const value = read ? (i === 0 && products.length ? 'plan' : reads[i].kind) : 'receipt';
								const cargo = read ? reads[i].cargo : 'receipt';
								const sent = lanes.reserve('wire', end, packet);
								run.arrival('2', '1', sent + packet + hop, returned => {
									log({ at: returned, key, pad: 1, from: 2, op: 'work', returnOf: id, departed: sent + packet,
										adapter: { slot: 0, start: sent, end: sent + packet },
										tableReturn: read ? { kind: 'row', cargo } : { kind: 'receipt' }, text: 'Returned ' + value });
									respond({ arrive, start, end, value, cargo, row: read ? i : undefined });
								}, () => { loss(2, 1, sent + packet); respond('packet-loss'); });
							}
						});
					};
					if (disk.acquire('table', serve)) serve();
				}, () => { loss(1, 2, depart); respond('packet-loss'); });
			},
			fork(child) { trip.traces.push(child); },
			pack(value) {
				if (complete) return { output: value, work: 0, visit: { received: 0, total: 0, strokes: 0, products: [] } };
				remaining--;
				const received = trip.rows - remaining;
				const sequence = remaining ? [] : products;
				const visit = { received, total: trip.rows, strokes: sequence.length, products: sequence };
				if (remaining) return { work: 0, visit };
				complete = true;
				return { output: trip.product!.kind, work: products.length * stroke, visit };
			},
			reply(value, delivered) {
				const valid = complete && (item === undefined ? value === 'receipt' : value === trip.product?.kind);
				const depart = now();
				run.arrival('1', '0', depart + hop, () => {
					if (valid && !trip.result) trip.delivered = trip.product;
					finish(valid ? undefined : 'schema');
					delivered(true);
				}, () => { loss(1, 0, depart); delivered(false); });
			},
			stop(reason) { finish(reason); },
		};
		run.arrival('0', '1', at + hop, () => {
			log({ at: now(), key, pad: 1, from: 0, op, text: 'Ticket received' });
			host.receive(root, io);
		}, () => loss(0, 1, at));
		return trip;
	}
	const trips = [submit(edit.at, 0), ...batch.pickups.map(({ at, id }, i) => submit(at, i + 1, id))];
	run.finish();
	marks.sort((a, b) => a.at - b.at);
	return { trips, marks, duration: Math.max(...trips.flatMap(t => t.traces.map(s => s.end))) };
}
