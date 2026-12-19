import { CacheService, fill, lookup } from '../../game/resources/cache';
import { scheduleParcels } from '../../game/resources/cron';
import { inspectOrder, piece, requestSlip, type Piece, type RequestSlip } from '../../game/resources/order';
import { keyOf } from '../../game/resources/package-store';
import { RowStore } from '../../game/resources/rows';
import { messageHopMs as hop } from '../../game/traffic';
import { fit, type Port } from './fitting';
import { Trial, valueMs, type Goal } from './records-core';
import type { Application, Mark, OrderCard, Receipt } from './types';
import { names } from './packages';

export interface Timers {
	a: readonly Piece[];
	firstA: number;
	everyA: number;
	b: readonly Piece[];
	firstB: number;
	everyB: number;
}
export interface RefreshCard extends OrderCard {
	sockets: readonly Port<Timers>[];
	object: RequestSlip['object'];
	stop: number;
	setup: number;
	perPart: number;
	initial: readonly Piece[];
	updates: readonly { at: number; parts: readonly Piece[] }[];
	pickups: readonly { at: number; want: readonly Piece[] }[];
	goals: readonly Goal[];
	stages?: ReadonlyMap<string | number, readonly string[]>;
}
const dock = 0,
	cache = 1,
	timerA = 2,
	worker = 3,
	timerB = 4,
	store = 5;
const key = keyOf<Piece>(['part', 'key']);
const name = (p: Piece) => names[p.part] + ' ' + p.key;
const address = (parts: readonly Piece[]) => parts.map(name).join(' + ');
type RecordRow = { id: string; part: number; key: Piece['key']; revision: number; at: number };
interface Copy {
	expires: number;
	item: Piece;
	readAt: number;
	filledAt: number;
}

interface Parcel {
	id: number;
	label: string;
	request: RequestSlip;
}

/** Both sources use the same read path. Read the master at arrival, then
 * serialize that snapshot, even if the master changes in the meantime. */
export function runRefresh(card: Application<RefreshCard>, pins: readonly number[], seed: number): Receipt {
	const t = new Trial(seed);
	const plan = fit<Timers>({ a: [], firstA: 0, everyA: 0, b: [], firstB: 0, everyB: 0 }, card.sockets, pins);
	const port = new CacheService();
	const master = RowStore.keyed<RecordRow>('id');
	const shelf = new Map<string, Copy>();
	const put = (p: Piece, at: number) =>
		master.seed({ id: key(p), part: p.part, key: p.key, revision: p.revision, at });
	const describe = (p: Piece) => {
		const stage = card.stages?.get(p.key)?.[p.revision - 1];
		return name(p) + ' v' + p.revision + (stage ? ' ' + stage : '');
	};
	const describeAll = (parts: readonly Piece[]) => parts.map(describe).join(' · ');
	for (const p of card.initial) put(p, 0);
	for (const { at, parts } of card.updates) {
		t.at(at, () => {
			for (const p of parts) put(p, at);
			const edit = t.mark(
				at,
				store,
				'write',
				parts[0].part,
				'Commit · ' + describeAll(parts),
				undefined,
				undefined,
				parts[0].revision,
			);
			edit.order = inspectOrder(parts, parts).order;
			edit.stage = 'Stored';
		});
	}

	// The two timers have separate outboxes but share one FIFO worker.
	const sent = new Map<number, Mark[]>();
	const stops = new Set<Mark>();
	let count = 0;
	function arm(pad: number, parts: readonly Piece[], first: number, every: number) {
		const outbox: Mark[] = [];
		sent.set(pad, outbox);
		if (!parts.length) return;
		const tag = pad === timerA ? 'A' : 'B';
		const template = { operation: 'Read' as const, object: card.object, address: address(parts), parts };
		scheduleParcels(t, { first, every, until: card.stop }, template, (request) => {
			const id = count++;
			const parcel = { id, label: tag + ' · ' + request.at + ' ms', request };
			const mark = t.mark(
				t.now,
				pad,
				'read',
				id,
				parcel.label + ' · Read ' + request.object + ' · ' + request.address,
			);
			outbox.push(trace(parcel, mark, 'Incoming'));
			stops.add(mark);
			trace(
				parcel,
				t.mark(t.now + hop, worker, 'read', id, parcel.label + ' · Forward stamps to PostgreSQL', pad),
				'Incoming',
			);
			const arrival = t.now + 2 * hop;
			t.service(store, arrival, valueMs * parts.length, (start, end) => {
				if (start > arrival) t.mark(arrival, store, 'wait', id, 'Waiting for a snapshot', worker, start);
				snapshot(parcel, start, end, start === arrival ? worker : undefined);
			});
		});
	}
	function trace({ request }: Parcel, mark: Mark, stage: Mark['stage'], order = request.order) {
		mark.stage = stage;
		mark.request = request;
		mark.order = order;
		return mark;
	}
	function snapshot(parcel: Parcel, readAt: number, end: number, from?: number) {
		const rows: Piece[] = [];
		for (const stamp of parcel.request.order.actual) {
			const row = master.primary.get(key(stamp));
			if (row) rows.push(piece(row.part, row.key, row.revision));
		}
		const read = t.mark(
			readAt,
			store,
			'read',
			parcel.id,
			parcel.label + ' · Snapshot · ' + describeAll(rows),
			from,
			end,
		);
		const order = inspectOrder(rows, rows).order;
		trace(parcel, read, 'Result', order);
		t.at(end + hop, () => pack(parcel, readAt, order));
	}
	function pack(parcel: Parcel, readAt: number, order: RequestSlip['order']) {
		const { id, request, label } = parcel;
		const cost = card.setup + card.perPart * request.order.actual.length;
		const start = t.lanes.reserve(worker, t.now, cost);
		const wait = start - t.now;
		if (wait) {
			const queue = t.mark(
				t.now,
				worker,
				'wait',
				id,
				label + ' · Queued ' + wait + ' ms behind another parcel',
				store,
				start,
			);
			trace(parcel, queue, 'Queued', order);
		}
		const detail = label + ' · Pack for ' + cost + ' ms · ' + describeAll(order.actual);
		trace(
			parcel,
			t.mark(start, worker, 'work', id, detail, wait ? undefined : store, start + cost),
			'Processing',
			order,
		);
		t.count('cpu', cost);
		t.max('wait', wait);
		t.at(start + cost + hop, () => {
			const slot = port.reserve(t.now, request.order.actual.length);
			const queued = slot.start > t.now;
			if (queued) t.mark(t.now, cache, 'wait', id, 'Waiting for Redis', worker, slot.start);
			t.at(slot.end, () => publish(parcel, readAt, order.actual, slot, queued));
		});
	}
	function publish(
		parcel: Parcel,
		readAt: number,
		rows: readonly Piece[],
		slot: { start: number; end: number },
		queued: boolean,
	) {
		const copies = rows.map((p) => ({ ...p, via: 'cache' as const }));
		let unchanged = 0;
		for (const item of copies) {
			const id = key(item);
			if (shelf.get(id)?.item.revision === item.revision) unchanged++;
			fill(shelf, id, { item, readAt, filledAt: t.now, expires: Infinity }, t.now, card.initial.length);
		}
		t.count('unchanged', unchanged);
		const detail =
			parcel.label +
			' · Read at ' +
			readAt +
			' ms · ' +
			describeAll(rows) +
			(unchanged ? ' · ' + unchanged + ' unchanged' : '');
		const mark = t.mark(t.now, cache, 'copy', parcel.id, detail, queued ? undefined : worker, undefined, rows[0]?.revision);
		mark.cacheWork = slot;
		mark.arrived = slot.start;
		trace(parcel, mark, 'Stored', inspectOrder(copies, copies).order);
		stops.add(mark);
		if (unchanged === copies.length) t.sample('cpu', mark);
	}
	arm(timerA, plan.a, plan.firstA, plan.everyA);
	arm(timerB, plan.b, plan.firstB, plan.everyB);

	let last: Mark | undefined;
	let miss: { at: number; expected: Piece } | undefined;
	for (const { at, want } of card.pickups) {
		const request = requestSlip(at, 'Read', card.object, address(want));
		t.at(at + hop, () => {
			const slot = port.reserve(t.now, want.length);
			const queued = slot.start > t.now;
			if (queued) t.mark(t.now, cache, 'wait', at, 'Waiting for Redis', dock, slot.start);
			t.at(slot.start, () => {
				const actual: Piece[] = [];
				let gap: string | undefined;
				for (const p of want) {
					const copy = lookup(shelf, key(p), t.now);
					if (copy) actual.push(copy.item);
					if (!gap && copy?.item.revision !== p.revision) {
						const source = master.primary.get(key(p));
						const got = copy
							? describe(copy.item) + ' from ' + copy.readAt + ' ms, cached at ' + copy.filledAt + ' ms'
							: name(p) + ' missing';
						gap =
							got +
							' · need v' +
							p.revision +
							(source?.revision === p.revision ? ' since ' + source.at + ' ms' : '');
						miss ??= { at: t.now, expected: p };
					}
				}
				const result = inspectOrder(want, actual);
				const m = t.mark(t.now, cache, 'read', at, 'Pickup · ' + request.address, queued ? undefined : dock, slot.end);
				m.cacheWork = slot;
				m.request = request;
				m.stage = 'Incoming';
				m.order = request.order;
				const ok = result.slip.complete;
				const detail = 'Redis at ' + t.now + ' ms · ' + (gap ?? describeAll(actual));
				const box = t.mark(slot.end + hop, dock, ok ? 'reply' : 'drop', at, detail, cache);
				Object.assign(box, result, { request });
				t.count('fresh', Number(ok));
				if (!ok) t.sample('fresh', box);
				last = box;
			}, 'sample');
		});
	}
	const receipt = t.finish(card.goals, card.stop);
	receipt.stops = receipt.marks.flatMap((m, i) => (m.slip || stops.has(m) ? [i] : []));
	receipt.fitted = card.pads.map((_, pad) => ({
		dispatches: sent.get(pad)?.map((mark) => receipt.marks.indexOf(mark)),
	}));
	// If all batches did useful work, point an over-budget run at the
	// job that crossed its cap. The cap never influences dispatch or packing.
	for (const [i, [metric, , target]] of card.goals.entries()) {
		const check = receipt.checks[i];
		if (metric !== 'cpu' || check.focus !== undefined || check.value <= target) continue;
		let used = 0;
		check.focus = receipt.marks.findIndex((m) => {
			if (m.pad === worker && m.op === 'work') used += (m.until ?? m.at) - m.at;
			return used > target;
		});
	}
	if (last) {
		const stat = (metric: string) => t.metrics.get(metric) ?? 0;
		const facts = [
			stat('fresh') + '/' + card.pickups.length + ' current',
			count + ' parcels',
			stat('cpu') + ' ms CPU',
			'longest wait ' + stat('wait') + ' ms',
		];
		if (stat('unchanged')) facts.push(stat('unchanged') + ' unchanged copies');
		// Only the completed review may tell the player what happened after pickup.
		if (miss) {
			const { at, expected } = miss;
			const next = receipt.marks.find(
				(m) =>
					m.at > at &&
					m.pad === cache &&
					m.op === 'copy' &&
					m.order?.actual.some((p) => key(p) === key(expected) && p.revision === expected.revision),
			);
			facts.push(
				describe(expected) + (next ? ' reached Redis at ' + next.at + ' ms' : ' never reached Redis'),
			);
		}
		receipt.review = { box: last, note: facts.join(' · ') };
	}
	return receipt;
}
