import { IntervalSystems } from '../../game/runtime';
import { CustomerMonitor } from '../monitor';
import { designFor, lease, type CaseBrief, type Design } from './catalog';
import { ScenarioCircuit, type Frame } from './recipe';
import { advanceSeconds } from '../clock';
export class IncidentTrial {
	readonly duration: number;
	private readonly monitor = new CustomerMonitor();
	get dashboard() {
		const promises = this.brief.recipe.promises.map((promise, i) => ({
			id: 'promise-' + i, label: promise.label, value: this.achieved[i] + ' / ' + this.offered[i],
		}));
		const stages = this.frames.at(-1)?.stages;
		const services = this.circuit.monitors.map(({ id, monitor }) => ({
			id, label: monitor.name, value: stages?.[id]?.detail ?? monitor.idle,
		}));
		return this.monitor.snapshot([...promises, ...services], this.time);
	}
	private readonly clock = new IntervalSystems(1000);
	get time() { return this.clock.time; }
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
	private blackout: number[];
	private longestBlackout: number[];
	constructor(
		readonly brief: CaseBrief,
		design: Design,
		readonly seed: number,
	) {
		this.clock.install(second => this.processDemand(second));
		this.design = designFor(brief, design);
		this.circuit = new ScenarioCircuit(brief.recipe, this.design, seed);
		this.achieved = brief.recipe.promises.map(() => 0);
		this.offered = brief.recipe.promises.map(() => 0);
		this.blackout = brief.recipe.promises.map(() => 0);
		this.longestBlackout = brief.recipe.promises.map(() => 0);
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
	get userType() {
		switch (this.brief.id) {
			case 'backbone': return 'Feed reader';
			case 'shards': return 'Ad visitor';
			case 'photo-wire': return 'Photographer';
			default: return 'File uploader';
		}
	}
	testTraffic(count: 1 | 5) {
		const circuit = new ScenarioCircuit(this.brief.recipe, this.design, this.seed);
		const frame = circuit.step(0, -this.start, count);
		return frame.measures.map((measure,i) => this.brief.recipe.promises[i].label + ' · ' + measure.achieved + '/' + measure.offered);
	}
	tick() { if (!this.done) this.clock.advance(1); }

	private processDemand(second: number) {
		const traffic = this.brief.recipe.traffic;
		const peak = second >= traffic.surge[0] && second < traffic.surge[1];
		const jitter = (Math.imul(second + 1, 1103515245) ^ (this.seed * 31)) >>> 0;
		const demand = (peak ? traffic.peak : traffic.base) + (jitter % 3);
		const frame = this.circuit.step(second, second - this.start, demand);
		this.frames.push(frame);
		const impaired = this.circuit.monitors.find(part => frame.stages[part.id]?.up === false);
		const evidence = 'promise-0/' + second;
		if (impaired) this.monitor.observe(second + 1, { key: 'equipment', target: evidence,
			message: impaired.monitor.name + ' · ' + frame.stages[impaired.id].detail });
		else this.monitor.resolve(second + 1, 'equipment', 'The monitored equipment has recovered.', evidence);
		frame.measures.forEach((m, i) => {
			this.achieved[i] += m.achieved;
			this.offered[i] += m.offered;
			const promise = this.brief.recipe.promises[i];
			if (promise.maxBlackoutSeconds !== undefined && second >= this.start) {
				this.blackout[i] = m.offered > 0 && m.achieved === 0 ? this.blackout[i] + 1 : 0;
				this.longestBlackout[i] = Math.max(this.longestBlackout[i], this.blackout[i]);
			}
			const key = 'promise-' + i;
			if (promise.settleByClose && second + 1 < this.duration) return;
			const achieved = promise.settleByClose ? this.achieved[i] : m.achieved;
			const offered = promise.settleByClose ? this.offered[i] : m.offered;
			if (achieved < offered) this.monitor.observe(second + 1, { key, target: key + '/' + second,
				message: promise.label + ' · ' + achieved + ' of ' + offered + (promise.settleByClose ? ' by close.' : ' this second.'),
				detail: frame.phase });
			else if (m.offered) this.monitor.resolve(second + 1, key, promise.label + ' reached its full demand this second.', key + '/' + second);
		});
	}
	get done() {
		return this.time === this.duration;
	}
	finish() {
		advanceSeconds(this, this.duration - this.time);
	}
	get result() {
		const scores = this.achieved.map((n, i) => (this.offered[i] ? (100 * n) / this.offered[i] : 0));
		const continuity = this.brief.recipe.promises.flatMap((promise, i) => promise.maxBlackoutSeconds === undefined ? [] : [{
			promise: i, longest: this.longestBlackout[i], allowed: promise.maxBlackoutSeconds,
		}]);
		return {
			scores,
			achieved: [...this.achieved],
			offered: [...this.offered],
			cost: this.cost,
			continuity,
			passed:
				this.done &&
				this.cost <= this.brief.budget &&
				scores.every((n, i) => n >= this.brief.recipe.promises[i].goal) &&
				continuity.every(({ longest, allowed }) => longest <= allowed),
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
