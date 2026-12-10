import { library } from '../components';
import type { Step, Status, Monitor } from '../components/component';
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
}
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
	private parts: Installed[] = [];
	private last: Values = {};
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
		for (const part of executionOrder(recipe.parts)) {
			const def = library[part.kind];
			const args: [string, Read][] = Object.entries(part.inputs).map(([key, value]) => [
				key,
				bind(value),
			]);
			this.parts.push({ id: part.id, args, step: def.create(seed) });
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
	step(second: number, age: number, demand: number): Frame {
		const now: Values = { traffic: demand },
			stages: Record<string, Status> = {},
			phases: string[] = [];
		for (const [id, offset] of Object.entries(this.recipe.events))
			now['clock.' + id] = age - offset;
		for (const part of this.parts) {
			const input: Values = {};
			for (const [key, read] of part.args) input[key] = read(now, this.last);
			const sample = part.step(input, second);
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
