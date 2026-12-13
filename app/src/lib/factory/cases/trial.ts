import { CustomerMonitor } from '../monitor';
import { designFor, lease, type CaseBrief, type Design } from './catalog';
import { ScenarioCircuit, type Frame } from './recipe';

/**
 * One incident case and its customers. The circuit plays the case's requests on the engine's clock; this class
 * holds the promises made about them: what each has reached, the longest interruption and the alarms the
 * monitor raises. A second is judged once its last request has ended, which is when the next second closes.
 */
export class IncidentTrial {
	readonly circuit: ScenarioCircuit;
	readonly cost: number;
	readonly design: Design;
	readonly channels: {
		id: string;
		label: string;
		percent: boolean;
		read: (frame: Frame) => number;
	}[];
	private readonly monitor = new CustomerMonitor();
	/** How many seconds have been judged. */
	private judged = 0;
	private blackout: number[];
	private longestBlackout: number[];

	constructor(
		readonly brief: CaseBrief,
		design: Design,
		readonly seed: number,
	) {
		this.design = designFor(brief, design);
		this.circuit = new ScenarioCircuit(brief.recipe, this.design, seed);
		this.blackout = brief.recipe.promises.map(() => 0);
		this.longestBlackout = brief.recipe.promises.map(() => 0);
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
		this.cost = lease(brief, this.design);
	}
	get duration() { return this.circuit.duration; }
	/** The second the forecast's first event begins. */
	get start() { return this.circuit.start; }
	/** Whole seconds played. */
	get time() { return this.circuit.time; }
	/** The clock in simulated ms. */
	get now() { return this.circuit.now; }
	/** Every request of the run, for the floor to play back. */
	get traffic() { return this.circuit.traffic; }
	/** One frame for each second played. */
	get frames() { return this.circuit.frames; }
	/** What each part reports: of the second under way if there is one, otherwise of the last one played. */
	get stages() { return this.circuit.stages; }
	/** How many requests wait in a part now. */
	queued(part: string) { return this.circuit.queued(part); }
	get done() { return this.circuit.done; }
	get dashboard() {
		const { achieved, offered } = this.totals();
		const promises = this.brief.recipe.promises.map((promise, i) => ({
			id: 'promise-' + i, label: promise.label, value: achieved[i] + ' / ' + offered[i],
		}));
		const stages = this.stages;
		const services = this.circuit.monitors.map(({ id, monitor }) => ({
			id, label: monitor.name, value: stages?.[id]?.detail ?? monitor.idle,
		}));
		return this.monitor.snapshot([...promises, ...services], this.time);
	}
	get userType() {
		switch (this.brief.id) {
			case 'backbone': return 'Feed reader';
			case 'shards': return 'Ad visitor';
			case 'photo-wire': return 'Photographer';
			default: return 'File uploader';
		}
	}
	/** Sends `count` requests through a fresh copy of the design, before any fault, and reports what became of them. */
	testTraffic(count: 1 | 5) {
		const circuit = new ScenarioCircuit(this.brief.recipe, this.design, this.seed, second => second ? 0 : count);
		circuit.advanceTo(2000);
		return circuit.frames[0].measures.map((measure, i) => this.brief.recipe.promises[i].label + ' · ' + measure.achieved + '/' + measure.offered);
	}
	/** Plays one whole second. */
	tick() { this.advanceTo((this.time + 1) * 1000); }
	/** Plays up to `ms` of simulated time, in slices of any size. */
	advanceTo(ms: number) {
		this.circuit.advanceTo(ms);
		const settled = this.done ? this.time : this.time - 1;
		while (this.judged < settled) this.judge(this.judged++);
	}
	finish() {
		this.advanceTo(this.duration * 1000);
	}
	/** Second `second` is settled: its alarms are raised or cleared and its interruptions counted. */
	private judge(second: number) {
		const frame = this.frames[second];
		const impaired = this.circuit.monitors.find(part => frame.stages[part.id]?.up === false);
		const evidence = 'promise-0/' + second;
		if (impaired) this.monitor.observe(second + 1, { key: 'equipment', target: evidence,
			message: impaired.monitor.name + ' · ' + frame.stages[impaired.id].detail });
		else this.monitor.resolve(second + 1, 'equipment', 'The monitored equipment has recovered.', evidence);
		let totals: ReturnType<IncidentTrial['totals']> | undefined;
		frame.measures.forEach((m, i) => {
			const promise = this.brief.recipe.promises[i];
			if (promise.maxBlackoutSeconds !== undefined && second >= this.start) {
				this.blackout[i] = m.offered > 0 && m.achieved === 0 ? this.blackout[i] + 1 : 0;
				this.longestBlackout[i] = Math.max(this.longestBlackout[i], this.blackout[i]);
			}
			const key = 'promise-' + i;
			if (promise.settleByClose && second + 1 < this.duration) return;
			if (promise.settleByClose) totals ??= this.totals();
			const achieved = totals ? totals.achieved[i] : m.achieved;
			const offered = totals ? totals.offered[i] : m.offered;
			if (achieved < offered) this.monitor.observe(second + 1, { key, target: key + '/' + second,
				message: promise.label + ' · ' + achieved + ' of ' + offered + (promise.settleByClose ? ' by close.' : ' this second.'),
				detail: frame.phase });
			else if (m.offered) this.monitor.resolve(second + 1, key, promise.label + ' reached its full demand this second.', key + '/' + second);
		});
	}
	/** What each promise has reached and been offered over the seconds played. */
	private totals() {
		const achieved = this.brief.recipe.promises.map(() => 0), offered = achieved.slice();
		for (const frame of this.frames) for (let i = 0; i < achieved.length; i++) {
			achieved[i] += frame.measures[i].achieved;
			offered[i] += frame.measures[i].offered;
		}
		return { achieved, offered };
	}
	get result() {
		const { achieved, offered } = this.totals();
		const scores = achieved.map((n, i) => (offered[i] ? (100 * n) / offered[i] : 0));
		const continuity = this.brief.recipe.promises.flatMap((promise, i) => promise.maxBlackoutSeconds === undefined ? [] : [{
			promise: i, longest: this.longestBlackout[i], allowed: promise.maxBlackoutSeconds,
		}]);
		return {
			scores,
			achieved,
			offered,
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
