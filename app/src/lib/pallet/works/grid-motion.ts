import type { Point } from '../../game/polyline';
import { beltPitch, clockwise, coupling, exitFor, isRouter, isSplitter, neighbor, opposite, spillMs, tileOwners, type Block, type Call, type Direction, type Grid, type Step, type Trace, type TrainTrace } from '../../game/resources/module-grid';
import type { QueryTrip } from '../../game/resources/query-line';
import type { RequestSlip } from '../../game/resources/order';

/** A walk as the deck draws it: the engine's trace, plus where its tray waits at a Pack or a merge. */
export type ProgramTrace = Trace & {
	/** The tray is held at a Pack with the others it will be packed with. */
	readonly parkedAtPack?: boolean;
	readonly packInputs?: readonly Trace[];
	/** A refused tray stays on the deck only while the Pack clears it. */
	readonly packRefusal?: { readonly clearAt: number; readonly until: number };
	/** A write kept in two places: when the local copy committed, and when the far copy's acknowledgement came back. */
	readonly pair?: { readonly local?: number; readonly ack?: number };
	/** When the request's result was settled, if before the walk's end. */
	readonly outcome?: { readonly at: number };
	/** What the customer asked for, for the label on the tray. */
	readonly submission?: RequestSlip;
};
/** The fields and row limits a query module can be set to. */
export interface QueryOptions {
	readonly fields: readonly { key: string; label: string; cargo?: string }[];
	readonly limits: readonly number[];
}

export interface GridMotion {
	rendition?: number;
	index: number;
	x: number;
	y: number;
	lift: number;
	well?: 'send' | 'return' | 'in' | 'out';
	/** The Pack die opens while a recorded partial order is filed. */
	filing?: number;
	/** A stopped tray past its last module: riding on, falling off an empty edge, or stalled on a module that refuses it. */
	spilling?: 'slide' | 'fall' | 'stall';
	value?: string;
	stamp?: string;
	receipt?: boolean;
	from?: number;
	to?: number;
	progress?: number;
	/** Identity and sequence on the same measured stretch of belt. */
	stream?: Pick<Call, 'id' | 'row'>;
	/** The same inlet is occupied until a waiting load clears its lip. */
	staging?: { direction: Direction; arrive: number; start: number; id: number; approach?: number; receiver?: number };
}

export interface Drive {
	index: number;
	part: string;
	pose: number;
}

const axes = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
export const liftDepth = 34;
const liftPose = (lift: number) => Math.round(-lift * 4 / liftDepth) - 1;

/** One lamp per commitment requested by this Call. The remote lamp
 * needs the returning ACK, not just the remote write. If the return
 * stroke is lost, the dispatch can still have a local commit. */
export function commitLamps(index: number, both: boolean, traces: readonly ProgramTrace[]) {
	const visits: { start: number; end: number; local: number; confirmed: number }[] = [];
	for (const t of traces) {
		if (!t.pair || t.initial === undefined) continue;
		const step = t.steps.find(s => s.index === index && (s.call || s.unanswered));
		if (!step) continue;
		visits.push({
			start: step.start, end: t.outcome?.at ?? t.end,
			local: t.pair.local ?? Infinity, confirmed: t.pair.ack ?? Infinity,
		});
	}
	visits.sort((a, b) => a.start - b.start);
	const waiting = both ? 2 : 0;
	return (now: number) => {
		for (const v of visits) {
			if (now < v.start) break;
			if (now > v.end) continue;
			if (both && now >= v.confirmed) return 4;
			return waiting + Number(now >= v.local);
		}
		return both ? 6 : 5;
	};
}

/** A row's trace ends at inspection, before the page goes home. Let the
 * press lower that last load in the free part of its cycle. No extra
 * service time or work is added. A seek to the decision shows the row
 * flush with the deck and its own signal at full height. */
export function replyGate(index: number, trips: readonly QueryTrip[]) {
	const contacts: number[] = [];
	const stamps: { at: number; pose: number; until: number; value: string }[] = [];
	for (const trip of trips) {
		for (const trace of trip.traces) {
			const step = trace.steps.at(-1);
			if (step?.index !== index) continue;
			// At the seam a new pallet still has a clear half tile ahead.
			const previous = trace.steps.at(-2);
			contacts.push(step.arrive + (previous ? halfTrip(previous, step) / 4 : 0));
		}
		for (const { review, row } of trip.packages) {
			if (review?.index !== index) continue;
			const pose = review.cause === 'limit' ? 3 : review.cause === 'mismatch' ? 2 : 1;
			// An unwired sibling branch may drop the whole page on this
			// same tick. The local inspection still happened.
			stamps.push({ at: review.at, pose, value: row.cargo,
				until: trip.result?.op === 'reply' ? trip.result.at : Infinity });
		}
	}
	contacts.sort((a, b) => a - b);
	stamps.sort((a, b) => a.at - b.at);
	let next = 0;
	for (const stamp of stamps) {
		while (next < contacts.length && contacts[next] <= stamp.at) next++;
		stamp.until = Math.min(stamp.until, contacts[next] ?? Infinity, stamp.at + 2.5);
	}
	const pallet: GridMotion = { index, x: 0, y: 0, lift: 0, well: 'out' };
	const gate = { pose: 0, sample };
	function sample(now: number, reduced: boolean, drives: Drive[]) {
		gate.pose = 0;
		for (let i = stamps.length - 1; i >= 0; i--) {
			const { at, pose, until, value } = stamps[i];
			if (now < at) continue;
			if (now >= until) return;
			const t = reduced ? 0 : (now - at) / (until - at);
			const down = ease(Math.max(0, Math.min(1, (t - 0.22) / 0.58)));
			gate.pose = down < 0.28 ? pose : down < 0.65 ? pose + 6 : down < 0.96 ? pose + 3 : 0;
			const span = until - at;
			if (!reduced) stroke(drives, index, 'tool', now, at + span * 0.22, at + span * 0.8, at + span * 0.8, until);
			if (down === 1) return;
			pallet.value = value;
			pallet.lift = -liftDepth * down;
			return pallet;
		}
	}
	return gate;
}

// The reply keeps its seat until delivery. Lower it through the print
// bed, then use the last quarter of the wire trip to reset the empty lift.
function replyBelow(end: number, delivered: number) {
	return end + (delivered - end) * 0.75;
}

/** Give each side of a seam the same travel time. Queuing and time spent
 * waiting on storage never stretch a belt or change its crossing time. */
export function halfTrip(from: Step, to?: Step, grid?: Grid) {
	const leaving = (from.blockedAt ?? from.end) - (from.call?.resume ?? from.start);
	// Leave the central third free for a diverter or press to act on a still load.
	const departure = leaving / (steadyTool(from, grid) ? 3 : 2);
	if (!to) return departure;
	const entering = (to.call?.depart ?? to.blockedAt ?? to.end) - to.start;
	const approach = entering / (steadyTool(to, grid) ? 3 : 2);
	// Merge releases at the arrival of its second lane. Its outgoing
	// belt can move over the measured approach to the receiving module.
	if (from.merge && from.out !== undefined) return approach;
	// On a pipelined belt most of the trip is already measured. Roll the
	// last stretch into a terminal, leaving the final quarter for its press.
	if (from.belt && to.out === undefined && !to.call && !to.unanswered) return entering * 0.75;
	return Math.min(departure, approach);
}

function steadyTool(step: Step, grid?: Grid) {
	const kind = grid?.[step.index]?.kind;
	return step.matched !== undefined || step.packed !== undefined || kind === 'query' || kind === 'pack';
}

function ease(t: number) {
	return t * t * (3 - 2 * t);
}

/** Each half runs from rest (0) to the seam (1). At t = 0.5 this cubic
 * meets the straight belt at its cruising speed. Reverse it on arrival. */
function launch(t: number) {
	return 4 * t * t * (1 - t);
}

function position(pallet: GridMotion, out: Direction, stride: Point, offset: number) {
	const [dx, dy] = axes[out];
	pallet.x = dx * stride.x * offset;
	pallet.y = dy * stride.y * offset;
}

function belt(pallet: GridMotion, from: Step, to: Step | undefined, out: Direction, t: number, stride: Point) {
	const entering = (from.port ?? from.index) !== pallet.index;
	const distance = t < 0.5 ? launch(t) : to ? t : 1 - launch(1 - t);
	position(pallet, out, stride, (entering ? -distance : distance) / 2);
	pallet.from = from.index;
	pallet.to = to?.index;
	pallet.progress = entering ? 1 - distance / 2 : distance / 2;
	return pallet;
}

/** The streamed belt advances by half the center spacing at a
 * time. Hold at the last occupied position through downstream pressure. */
function rowMotion(pallet: GridMotion, step: Step, now: number, stride: Point) {
	const moves = step.belt!;
	const call = step.call!;
	pallet.stream = call;
	pallet.from = step.index;
	const first = moves[0];
	if (now < first.start) {
		const raised = returnRaised(step, 0);
		if (now < raised) {
			pallet.well = 'return';
			pallet.lift = -liftDepth * (1 - motionProgress(now, returnLiftStart(call), raised));
		}
		return pallet;
	}
	let progress = 0;
	for (const move of moves) {
		if (now < move.start) break;
		progress += Math.min(1, (now - move.start) / (move.end - move.start)) * beltPitch;
	}
	pallet.progress = progress;
	position(pallet, step.out!, stride, progress);
	return pallet;
}

/** A coupler can only span neighbouring cars from one response on the
 * same belt. Never stretch it across a gap, another query or a turn. */
export function coupled(a: GridMotion, b: GridMotion) {
	const first = a.stream, second = b.stream;
	if (!first || !second || first.id !== second.id || first.row === undefined || second.row === undefined
		|| Math.abs(first.row - second.row) !== 1 || a.lift < -1 || b.lift < -1) return false;
	return a.from === b.from && Math.abs((a.progress ?? 0) - (b.progress ?? 0)) <= 2 * beltPitch;
}

// A missed save may still carry the original load on to another Call.
function isReceipt(trace: Trace, call: Call) {
	return call.found !== false && (call.value === 'receipt' || (trace.initial !== undefined && call.value !== undefined));
}

// Split only the stationary time into the charged assembly operations.
// Travel, waits and downstream blockage never repeat a stroke.
function onDie(step: Step, incoming: number) {
	return step.start + incoming;
}

function strokePeriod(step: Step, start: number, outgoing: number) {
	const duration = (step.blockedAt ?? step.end) - outgoing - start;
	return Math.max(0, duration) / (step.pack?.strokes || 1);
}

function pressPhase(step: Step, incoming: number, outgoing: number, now: number) {
	const start = onDie(step, incoming);
	if (now < start) return -1;
	const period = strokePeriod(step, start, outgoing);
	return period ? (now - start) / period : Infinity;
}

function filingVisit(step: Step) {
	const { pack } = step;
	return pack && pack.received > 0 && pack.received < pack.total && step.out === undefined ? pack : undefined;
}

/** A partial order stays filed in the die after its carrier clears the
 * receiver. Replay the recorded sheet count until the first crimp. */
export function packRack(index: number, traces: readonly ProgramTrace[], grid?: Grid) {
	const changes: { at: number; ready: number; sheets: number; filingAt?: number }[] = [];
	for (const { steps, parkedAtPack, stop } of traces) {
		if (parkedAtPack) continue;
		for (let i = 0; i < steps.length; i++) {
			const step = steps[i];
			if (step.index !== index) continue;
			const filing = !stop && i === steps.length - 1 && filingVisit(step);
			if (filing) {
				const incoming = i ? halfTrip(steps[i - 1], step, grid) : 0;
				changes.push({ at: step.end, ready: step.end + (step.end - step.start) / 2,
					filingAt: onDie(step, incoming), sheets: filing.received });
			} else if (step.pack && step.pack.total > 1 && step.pack.received >= step.pack.total) {
				const incoming = i ? halfTrip(steps[i - 1], step) : 0;
				const outgoing = step.out === undefined ? 0 : halfTrip(step, steps[i + 1]);
				const start = onDie(step, incoming);
				const at = start + strokePeriod(step, start, outgoing) / 2;
				changes.push({ at, ready: at, sheets: 0 });
			}
		}
	}
	changes.sort((a, b) => a.at - b.at);
	// Bring the sheet up after acceptance, using only the idle part before
	// the next reservation. A back-to-back job sees the seated pose.
	if (changes.some(change => change.filingAt !== undefined)) {
		const bookings: number[] = [];
		for (const { steps, parkedAtPack } of traces) {
			if (parkedAtPack) continue;
			for (const step of steps) if (step.index === index) bookings.push(step.start);
		}
		bookings.sort((a, b) => a - b);
		let next = 0;
		for (const change of changes) {
			while (next < bookings.length && bookings[next] < change.at) next++;
			change.ready = Math.min(change.ready, bookings[next] ?? Infinity);
		}
	}
	const result = { sheets: 0, drop: 0 };
	function sample(now: number) {
		for (let i = changes.length - 1; i >= 0; i--) {
			const { at, ready, sheets } = changes[i];
			if (now < at) continue;
			result.sheets = sheets;
			result.drop = now < ready ? 1 - motionProgress(now, at, ready) : 0;
			return result;
		}
		result.sheets = result.drop = 0;
		return result;
	}
	return { sample, get filings() {
		return changes.flatMap(({ filingAt, ready }) =>
			filingAt === undefined ? [] : [{ start: filingAt, end: ready }]);
	} };
}

// The response first arrives below deck. Its booked resume owns the
// visible return stroke, so earlier arrivals never share one lift.
export function returnLiftStart(call: Pick<Call, 'liftAt' | 'resume'>) {
	return Math.max(call.liftAt, call.resume);
}

export function returnRaised(step: Step, outgoing: number) {
	const launch = step.belt?.[0].start;
	const raised = launch === undefined ? (step.blockedAt ?? step.end) - outgoing
		: Math.min(launch, step.blockedAt ?? launch);
	return Math.max(returnLiftStart(step.call!), raised);
}

// For a local call there is no flight to cover the empty carriage's
// recovery. Complete the descent within the reservation, just as Reply
// clears its chute before the wire arrives.
function sendBelow(start: number, send: Pick<Call, 'depart' | 'arrive'>) {
	return send.arrive > send.depart ? send.depart : start + 0.75 * (send.depart - start);
}

function dieSeated(step: Step) {
	return step.start + (step.end - step.start) * .4;
}

function motionProgress(now: number, start: number, end: number) {
	return now <= start ? 0 : now >= end ? 1 : ease((now - start) / (end - start));
}

function stage(pallet: GridMotion, step: Step, direction: Direction, id: number, previous?: Step) {
	pallet.staging = { direction, arrive: step.arrive, start: step.start, id, approach: previous?.port ?? previous?.index };
	return pallet;
}

// A product or fork first exists at the preceding machine's center.
// If the receiver is busy, travel to its lip before waiting for the booking.
function committedApproach(pallet: GridMotion, previous: Step, step: Step, direction: Direction, now: number,
	incoming: number, stride: Point, id: number) {
	const end = step.start + incoming;
	const contact = step.arrive + incoming / 2;
	const resume = Math.max(contact, step.start);
	const progress = step.start === step.arrive ? motionProgress(now, step.arrive, end)
		: now < resume ? beltPitch * motionProgress(now, step.arrive, contact)
			: beltPitch + (1 - beltPitch) * motionProgress(now, resume, end);
	position(pallet, direction, stride, progress - 1);
	pallet.from = previous.index;
	pallet.to = step.index;
	pallet.progress = progress;
	// Claim the joint on approach so an occupied lip can hold this load
	// at its upstream seat before it reaches the first half-tile mark.
	return stage(pallet, step, direction, id, previous);
}

export function intakeInlet(index: number, direction: Direction, width: number | undefined, size: number) {
	if (!width || neighbor(index, opposite[direction], width, size) < 0) return direction;
	const right = clockwise[direction], left = opposite[right];
	if (neighbor(index, opposite[right], width, size) < 0) return right;
	if (neighbor(index, opposite[left], width, size) < 0) return left;
	return neighbor(index, direction, width, size) < 0 ? opposite[direction] : direction;
}

/** Include a real outbound tray while its next booking is still being
 * made. A live trace can end during this stroke with no receiving step yet. */
export function departureStaging(pallet: GridMotion, trace: Trace, grid: Grid, width: number) {
	const { from, index, progress } = pallet;
	if (pallet.stream || from === undefined || progress === undefined || progress > beltPitch) return false;
	const block = grid[from];
	if (!block || block.kind === 'merge') return false;
	for (let i = 0; i < trace.steps.length; i++) {
		const preceding = trace.steps[i];
		if (preceding.index !== from) continue;
		const { out, call, port } = preceding;
		if (out === undefined || (port ?? from) !== index) return false;
		if (block.kind === 'read' && (!call || port === undefined || call.row !== undefined)) return false;
		const exit = call ? exitFor(block, call.found ?? (call.value !== undefined)) : out;
		const receiver = pallet.to ?? coupling(grid, width, from, exit);
		if (typeof receiver !== 'number' || neighbor(index, out, width, grid.length) !== receiver) return false;
		const next = trace.steps[i + 1];
		const booked = next?.index === receiver ? next : undefined;
		pallet.staging = { direction: out, arrive: booked?.arrive ?? preceding.end, start: booked?.start ?? Infinity,
			id: trace.id, approach: index, receiver };
		return true;
	}
	return false;
}

function earlier(a: GridMotion, b: GridMotion) {
	const first = a.staging!, second = b.staging!;
	return (first.start - second.start || first.arrive - second.arrive || first.id - second.id) < 0;
}

/** Prefer the first two reservations at each joint. Break equal arrivals
 * by recorded trace ID so each presentation can walk the traces in any order. */
export function claimStaging(holding: Map<number, GridMotion>, pallet: GridMotion, width: number, size: number,
	trailing?: Map<number, GridMotion>) {
	const visit = pallet.staging!, receiver = visit.receiver ?? pallet.index;
	const edge = opposite[visit.direction];
	const across = neighbor(receiver, edge, width, size);
	const joint = across >= 0 && across < receiver ? across * 4 + visit.direction : receiver * 4 + edge;
	const head = holding.get(joint);
	if (!head || earlier(pallet, head)) {
		holding.set(joint, pallet);
		if (head && head.staging!.id !== visit.id) trailing?.set(joint, head);
	} else if (trailing && head.staging!.id !== visit.id) {
		const tail = trailing.get(joint);
		if (!tail || earlier(pallet, tail)) trailing.set(joint, pallet);
	}
}

/** Keep the follower on the actual upstream belt as the lead crosses the
 * joint. At full approach the follower reaches the same lip it will own
 * after promotion. An occupied half tile takes precedence over this pose. */
export function followStaging(head: GridMotion, follower: GridMotion, centers: readonly Point[], stride: Point,
	loads: readonly GridMotion[]) {
	const lead = head.staging!, next = follower.staging!;
	const receiver = lead.receiver ?? head.index;
	const upstream = lead.approach ?? head.from;
	if (lead.direction !== next.direction || receiver !== (next.receiver ?? follower.index) || head.stream || follower.stream
		|| upstream === undefined || upstream !== (next.approach ?? follower.from) || head.progress === undefined || head.progress < beltPitch
		|| follower.progress === undefined) return false;
	const [dx, dy] = axes[next.direction];
	const approach = centers[upstream], inlet = centers[receiver];
	if (!approach || !inlet || approach.x + dx * stride.x !== inlet.x || approach.y + dy * stride.y !== inlet.y) return false;
	const progress = Math.min(follower.progress, head.progress - beltPitch);
	const offset = next.receiver === undefined ? progress - 1 : progress;
	const center = centers[follower.index];
	const x = center.x + dx * stride.x * offset, y = center.y + dy * stride.y * offset;
	// Two footprints sharing only an edge stay visible despite interpolation roundoff.
	const overlap = 2 * beltPitch - 1e-9;
	for (const load of loads) {
		if (load.lift < -1 || load === head) continue;
		const across = (centers[load.index].x + load.x - x) / stride.x;
		const down = (centers[load.index].y + load.y - y) / stride.y;
		if (Math.abs(across + down) < overlap && Math.abs(across - down) < overlap) return false;
	}
	position(follower, next.direction, stride, offset);
	follower.progress = progress;
	return true;
}

function laneLoad(input: Trace, index: number) {
	let value = input.initialCargo ?? input.initial, receipt = false;
	for (const { call, packed } of input.steps) {
		if (call) {
			value = call.cargo ?? call.value;
			receipt = isReceipt(input, call);
		} else if (packed !== undefined) {
			value = packed;
			receipt = packed === 'receipt';
		}
	}
	return { index, x: 0, y: 0, lift: 0, value, receipt, stamp: input.stamp } satisfies GridMotion;
}

function lineToDie(input: Trace, index: number, t: number, stride: Point) {
	const pallet = laneLoad(input, index);
	const out = input.steps.at(-2)?.out;
	if (out !== undefined && t < 1) position(pallet, out, stride, (t - 1) / 2);
	return pallet;
}

function seatMerge(pallet: GridMotion, direction: Direction, lane: 0 | 1, stride: Point, offset = 1) {
	position(pallet, clockwise[direction], stride, (lane ? 0.25 : -0.25) * offset);
	return pallet;
}

function incomingMerge(trace: ProgramTrace, step: Step, next: Step | undefined, grid?: Grid, width?: number) {
	if (next?.merge?.lane !== undefined) return { index: next.index, lane: next.merge.lane };
	if (next || trace.stop || trace.mergeLane === undefined || step.out === undefined || !grid || !width) return;
	const block = grid[step.index];
	if (!block) return;
	const out = step.call ? exitFor(block, !!step.call.found) : step.out;
	const index = coupling(grid, width, step.index, out);
	if (typeof index === 'number' && grid[index]?.kind === 'merge') return { index, lane: trace.mergeLane };
}

function mergeRelease(previous: Step, next: Step, now: number, grid?: Grid) {
	return motionProgress(now, next.start, next.start + halfTrip(previous, next, grid));
}

function leaveMerge(input: Trace, merge: Step, next: Step, progress: number, stride: Point, rear: boolean): GridMotion {
	const out = merge.out!;
	// Establish the lengthwise spacing before closing the offset between
	// seats, then run the two trays down the shared outlet in single file.
	const phase = 3 * progress;
	const closing = ease(Math.max(0, Math.min(1, phase - 1)));
	const advance = beltPitch * ease(Math.max(0, phase - 2));
	const lane = input.steps.at(-1)?.merge?.lane ?? (rear ? 0 : 1);
	const load = seatMerge(laneLoad(input, next.index), out, lane, stride, 1 - closing);
	const [dx, dy] = axes[out];
	const offset = advance - 1 + (rear ? 0 : beltPitch * ease(Math.min(1, phase)));
	load.x += dx * stride.x * offset;
	load.y += dy * stride.y * offset;
	return { ...load, from: merge.index, to: next.index, progress: 1 + offset };
}

/** Follow the same measured belt contacts half a tile behind the lead
 * tray. The Pack press draws the rear tray in from its own inlet lip. */
export function mergeTrays(trace: ProgramTrace, now: number, stride: Point, grid: Grid,
	lead: GridMotion | undefined, loads: GridMotion[]) {
	const rear = trace.mergeInputs?.[0], steps = trace.steps;
	const [merge, next] = steps;
	if (!rear || !lead || !merge || !next || merge.out === undefined || now < merge.arrive) return;
	const release = mergeRelease(merge, next, now, grid);
	if (release < 1) {
		loads.push(leaveMerge(rear, merge, next, release, stride, true));
		return;
	}
	const i = steps.findIndex(step => step.index === lead.index);
	if (i < 1) return;
	for (let j = 1; j < i; j++) if (grid[steps[j].index]?.kind === 'pack') return;
	const step = steps[i], previous = steps[i - 1];
	const phase = grid[step.index]?.kind === 'pack' ? pressPhase(step, halfTrip(previous, step, grid),
		step.out === undefined ? 0 : halfTrip(step, steps[i + 1], grid), now) : -1;
	if (phase >= 0.5) return;
	const contact = lead.from === undefined ? -1 : steps.findIndex(s => s.index === lead.from);
	const from = contact > 0 ? steps[contact] : undefined;
	const distance = (lead.progress ?? 0) - beltPitch;
	const incoming = contact > 0 && distance < 0 ? steps[contact - 1] : previous;
	const dock = phase >= 0 ? step : from ?? step;
	const direction = phase < 0 && from && distance >= 0 ? from.out : incoming.out;
	if (direction === undefined) return;
	const load = laneLoad(rear, dock.index);
	const offset = phase >= 0 ? -beltPitch * (1 - ease(phase * 2)) : from ? distance : -beltPitch;
	position(load, direction, stride, offset);
	loads.push(load);
}

/** Park the earlier trays on their own lips. Draw them into the die
 * during the reserved collecting stroke before the jaws close. */
export function packTrays(trace: ProgramTrace, now: number, stride: Point, loads: GridMotion[]) {
	const inputs = trace.packInputs;
	const step = trace.steps[0];
	if (!inputs || !step || now < step.arrive) return;
	const clear = (step.start + dieSeated(step)) / 2;
	if (now >= clear) return;
	const progress = motionProgress(now, step.start, clear);
	for (let i = 0; i < inputs.length - 1; i++) {
		const pallet = lineToDie(inputs[i], step.index, progress, stride);
		if (progress > .35) pallet.lift = -liftDepth * motionProgress(progress, .35, 1);
		loads.push(pallet);
	}
}

/** A query car uses the same well and conveyor contacts as a scalar call.
 * The public train uses Reply's bed. Both sample the intervals booked by
 * the simulator for that car, including waits between successive cars. */
export function trainMotion(trace: ProgramTrace, now: number, stride: Point, grid: Grid,
	width: number, loads: GridMotion[], drives: Drive[]) {
	const previousCount = loads.length;
	function sample(train: TrainTrace, reply: boolean) {
		const { port, direction } = train;
		if (port === undefined || direction === undefined) return;
		const next = neighbor(port, direction, width, grid.length);
		const approach = neighbor(port, opposite[direction], width, grid.length);
		for (const car of train.cars) {
			const { roofAt, raisedAt, beltEnd } = car;
			const end = reply ? car.depart : beltEnd;
			if (roofAt === undefined || end === undefined || now < roofAt || now >= end) continue;
			const load: GridMotion = {
				index: port, x: 0, y: 0, lift: 0, value: car.cargo ?? car.value,
				stream: { id: train.id, row: car.row }, from: port,
			};
			if (reply) {
				const progress = (now - roofAt) / (end - roofAt);
				load.from = approach >= 0 ? approach : port;
				load.to = port;
				load.progress = progress;
				if (approach >= 0 && grid[approach] && progress < beltPitch) load.index = approach;
				position(load, direction, stride, progress - Number(load.index === port));
				load.lift = -liftDepth * Math.max(0, 4 * progress - 3);
				const pose = liftPose(load.lift);
				if (pose >= 0) drives.push({ index: port, part: 'tool', pose });
			} else if (raisedAt !== undefined && now < raisedAt) {
				load.lift = -liftDepth * (1 - motionProgress(now, roofAt, raisedAt));
				const pose = liftPose(load.lift);
				if (pose >= 0) drives.push({ index: port, part: 'return', pose });
			} else {
				const start = raisedAt ?? roofAt;
				const progress = (now - start) / (end - start);
				load.progress = progress;
				if (next >= 0 && grid[next]) {
					load.to = next;
					if (progress >= beltPitch) load.index = next;
					position(load, direction, stride, progress - Number(load.index === next));
					if (load.index === next)
						drives.push({ index: next, part: inBelt(grid[next]!, direction), pose: Math.floor(progress * 8) % 4 });
				} else position(load, direction, stride, progress * beltPitch);
				if (load.index === port) drives.push({ index: port, part: 'belt' + direction, pose: Math.floor(progress * 8) % 4 });
			}
			loads.push(load);
		}
	}
	for (const step of trace.steps) {
		const train = step.call?.train ?? step.unanswered?.train;
		if (step.trains) for (const returned of step.trains) sample(returned, false);
		else if (train) sample(train, false);
	}
	if (trace.replyTrain) sample(trace.replyTrain, true);
	return loads[previousCount];
}

/**
 * Where a stopped tray goes after its last module: it rides on toward the next cell as if something were there. Over
 * an empty cell or the deck's rim it slides off and falls; onto a module that refuses it, it stalls just inside. The
 * spill lasts `spillMs` past the last step, and the trace ends where the tray bursts.
 */
export function spillMotion(trace: ProgramTrace, now: number, stride: Point, grid: Grid, width: number): GridMotion | undefined {
	const last = trace.steps.at(-1);
	if (!trace.stop || !last || last.out === undefined || now < last.end || now > trace.end) return;
	const span = Math.max(1e-6, trace.end - last.end);
	const t = (now - last.end) / span;
	const next = neighbor(last.index, last.out, width, grid.length);
	const owners = tileOwners(grid, width);
	const owner = next >= 0 ? owners?.[next] ?? next : -1;
	const refused = owner >= 0 && !!grid[owner];
	const pallet: GridMotion = { index: last.index, x: 0, y: 0, lift: 0, value: trace.initialCargo ?? trace.initial, stamp: trace.stamp };
	// Ride half a cell onto the refusing module, or most of the way to the empty cell's centre, then stop or drop.
	const ride = refused ? 0.6 : 0.85;
	const slide = Math.min(1, t / (refused ? 0.55 : 0.6));
	position(pallet, last.out, stride, 0.5 + (ride - 0.5) * (1 - (1 - slide) * (1 - slide)));
	if (!refused && t > 0.6) {
		const fall = (t - 0.6) / 0.4;
		pallet.lift = -liftDepth * 1.6 * fall * fall;
		pallet.spilling = 'fall';
	} else pallet.spilling = refused ? 'stall' : 'slide';
	pallet.from = last.index;
	pallet.to = next >= 0 ? next : undefined;
	return pallet;
}

/** Sample a measured trace in tile-local art pixels. Positive lift is up. */
export function gridMotion(trace: ProgramTrace, now: number, stride: Point, grid?: Grid, width?: number): GridMotion | undefined {
	const steps = trace.steps;
	if (!steps.length || now < steps[0].arrive) return;
	if (trace.stop && grid && width && steps.at(-1)!.out !== undefined && now >= steps.at(-1)!.end)
		return spillMotion(trace, now, stride, grid, width);
	if (!trace.stop && !trace.parkedAtPack && !trace.parkedAtMerge && now >= trace.end) {
		const last = steps[steps.length - 1];
		// A live seek stops before the outcome at the exact event time.
		// The carrier still sits on Pack until that event actually runs.
		if (now > trace.end || grid?.[last.index]?.kind !== 'pack' || last.pack || last.packed !== undefined || last.out !== undefined)
			return;
	}
	let i = 0;
	const lead = trace.mergeInputs?.at(-1);
	const carried = lead && laneLoad(lead, steps[0].index);
	let value = carried ? carried.value : trace.initialCargo ?? trace.initial;
	let receipt = carried?.receipt ?? false;
	while (i + 1 < steps.length && now >= steps[i + 1].arrive) {
		const { call, packed } = steps[i];
		if (call) {
			value = call.cargo ?? call.value;
			receipt = isReceipt(trace, call);
		} else if (packed !== undefined) {
			value = packed;
			receipt = packed === 'receipt';
		}
		i++;
	}
	const step = steps[i], previous = steps[i - 1], next = steps[i + 1];
	const previousBlock = previous && grid?.[previous.index];
	const fork = previous?.out !== undefined && i === 1 && isSplitter(previousBlock) ? previous.out : undefined;
	// A tray rolls into its Merge lane as it arrives and sits there, whether or not the other has come yet.
	const seated = !next && !trace.stop && step.merge?.lane !== undefined;
	if (!next && (trace.parkedAtPack || trace.parkedAtMerge || seated)) {
		const load = trace.parkedAtPack ? lineToDie(trace, step.index, 0, stride)
			: step.merge?.lane === undefined ? undefined
				: seatMerge(laneLoad(trace, step.index), grid?.[step.index]?.direction ?? 0, step.merge.lane, stride);
		if (load && fork !== undefined) {
			// Merge can admit directly from a Splitter. Travel to its tray
			// during the first lane's real hold for the alternate path.
			const progress = motionProgress(now, step.arrive, step.arrive + halfTrip(previous, undefined, grid));
			const [dx, dy] = axes[fork];
			load.x = load.x * progress - dx * stride.x * (1 - progress);
			load.y = load.y * progress - dy * stride.y * (1 - progress);
		}
		if (load) return load;
	}
	const joined = trace.packInputs?.at(-1);
	if (joined && i === 0) {
		const seated = dieSeated(step);
		return lineToDie(joined, step.index, motionProgress(now, (step.start + seated) / 2, seated), stride);
	}
	const { index, call, out, end } = step;
	const send = call ?? step.unanswered;
	const block = grid?.[index];
	const kind = block?.kind;
	const filing = !next && !trace.stop && filingVisit(step);
	if (call?.train?.cars.some(car => car.roofAt !== undefined && car.beltEnd !== undefined && now >= car.roofAt && now < car.beltEnd))
		return;
	const reply = trace.replyTrain?.cars[0];
	if (kind === 'reply' && reply && now >= (reply.roofAt ?? reply.depart)) return;
	const returning = call !== undefined && now >= returnLiftStart(call);
	// Live work has a reserved Send stroke before the dispatch event
	// supplies the cable leg. The carriage can descend during that stroke.
	const preparingSend = !send && !next && !trace.stop && kind === 'read';
	// Extra rows share the first request's outbound timings. Each starts
	// below the return table and can wait there for the preceding row.
	if (step.returnOnly && !returning) return;
	const pallet: GridMotion = { index, x: 0, y: 0, lift: 0, value, receipt, stamp: trace.stamp };
	const incoming = previous ? halfTrip(previous, step, grid) : 0;
	const outgoing = out === undefined ? 0 : halfTrip(step, next, grid);
	const merge = incomingMerge(trace, step, next, grid, width);
	if (merge && out !== undefined) {
		const travel = halfTrip(step, undefined, grid);
		if (travel > 0 && now >= end - travel) {
			const progress = motionProgress(now, end - travel, end);
			const load = seatMerge(laneLoad(trace, merge.index), grid?.[merge.index]?.direction ?? 0, merge.lane, stride, progress);
			const [dx, dy] = axes[out];
			load.x -= dx * stride.x * (1 - progress);
			load.y -= dy * stride.y * (1 - progress);
			return { ...load, from: index, to: merge.index, progress };
		}
	}
	if (lead && i === 1 && previous.merge && previous.out !== undefined) {
		const progress = mergeRelease(previous, step, now, grid);
		if (progress < 1) return leaveMerge(lead, previous, step, progress, stride, false);
	}
	const inlet = previous?.out ?? (block?.kind === 'in' ? intakeInlet(index, block.direction, width, grid?.length ?? 0) : undefined);
	if (previous?.out !== undefined && now < step.start + incoming &&
		(fork !== undefined || (joined && i === 1) || (previous.packed !== undefined && previousBlock?.kind === 'pack')))
		return committedApproach(pallet, previous, step, previous.out, now, incoming, stride, trace.id);
	const queued = inlet !== undefined && step.arrive < step.start && !previous?.merge;
	if (queued) {
		// A busy carriage or press already owns the center. Wait where
		// the incoming belt arrives and move only on the booked approach.
		const approach = previous ? incoming : ((step.blockedAt ?? step.end) - step.start) / 3;
		if (now < step.start + approach) {
			const elapsed = motionProgress(now, step.start, step.start + approach);
			position(pallet, inlet, stride, -beltPitch * (1 - elapsed));
			if (previous) {
				pallet.from = previous.index;
				pallet.to = index;
				pallet.progress = beltPitch * (1 + elapsed);
				pallet.stream = previous.belt ? previous.call : undefined;
			} else {
				// The outside tray reveals through the lip during its actual
				// wait or approach. It does not drive the occupied center lift.
				const surfaced = Math.min(step.arrive + approach, step.start + approach / 2);
				pallet.lift = liftDepth * (motionProgress(now, step.arrive, surfaced) - 1);
			}
			return stage(pallet, step, inlet, trace.id, previous);
		}
	}
	if (previous?.belt && previous.out !== undefined &&
		now < (send || preparingSend || filing || step.packed !== undefined || kind === 'reply' ? step.arrive + incoming : end - outgoing)) {
		// The other half enters at the actual admission time.
		const at = previous.belt.length * beltPitch;
		const progress = at + (1 - at) * Math.min(1, (now - step.arrive) / incoming);
		position(pallet, previous.out, stride, progress - 1);
		pallet.from = previous.index;
		pallet.to = index;
		pallet.progress = progress;
		pallet.stream = previous.call;
		return progress < 1 ? stage(pallet, step, previous.out, trace.id, previous) : pallet;
	}
	if (previous?.out !== undefined && now < step.arrive + incoming) {
		return stage(belt(pallet, previous, step, previous.out, 1 - (now - step.arrive) / incoming, stride), step, previous.out, trace.id, previous);
	}
	if (filing && now >= onDie(step, incoming)) {
		pallet.filing = motionProgress(now, onDie(step, incoming), end);
		pallet.lift -= liftDepth * pallet.filing;
		return pallet;
	}
	if (send && now >= send.depart && !returning) return;
	if (returning) {
		pallet.index = step.port ?? index;
		pallet.value = call.cargo ?? call.value;
		pallet.receipt = isReceipt(trace, call);
		if (step.belt) return rowMotion(pallet, step, now, stride);
	}
	if (step.pack?.strokes) {
		const done = Math.min(step.pack.strokes, Math.floor(pressPhase(step, incoming, outgoing, now) + 0.5));
		if (done > 0) {
			pallet.value = step.pack.products[done - 1];
			pallet.receipt = false;
		}
	}
	// Pack can only release the finished carrier when the press commits.
	// A recorded outgoing socket must not move the carrier before that event.
	if (out !== undefined && kind !== 'pack' && outgoing > 0 && now >= end - outgoing) {
		return belt(pallet, step, next, out, Math.min(1, 1 - (end - now) / outgoing), stride);
	}

	if (returning || (!previous && !queued)) {
		const start = returning ? returnLiftStart(call) : step.arrive;
		const raised = returning ? returnRaised(step, outgoing) : start + ((step.blockedAt ?? end) - outgoing - step.start);
		if (now < raised) {
			pallet.well = returning ? 'return' : 'in';
			pallet.lift = -liftDepth * (1 - motionProgress(now, start, raised));
		}
	} else if (send || preparingSend) {
		// Hold at the inlet through any CPU wait, then lower the pallet here.
		const sink = step.start + incoming;
		if (now >= sink) {
			pallet.well = 'send';
			pallet.lift = -liftDepth * motionProgress(now, sink, send ? sendBelow(sink, send) : end);
		}
	} else if (!next && kind === 'reply' && (!trace.stop || trace.end > end)) {
		// The load must clear the well at the measured wire departure,
		// even when a completed recording already knows the delivery time.
		if (now >= end) return;
		const lower = Math.max(onDie(step, incoming), end - (end - step.start) * .45);
		if (now >= lower) {
			pallet.well = 'out';
			pallet.lift = -liftDepth * motionProgress(now, lower, end);
		}
	} else if (!next && !trace.stop && now >= end) {
		pallet.well = 'out';
		pallet.lift = -liftDepth * ease(Math.min(1, (now - end) / (replyBelow(end, trace.end) - end)));
	}
	return pallet;
}

export function refusedPackMotion(trace: ProgramTrace, now: number, stride: Point, grid: Grid, width: number) {
	const committed = trace.steps.at(-1);
	const window = trace.packRefusal;
	if (trace.stop !== 'schema' || !window || !committed || grid[committed.index]?.kind !== 'pack' ||
		now < trace.end || now >= window.until) return;
	const down = motionProgress(now, trace.end, window.clearAt);
	const opening = now < window.clearAt ? Math.min(1, 4 * down) : 1 - motionProgress(now, window.clearAt, window.until);
	const pallet = down < 1 ? gridMotion(trace, trace.end, stride, grid, width) : undefined;
	if (pallet && pallet.index === committed.index && pallet.x === 0 && pallet.y === 0 && pallet.lift === 0) {
		pallet.filing = down;
		pallet.lift -= liftDepth * down;
		return { index: committed.index, opening, pallet };
	}
	return { index: committed.index, opening };
}

/** One extension and recovery. A resting actuator needs no overlay. */
function stroke(drives: Drive[], index: number, part: string, now: number,
	start: number, raised: number, release: number, end: number) {
	if (now < start || now >= end) return;
	const level = now < raised ? ease((now - start) / (raised - start))
		: now < release ? 1 : ease((end - now) / (end - release));
	const pose = Math.round(4 * level) - 1;
	if (pose >= 0) drives.push({ index, part, pose });
}

export function outBelt(block: Block, side: Direction) {
	return block.kind === 'filter' || block.kind === 'splitter' ? 'out' + ((side + 4 - block.direction) % 4) : 'belt' + side;
}

export function inBelt(block: Block, side: Direction) {
	return isRouter(block) ? 'inlet' : 'belt' + opposite[side];
}

/** Append only the parts moved by this request. A second request can operate
 * the other lift on the same call while the first is waiting for the CPU. */
export function gridDrives(trace: ProgramTrace, now: number, stride: Point, grid: Grid, drives: Drive[] = [], width?: number) {
	const pallet = gridMotion(trace, now, stride, grid, width);
	const steps = trace.steps;
	const parked = trace.parkedAtMerge && steps.at(-1)?.merge;
	if (parked && parked.lane !== undefined) drives.push({ index: steps.at(-1)!.index, part: 'tool', pose: 1 << parked.lane });
	const [merge, receiver] = steps;
	if (trace.mergeInputs && merge?.merge && receiver && mergeRelease(merge, receiver, now, grid) < 0.5)
		drives.push({ index: merge.index, part: 'tool', pose: 3 });
	for (let i = 0; i < steps.length; i++) {
		const step = steps[i];
		if (now < step.arrive) break;
		const { index, start, end, out, call } = step;
		if (now >= end && (!step.unanswered || now >= step.unanswered.arrive)) {
			if (i === steps.length - 1 && grid[index]?.kind === 'reply' && !trace.replyTrain && trace.end > end)
				stroke(drives, index, 'tool', now, end, end, replyBelow(end, trace.end), trace.end);
			continue;
		}
		const block = grid[index];
		if (!block) break;
		const previous = steps[i - 1];
		const incoming = previous ? halfTrip(previous, step, grid) : 0;
		const outgoing = out === undefined ? 0 : halfTrip(step, steps[i + 1], grid);
		const lane = out === undefined || out === opposite[block.direction] ? undefined : (out + 4 - block.direction) % 4;
		if (pallet?.progress !== undefined && (!pallet.staging || pallet.progress < beltPitch || now >= pallet.staging.start)) {
			// Both halves use distance from the same departure point. Keep
			// driving the exposed tail after the parcel crosses the seam.
			const leaving = pallet.from === index;
			const source = leaving ? step : previous;
			const target = leaving ? steps[i + 1] : step;
			const side = source?.out;
			const origin = source && grid[source.index];
			const pose = Math.round(pallet.progress * 8) % 4;
			if (side !== undefined && origin && (!source.belt || pallet.progress < 0.5))
				drives.push({ index: source.port ?? source.index, part: outBelt(origin, side), pose });
			const receiver = target && grid[target.index];
			if (side !== undefined && target && receiver && (!source.belt || pallet.progress >= 0.5))
				drives.push({ index: target.index, part: inBelt(receiver, side), pose });
		}

		// The pallet clears the center plate a quarter stride before the
		// seam. Recover underneath the departing load by the handoff.
		const release = end - outgoing / 2;
		const send = call ?? step.unanswered;
		if (pallet?.well === 'send' && pallet.index === index) {
			const pose = liftPose(pallet.lift);
			if (pose >= 0) drives.push({ index, part: 'send', pose });
		} else if (send && !step.returnOnly) {
			const below = sendBelow(start + incoming, send);
			stroke(drives, index, 'send', now, start + incoming, below, below, send.arrive);
		}
		if (call) {
			const liftAt = returnLiftStart(call);
			const raised = returnRaised(step, outgoing);
			if (step.belt && call.cleared !== undefined) {
				const launch = step.belt[0].start;
				stroke(drives, step.port ?? index, 'return', now, liftAt, raised, (launch + call.cleared) / 2, call.cleared);
			} else if (!call.train) {
				stroke(drives, step.port ?? index, 'return', now, liftAt, raised, release, end);
			}
		} else if (step.matched !== undefined && lane !== undefined) {
			stroke(drives, index, 'sort' + lane, now, start + incoming, (step.blockedAt ?? end) - outgoing, release, end);
		} else if (trace.packInputs && i === 0) {
			const seated = dieSeated(step), span = end - seated;
			stroke(drives, index, 'tool', now, seated, seated + span * .4, seated + span * .6, end);
		} else if (step.pack?.strokes || block.kind === 'query' || (block.kind === 'pack' && !step.pack)) {
			const phase = pressPhase(step, incoming, outgoing, now);
			if (phase >= 0 && phase < (step.pack?.strokes ?? 1))
				stroke(drives, index, 'tool', phase % 1, 0, 0.42, 0.58, 1);
		} else if ((block.kind === 'in' && pallet?.well === 'in') || (block.kind === 'reply' && pallet?.well === 'out')) {
			const pose = liftPose(pallet?.lift ?? 0);
			if (pose >= 0) drives.push({ index, part: 'tool', pose });
		} else if (block.kind === 'turn' || block.kind === 'empty') {
			const rest = block.kind === 'turn' ? start : start + incoming;
			const press = (rest + end) / 2;
			stroke(drives, index, 'tool', now, rest, press, press, end);
		}
		break;
	}
	return { pallet, drives };
}
