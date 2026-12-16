import type { RequestSlip } from '../../game/resources/order';
import { departure, type ReplayPace } from './replay-pace';
import type { Mark, Receipt } from './types';

interface ParcelPath {
	readonly column: number;
	readonly start: number;
	readonly end: number;
	readonly waiting?: boolean;
}
interface InMachine extends ParcelPath {
	readonly from: number;
	readonly to: number;
}
export interface MachineCargo {
	cargo?: InMachine;
	transfer?: ParcelPath;
	parcels: number[];
}

/** Tile lengths along the mechanism, relative to the sending tool's center.
 * A handoff goes from 0 to 1. A local path runs inside [-0.5, 0.5]. */
export function cargoPosition(path: ParcelPath | InMachine, screen: number) {
	const from = 'from' in path ? path.from : 0;
	const to = 'to' in path ? path.to : 1;
	const t = Math.max(0, Math.min(1, (screen - path.start) / (path.end - path.start)));
	return from + (to - from) * t * t * (3 - 2 * t);
}

interface Trip {
	filter?: Mark;
	clone?: Mark;
	handoff?: Mark;
	reply?: Mark;
	worker?: number;
	assembled?: boolean;
}
type Reader = 'filter' | 'clone';
type Slot = (pad: number, type: Reader | 'router' | 'cpu', cpu?: number) => number;
type Hold = (i: number, start: number, end: number, paint: (bay: MachineCargo) => void) => void;
type AccessMotion = (i: number, start: number, end: number, action: 'stroke' | 'pass' | 'blocked') => void;

/** Project observed parcels into the same intervals as the motor strokes.
 * All timings below are positions on ReplayPace, never new reservations. */
export function traceCargo(receipt: Receipt, pace: ReplayPace, slot: Slot, hold: Hold, access: AccessMotion) {
	const screen = (at: number) => pace.screenAt(at);
	const crossing = new Map<number, number>();
	const busy = new Map<number, number>();
	function slide(i: number, start: number, end: number, column: number, from: number, to: number) {
		if (start >= end) return;
		const cargo = { start, end, column, from, to };
		hold(i, start, end, (bay) => {
			bay.cargo = cargo;
		});
	}
	// Keep a single visible item in each well. A reader can be wrapping the
	// previous response as the next DB reservation begins. Its motor still
	// follows the exact reservation, while the next tray enters when clear.
	function work(
		i: number,
		at: number,
		end: number,
		input: number,
		output?: number,
		centered = false,
		maxTravel = 400,
	) {
		const start = Math.max(at, busy.get(i) ?? 0);
		if (start >= end || i < 0) return;
		busy.set(i, end);
		const travel = Math.min(maxTravel, (end - start) * (centered || output === undefined ? 0.62 : 0.36));
		const mid = centered ? start : start + travel;
		const done = output === undefined ? end : end - travel;
		slide(i, start, mid, input, -0.5, 0);
		const packed = output !== undefined && input !== output ? mid + (done - mid) * 0.75 : done;
		slide(i, mid, packed, input, 0, 0);
		if (output !== undefined) {
			slide(i, packed, done, output, 0, 0);
			slide(i, done, end, output, 0, 0.5);
		}
		return mid;
	}
	function stack(i: number, start: number, end: number, column: number) {
		if (start >= end) return;
		hold(i, start, end, (bay) => {
			if (bay.parcels.length < 3) bay.parcels.push(column);
		});
	}
	// Reserve the last part of a short receiving stroke for the exit. A
	// queued parcel lands on the stack instead, and enters when service starts.
	function pass(i: number, start: number, until: number, column: number, waiting = false) {
		const end = start + Math.min(400, (until - start) * (waiting ? 1 : 0.6));
		if (end <= start || start < (crossing.get(i) ?? 0)) return start;
		crossing.set(i, end);
		const transfer: ParcelPath = waiting ? { start, end, column, waiting } : { start, end, column };
		hold(i, start, end, (bay) => {
			bay.transfer = transfer;
		});
		return end;
	}

	// Bind outcomes by request identity. A crew can visit again before a
	// previous delivery, and a cached read may have no database interval.
	const trips = new Map<RequestSlip, Trip>();
	for (const m of receipt.marks) {
		if (!m.request || (!m.readVia && !m.handoff && m.stage !== 'Result')) continue;
		const trip: Trip = trips.get(m.request) ?? {};
		trips.set(m.request, trip);
		if (m.op === 'reply') trip.reply = m;
		else if (m.handoff) trip.handoff = m;
		else {
			if (m.readVia === 'both' || m.readVia === 'filter') trip.filter = m;
			if (m.readVia === 'both' || m.readVia === 'clone') trip.clone = m;
		}
	}

	for (const m of receipt.marks) {
		const { pad, at, until, request } = m;
		if (m.accessPath && until !== undefined) {
			// One measured CPU reservation, even when the playhead changes
			// speed halfway through it. A lookup carries the request only:
			// the answer is still at the cache or has yet to be generated.
			const { first, next, refused, probe } = m.accessPath;
			const input = slot(pad, first);
			if (input < 0) continue;
			const output = next ? slot(pad, next) : -1;
			const column = (m.stockKey ?? m.key) % 3;
			const start = screen(at);
			const end = screen(until);
			const chained = output >= 0 && output !== input;
			const target = chained ? output : input;
			let enter = start;
			if (chained) {
				// A Clone-first decision has to wait for the actual miss.
				// Keep the packet under the idle head until the probe returns.
				const seam = probe ? screen(probe.returned) : start + (end - start) * 0.4;
				const stop = probe ? screen(probe.depart) : seam;
				work(input, start, stop, column);
				access(input, start, stop, 'stroke');
				slide(input, stop, seam, column, 0, 0);
				enter = pass(input, seam, end, column);
				access(input, seam, enter, 'pass');
				access(output, seam, end, 'stroke');
			} else access(input, start, end, 'stroke');
			// A direct hit bypasses the next tool. The packet stays inside
			// its own chamber instead of sliding into a skipped Filter.
			// Follow the scanner for the whole solo stroke. Unlike a worker
			// waiting on storage, it has no off-platform wait in this visit.
			const center = chained
				? work(target, enter, end, column, refused ? undefined : column, true)
				: work(target, enter, end, column, undefined, false, end - enter);
			// Let the scanner reach the stopped packet before the lamp trips.
			if (refused && center !== undefined)
				access(target, Math.max(center, start + (end - start) * 0.6), end, 'blocked');
		} else if (m.routeVia && until !== undefined) {
			const filter = slot(pad, 'filter');
			const router = slot(pad, 'router');
			const column = ((m.routeStamp ?? m.key) % 3) + (m.op === 'write' ? 3 : 0);
			if (m.routeVia === 'filter-router' && router >= 0 && filter >= 0 && m.routeTo !== undefined) {
				const atRouter = screen((at + until) / 2);
				work(filter, screen(at), atRouter, column);
				const arrived = pass(filter, atRouter, screen(until), column);
				work(router, arrived, screen(until), column, column, true);
			} else work(filter, screen(at), screen(until), column);
		} else if (m.cpu !== undefined && until !== undefined && request) {
			const i = slot(pad, 'cpu', m.cpu);
			if (i < 0) continue;
			const trip: Trip = trips.get(request) ?? {};
			trips.set(request, trip);
			const input = m.key % 3;
			const previous = trip.worker;
			trip.worker = i;
			const chained = previous !== undefined && previous !== i;
			// A queued handoff and its later service share the same input.
			if (chained) trip.assembled = true;
			const start = chained
				? pass(previous, screen(at), screen(until), input, m.stage === 'Queued')
				: screen(at);
			if (m.stage === 'Queued') stack(i, start, screen(until), input);
			else if (m.stage === 'Processing') {
				// Only a completed stage with a real outbound result can
				// eject parts. A failed chain leaves its input in the well.
				const reply = trip.reply;
				const done = reply && departure(reply) === until;
				const parts = request.object === 'Package' || trip.assembled;
				const output = done ? input + (parts && reply.order?.actual.length ? 3 : 0) : undefined;
				work(i, start, screen(until), input, output, chained);
			}
		}
	}

	for (const { filter, clone, handoff, reply } of trips.values()) {
		if (handoff?.handoff) {
			const { source, full, by } = handoff.handoff;
			const first = slot(handoff.pad, source);
			const last = slot(handoff.pad, source === 'filter' ? 'clone' : 'filter');
			if (first < 0 || last < 0) continue;
			const head = source === 'filter' ? filter : clone;
			const tail = source === 'filter' ? clone : filter;
			const input = handoff.key % 3;
			const item = input + ((source === 'clone' || full) && handoff.order?.actual.length ? 3 : 0);
			const at = screen(handoff.at);
			work(first, screen(head?.at ?? departure(handoff)), at, input);
			// A full tray goes straight through without a second lookup. The
			// handoff and the actual return hop then start at the same instant.
			const end = screen(reply && !full ? departure(reply) : by);
			const begin = tail ? screen(tail.at) : reply ? at : end;
			const waiting = begin > at;
			const arrived = pass(first, at, waiting ? begin : end, item, waiting);
			if (waiting) stack(last, arrived, begin, item);
			if (reply) {
				const output = input + (reply.order?.actual.length ? 3 : 0);
				work(last, Math.max(arrived, begin), end, item, output, !waiting);
			}
		} else if (reply?.readVia && reply.from !== undefined) {
			for (const source of ['filter', 'clone'] as const) {
				if (reply.readVia !== 'both' && reply.readVia !== source) continue;
				const i = slot(reply.from, source);
				const query = source === 'filter' ? filter : clone;
				// The merge can keep the direct copy of every saved row. Show
				// Clone's own input only when the query actually read that box.
				const packed =
					source === 'clone'
						? query && reply.input?.order.actual.length
						: reply.order?.actual.some((piece) => piece.via !== 'secondary');
				const input = reply.key % 3;
				// A cache hit has no DB reservation. Display its measured return
				// only, leaving the two readers' shared query unduplicated.
				const start = query?.at ?? departure(reply);
				const end = query?.until ?? reply.at;
				work(i, screen(start), screen(end), input, input + (packed ? 3 : 0));
			}
		}
	}
}
