import { Engine } from '../../game/engine/engine';
import { messageHopMs, type Packet } from '../../game/traffic';
import { CustomerMonitor } from '../monitor';
import { designFor, lease, type CaseBrief, type Design } from './catalog';
import { ScenarioCircuit, type Frame } from './recipe';

/** How long a part takes over a request it deals with at once. */
const serveMs = 6;
/** Where a request is: on its way from `node` since `at`, or waiting in it. `path` is the way its reply goes back. */
interface Place {
	node: string;
	at: number;
	path: string[];
	waiting: boolean;
}
const packet = (id: number): Packet => ({ id, kind: 'read' });

/**
 * One incident case on the engine's clock. The case's parts are rules that decide a whole second at a time: each
 * second opens with the circuit's verdict on that second's requests, and every request is then written into the
 * traffic record by id, with its own times at each part it reached. The second closes on the promises.
 */
export class IncidentTrial {
	readonly duration: number;
	private readonly monitor = new CustomerMonitor();
	get dashboard() {
		const promises = this.brief.recipe.promises.map((promise, i) => ({
			id: 'promise-' + i, label: promise.label, value: this.achieved[i] + ' / ' + this.offered[i],
		}));
		const stages = this.stages;
		const services = this.circuit.monitors.map(({ id, monitor }) => ({
			id, label: monitor.name, value: stages?.[id]?.detail ?? monitor.idle,
		}));
		return this.monitor.snapshot([...promises, ...services], this.time);
	}
	private readonly engine: Engine<never, Frame>;
	/** Whole seconds played. */
	get time() { return this.engine.closed; }
	/** The clock in simulated ms. */
	get now() { return this.engine.now; }
	/** Every request of the run, for the floor to play back. */
	get traffic() { return this.engine.traffic; }
	/** One frame for each second played. */
	readonly frames: Frame[] = [];
	/** The second under way, between its opening and its close. */
	private opened?: Frame;
	/** What each part reports: of the second under way if there is one, otherwise of the last one played. */
	get stages() { return (this.opened ?? this.frames.at(-1))?.stages; }
	private readonly places = new Map<number, Place>();
	private readonly waiting = new Map<string, number>();
	/** How many requests wait in a part, as of the second that last opened. */
	queued(part: string) { return this.waiting.get(part) ?? 0; }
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
		this.engine = new Engine<never, Frame>({
			open: second => this.open(second),
			close: (second, frame) => this.close(second, frame),
			handle: () => {},
		}, seed, { durationMs: duration * 1000 });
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
	/** Plays one whole second. */
	tick() { this.advanceTo((this.time + 1) * 1000); }
	/** Plays up to `ms` of simulated time, in slices of any size. */
	advanceTo(ms: number) { this.engine.advanceTo(ms); }

	private open(second: number) {
		const traffic = this.brief.recipe.traffic;
		const peak = second >= traffic.surge[0] && second < traffic.surge[1];
		const jitter = (Math.imul(second + 1, 1103515245) ^ (this.seed * 31)) >>> 0;
		const demand = (peak ? traffic.peak : traffic.base) + (jitter % 3);
		const frame = this.opened = this.circuit.step(second, second - this.start, demand, () => this.engine.allocateId());
		this.record(second * 1000);
		return frame;
	}
	/** Writes each request of the second that opened at `base` into the traffic record, part by part. */
	private record(base: number) {
		const traffic = this.engine.traffic, places = this.places;
		for (const { part, from, terminal, given, handled } of this.circuit.handling) {
			const entered = handled.entered ?? given;
			// A request the floor has not seen sets out from where the part's requests come from, spread over the second.
			let fresh = 0, started = 0;
			for (const id of entered) if (!places.has(id)) fresh++;
			for (const id of entered) {
				let place = places.get(id);
				if (!place) places.set(id, place = { node: from, at: base + (started++ * 1000) / fresh, path: [], waiting: false });
				traffic.count(place.node + '>' + part);
				traffic.leg(packet(id), place.node, part, place.at, place.at + messageHopMs);
				place.path.push(place.node);
				place.node = part;
				place.at += messageHopMs;
				place.waiting = true;
			}
			for (let i = 0; i < handled.passed.length; i++) {
				const id = handled.passed[i], place = places.get(id);
				if (!place) continue;
				const known = handled.leftAt?.[i];
				this.leave(id, place, base, known === undefined ? 0 : base + known);
				place.waiting = false;
				if (terminal) this.answer(id, place);
			}
			for (const id of handled.failed) {
				const place = places.get(id);
				if (!place) continue;
				traffic.end(id, this.leave(id, place, base, 0), true);
				places.delete(id);
			}
			// What the part neither passed on nor refused waits in it, and shows on the floor as its queue.
			for (const id of entered) {
				const place = places.get(id);
				if (place?.waiting) traffic.enqueue(packet(id), part, place.at);
			}
		}
		// A request passed on with no part to take it has been answered. The rest wait where they are.
		this.waiting.clear();
		for (const [id, place] of places) {
			if (place.waiting) this.waiting.set(place.node, (this.waiting.get(place.node) ?? 0) + 1);
			else this.answer(id, place);
		}
	}
	/** The request leaves the part it is at: after its turn there, and within this second if it waited since an earlier one. */
	private leave(id: number, place: Place, base: number, known: number) {
		const traffic = this.engine.traffic, left = Math.max(place.at + serveMs, base, known);
		if (traffic.isQueued(id)) traffic.dequeue(id, left);
		else traffic.stay(packet(id), place.node, place.at, place.at, left);
		place.at = left;
		return left;
	}
	/** The reply goes back the way the request came. */
	private answer(id: number, place: Place) {
		const traffic = this.engine.traffic;
		let at = place.at, to = place.node;
		for (let i = place.path.length - 1; i >= 0; i--) {
			const from = place.path[i];
			traffic.countReply(from + '>' + to);
			traffic.leg(packet(id), from, to, at, at + messageHopMs, true);
			at += messageHopMs;
			to = from;
		}
		traffic.end(id, at, false);
		this.places.delete(id);
	}

	private close(second: number, frame: Frame) {
		this.opened = undefined;
		this.engine.traffic.roll();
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
		this.advanceTo(this.duration * 1000);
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
