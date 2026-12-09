import { Connections } from './connections';
import { starter } from './topology';
import {
	ClickLedger,
	installReporting,
	reportingDestination,
	linkVisitor,
	advertiser,
} from './reporting';
import { planIncident, inWindow } from './incidents';

export interface Pipeline {
	mode: 'inline' | 'buffered';
	workers: number;
	buffer: number;
	mirror: boolean;
}
export const starterPipeline = (): Pipeline => ({
	mode: 'inline',
	workers: 2,
	buffer: 160,
	mirror: false,
});
export const lease = (p: Pipeline) =>
	8 + p.workers * 6 + (p.mode === 'buffered' ? 4 + p.buffer / 40 : 0) + (p.mirror ? 14 : 0);
export const clickBudget = 38;
export const clickReward = 480;

/** One-second accounting batches. Each accepted click receives one ID and is counted once. */
export class Clickstream extends ClickLedger {
	private board = starter();
	private graph: Connections;
	readonly incident;
	time = 0;
	history: { backlog: number; counted: number }[] = [];
	events: { time: number; message: string }[] = [];
	constructor(
		readonly config: Pipeline,
		seed: number,
	) {
		super();
		installReporting(this.board, config.mirror);
		this.graph = new Connections(this.board);
		this.incident = planIncident('sink-outage', seed, [{ id: 'sink', label: 'Reporting store' }]);
	}
	get offline() {
		return inWindow(this.incident, this.time * 1000);
	}
	get done() {
		return this.time >= 60;
	}
	tick() {
		if (this.done) return;
		const second = this.time;
		const volume = second >= 15 && second < 45 ? 14 : 4;
		const available = reportingDestination(
			this.board,
			this.graph,
			this.offline ? this.incident : null,
		);
		this.process(this.config, volume, this.config.workers, true, !!available, 1, this.offline);
		this.history.push({ backlog: this.queue.length, counted: this.lastCounted });
		this.time++;
		if (this.time === this.incident.start)
			this.events.unshift({ time: this.time, message: 'Primary reporting store disconnected.' });
		if (this.time === this.incident.end)
			this.events.unshift({ time: this.time, message: 'Store recovered. Writes resumed.' });
	}
	result() {
		const fast = this.arrived ? (100 * this.acknowledged) / this.arrived : 0;
		const report = this.arrived ? (100 * this.counted) / this.arrived : 0;
		const cost = lease(this.config);
		return {
			fast,
			report,
			cost,
			passed:
				this.done &&
				fast >= linkVisitor.minimumPercent &&
				report >= advertiser.minimumPercent &&
				cost <= clickBudget,
		};
	}
}
