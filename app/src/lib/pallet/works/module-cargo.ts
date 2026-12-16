import { cargoColumn } from '../cargo';
import type { RequestSlip } from '../../game/resources/order';
import { departure, type ReplayPace } from './replay-pace';
import type { Mark, Receipt } from './types';

interface Lift {
	readonly start: number;
	readonly end: number;
}
interface ParcelPath extends Lift {
	readonly column: number;
	readonly waiting?: boolean;
}
interface InMachine extends ParcelPath {
	readonly from: number;
	readonly to: number;
	/** A waiting item already sits on the surface when the bed clears. */
	readonly fromStack?: boolean;
	/** The bed is loading the answer onto the waiting tray. */
	readonly packing?: boolean;
}
export interface MachineCargo {
	cargo?: InMachine;
	transfer?: ParcelPath;
	/** One arrival per visible parcel. A handoff has already cleared the lift. */
	stackLifts: (Lift | undefined)[];
	parcels: number[];
}

/** Full height needed to clear the lift, including a raised revision seal. */
export function silhouette(column: number) {
	return column >= 6 ? 27 : column >= 3 ? 24 : 16;
}

export function slip(column: number) {
	return column < 3;
}

export function queueParcel(bay: MachineCargo, column: number, lift?: Lift) {
	// Four nested request slips fit below the same roof as three full
	// cartons. A joined tool leaves the top position clear for its
	// incoming transfer rather than lifting another slip from below.
	const count = bay.parcels.length;
	if (count >= 4 || (count === 3 && (!lift || !slip(column) || !bay.parcels.every(slip)))) return;
	bay.parcels.push(column);
	bay.stackLifts.push(lift);
}

/** Rise through the inlet behind any older parcels. The next service
 * starts on the surface, even if the actual wait was very short. */
export function inletRise(bay: MachineCargo, index: number, base: number, screen: number) {
	const lift = bay.stackLifts[index];
	if (!lift) return base;
	const duration = Math.min(300, lift.end - lift.start);
	if (duration <= 0 || screen >= lift.start + duration) return base;
	const t = Math.max(0, screen - lift.start) / duration;
	const h = silhouette(bay.parcels[index]);
	return Math.round((base + h) * t * t * (3 - 2 * t)) - h;
}

/** Tile lengths along the mechanism, relative to the sending tool's center.
 * A handoff goes from 0 to 1. A local path runs inside [-0.5, 0.5]. */
export function cargoPosition(path: ParcelPath | InMachine, screen: number) {
	const from = 'from' in path ? path.from : 0;
	const to = 'to' in path ? path.to : 1;
	const t = Math.max(0, Math.min(1, (screen - path.start) / (path.end - path.start)));
	const eased = t * t * (3 - 2 * t);
	if (!('from' in path) || from === to) return from + (to - from) * eased;
	if (path.fromStack) {
		if (to === 0) return from + (to - from) * eased;
		// A queued request starts at the far socket, already raised. Match
		// speed over the rollers and down the front shaft on a single stroke.
		// The 40 steps from -24 to +16 share the 18 px / 16 step pitch below.
		const height = silhouette(path.column);
		const bed = (40 * 18) / 16;
		const distance = (bed + height) * eased;
		return (distance < bed ? -24 + (40 * distance) / bed : 16 + (8 * (distance - bed)) / height) / 48;
	}
	// Open ends have 16 steps of rollers (18 projected pixels), then
	// eight steps that lower the entire load behind a fixed lip. Budget
	// the stroke by the distance traveled so the lift never drops a
	// 27-pixel carton in the same time as eight pixels on the rollers.
	const height = silhouette(path.column);
	const distance = (from + (to - from) * t) * 2 * (18 + height);
	const above = Math.min(18, Math.abs(distance));
	const below = Math.abs(distance) - above;
	return Math.sign(distance) * ((16 * above) / 18 + (8 * below) / height) / 48;
}

interface Trip {
	filter?: Mark;
	clone?: Mark;
	handoff?: Mark;
	reply?: Mark;
	worker?: number;
	queuedAt?: number;
	assembled?: boolean;
}
type Reader = 'filter' | 'clone';
type Slot = (pad: number, type: Reader | 'router' | 'cpu' | 'loaded' | 'empty', cpu?: number) => number;
type Hold = (i: number, start: number, end: number, paint: (bay: MachineCargo) => void) => void;
type AccessMotion = (i: number, start: number, end: number, action: 'stroke' | 'pass' | 'blocked') => void;

/** Project observed parcels into the same intervals as the motor strokes.
 * All timings below are positions on ReplayPace, never new reservations. */
export function traceCargo(receipt: Receipt, pace: ReplayPace, slot: Slot, bypass: (i: number) => boolean, hold: Hold, access: AccessMotion) {
	const screen = (at: number) => pace.screenAt(at);
	const crossing = new Map<number, number>();
	const busy = new Map<number, number>();
	function slide(
		i: number,
		start: number,
		end: number,
		column: number,
		from: number,
		to: number,
		source?: 'stack' | 'press',
	) {
		if (start >= end) return;
		const cargo = {
			start,
			end,
			column,
			from,
			to,
			fromStack: source === 'stack',
			packing: source === 'press',
		};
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
		options?: { centered?: boolean; fromStack?: boolean; handoff?: boolean; pressStart?: number; returning?: boolean },
	) {
		const start = Math.max(at, busy.get(i) ?? 0);
		if (start >= end || i < 0) return;
		busy.set(i, end);
		const exit = output !== undefined && !options?.handoff;
		const press = options?.pressStart;
		// A receiver on the joint has already reached the center. A direct
		// arrival still needs a short stop under its motor. Preserve room
		// for packing, pressing or collecting a waiting stack.
		let fraction = options?.centered || !exit ? 0.62 : 0.36;
		if (exit && input === output && !options?.fromStack) fraction = options?.centered ? 1 : 0.4;
		if (options?.returning) fraction = 0.5;
		const travel = Math.min(400, (end - start) * fraction);
		const mid = options?.centered ? start : start + travel;
		const done = exit ? end - travel : end;
		slide(i, start, mid, input, -0.5, 0, options?.fromStack ? 'stack' : undefined);
		// A press bottoms out halfway through its motor stroke, including
		// any incoming transfer. Finish the lift under the die and keep
		// the sealed carton on the bed as the ram withdraws. Readers have
		// no die and still wait on storage before raising their copies.
		const contact = press === undefined ? done : Math.min(done, Math.max(mid, (press + end) / 2));
		const lift = press === undefined
			? (done - mid) * (options?.handoff ? 0.4 : 0.25)
			: Math.min(280, (end - press) * 0.14);
		const packed = output !== undefined && input !== output ? Math.max(mid, contact - lift) : done;
		slide(i, mid, packed, input, 0, 0);
		if (output !== undefined) {
			slide(i, packed, contact, output, 0, 0, 'press');
			slide(i, contact, done, output, 0, 0);
			slide(i, done, end, output, 0, 0.5);
		}
		return mid;
	}
	function stack(i: number, start: number, end: number, column: number, viaJoint: boolean) {
		if (start >= end) return;
		// A new parcel must keep its own arrival clock when an older
		// parcel leaves. A direct handoff has already crossed the joint.
		const lift = viaJoint ? undefined : { start, end };
		hold(i, start, end, (bay) => queueParcel(bay, column, lift));
	}
	// Reserve the last part of a short receiving stroke for the exit. A
	// queued parcel lands on the stack instead, and enters when service starts.
	function pass(i: number, start: number, until: number, column: number, waiting = false, press = false) {
		const end = start + Math.min(400, (until - start) * (waiting ? 1 : press ? 0.32 : 0.6));
		if (end <= start) return start;
		// A compressed burst shares one visible crossing. Followers must
		// not appear on the far stack ahead of the tray that leads them.
		const clear = crossing.get(i) ?? 0;
		if (start < clear) return Math.min(clear, until);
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
		if (!m.request || m.op === 'wait' || (!m.readVia && !m.handoff && m.stage !== 'Result')) continue;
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
			const { first, next, refused, probe } = m.accessPath;
			const input = slot(pad, first);
			if (input < 0) continue;
			const output = next ? slot(pad, next) : -1;
			const column = (m.stockKey ?? m.key) % 3;
			const [head, tail] = m.localWork ?? [];
			const start = screen(head?.start ?? at);
			const end = screen(until);
			const queued = start > screen(at);
			if (queued) stack(input, screen(at), start, column, false);
			const chained = output >= 0 && output !== input;
			const target = chained ? output : input;
			let enter = start;
			let fromStack = queued;
			if (chained) {
				// A miss reaches the second motor only after the actual
				// cache return. The first motor is idle during the probe.
				const stop = screen(head?.end ?? probe?.depart ?? until);
				const seam = probe ? screen(probe.returned) : stop;
				const begin = tail ? screen(tail.start) : seam;
				work(input, start, stop, column, undefined, { fromStack });
				access(input, start, stop, 'stroke');
				slide(input, stop, seam, column, 0, 0);
				fromStack = begin > seam;
				enter = pass(input, seam, fromStack ? begin : end, column, fromStack);
				access(input, seam, enter, 'pass');
				if (fromStack) stack(output, enter, begin, column, true);
				enter = Math.max(enter, begin);
				access(output, begin, end, 'stroke');
			} else access(input, start, end, 'stroke');
			// A solo lookup dispatches through its own lift. A refused
			// request stays under the scanner until the reply is printed.
			const center = work(target, enter, end, column, refused ? undefined : column, {
				centered: chained && !fromStack,
				fromStack,
			});
			if (refused && center !== undefined)
				access(target, Math.max(center, start + (end - start) * 0.6), end, 'blocked');
		} else if (m.routeVia && until !== undefined) {
			const filter = slot(pad, 'filter');
			const router = slot(pad, 'router');
			const column = cargoColumn(m.stockKey ?? m.key, m.op === 'write', m.version);
			const first = m.localWork?.[0];
			const next = m.localWork?.[1];
			if (first && next && m.routeVia === 'filter-router' && router >= 0 && filter >= 0 && m.routeTo !== undefined) {
				const seam = screen(first.end);
				const begin = screen(next.start);
				const end = screen(next.end);
				work(filter, screen(at), seam, column);
				const waiting = begin > seam;
				const arrived = pass(filter, seam, waiting ? begin : end, column, waiting);
				if (waiting) stack(router, arrived, begin, column, true);
				work(router, Math.max(arrived, begin), end, column, column, {
					centered: !waiting, fromStack: waiting,
				});
			} else work(filter, screen(at), screen(until), column, m.routeTo !== undefined ? column : undefined);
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
				? pass(previous, screen(at), screen(until), input, m.stage === 'Queued', true)
				: screen(at);
			if (m.stage === 'Queued') {
				trip.queuedAt = i;
				stack(i, start, screen(until), input, chained);
			} else if (m.stage === 'Processing') {
				// Only a completed stage with a real outbound result can
				// eject parts. A failed chain leaves its input in the well.
				const reply = trip.reply;
				const done = reply && departure(reply) === until;
				const parts = request.object === 'Package' || trip.assembled;
				const output = done ? input + (parts && reply.order?.actual.length ? 3 : 0) : undefined;
				work(i, start, screen(until), input, output, {
					centered: chained,
					fromStack: trip.queuedAt === i,
					pressStart: output !== undefined && output !== input ? screen(at) : undefined,
				});
				trip.queuedAt = undefined;
			}
		} else if ((m.op === 'read' || m.op === 'write') && until !== undefined) {
			// A fixed lane receives the request on the same bed used by
			// scalable banks. The database still owns the result until reply.
			const i = slot(pad, m.op === 'write' ? 'loaded' : 'empty');
			if (i < 0) continue;
			const column = cargoColumn(m.stockKey ?? m.key, m.op === 'write', m.version);
			// No stamp or lookup on Echo. The unchanged tray crosses both
			// arrow plates without stopping under the arch.
			if (bypass(i)) slide(i, screen(at), screen(until), column, -0.5, 0.5);
			else work(i, screen(at), screen(until), column, column);
		} else if (
			(m.op === 'reply' || m.op === 'drop') && m.from !== undefined && m.from !== pad &&
			request?.operation === 'Read' && m.slip && m.order?.actual.length
		) {
			const i = slot(m.from, 'empty');
			if (i < 0) continue;
			// A stale copy is still cargo. Use its own seal even when the
			// customer's inspection ultimately rejects the delivery.
			const column = cargoColumn(m.stockKey ?? m.key, true, m.order.actual[0].revision);
			// The motor already ran for the request. The returned copy
			// crosses the idle bed continuously on the way to the printer.
			work(i, screen(departure(m)), screen(at), column, column, { returning: true });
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
			// A full tray takes the first reader's own return lift. It has
			// already left the platform when its reply enters the fiber.
			// A skipped first reader passes the request straight through at
			// arrival. The inbound fiber still owns it up to that instant.
			if (head) work(first, screen(head.at), at, input, item, { handoff: !full });
			if (full) continue;
			const end = screen(reply ? departure(reply) : by);
			const begin = tail ? screen(tail.at) : reply ? at : end;
			const waiting = begin > at;
			const arrived = pass(first, at, waiting ? begin : end, item, waiting);
			if (waiting) stack(last, arrived, begin, item, true);
			if (reply) {
				const output = input + (reply.order?.actual.length ? 3 : 0);
				work(last, Math.max(arrived, begin), end, item, output, { centered: !waiting, fromStack: waiting });
			}
		} else if (!reply) {
			// Closing can interrupt a long read. Hold its input in the well.
			// A queued peer has no reservation and no moving tray.
			for (const source of ['filter', 'clone'] as const) {
				const query = source === 'filter' ? filter : clone;
				if (query?.from === undefined || query.until === undefined || query.until !== receipt.duration) continue;
				const i = slot(query.from, source);
				const end = screen(query.until);
				const column = query.key % 3;
				work(i, screen(query.at), end, column);
				// No completion was observed. Keep the empty tray on the bed
				// in the closing frame without inventing a service deadline.
				if (i >= 0 && query.stage === 'Processing') slide(i, end, Infinity, column, 0, 0);
			}
		} else if (reply.readVia && reply.from !== undefined) {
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
				// A cached tray passes through Filter during the probe, even
				// when Clone's SQL queue delays the eventual merged reply.
				const probe = source === 'filter' ? reply.readProbe : undefined;
				// A cold miss sends the empty slip on to SQL. Keep it
				// visible during the probe without producing a copy early.
				if (probe && query) work(i, screen(probe.depart), screen(probe.returned), input, input);
				const start = query?.at ?? probe?.depart ?? departure(reply);
				const end = query?.until ?? probe?.returned ?? reply.at;
				work(i, screen(start), screen(end), input, input + (packed ? 3 : 0));
			}
		}
	}
}
