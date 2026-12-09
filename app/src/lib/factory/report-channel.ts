export interface LinkStats {
	bandwidth: number;
	buffer: number;
	queue: number[];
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
	constructor(
		readonly state: LinkStats,
		readonly online: boolean,
		readonly label: string,
		readonly id: string,
	) {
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
