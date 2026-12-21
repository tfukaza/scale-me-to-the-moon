/** How long routing takes to notice an outage and, later, its end. */
const routingLagMs = 25;

/** A site losing power: every machine in `machines` is down from `start` until `end`, in simulated ms. */
export interface SiteOutage {
	readonly site: string;
	readonly machines: ReadonlySet<string>;
	readonly start: number;
	readonly end: number;
}
const during = (outage: SiteOutage, at: number) => at >= outage.start && at < outage.end;
const none: readonly SiteOutage[] = [];

/** The faults in force on the floor: which machines are down or routed around, and when. */
export class Faults {
	constructor(
		/** Whole sites going down in turn, each at most once. */
		private readonly drill: () => readonly SiteOutage[] = () => none) {}

	get outages() { return this.drill(); }

	/** Whether machine `id` is without power or signal at `at`. */
	down(id: string, at: number) {
		for (const outage of this.outages) if (outage.machines.has(id) && during(outage, at)) return true;
		return false;
	}

	/**
	 * When machine `id` loses the work it holds from `at` to `end`: the moment its power goes, or `at` when the
	 * work arrives with the power already off. Undefined when the work finishes.
	 */
	lostAt(id: string, at: number, end: number) {
		for (const outage of this.outages)
			if (outage.machines.has(id) && at < outage.end && end > outage.start) return Math.max(at, outage.start);
		return undefined;
	}

	/** The site outage requests forwarded at `at` are routed around, once routing has noticed it. */
	outageAt(at: number) {
		for (const outage of this.outages)
			if (at >= outage.start + routingLagMs && at < outage.end + routingLagMs) return outage;
	}
}
