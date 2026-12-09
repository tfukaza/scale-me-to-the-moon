import type { Board } from './topology';
export const newRequestLink = () => ({
	bandwidth: 512,
	buffer: 16,
	sent: 0,
	drops: 0,
	lastSent: 0,
	lastDrops: 0,
	peakQueue: 0,
});
export type RequestLink = ReturnType<typeof newRequestLink>;
/** Requests carry a one-second deadline. FIFO reservations give every accepted hop a finish time. */
export class RequestLinks {
	private wires = new Map<string, { state: RequestLink; departures: number[] }>();
	constructor(
		board: Board,
		memory: Record<string, RequestLink>,
		private deadline: number,
	) {
		const counter = board.nodes.find((n) => n.kind === 'counter');
		for (const [from, to, id] of board.links) {
			if (!id || from === counter?.id) continue;
			const state = (memory[id] ??= newRequestLink());
			state.lastSent = state.lastDrops = state.peakQueue = 0;
			this.wires.set(from + '>' + to, { state, departures: [] });
		}
	}
	send(from: string, to: string, arrival: number) {
		const wire = this.wires.get(from + '>' + to);
		if (!wire) return arrival;
		const { state, departures } = wire;
		while (departures.length && departures[0] <= arrival) departures.shift();
		const end = Math.max(arrival, departures.at(-1) ?? arrival) + 1000 / state.bandwidth;
		if ((departures.length && departures.length - 1 >= state.buffer) || end > this.deadline) {
			state.drops++;
			state.lastDrops++;
			return null;
		}
		departures.push(end);
		state.sent++;
		state.lastSent++;
		state.peakQueue = Math.max(state.peakQueue, departures.length - 1);
		return end;
	}
}
