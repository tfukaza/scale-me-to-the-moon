import { Engine } from '../../game/engine/engine';
import { messageHopMs, type Packet } from '../../game/traffic';
import { library } from '../components';
import type { Monitor, PartBehaviour, PartHost, Status, Work, WorkSource } from '../components/component';
import type { Design } from './catalog';

/**
 * What an input is wired to: a fixed number, a design control (`$key`), the age of an event in seconds
 * (`clock.event`), the public requests (`traffic`), another part's output (`part.port`) or, on an input that
 * takes held work, the part that holds it (`part`).
 */
export type Signal = number | string;
export type Installation = {
	[K in keyof typeof library]: {
		kind: K;
		id: string;
		/** What the floor calls the part's machine when no monitor of the part names it. */
		label?: string;
		inputs: Record<(typeof library)[K]['inputs'][number], Signal>;
	};
}[keyof typeof library];
export interface PromiseMeter {
	label: string;
	goal: number;
	served: string;
	offered: string;
	counter?: string;
	/**
	 * The promise is kept by the end of the run: each second counts what was served in it. Without this, the
	 * promise is kept on arrival: each second counts the requests that set out in it and were served.
	 */
	settleByClose?: boolean;
	/** Longest permitted complete interruption after the first incident begins. */
	maxBlackoutSeconds?: number;
}
export interface Recipe {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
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

type Event =
	| { readonly kind: 'offer' }
	| { readonly kind: 'arrive' | 'leave' | 'done'; readonly part: number; readonly id: number }
	| { readonly kind: 'lost'; readonly part: number; readonly id: number; readonly refused: boolean }
	| { readonly kind: 'wire-loss'; readonly id: number }
	| { readonly kind: 'wake'; readonly part: number; readonly token: number };
const offer: Event = { kind: 'offer' };

/** Where a request is and since when, the second it set out in and the way its reply goes back. */
interface Place {
	node: string;
	at: number;
	born: number;
	path: string[];
}
/** Where a stream of requests goes: the first taker goes on with each request, the others get one of their own. */
interface Outlet {
	readonly takers: Installed[];
	/** Parts that watch the requests pass. */
	readonly taps: Installed[];
}
interface Installed extends Outlet {
	readonly id: string;
	readonly index: number;
	readonly behaviour: PartBehaviour<string, string>;
	/** The output that counts the requests the part passes on, as `part.port`. */
	readonly out?: string;
	/** The parts that take the work this one holds, in the order the recipe lists them. */
	readonly crew: Installed[];
	/** Requests start at this part: it sends its own and takes none. */
	readonly starts: boolean;
}
const packet = (id: number): Packet => ({ id, kind: 'read' });
/**
 * How long the floor plays on after the forecast's last second, with nobody sending: long enough for every
 * request already on it to be answered or to fail.
 */
const settlingMs = 1000;
const isPart = (kind: string): kind is keyof typeof library => Object.hasOwn(library, kind);

/** Sorts the parts so each comes after the parts it reads, takes requests from or takes work from. */
function executionOrder(parts: Installation[]) {
	const ordered: Installation[] = [],
		visiting = new Set<string>(),
		done = new Set<string>();
	const byId = new Map(parts.map((part) => [part.id, part]));
	function visit(part: Installation) {
		if (done.has(part.id)) return;
		if (visiting.has(part.id)) throw Error('Dependency cycle at ' + part.id);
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

/**
 * The installed parts of one case, on the engine's clock. Every request is an event: it sets out from the
 * public at its own moment, reaches each part after crossing the cable to it, and the part decides what becomes
 * of it then. Parts are wired by the recipe, which is pure data. Each second closes on a frame of what the parts
 * counted in it.
 */
export class ScenarioCircuit {
	/** The recipe's monitors, in the order it lists their parts. */
	readonly monitors: { id: string; monitor: Monitor }[] = [];
	/**
	 * One frame for each second played. A promise kept on arrival goes on counting in the frame of the second
	 * its requests set out in until the last of them has ended, which is within the second that follows.
	 */
	readonly frames: Frame[] = [];
	/** How many seconds the forecast lasts. */
	readonly duration: number;
	/** The second the forecast's events are counted from. */
	readonly start: number;
	private readonly engine: Engine<Event>;
	/** In the order they run: each after the parts it depends on. */
	private readonly parts: Installed[] = [];
	private readonly listed: Installed[] = [];
	private readonly byId = new Map<string, Installed>();
	private readonly entry: Outlet = { takers: [], taps: [] };
	private readonly places = new Map<number, Place>();
	/** What each output and the public traffic counted in the second under way. */
	private readonly counts = new Map<string, number>();
	/** The measures of each second, which become its frame's. */
	private readonly tallies: Frame['measures'][] = [];
	/** The promises kept on arrival that count each output. */
	private readonly watch = new Map<string, { promise: number; field: 'achieved' | 'offered' }[]>();
	private readonly owners = new Map<WorkSource, Installed>();
	private live?: { at: number; stages: Record<string, Status> };
	/** How many requests waited in each part when the forecast closed. */
	private readonly left = new Map<string, number>();
	private readonly lostWork = new Set<number>();

	constructor(
		private readonly recipe: Recipe,
		design: Design,
		private readonly seed: number,
		/** Requests a second, in place of the recipe's traffic. */
		private readonly demandOf?: (second: number) => number,
	) {
		const { duration, onset } = recipe.forecast ?? { duration: 60, onset: [16, 24] };
		if (!Number.isSafeInteger(duration) || duration < 1 || !onset.every(Number.isSafeInteger) || onset[1] < onset[0])
			throw Error('Invalid forecast duration or onset range');
		this.duration = duration;
		this.start = onset[0] + ((Math.imul(seed, 2654435761) >>> 0) % (onset[1] - onset[0] + 1));
		this.engine = new Engine<Event>({
			open: second => this.open(second),
			close: second => this.close(second),
			handle: (at, event) => this.handle(at, event),
		}, seed, { durationMs: duration * 1000 + settlingMs, linkLoss: recipe.linkLoss });
		this.install(design);
	}

	private install(design: Design) {
		const recipe = this.recipe;
		const outputs = new Set<string>(), kinds = new Map<string, keyof typeof library>();
		for (const part of recipe.parts) {
			if (!part.id || part.id.includes('.') || part.id.startsWith('$') || part.id === 'clock' || part.id === 'traffic' || kinds.has(part.id))
				throw Error('Invalid or duplicate installation: ' + part.id);
			if (!isPart(part.kind)) throw Error('Unknown kind of part: ' + part.kind);
			kinds.set(part.id, part.kind);
			for (const port of library[part.kind].outputs) outputs.add(part.id + '.' + port);
		}
		/** The output of `kind` that counts the requests it passes on. */
		const outOf = (kind: keyof typeof library) => (library[kind].stream ?? library[kind].tap)?.[1];
		const available = new Set(['traffic', ...Object.keys(recipe.events).map(id => 'clock.' + id)]);
		const bind = (signal: Signal): (() => number) => {
			if (typeof signal === 'number') {
				if (!Number.isFinite(signal)) throw Error('Invalid numeric input: ' + signal);
				return () => signal;
			}
			if (signal.startsWith('$')) {
				const key = signal.slice(1);
				if (!Object.hasOwn(design, key)) throw Error('Unknown design control: ' + signal);
				const fixed = design[key];
				return () => fixed;
			}
			if (!available.has(signal)) throw Error('Unknown wire: ' + signal);
			if (signal.startsWith('clock.')) {
				const began = (this.start + recipe.events[signal.slice(6)]) * 1000;
				return () => (this.engine.now - began) / 1000;
			}
			return () => this.value(signal);
		};
		const engine = this.engine;
		for (const part of executionOrder(recipe.parts)) {
			const def = library[part.kind], index = this.parts.length;
			const inputs: Record<string, Signal> = part.inputs;
			const reads = new Map<string, () => number>(), sources = new Map<string, WorkSource>();
			const takes: readonly string[] = def.takes, flow = def.stream ?? def.tap;
			for (const [name, signal] of Object.entries(inputs)) {
				if (takes.includes(name)) {
					const owner = typeof signal === 'string' ? this.byId.get(signal) : undefined;
					if (!owner?.behaviour.held) throw Error('Unknown wire: ' + signal + ' holds no work for ' + part.id);
					sources.set(name, this.sourceOf(owner));
				} else if (name === flow?.[0]) {
					const from = typeof signal === 'string' ? signal.split('.')[0] : '';
					const kind = kinds.get(from);
					if (signal !== 'traffic' && !(kind && available.has(String(signal)) && from + '.' + outOf(kind) === signal))
						throw Error('Unknown wire: ' + signal + ' is not a stream of requests');
				} else reads.set(name, bind(signal));
			}
			const out = flow && part.id + '.' + flow[1];
			const keys = new Map<string, string>();
			const host: PartHost<string, string> = {
				linkLoss: this.engine.linkLoss,
				get now() { return engine.now; },
				hopMs: messageHopMs,
				read: name => {
					const read = reads.get(name);
					if (!read) throw Error(part.id + ' has no reading on ' + name);
					return read();
				},
				source: name => {
					const source = sources.get(name);
					if (!source) throw Error(part.id + ' takes no work on ' + name);
					return source;
				},
				count: (port, id) => {
					let key = keys.get(port);
					if (!key) keys.set(port, key = part.id + '.' + port);
					this.count(key, id === undefined ? undefined : this.places.get(id)?.born);
				},
				pass: (id, at) => this.after(at, { kind: 'leave', part: index, id }),
				fail: (id, at, refused = false) => this.after(at, { kind: 'lost', part: index, id, refused }),
				hold: id => {
					const place = this.places.get(id);
					if (place) this.engine.traffic.enqueue(packet(id), part.id, place.at);
				},
				spawn: () => {
					const id = this.engine.allocateId();
					this.places.set(id, { node: part.id, at: this.engine.now, born: this.engine.interval, path: [] });
					return id;
				},
				wake: (at, token = -1) => this.engine.schedule(at, { kind: 'wake', part: index, token }),
				offer: () => {
					for (const taker of installed.crew) taker.behaviour.work?.(this.engine.now);
				},
				take: (source, work, at, serviceMs) => this.take(installed, source, work, at, serviceMs),
				give: (source, work, at) => this.give(installed, source, work, at),
			};
			const installed: Installed = {
				id: part.id, index, behaviour: def.create(this.seed, host), out, takers: [], taps: [], crew: [], starts: !!def.tap,
			};
			this.parts.push(installed);
			this.byId.set(part.id, installed);
			for (const port of def.outputs) available.add(part.id + '.' + port);
		}
		// Wiring follows the order the recipe lists its parts in: that order says who is offered work first.
		for (const part of recipe.parts) {
			const def = library[part.kind], installed = this.byId.get(part.id)!;
			const inputs: Record<string, Signal> = part.inputs;
			this.listed.push(installed);
			for (const [key, monitor] of Object.entries(def.monitors)) this.monitors.push({ id: part.id + '.' + key, monitor });
			for (const name of def.takes) this.byId.get(String(inputs[name]))!.crew.push(installed);
			const flow = def.stream ?? def.tap;
			if (!flow) continue;
			const signal = String(inputs[flow[0]]);
			const outlet: Outlet = signal === 'traffic' ? this.entry : this.byId.get(signal.split('.')[0])!;
			(def.tap ? outlet.taps : outlet.takers).push(installed);
		}
		recipe.promises.forEach((promise, index) => {
			for (const field of ['achieved', 'offered'] as const) {
				const signal = field === 'achieved' ? promise.served : promise.offered;
				if (!available.has(signal)) throw Error('Unknown measurement: ' + signal);
				if (promise.settleByClose) continue;
				const watching = this.watch.get(signal) ?? [];
				watching.push({ promise: index, field });
				this.watch.set(signal, watching);
			}
		});
		for (const gauge of recipe.gauges ?? []) if (!available.has(gauge.signal)) throw Error('Unknown measurement: ' + gauge.signal);
	}

	/** Whole seconds of the forecast played. */
	get time() { return this.frames.length; }
	/** The clock in simulated ms. It stops at the forecast's close. */
	get now() { return Math.min(this.engine.now, this.duration * 1000); }
	get done() { return this.engine.now >= this.duration * 1000; }
	/** Every request of the run, for the floor to play back. */
	get traffic() { return this.engine.traffic; }
	/**
	 * Plays up to `ms` of simulated time, in slices of any size. Reaching the forecast's close also settles the
	 * requests still on the floor, so each is counted in the second it set out in.
	 */
	advanceTo(ms: number) { this.engine.advanceTo(ms < this.duration * 1000 ? ms : this.duration * 1000 + settlingMs); }
	/** How each monitor reads: in the second under way if there is one, otherwise as the last one closed. */
	get stages() {
		if (!this.engine.opened || this.done) return this.frames.at(-1)?.stages;
		if (this.live?.at !== this.engine.now) this.live = { at: this.engine.now, stages: this.statuses() };
		return this.live.stages;
	}
	/** How many requests wait in a part: now, or at the forecast's close once it is over. */
	queued(part: string) { return this.done ? this.left.get(part) ?? 0 : this.byId.get(part)?.behaviour.held?.depth ?? 0; }
	/** Whether requests start at `part`, as they do at the public. */
	starts(part: string) { return this.byId.get(part)?.starts ?? false; }

	/** Requests the public sends in `second`. */
	private demand(second: number) {
		if (this.demandOf) return this.demandOf(second);
		const traffic = this.recipe.traffic;
		const peak = second >= traffic.surge[0] && second < traffic.surge[1];
		const jitter = (Math.imul(second + 1, 1103515245) ^ (this.seed * 31)) >>> 0;
		return (peak ? traffic.peak : traffic.base) + (jitter % 3);
	}

	private open(second: number) {
		this.tallies[second] = this.recipe.promises.map(() => ({ achieved: 0, offered: 0 }));
		for (const part of this.parts) part.behaviour.open?.(second);
		// The second's requests set out evenly across it. Nobody sends once the forecast is over.
		const requests = second < this.duration ? this.demand(second) : 0;
		for (let i = 0; i < requests; i++) this.engine.schedule(second * 1000 + (i * 1000) / requests, offer);
		return undefined;
	}

	private close(second: number) {
		if (second < this.duration) this.record(second);
		for (const part of this.parts) part.behaviour.close?.(second);
		this.counts.clear();
		// While the floor settles, the cable meters stay those of the forecast's last second.
		if (second < this.duration) this.engine.traffic.roll();
	}

	/** Second `second` of the forecast ends on a frame of what was counted in it. */
	private record(second: number) {
		const measures = this.tallies[second], gauges: Record<string, number> = {}, phases: string[] = [];
		this.recipe.promises.forEach((promise, index) => {
			if (!promise.settleByClose) return;
			measures[index].achieved = this.value(promise.served);
			measures[index].offered = this.value(promise.offered);
		});
		for (const gauge of this.recipe.gauges ?? []) gauges[gauge.signal] = this.value(gauge.signal);
		for (const part of this.listed) {
			const phase = part.behaviour.phase?.();
			if (phase) phases.push(phase);
		}
		this.frames.push({ phase: phases.join(' · ') || 'Normal traffic', stages: this.statuses(), measures, gauges });
		if (second + 1 < this.duration) return;
		for (const part of this.parts) if (part.behaviour.held) this.left.set(part.id, part.behaviour.held.depth);
	}

	private statuses() {
		const stages: Record<string, Status> = {};
		for (const part of this.listed) {
			const status = part.behaviour.status?.();
			if (status) for (const key in status) stages[part.id + '.' + key] = status[key];
		}
		return stages;
	}

	/** What `signal` reads now: a level as it stands, or what an output has counted in the second under way. */
	private value(signal: string) {
		const dot = signal.indexOf('.');
		if (dot > 0) {
			const level = this.byId.get(signal.slice(0, dot))?.behaviour.level?.(signal.slice(dot + 1));
			if (level !== undefined) return level;
		}
		return this.counts.get(signal) ?? 0;
	}

	/** Adds one to `key` for the second under way, and for a promise kept on arrival to the second `born`. */
	private count(key: string, born?: number) {
		this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
		const watching = born === undefined ? undefined : this.watch.get(key);
		if (!watching) return;
		const tally = this.tallies[born!];
		for (const { promise, field } of watching) tally[promise][field]++;
	}

	/** Does `event` now when its moment has come, and otherwise when it does. */
	private after(at: number, event: Event) {
		if (at <= this.engine.now) this.handle(this.engine.now, event);
		else this.engine.schedule(at, event);
	}

	private handle(at: number, event: Event) {
		switch (event.kind) {
			case 'offer': return this.offer(at);
			case 'arrive': return this.parts[event.part].behaviour.arrive?.(event.id, at);
			case 'leave': return this.leave(this.parts[event.part], event.id, at);
			case 'lost': return this.lose(this.parts[event.part], event.id, at, event.refused);
			case 'wire-loss':
				this.traffic.end(event.id, at, true);
				this.places.delete(event.id);
				return;
			case 'done': return this.parts[event.part].behaviour.done?.(event.id, at);
			case 'wake': return this.parts[event.part].behaviour.wake?.(at, event.token);
		}
	}

	/** One member of the public sends a request. */
	private offer(at: number) {
		const born = this.engine.interval;
		this.count('traffic', born);
		this.branch(this.entry, 'traffic', at, born);
	}

	/** Every taker of `outlet` but the first gets a request of its own, and the parts watching it are told. */
	private branch(outlet: Outlet, node: string, at: number, born: number, first = 0) {
		for (let i = first; i < outlet.takers.length; i++) {
			const place: Place = { node, at, born, path: [] };
			const id = this.engine.allocateId();
			this.places.set(id, place);
			this.send(id, place, outlet.takers[i], at);
		}
		for (const tap of outlet.taps) tap.behaviour.passing?.(at);
	}

	private send(id: number, place: Place, to: Installed, at: number) {
		const traffic = this.engine.traffic, from = place.node;
		traffic.count(from + '>' + to.id);
		traffic.leg(packet(id), from, to.id, at, at + messageHopMs);
		place.path.push(from);
		place.node = to.id;
		place.at = at + messageHopMs;
		this.engine.schedule(place.at, this.engine.linkLoss.drops(from, to.id)
			? { kind: 'wire-loss', id } : { kind: 'arrive', part: to.index, id });
	}

	/** The request leaves `part`: on to the part that takes its requests, or back to whoever sent it. */
	private leave(part: Installed, id: number, at: number) {
		const place = this.places.get(id);
		if (!place) return;
		if (at > place.at) this.engine.traffic.stay(packet(id), part.id, place.at, place.at, at);
		place.at = at;
		if (part.out) this.count(part.out, place.born);
		this.branch(part, part.id, at, this.engine.interval, 1);
		if (part.takers.length) return this.send(id, place, part.takers[0], at);
		// Answered: the reply goes back the way the request came.
		const traffic = this.engine.traffic;
		let t = at, to = place.node;
		for (let i = place.path.length - 1; i >= 0; i--) {
			const from = place.path[i];
			traffic.countReply(from + '>' + to);
			traffic.leg(packet(id), from, to, t, t + messageHopMs, true);
			t += messageHopMs;
			if (this.engine.linkLoss.drops(to, from)) {
				this.engine.schedule(t, { kind: 'wire-loss', id });
				return;
			}
			to = from;
		}
		traffic.end(id, t, false);
		this.places.delete(id);
	}

	/** The request ends at `part`. */
	private lose(part: Installed, id: number, at: number, refused: boolean) {
		const place = this.places.get(id);
		if (!place) return;
		const traffic = this.engine.traffic;
		if (refused) traffic.stay(packet(id), part.id, place.at, at, at, { rejected: true });
		else if (!traffic.isQueued(id) && at > place.at) traffic.stay(packet(id), part.id, place.at, place.at, at);
		traffic.end(id, at, true);
		this.places.delete(id);
	}

	private sourceOf(owner: Installed) {
		for (const [source, part] of this.owners) if (part === owner) return source;
		const held = owner.behaviour.held!;
		const source: WorkSource = {
			take: (at, accepts) => held.take(at, accepts),
			get depth() { return held.depth; },
		};
		this.owners.set(source, owner);
		return source;
	}

	/** `taker` takes `work` at `at`: the request crosses to it and is worked on there for `serviceMs`. */
	private take(taker: Installed, source: WorkSource, work: Work, at: number, serviceMs: number) {
		const owner = this.owners.get(source);
		if (!owner) throw Error(taker.id + ' took work nobody holds');
		const traffic = this.engine.traffic, arrives = at + messageHopMs, end = arrives + serviceMs;
		traffic.dequeue(work.id, at);
		owner.behaviour.taken?.(work.id, at);
		traffic.count(owner.id + '>' + taker.id);
		traffic.leg(packet(work.id), owner.id, taker.id, at, arrives);
		if (this.engine.linkLoss.drops(owner.id, taker.id)) {
			this.lostWork.add(work.id);
			this.engine.schedule(arrives, { kind: 'wire-loss', id: work.id });
			return arrives;
		}
		traffic.stay(packet(work.id), taker.id, arrives, arrives, end);
		return end;
	}

	/** `taker` has finished `work`: the request goes back to the part that held it. */
	private give(taker: Installed, source: WorkSource, work: Work, at: number) {
		const owner = this.owners.get(source);
		if (!owner) throw Error(taker.id + ' finished work nobody holds');
		owner.behaviour.held?.settle(work);
		if (this.lostWork.delete(work.id)) return;
		const traffic = this.engine.traffic, back = at + messageHopMs;
		traffic.countReply(owner.id + '>' + taker.id);
		traffic.leg(packet(work.id), owner.id, taker.id, at, back, true);
		const place = this.places.get(work.id);
		if (place) place.at = back;
		this.engine.schedule(back, this.engine.linkLoss.drops(taker.id, owner.id)
			? { kind: 'wire-loss', id: work.id } : { kind: 'done', part: owner.index, id: work.id });
	}
}
