import { designFor, lease, type CaseBrief, type Design } from './catalog';
import { ScenarioCircuit, type Frame } from './recipe';
import { advanceSeconds } from '../clock';
export class IncidentTrial {
	readonly duration: number;
	time = 0;
	readonly frames: Frame[] = [];
	readonly start: number;
	readonly cost: number;
	readonly design: Design;
	readonly circuit: ScenarioCircuit;
	readonly channels: {
		id: string;
		label: string;
		percent: boolean;
		read: (frame: Frame) => number;
	}[];
	private achieved: number[];
	private offered: number[];
	constructor(
		readonly brief: CaseBrief,
		design: Design,
		readonly seed: number,
	) {
		this.design = designFor(brief, design);
		this.circuit = new ScenarioCircuit(brief.recipe, this.design, seed);
		this.achieved = brief.recipe.promises.map(() => 0);
		this.offered = brief.recipe.promises.map(() => 0);
		const { duration, onset } = brief.recipe.forecast ?? { duration: 60, onset: [16, 24] };
		if (
			!Number.isSafeInteger(duration) ||
			duration < 1 ||
			!onset.every(Number.isSafeInteger) ||
			onset[1] < onset[0]
		)
			throw Error('Invalid forecast duration or onset range');
		this.channels = brief.recipe.promises.map((meter, i) => ({
			id: 'promise-' + i,
			label: meter.counter ? meter.counter + ' / s' : meter.label + ' (%)',
			percent: !meter.counter,
			read: (frame: Frame) => {
				const m = frame.measures[i];
				return meter.counter ? m.achieved : m.offered ? (100 * m.achieved) / m.offered : 0;
			},
		}));
		for (const gauge of brief.recipe.gauges ?? [])
			this.channels.push({
				id: 'gauge-' + gauge.signal,
				label: gauge.label,
				percent: false,
				read: (f) => f.gauges[gauge.signal],
			});
		this.duration = duration;
		this.start = onset[0] + ((Math.imul(seed, 2654435761) >>> 0) % (onset[1] - onset[0] + 1));
		this.cost = lease(brief, this.design);
	}
	tick() {
		if (this.done) return;
		const second = this.time,
			traffic = this.brief.recipe.traffic;
		const peak = second >= traffic.surge[0] && second < traffic.surge[1];
		const jitter = (Math.imul(second + 1, 1103515245) ^ (this.seed * 31)) >>> 0;
		const demand = (peak ? traffic.peak : traffic.base) + (jitter % 3);
		const frame = this.circuit.step(second, second - this.start, demand);
		this.frames.push(frame);
		frame.measures.forEach((m, i) => {
			this.achieved[i] += m.achieved;
			this.offered[i] += m.offered;
		});
		this.time++;
	}
	get done() {
		return this.time === this.duration;
	}
	finish() {
		advanceSeconds(this, this.duration - this.time);
	}
	get result() {
		const scores = this.achieved.map((n, i) => (this.offered[i] ? (100 * n) / this.offered[i] : 0));
		return {
			scores,
			achieved: [...this.achieved],
			offered: [...this.offered],
			cost: this.cost,
			passed:
				this.done &&
				this.cost <= this.brief.budget &&
				scores.every((n, i) => n >= this.brief.recipe.promises[i].goal),
		};
	}
	get schedule() {
		return Object.entries(this.brief.recipe.events)
			.map(([name, offset]) => ({ name, second: this.start + offset }))
			.sort((a, b) => a.second - b.second);
	}
	series(id: string) {
		const channel = this.channels.find((c) => c.id === id);
		return channel ? this.frames.map(channel.read) : [];
	}
	get phases() {
		return this.frames.flatMap((f, i) =>
			!i || f.phase !== this.frames[i - 1].phase ? [{ second: i, label: f.phase }] : [],
		);
	}
}
