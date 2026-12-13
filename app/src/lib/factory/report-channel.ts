export interface LinkStats {
	bandwidth: number;
	buffer: number;
	queue: number[];
	/** What a kept channel has delivered in the second under way, so that second can be saved and resumed. */
	delivered?: number[];
	sent: number;
	drops: number;
	lastSent: number;
	lastDrops: number;
}
export const newChannel = (bandwidth = 64, buffer = 16): LinkStats => ({
	bandwidth,
	buffer,
	queue: [],
	sent: 0,
	drops: 0,
	lastSent: 0,
	lastDrops: 0,
});
/** A failed transmission consumes a worker attempt. A durable producer keeps its copy for retry. */
export class ReportChannel {
	delivered: number[] = [];
	/**
	 * @param second 'begin' keeps this second's deliveries in `state`, where a save finds them; 'resume' continues
	 * the second a kept channel began, without starting its meters again.
	 */
	constructor(
		readonly state: LinkStats,
		readonly online: boolean,
		readonly label: string,
		readonly id: string,
		second?: 'begin' | 'resume',
	) {
		if (second === 'resume' && state.delivered) {
			this.delivered = state.delivered;
			return;
		}
		if (second) state.delivered = this.delivered;
		state.lastSent = 0;
		state.lastDrops = 0;
		if (online) for (const id of state.queue.splice(0, state.bandwidth)) this.deliver(id);
	}
	private deliver(id: number) {
		this.delivered.push(id);
		this.state.lastSent++;
		this.state.sent++;
	}
	send(id: number, buffered: boolean) {
		if (!this.online) return 'offline';
		if (this.state.lastSent < this.state.bandwidth) {
			this.deliver(id);
			return 'delivered';
		}
		if (buffered && this.state.queue.length < this.state.buffer) {
			this.state.queue.push(id);
			return 'queued';
		}
		this.state.drops++;
		this.state.lastDrops++;
		return 'full';
	}
}
