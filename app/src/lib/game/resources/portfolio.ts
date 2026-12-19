import { ServiceFlow, type ServiceDemand, type ServiceCapacity } from './service-line';
import { rentalRate } from '../infrastructure/capacity';
import { Engine } from '../engine/engine';
import { ModelRun } from '../model-run';

export const hour = 3600000;
export const day = 24 * hour;
export const calendarPace = day / 250;
export interface Forecast {
	readonly name: string;
	readonly waves: readonly (readonly [day: number, hosts: number])[];
}
export interface Season {
	days: number;
	forecasts: readonly Forecast[];
	peak: number;
	length: number;
	delay?: number;
	failure?: number;
	transferRate?: number;
	budget: number;
	service: number;
}
export const rates: Record<number, number> = { 30: 6, 90: 5, 180: 4 };
export const initialPolicy = {
	minimum: 2,
	maximum: 18,
	spare: 0,
	dynamic: 1,
	idle: 24,
	drain: 1,
	large: 0,
	interruptible: 0,
	extra: 0,
	start: 1,
	duration: 5,
	lead: 0,
	buy: 0,
	order: 1,
	big: 0,
	covered: 0,
	term: 30,
	begin: 1,
	renew: 0,
	replicas: 4,
	maxPods: 40,
	target: 100,
	image: 1,
};
export type Policy = typeof initialPolicy;
export interface Reading {
	day: number;
	demand: number;
	ready: number;
	owned: number;
	cloud: number;
	pending: number;
	pods: number;
	desired: number;
	cost: number;
	spent: number;
	unused: number;
	missed: number;
	starting: number;
	stopping: number;
	incident: string;
}
export function demandAt(f: Forecast, d: number) {
	for (let i = f.waves.length - 1; i >= 0; i--) if (d >= f.waves[i][0]) return f.waves[i][1];
	return 0;
}
type Phase = 'starting' | 'ready' | 'draining' | 'stopping';
interface Host {
	phase: Phase;
	until: number;
	quiet: number;
}
const round = (n: number) => Math.round(n * 100) / 100;

/** Prices accumulate in credit-hours until the statement is read. */
export class DailyLedger {
	purchase = 0;
	operations = 0;
	committed = 0;
	excess = 0;
	unused = 0;
	idle = 0;
	remaining = 0;
	transfer = 0;
	private end = 0;
	constructor(private readonly p: Policy) {}
	charge(h: number, owned: number, cloud: number, idle: number) {
		const p = this.p;
		if (h === (p.begin - 1) * 24 || (p.renew && h === this.end && h > 0)) this.end = h + p.term * 24;
		const count = h < this.end ? p.covered : 0;
		const price = rates[p.term];
		this.committed += count * price;
		this.remaining = Math.max(0, this.end - h - 1) * count * price;
		this.unused += Math.max(0, count - (this.p.interruptible ? 0 : cloud)) * price;
		this.operations += owned;
		this.excess += this.p.interruptible
			? cloud * rentalRate(true)
			: Math.max(0, cloud - count) * rentalRate(false);
		this.idle += idle * rentalRate(!!this.p.interruptible);
	}
	get spent() {
		return this.purchase + (this.transfer + this.operations + this.committed + this.excess) / 24;
	}
}

/** A host equivalent has two application slots. One unit of load needs both at full utilization. */
class Fleet {
	readonly flow?: ServiceFlow;
	/** Last closed hour, in host equivalents. Ready includes usable owned
	 * capacity. Warming Pods have a slot, pending Pods still need one. */
	readonly available = { owned: 0, ready: 0, starting: 0, cooling: 0, offline: 0, warming: 0, pending: 0 };
	/** Zero-based opening hour of the first longest uninterrupted shortage.
	 * A change in the demand forecast does not restore service. */
	readonly shortage: { current: number; longest: number; longestStart?: number } = { current: 0, longest: 0 };
	private serviceCost = 0;
	readonly hosts: Host[] = [];
	readonly ledger: DailyLedger;
	readonly history: Reading[] = [];
	private owned = 0;
	private served = 0;
	/** Cumulative intake in host-hours. Batch publication can lag behind this total. */
	get accepted() {
		return this.served;
	}
	get running() {
		return this.pods;
	}
	private offered = 0;
	private dailyLoss = 0;
	private dailyDemand = 0;
	private worst = 100;
	private previousCost = 0;
	private previousUnused = 0;
	private starts = 0;
	private pods: number;
	private warming = 0;
	private until = 0;
	private override: number | undefined;
	private interruptions = 0;
	private previousLoad = 0;
	private lastCloud = 0;
	private incident = '';
	private readonly size: number;
	constructor(
		readonly season: Season,
		readonly forecast: Forecast,
		readonly p: Policy,
		service?: ServicePlan,
	) {
		if (service) this.flow = new ServiceFlow(service.demand, service.line);
		this.ledger = new DailyLedger(p);
		this.size = p.large ? 3 : 1;
		for (let i = 0; i < Math.min(p.minimum, p.maximum); i++)
			this.hosts.push({ phase: 'ready', until: 0, quiet: 0 });
		this.lastCloud = this.hosts.length;
		this.pods = Math.min(p.replicas, this.hosts.length * this.size * 2);
	}
	manual(delta: number) {
		this.override = Math.min(this.p.maximum, Math.max(0, (this.override ?? this.lastCloud) + delta));
	}
	private peakPending = 0;
	private peakStarting = 0;
	private peakStopping = 0;
	step(h: number) {
		const p = this.p,
			s = this.season,
			d = Math.floor(h / 24) + 1;
		const demand = demandAt(this.forecast, d);
		if (h % 24 === 0) {
			this.incident = '';
			if (d === p.order && p.buy) {
				this.ledger.purchase += p.buy * (p.big ? 1200 : 400);
				this.incident = 'Order placed';
			}
			const arrival = p.order + (p.big ? 21 : 14);
			const delayed = s.delay !== undefined && arrival >= s.delay && arrival < s.delay + 15;
			if (delayed && d === arrival && p.buy) this.incident = 'Delivery delayed';
			if (d === (delayed ? s.delay! + 15 : arrival) && p.buy) {
				this.owned = p.buy * (p.big ? 3 : 1);
				this.incident = 'Hardware delivered';
			}
		}
		const outage = s.failure !== undefined && d >= s.failure && d < s.failure + 3 && this.owned > 0;
		if (outage) this.incident = 'Server offline';
		// A supplier reclaims interruptible machines on a repeatable schedule.
		if (p.interruptible && d % 11 === 0 && h % 24 === 12 && this.hosts.length) {
			this.hosts.length = 0;
			this.incident = 'Cloud nodes reclaimed';
		}
		const local = this.owned - (outage ? (p.big ? 3 : 1) : 0);
		const scheduled = h >= (p.start - 1) * 24 - p.lead && h < (p.start - 1 + p.duration) * 24 ? p.extra : 0;
		const desired = Math.min(p.maxPods, Math.max(p.replicas, Math.ceil((demand * 200) / p.target)));
		const needed = p.dynamic ? Math.ceil((desired / 2 + p.spare - local) / this.size) : 0;
		const want = Math.min(p.maximum, this.override ?? Math.max(p.minimum + scheduled, needed));
		let forced = false;
		let count = 0,
			active = 0,
			starting = 0,
			stopping = 0,
			write = 0;
		for (const node of this.hosts) {
			if (node.until <= h) {
				if (node.phase === 'stopping') continue;
				if (node.phase === 'draining') {
					node.phase = 'stopping';
					node.until = h + 1;
				}
				if (node.phase === 'starting') node.phase = 'ready';
			}
			if (node.phase === 'ready') {
				if (active >= want && ++node.quiet > p.idle) {
					node.phase = p.drain ? 'draining' : 'stopping';
					node.until = h + (p.drain ? 2 : 1);
					if (!p.drain) forced = true;
				} else {
					if (active < want) node.quiet = 0;
					count++;
					active++;
				}
			} else if (node.phase === 'starting') {
				starting++;
				active++;
			}
			if (node.phase === 'draining' || node.phase === 'stopping') stopping++;
			this.hosts[write++] = node;
		}
		this.hosts.length = write;
		while (active < want) {
			this.hosts.push({ phase: 'starting', until: h + 6, quiet: 0 });
			active++;
			starting++;
			this.starts++;
		}
		const ready = local + count * this.size,
			cloud = this.hosts.length * this.size;
		this.available.owned = local;
		this.available.ready = ready;
		this.available.starting = starting * this.size;
		this.available.cooling = stopping * this.size;
		this.available.offline = this.owned - local;
		this.lastCloud = count + starting;
		const slots = Math.min(desired, ready * 2);
		if (this.warming && h >= this.until) {
			this.pods += this.warming;
			this.warming = 0;
		}
		this.pods = Math.min(this.pods, slots);
		if (slots > this.pods && !this.warming) {
			this.warming = slots - this.pods;
			this.until = h + p.image;
		}
		this.available.warming = this.warming;
		this.available.pending = desired - slots;
		// Immediate eviction discards the last five minutes of work on displaced busy slots.
		const lost = forced ? Math.max(0, this.previousLoad - ready) / 12 : 0;
		if (lost) {
			this.incident = 'Interrupted work';
			this.interruptions++;
		}
		const capacity = Math.max(0, this.pods / 2 - lost);
		const served = this.flow
			? this.flow.step(h, demand, capacity)
			: Math.max(0, Math.min(demand, this.pods / 2) - lost);
		if (this.flow) this.serviceCost += this.flow.daily / 24;
		this.previousLoad = Math.min(demand, this.pods / 2);
		this.peakPending = Math.max(this.peakPending, this.available.pending);
		this.peakStarting = Math.max(this.peakStarting, starting);
		this.peakStopping = Math.max(this.peakStopping, stopping);
		this.served += served;
		this.offered += demand;
		this.dailyLoss += demand - served;
		this.dailyDemand += demand;
		const shortage = this.shortage;
		shortage.current = served < demand ? shortage.current + 1 : 0;
		if (shortage.current > shortage.longest) {
			shortage.longest = shortage.current;
			shortage.longestStart = h + 1 - shortage.current;
		}
		// During migration every cloud unit reads data over the private link.
		this.ledger.transfer += Math.max(0, served - local) * (s.transferRate ?? 0);
		this.ledger.charge(h, this.owned, cloud, Math.max(0, count * this.size - Math.max(0, served - local)));
		if (h % 24 === 23) {
			const missed = (100 * this.dailyLoss) / this.dailyDemand;
			this.worst = Math.min(this.worst, 100 - missed);
			this.history.push({
				day: d,
				demand,
				ready,
				owned: this.owned,
				cloud,
				starting: this.peakStarting,
				stopping: this.peakStopping,
				pods: this.pods,
				desired,
				pending: this.peakPending,
				cost: round(this.accrued - this.previousCost),
				spent: round(this.accrued),
				unused: round((this.ledger.unused - this.previousUnused) / 24),
				missed: round(missed),
				incident: this.incident,
			});
			this.peakPending = this.peakStarting = this.peakStopping = 0;
			this.previousCost = this.accrued;
			this.previousUnused = this.ledger.unused;
			this.dailyLoss = this.dailyDemand = 0;
		}
	}
	/** Charges incurred so far, excluding hours still owed on a commitment. */
	get accrued() {
		return this.ledger.spent + this.serviceCost;
	}
	report() {
		const b = this.ledger;
		return {
			service: this.offered ? (100 * this.served) / this.offered : 0,
			worst: this.worst,
			longest: this.shortage.longest,
			starts: this.starts,
			interruptions: this.interruptions,
			transfer: b.transfer / 24,
			purchase: b.purchase,
			operations: b.operations / 24,
			contracts: b.committed / 24,
			overage: b.excess / 24,
			remaining: b.remaining / 24,
			unused: b.unused / 24,
			idle: b.idle / 24,
			services: this.serviceCost,
			cost: b.spent + b.remaining / 24 + this.serviceCost,
		};
	}
}
export interface ServicePlan {
	demand: ServiceDemand;
	line: ServiceCapacity;
}
export function portfolio(season: Season, policy: Policy, seed = 7143, servicePlan?: ServicePlan) {
	const fleets = season.forecasts.map((f) => new Fleet(season, f, { ...policy }, servicePlan));
	const duration = season.days * day;
	const engine = new Engine<never>(
		{
			open() {},
			close(i) {
				for (const fleet of fleets) fleet.step(i);
			},
			handle() {},
		},
		seed,
		{ durationMs: duration, intervalMs: hour },
	);
	function metrics() {
		let service = 100,
			cost = 0,
			worst = 100,
			longest = 0;
		for (const fleet of fleets) {
			const r = fleet.report();
			service = Math.min(r.service, service);
			cost += r.cost;
			worst = Math.min(worst, r.worst);
			longest = Math.max(longest, r.longest);
		}
		return { service, cost: cost / fleets.length, worst, longest };
	}
	const run = new ModelRun(
		{ advanceTo: (ms) => engine.advanceTo(ms), metrics },
		hour,
		duration,
		[],
		calendarPace,
		[1, 2, 4],
	);
	return {
		run,
		fleets,
		metrics,
		passed: () => {
			const m = metrics();
			return (
				run.done &&
				fleets.every(
					(f) =>
						!f.flow || (f.flow.report().delivered >= season.service && f.report().cost <= season.budget + 1e-7),
				) &&
				m.service >= season.service &&
				m.cost <= season.budget + 1e-7 &&
				m.longest <= 12
			);
		},
	};
}
