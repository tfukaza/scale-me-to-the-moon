import { library } from '../components';
import type { Handled, Step, Status, Monitor } from '../components/component';
import type { Design } from './catalog';
export type Signal = number | string | { previous: string };
export type Installation = {
	[K in keyof typeof library]: {
		kind: K;
		id: string;
		inputs: Record<(typeof library)[K]['inputs'][number], Signal>;
	};
}[keyof typeof library];
export interface PromiseMeter {
	label: string;
	goal: number;
	served: string;
	offered: string;
	counter?: string;
	settleByClose?: boolean;
	/** Longest permitted complete interruption after the first incident begins. */
	maxBlackoutSeconds?: number;
}
export interface Recipe {
	forecast?: { duration: number; onset: [number, number] };
	traffic: { base: number; peak: number; surge: [number, number] };
	/** Offsets from the seeded forecast onset, in simulated seconds. */
	events: Record<string, number>;
	parts: Installation[];
	promises: PromiseMeter[];
	gauges?: { label: string; signal: string }[];
}
export interface Frame {
	phase: string;
	stages: Record<string, Status>;
	measures: { achieved: number; offered: number }[];
	gauges: Record<string, number>;
}
type Values = Record<string, number>;
type Read = (now: Values, last: Values) => number;
interface Installed {
	id: string;
	args: [string, Read][];
	step: Step;
	/** Where the part's requests come from: the input that counts them, the place they leave, and whether they are that place's own passed requests. */
	stream?: { port: string; out: string; from: string; wired: boolean };
	/** No other part takes the requests this one passes: they are answered here. */
	terminal: boolean;
}
/** What one part did in the second just stepped with the requests that reached it from `from`. */
export interface PartHandling {
	part: string;
	from: string;
	terminal: boolean;
	given: readonly number[];
	handled: Handled;
}
const none: readonly number[] = [];
/** Sort once at installation. Delayed wires read the previous tick and do not constrain execution order. */
function executionOrder(parts: Installation[]) {
	const ordered: Installation[] = [],
		visiting = new Set<string>(),
		done = new Set<string>();
	const byId = new Map(parts.map((part) => [part.id, part]));
	function visit(part: Installation) {
		if (done.has(part.id)) return;
		if (visiting.has(part.id)) throw Error('Same-tick dependency cycle at ' + part.id);
		visiting.add(part.id);
		for (const value of Object.values(part.inputs)) {
			if (typeof value !== 'string') continue;
			const source = byId.get(value.split('.')[0]);
			if (source) visit(source);
		}
		visiting.delete(part.id);
		done.add(part.id);
		ordered.push(part);
	}
	parts.forEach(visit);
	return ordered;
}

export class ScenarioCircuit {
	readonly monitors: { id: string; monitor: Monitor }[] = [];
	/** Each request of the second just stepped, part by part in the order the parts ran. */
	readonly handling: PartHandling[] = [];
	private parts: Installed[] = [];
	private last: Values = {};
	private readonly passed = new Map<string, readonly number[]>();
	private readonly taken = new Set<string>();
	private issued = 0;
	constructor(
		private recipe: Recipe,
		design: Design,
		seed: number,
	) {
		const available = new Set([
			'traffic',
			...Object.keys(recipe.events).map((id) => 'clock.' + id),
		]);
		const outputs = new Set<string>();
		const ids = new Set<string>(['clock', 'traffic']);
		for (const part of recipe.parts) {
			if (!part.id || part.id.includes('.') || part.id.startsWith('$') || ids.has(part.id))
				throw Error('Invalid or duplicate installation: ' + part.id);
			ids.add(part.id);
			for (const port of library[part.kind].outputs) outputs.add(part.id + '.' + port);
		}
		function bind(signal: Signal): Read {
			if (typeof signal === 'number') {
				if (!Number.isFinite(signal)) throw Error('Invalid numeric input: ' + signal);
				return () => signal;
			}
			if (typeof signal === 'object') {
				if (!outputs.has(signal.previous))
					throw Error('Unknown previous-tick output: ' + signal.previous);
				return (_, last) => last[signal.previous] ?? 0;
			}
			if (signal.startsWith('$')) {
				const key = signal.slice(1);
				if (!Object.prototype.hasOwnProperty.call(design, key))
					throw Error('Unknown design control: ' + signal);
				const fixed = design[key];
				return () => fixed;
			}
			if (!available.has(signal)) throw Error('Unknown wire: ' + signal);
			return (now) => now[signal];
		}
		const kinds = new Map(recipe.parts.map(part => [part.id, part.kind]));
		/** The part and port a stream input is wired to, when that port carries the requests the part passed on. */
		const source = (part: Installation) => {
			const def = library[part.kind];
			if (!def.stream) return undefined;
			const signal = (part.inputs as Record<string, Signal>)[def.stream[0]];
			const wire = typeof signal === 'string' && !signal.startsWith('$') ? signal.split('.') : ['traffic'];
			const kind = kinds.get(wire[0]);
			return { port: def.stream[0], out: def.stream[1], from: kind ? wire[0] : 'traffic',
				wired: !!kind && library[kind].stream?.[1] === wire[1] };
		};
		const feeds = new Set(recipe.parts.flatMap(part => {
			const stream = source(part);
			return stream?.wired ? [stream.from] : [];
		}));
		for (const part of executionOrder(recipe.parts)) {
			const def = library[part.kind];
			const args: [string, Read][] = Object.entries(part.inputs).map(([key, value]) => [
				key,
				bind(value),
			]);
			this.parts.push({ id: part.id, args, step: def.create(seed), stream: source(part), terminal: !feeds.has(part.id) });
			for (const [key, monitor] of Object.entries(def.monitors))
				this.monitors.push({ id: part.id + '.' + key, monitor });
			for (const port of def.outputs) available.add(part.id + '.' + port);
		}
		for (const ref of [
			...recipe.promises.flatMap((m) => [m.offered, m.served]),
			...(recipe.gauges ?? []).map((g) => g.signal),
		])
			if (!available.has(ref)) throw Error('Unknown measurement: ' + ref);
	}
	/**
	 * One second of the circuit. Each part that requests pass through is handed them by id: the ones the part
	 * before it passed on, or as many new ones as its input counts. `spawn` names a new request.
	 */
	step(second: number, age: number, demand: number, spawn = () => ++this.issued): Frame {
		const now: Values = { traffic: demand },
			stages: Record<string, Status> = {},
			phases: string[] = [];
		for (const [id, offset] of Object.entries(this.recipe.events))
			now['clock.' + id] = age - offset;
		this.handling.length = 0;
		this.passed.clear();
		this.taken.clear();
		for (const part of this.parts) {
			const input: Values = {};
			for (const [key, read] of part.args) input[key] = read(now, this.last);
			let ids = none;
			const stream = part.stream;
			if (stream) {
				// One part goes on with the requests another passed. A second part wired to the same output gets its own.
				const upstream = stream.wired && !this.taken.has(stream.from) ? this.passed.get(stream.from) : undefined;
				if (upstream) this.taken.add(stream.from);
				ids = upstream ?? Array.from({ length: Math.max(0, Math.floor(input[stream.port])) }, spawn);
			}
			const sample = part.step(input, second, { ids, spawn });
			if (stream && sample.handled) {
				if (sample.handled.passed.length !== (sample.ports as Values)[stream.out])
					throw Error('Requests passed by ' + part.id + ' do not match its count');
				this.passed.set(part.id, sample.handled.passed);
				this.handling.push({ part: part.id, from: stream.from, terminal: part.terminal, given: ids, handled: sample.handled });
			}
			for (const [key, n] of Object.entries(sample.ports)) {
				if (!Number.isFinite(n)) throw Error('Invalid output at ' + part.id + '.' + key);
				now[part.id + '.' + key] = n;
			}
			for (const [key, s] of Object.entries(sample.status ?? {})) stages[part.id + '.' + key] = s;
			if (sample.phase) phases.push(sample.phase);
		}
		this.last = now;
		return {
			phase: phases.join(' · ') || 'Normal traffic',
			stages,
			measures: this.recipe.promises.map((m) => ({
				achieved: now[m.served],
				offered: now[m.offered],
			})),
			gauges: Object.fromEntries((this.recipe.gauges ?? []).map((g) => [g.signal, now[g.signal]])),
		};
	}
}
