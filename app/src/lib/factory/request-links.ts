import type { Packet, Traffic } from '../game/traffic';
import type { Board, Machine } from './topology';

interface Slot { ready: number; start: number; end: number }
interface Lane {
	slots: Slot[];
	departures?: number[];
	sent: number;
	drops: number;
	lastSent: number;
	lastDrops: number;
	peakQueue: number;
}
const newLane = (): Lane => ({ slots: [], sent: 0, drops: 0, lastSent: 0, lastDrops: 0, peakQueue: 0 });
export const newRequestLink = () => ({ ...newLane(), bandwidth: 512, buffer: 16, replies: newLane() });
export type RequestLink = ReturnType<typeof newRequestLink>;

function beginSecond(lane: Lane, now: number, bandwidth: number) {
	lane.lastSent = lane.lastDrops = lane.peakQueue = 0;
	if (!lane.slots) {
		lane.slots = (lane.departures ?? []).map(end => ({ ready: now, start: end - 1000 / bandwidth, end }));
		delete lane.departures;
	}
	pruneSlots(lane, now);
}
function pruneSlots(lane: Lane, now: number) {
	let expired = 0;
	while (expired < lane.slots.length && lane.slots[expired].end <= now) expired++;
	if (expired) lane.slots.splice(0, expired);
}

/** Each installed cable has independent full-duplex FIFO reservations under one request deadline. */
export class RequestLinks {
	readonly flow = new Map<string, number>();
	readonly replyFlow = new Map<string, number>();
	private wires = new Map<string, { state: RequestLink; blocked: boolean }>();

	/** @param resume continue the second that ends at `deadline` instead of beginning it, keeping its meters */
	constructor(board: Board, memory: Record<string, RequestLink>, deadline: number, resume = false) {
		const counter = board.nodes.find((n) => n.kind === 'counter');
		for (const [from, to, id, policy] of board.links) {
			if (from === counter?.id) continue;
			const key = from + '>' + to;
			const state = memory[id ?? key] ??= newRequestLink();
			state.replies ??= newLane();
			if (!resume) {
				beginSecond(state, deadline - 1000, state.bandwidth);
				beginSecond(state.replies, deadline - 1000, state.bandwidth);
			} else {
				// The second under way has already sent these.
				if (state.lastSent) this.flow.set(key, state.lastSent);
				if (state.replies.lastSent) this.replyFlow.set(key, state.replies.lastSent);
			}
			this.wires.set(key, { state, blocked: policy === 'block' });
		}
	}

	/** Sends one message. Returns when its last byte has crossed, or null when the cable refuses it. */
	send(from: string, to: string, arrival: number, deadline = arrival + 1000, reply = false) {
		return this.reserve(from, to, arrival, deadline, reply)?.end ?? null;
	}

	/**
	 * Reserves the cable for a message of `size`, in the units its bandwidth is given in per second. The message
	 * waits in the sender's buffer from `ready` and is on the wire from `start` to `end`. Null when the buffer is
	 * full, replies are blocked or the message would miss `deadline`.
	 */
	reserve(from: string, to: string, arrival: number, deadline = arrival + 1000, reply = false, size = 1) {
		const key = from + '>' + to;
		const wire = this.wires.get(key);
		if (!wire) return null;
		const { state } = wire;
		const lane = reply ? state.replies : state;
		const slots = lane.slots;
		const duration = size * 1000 / state.bandwidth;
		let lo = 0, hi = slots.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (slots[mid].end <= arrival) lo = mid + 1;
			else hi = mid;
		}
		// Web arrivals are chronological. Batched uploads and clicks may reserve an earlier
		// idle interval, but cannot displace a transmission or jump a waiting sender.
		let start = arrival, index = lo, busy = 0;
		while (index < slots.length) {
			const slot = slots[index];
			if (slot.ready > arrival && start + duration <= slot.start) break;
			if (slot.ready <= arrival) busy++;
			start = slot.end;
			index++;
		}
		const end = start + duration;
		const waiting = start > arrival ? Math.max(1, busy) : 0;
		if ((reply && wire.blocked) || waiting > state.buffer || end > deadline) {
			lane.drops++;
			lane.lastDrops++;
			return null;
		}
		const reservation = { ready: arrival, start, end };
		if (index === slots.length) slots.push(reservation);
		else slots.splice(index, 0, reservation);
		lane.sent++;
		lane.lastSent++;
		(reply ? this.replyFlow : this.flow).set(key, lane.lastSent);
		lane.peakQueue = Math.max(lane.peakQueue, waiting);
		return reservation;
	}

	/** Requests in the send buffer of the cable from `from` to `to` at `at`, including the one on the wire. */
	occupancy(from: string, to: string, at: number) {
		let held = 0;
		for (const slot of this.wires.get(from + '>' + to)?.state.slots ?? []) if (slot.ready <= at && slot.end > at) held++;
		return held;
	}

	finish(until: number) {
		for (const {state} of this.wires.values()) {
			pruneSlots(state, until);
			pruneSlots(state.replies, until);
		}
	}

	/** Sends along every cable of `path`; `record` names the packet each crossing is recorded for. */
	traverse(path: readonly Machine[], start: number, deadline: number, reply = false,
		record?: { traffic: Traffic; packet: Packet }) {
		let at = start;
		for (let step = 1; step < path.length; step++) {
			const i = reply ? path.length - step : step;
			const end = this.send(path[i - 1].id, path[i].id, at, deadline, reply);
			if (end === null) {
				record?.traffic.end(record.packet.id, at, true);
				return null;
			}
			record?.traffic.leg(record.packet, path[i - 1].id, path[i].id, at, end, reply);
			at = end;
		}
		return at;
	}

	/** Publishes a count measured outside the links, e.g. click batches a worker sends to its store. */
	report(from: string, to: string, sent: number) {
		this.flow.set(from + '>' + to, sent);
	}
}
