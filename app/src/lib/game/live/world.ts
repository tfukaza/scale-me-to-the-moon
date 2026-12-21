import { PublicIngress } from '../service/public-ingress';
import { Factory } from '../service/engine';
import { copyBoard, hourly, link, machines, place, rentOf, uninstall, type Board, type Kind, type Machine, tileSize } from '../service/topology';
import { requestDirection } from './floor-board';
import type { RequestClass } from '../service/workload';
import type { SiteOutage } from '../engine/faults';
import { Meters, meterIds, type Economy, type MeterId, type MeterProfile, type MeterSave } from './meters';
import { Schedule, describe, type Occurrence, type Timeline, inZone, type Zone } from './timeline';
import { Streak, holds, type Goal, type StreakSave } from './streak';

/** How often the meters read the service, in simulated ms: about one real second at 1×. */
export const defaultSampleMs = 10;
/** Outages listed ahead of the clock, so the second that opens before one starts already routes around it. */
const outageLookaheadMs = 1100;
/** Entries the event log keeps. */
const logCap = 60;

/**
 * Everything a live attempt starts from. It is level data with the story removed: the floor, the traffic, the
 * events, the promises and the money. Nothing here names a level, so two levels with the same data run alike.
 */
export interface LiveSetup {
	readonly board: Board;
	readonly classes: readonly RequestClass[];
	readonly timeline: Timeline;
	readonly goals: readonly Goal[];
	/** How long every promise must hold without a break, in simulated ms. */
	readonly holdMs: number;
	readonly seed: number;
	readonly sampleMs?: number;
	readonly economy?: Economy & {
		/** Turns a machine's lease into the cash it costs to place one. Placing is free when unset. */
		readonly buildScale?: number;
	};
	readonly meters?: MeterProfile;
	/** Sites on the deck that an outage can take down whole. */
	readonly zones?: readonly Zone[];
	/**
	 * The floor answers by name: it may have several public fibers, and each customer's resolver keeps the fiber
	 * it was given for `ttlMs`. Unset, the floor has the one fiber and everyone reaches it.
	 */
	readonly dns?: { readonly ttlMs: number };
}

/** A change the player makes while the service runs. It takes effect at the moment it is made. */
export type LiveEdit =
	| { readonly kind: 'place'; readonly type: Kind; readonly x: number; readonly y: number }
	/** Installs a machine exactly as given, such as one built from a floor's building under the building's id. */
	| { readonly kind: 'install'; readonly machine: Machine }
	/** Replaces a machine's fields (its program, its level) and keeps its cables. */
	| { readonly kind: 'update'; readonly machine: Machine }
	| { readonly kind: 'remove'; readonly id: string }
	/** Lays a cable. It carries requests whichever way the two machines exchange them; `id` names the connection. */
	| { readonly kind: 'connect'; readonly from: string; readonly to: string; readonly id?: string }
	| { readonly kind: 'disconnect'; readonly from: string; readonly to: string };

export interface JournalEntry { readonly at: number; readonly edit: LiveEdit }

export interface LiveSave {
	readonly now: number;
	readonly nextSample: number;
	readonly board: Board;
	readonly journal: JournalEntry[];
	readonly factory: ReturnType<Factory['checkpoint']>;
	readonly meters: MeterSave;
	readonly streak: StreakSave;
	readonly log: LogEntry[];
	readonly scalers?: Record<string, ScalerState>;
	readonly deadLetters?: number;
}

/** What the scaler remembers about one machine: how busy it has been, and when the tier it asked for comes online. */
interface ScalerState { busy: number; readyAt: number | null; changedAt: number }
/** How fast the busy reading follows the machine, per sample, and the thresholds the scaler acts on. */
const scalerSmoothing = 0.05, scaleUpAt = 0.8, scaleDownBelow = 0.7, scalerCooldownMs = 300;
/** Tiers the scaler adds are rented on demand, at this multiple of a tier's price. */
export const onDemandPremium = 1.5;

export interface LogEntry { readonly at: number; readonly text: string; readonly kind: 'start' | 'end' | 'won' }

/** What the floor and the panels read each frame. One fresh object, already aggregated. */
export interface LiveSnapshot {
	readonly now: number;
	readonly meters: Readonly<Record<MeterId, number | null>>;
	readonly goals: readonly { readonly goal: Goal; readonly value: number | null; readonly kept: boolean }[];
	readonly held: number;
	readonly holdMs: number;
	readonly best: number;
	readonly wonAt: number | null;
	readonly active: readonly { readonly text: string; readonly start: number; readonly end: number }[];
	readonly groups: readonly { readonly id: string; readonly label: string; readonly mood: number }[];
	/** Why promises broke in the meters' window, commonest first. */
	readonly problems: readonly import('./meters').Problem[];
}

/**
 * The live service. It runs on the shared factory engine with no end: requests of the level's classes arrive
 * every second, the timeline's events happen to it, and the player edits the floor while it runs. Every
 * `sampleMs` the meters read what the service did and the streak judges the promises.
 *
 * Time only moves forward, by `advanceTo`, at any step: the meters and the streak change at sample boundaries,
 * and edits apply at the moment recorded in the journal, so an attempt replays the same at any speed.
 */
export class LiveWorld {
	readonly board: Board;
	readonly sampleMs: number;
	readonly meters: Meters;
	readonly streak: Streak;
	readonly schedule: Schedule;
	readonly journal: JournalEntry[] = [];
	readonly log: LogEntry[] = [];
	private readonly factory: Factory;
	private nextSample: number;
	private now_ = 0;
	/** The request classes and outages the engine reads, rebuilt only when the events in force change. */
	private classesNow: readonly RequestClass[];
	private outagesNow: readonly SiteOutage[] = [];
	private readonly outageOf = new Map<Occurrence, SiteOutage>();
	private readonly overlap: Occurrence[] = [];
	private readonly started: Occurrence[] = [];
	private scalers: Record<string, ScalerState> = {};
	/** Dead letters already reported to the meters. */
	private deadLetters = 0;
	private forceKey = '';

	constructor(readonly setup: LiveSetup, board: Board = copyBoard(setup.board)) {
		this.board = board;
		this.sampleMs = setup.sampleMs ?? defaultSampleMs;
		if (!(this.sampleMs > 0) || 1000 % this.sampleMs !== 0) throw new RangeError('A sample must divide a second');
		this.nextSample = this.sampleMs;
		this.classesNow = setup.classes;
		this.schedule = new Schedule(setup.timeline, setup.seed);
		this.meters = new Meters(setup.classes, this.sampleMs, setup.meters, setup.economy);
		this.streak = new Streak(setup.goals, setup.holdMs);
		this.force(0);
		const live = this;
		this.factory = new Factory(board, setup.seed, {
			get classes() { return live.classesNow; },
			get outages() { return live.outagesNow; },
		}, setup.dns && new PublicIngress(setup.dns.ttlMs / 1000));
		this.factory.workloadReplyObserved = trace => this.meters.observe(trace);
		this.factory.setLinkLoss(this.lossesNow);
	}

	get now() { return this.now_; }
	/** Every packet movement, for the floor to draw at the clock. */
	get traffic() { return this.factory.traffic; }
	get won() { return this.streak.wonAt !== null; }
	/** The engine, for floor readings such as queues and cache fill. Read only. */
	get engine(): Pick<Factory, 'queue' | 'condition' | 'cacheReading' | 'connectionReading' | 'flow' | 'replyFlow' | 'dataPage' | 'hasStoredField' | 'storePopulated' | 'traces' | 'utilization'> { return this.factory; }

	/** Runs the service until `until` ms. Returns how far it got: always `until`, since a live service has no end. */
	advanceTo(until: number) {
		if (until <= this.now_) return this.now_;
		while (this.nextSample <= until) {
			const at = this.nextSample;
			this.factory.advanceTo(at);
			this.closeSample(at);
			this.nextSample += this.sampleMs;
		}
		this.factory.advanceTo(until);
		this.now_ = until;
		return until;
	}

	/** The floor's rent per hour: every tier at its price, and on-demand tiers the scaler added at a premium. */
	lease() {
		let extra = 0;
		for (const n of this.board.nodes)
			if (n.autoscale && n.level > n.autoscale.min)
				extra += (onDemandPremium - 1) * rentOf(n, n.level - n.autoscale.min);
		return hourly(this.board) + extra;
	}

	/** Moves each autoscaled machine a tier toward its demand. Runs at sample boundaries, from the service alone. */
	private scale(at: number) {
		let changed = false;
		for (let i = 0; i < this.board.nodes.length; i++) {
			const n = this.board.nodes[i], auto = n.autoscale;
			if (!auto) { delete this.scalers[n.id]; continue; }
			const s = this.scalers[n.id] ??= { busy: 0, readyAt: null, changedAt: at };
			s.busy += (this.factory.utilization(n.id) - s.busy) * scalerSmoothing;
			let level = n.level;
			if (s.readyAt !== null) {
				if (at >= s.readyAt) { level = Math.min(auto.max, n.level + 1); s.readyAt = null; }
			} else if (at - s.changedAt >= scalerCooldownMs) {
				if (s.busy > scaleUpAt && n.level < auto.max) s.readyAt = at + auto.warmMs;
				else if (n.level > auto.min && s.busy * n.level / (n.level - 1) < scaleDownBelow) level = n.level - 1;
			}
			if (level === n.level) continue;
			this.board.nodes[i] = { ...n, level };
			s.changedAt = at;
			changed = true;
		}
		if (changed) this.factory.rewire();
	}

	private closeSample(at: number) {
		this.scale(at);
		const dead = this.factory.deadLetters;
		this.meters.close(this.lease(), { backlog: this.factory.queuedJobs(), lag: this.factory.lag(), dead: dead - this.deadLetters });
		this.deadLetters = dead;
		const wasWon = this.won;
		this.streak.sample(at, this.sampleMs, id => this.meters.value(id));
		if (!wasWon && this.won) this.note({ at, text: 'Every promise held for the whole stretch.', kind: 'won' });
		for (const o of this.schedule.starting(at - this.sampleMs, at, this.started))
			this.note({ at: o.start, text: describe(o.event), kind: 'start' });
		this.schedule.forget(at - this.sampleMs);
		this.force(at);
	}
	private note(entry: LogEntry) {
		this.log.push(entry);
		if (this.log.length > logCap) this.log.splice(0, this.log.length - logCap);
	}

	/** Puts the timeline's events in force for the time from `at`: extra arrivals, hot keys and outages. */
	private force(at: number) {
		const overlap = this.schedule.overlapping(at, at + outageLookaheadMs, this.overlap);
		let key = '';
		// A loss is put in force the moment it starts; everything else is read by its own times.
		for (const o of overlap) key += o.start + ':' + o.end + (o.event.kind === 'loss' && o.start <= at ? '!' : '') + ';';
		if (key === this.forceKey) return;
		const rewire = this.forceKey !== '' || at > 0;
		this.forceKey = key;
		const outages: SiteOutage[] = [];
		const seen = new Set<Occurrence>();
		const losses: { from: string; to: string; share: number }[] = [];
		for (const o of overlap) {
			const e = o.event;
			if (e.kind === 'loss' && o.start <= at && o.end > at) losses.push(e);
			if (e.kind !== 'outage' && e.kind !== 'reclaim') continue;
			let outage = this.outageOf.get(o);
			if (!outage) this.outageOf.set(o, outage = e.kind === 'outage'
				? { site: e.target, machines: this.outOfPower(e.target), start: o.start, end: o.end }
				: { site: 'spot', machines: this.spotMachines(), start: o.start, end: o.end });
			outages.push(outage);
			seen.add(o);
		}
		this.factory?.setLinkLoss(losses);
		this.lossesNow = losses;
		for (const o of this.outageOf.keys()) if (!seen.has(o)) this.outageOf.delete(o);
		this.outagesNow = outages;
		this.classesNow = this.setup.classes.map(c => {
			let rushes = c.rushes, hot = c.hot;
			for (const o of overlap) {
				const e = o.event;
				if (e.kind === 'burst' && (e.cls === undefined || e.cls === c.id) && e.factor > 1)
					rushes = [...(rushes ?? []), { perSecond: c.perSecond * (e.factor - 1), from: o.start / 1000, until: o.end / 1000 }];
				else if (e.kind === 'hotKey' && e.cls === c.id && o.start < at + this.sampleMs) hot = e.share;
			}
			return rushes === c.rushes && hot === c.hot ? c : { ...c, rushes, hot };
		});
		if (rewire) this.factory?.rewire();
	}

	private lossesNow: readonly { from: string; to: string; share: number }[] = [];
	/** Every machine rented as spot capacity, which a reclaim takes back together. */
	private spotMachines(into = new Set<string>()) {
		for (const n of this.board.nodes) if (n.spot) into.add(n.id);
		return into;
	}
	/** What an outage of `target` switches off: the building, or every machine standing in the zone of that id. */
	private outOfPower(target: string, into = new Set<string>()) {
		const zone = this.setup.zones?.find(z => z.id === target);
		if (!zone) return into.add(target);
		for (const n of this.board.nodes) if (inZone(zone, n.x / tileSize, n.y / tileSize)) into.add(n.id);
		return into;
	}

	/** The machines (and zones) a timeline outage has out of service at `at`, for the floor to show. */
	downAt(at: number, into = new Set<string>()) {
		into.clear();
		for (const o of this.schedule.overlapping(at, at + 1e-6, this.downScratch)) {
			const e = o.event;
			if (e.kind !== 'outage' && e.kind !== 'reclaim') continue;
			const outage = this.outageOf.get(o);
			if (outage) for (const id of outage.machines) into.add(id);
			else if (e.kind === 'outage') this.outOfPower(e.target, into);
			else this.spotMachines(into);
			if (e.kind === 'outage') into.add(e.target);
		}
		return into;
	}
	private readonly downScratch: Occurrence[] = [];

	/** What placing a machine of `type` costs in cash. */
	price(type: Kind) {
		return machines[type].price * (this.setup.economy?.buildScale ?? 0);
	}

	/** Applies `edit` now. Returns why it cannot be made, or undefined once it is in effect. */
	edit(edit: LiveEdit): string | undefined {
		const reason = this.apply(edit);
		if (reason) return reason;
		this.journal.push({ at: this.now_, edit });
		this.factory.rewire();
	}
	private apply(edit: LiveEdit): string | undefined {
		const b = this.board;
		if (edit.kind === 'place' || edit.kind === 'install') {
			const cost = this.price(edit.kind === 'place' ? edit.type : edit.machine.kind);
			if (cost > 0 && this.meters.balance < cost) return 'Not enough money';
			if (edit.kind === 'place') {
				if (!place(b, edit.type, edit.x, edit.y)) return 'Cannot place that here';
			} else {
				// Only a floor that answers by name can use a second public fiber.
				if ((edit.machine.kind === 'client' && !this.setup.dns) || b.nodes.some(n => n.id === edit.machine.id)) return 'Cannot place that here';
				b.nodes.push(structuredClone(edit.machine));
			}
			this.meters.balance -= cost;
			return;
		}
		if (edit.kind === 'update') {
			const i = b.nodes.findIndex(n => n.id === edit.machine.id);
			if (i < 0 || b.nodes[i].kind !== edit.machine.kind) return 'No such machine';
			// Cabling decides where a machine writes; an update keeps that.
			const old = b.nodes[i], next = structuredClone(edit.machine);
			// A scaled machine keeps the tier the scaler gave it, within its new bounds.
			if (old.autoscale && next.autoscale) next.level = Math.min(next.autoscale.max, Math.max(next.autoscale.min, old.level));
			if (old.writerId !== undefined && next.writerId === undefined) next.writerId = old.writerId;
			// Fitting, lifting, moving or turning a module makes a new layout; settings alone keep it.
			if (old.program && next.program) {
				const layout = (p: NonNullable<Machine['program']>) => p.grid.map(b => b ? b.kind + b.direction : '').join();
				const revision = (old.program.revision ?? 0) + (layout(old.program) === layout(next.program) ? 0 : 1);
				next.program = { ...next.program, ...(revision ? { revision } : {}) };
			}
			b.nodes[i] = next;
			return;
		}
		if (edit.kind === 'remove') return uninstall(b, edit.id) ? undefined : 'Cannot remove that';
		const from = b.nodes.find(n => n.id === edit.from), to = b.nodes.find(n => n.id === edit.to);
		if (!from || !to) return 'No such machine';
		if (edit.kind === 'connect') {
			const direction = requestDirection(from, to);
			if (!direction) return 'Those ports do not fit';
			const [source, target] = direction[0] === from.id ? [from, to] : [to, from];
			if (!link(b, source, target)) return 'Already connected';
			if (edit.id) b.links[b.links.length - 1][2] = edit.id;
			return;
		}
		const before = b.links.length;
		b.links = b.links.filter(([x, y]) => !((x === edit.from && y === edit.to) || (x === edit.to && y === edit.from)));
		return b.links.length < before ? undefined : 'Not connected';
	}

	snapshot(): LiveSnapshot {
		const meters = {} as Record<MeterId, number | null>;
		for (const id of meterIds) meters[id] = this.meters.value(id);
		const active = this.schedule.overlapping(this.now_, this.now_ + 1e-6, []).map(o => ({ text: describe(o.event), start: o.start, end: o.end }));
		return {
			now: this.now_,
			meters,
			goals: this.setup.goals.map((goal, i) => ({ goal, value: meters[goal.meter],
				kept: goal.once ? this.streak.reachedGoal(i) : holds(goal, meters[goal.meter]) })),
			held: this.streak.held, holdMs: this.streak.holdMs, best: this.streak.best, wonAt: this.streak.wonAt,
			active,
			groups: this.meters.groups(),
			problems: this.meters.problems(),
		};
	}

	checkpoint(): LiveSave {
		return structuredClone({
			now: this.now_, nextSample: this.nextSample, board: this.board, journal: this.journal,
			factory: this.factory.checkpoint(), meters: this.meters.save(), streak: this.streak.save(), log: this.log, scalers: this.scalers,
			deadLetters: this.deadLetters,
		});
	}

	/** Continues a saved attempt of `setup`. */
	static restore(setup: LiveSetup, save: LiveSave) {
		const world = new LiveWorld(setup, structuredClone(save.board));
		world.now_ = save.now;
		world.nextSample = save.nextSample;
		world.force(save.nextSample - world.sampleMs);
		world.factory.restore(structuredClone(save.factory));
		world.meters.restore(save.meters);
		world.streak.restore(save.streak);
		for (const entry of save.journal) world.journal.push(entry);
		for (const entry of save.log) world.log.push(entry);
		world.scalers = structuredClone(save.scalers ?? {});
		world.deadLetters = save.deadLetters ?? 0;
		return world;
	}

	/** Replays an attempt of `setup` from its journal up to `until`: the same edits at the same moments. */
	static replay(setup: LiveSetup, journal: readonly JournalEntry[], until: number) {
		const world = new LiveWorld(setup);
		for (const { at, edit } of journal) {
			world.advanceTo(at);
			const reason = world.edit(edit);
			if (reason) throw new Error('Journal edit failed at ' + at + ': ' + reason);
		}
		world.advanceTo(until);
		return world;
	}
}
