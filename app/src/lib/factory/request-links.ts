import type { Board } from './topology';

interface Slot { ready: number; start: number; end: number }
interface Lane { slots: Slot[] }
const newLane = (): Lane => ({ slots: [] });
export const newRequestLink = () => ({ ...newLane(), bandwidth: 512, buffer: 16, replies: newLane() });
export type RequestLink = ReturnType<typeof newRequestLink>;

function pruneSlots(lane: Lane, now: number) {
	let expired = 0;
	while (expired < lane.slots.length && lane.slots[expired].end <= now) expired++;
	if (expired) lane.slots.splice(0, expired);
}

/** Each installed cable has independent full-duplex FIFO reservations under one request deadline. */
export class RequestLinks {
	private wires = new Map<string, { state: RequestLink; blocked: boolean }>();

	/** @param resume continue the second that ends at `deadline` instead of beginning it */
	constructor(board: Board, memory: Record<string, RequestLink>, deadline: number, resume = false) {
		const counter = board.nodes.find((n) => n.kind === 'counter');
		for (const [from, to, id, policy] of board.links) {
			if (from === counter?.id) continue;
			const key = from + '>' + to;
			const state = memory[id ?? key] ??= newRequestLink();
			if (!resume) {
				pruneSlots(state, deadline - 1000);
				pruneSlots(state.replies, deadline - 1000);
			}
			this.wires.set(key, { state, blocked: policy === 'block' });
		}
	}

	/** Sends one message. Returns when its last byte has crossed, or null when the cable refuses it. */
	send(from: string, to: string, arrival: number, deadline = arrival + 1000, reply = false) {
		return this.reserve(from, to, arrival, deadline, reply)?.end ?? null;
	}

	/**
	 * Reserves the cable for one message. The message waits in the sender's buffer from `ready` and is on the wire
	 * from `start` to `end`. Null when the buffer is full, replies are blocked or the message would miss `deadline`.
	 */
	reserve(from: string, to: string, arrival: number, deadline = arrival + 1000, reply = false) {
		const key = from + '>' + to;
		const wire = this.wires.get(key);
		if (!wire) return null;
		const { state } = wire;
		const lane = reply ? state.replies : state;
		const slots = lane.slots;
		const duration = 1000 / state.bandwidth;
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
		if ((reply && wire.blocked) || waiting > state.buffer || end > deadline) return null;
		const reservation = { ready: arrival, start, end };
		if (index === slots.length) slots.push(reservation);
		else slots.splice(index, 0, reservation);
		return reservation;
	}
}
