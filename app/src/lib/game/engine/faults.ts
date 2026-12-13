import { inWindow, type Incident } from '../../factory/incidents';

/** How long routing takes to notice an outage and, later, its end. */
const routingLagMs = 25;

/** The faults in force on the floor: which machines are down, slowed or routed around, and when. */
export class Faults {
	/**
	 * @param scheduled the scheduled incident, if any
	 * @param severed whether machine `id` is cut off at `at` for a reason other than the incident
	 */
	constructor(private readonly scheduled: () => Incident | null,
		private readonly severed: (id: string, at: number) => boolean = () => false) {}

	get incident() { return this.scheduled(); }

	/** Whether machine `id` is without power or signal at `at`. */
	down(id: string, at: number) {
		if (this.severed(id, at)) return true;
		const incident = this.scheduled();
		return incident?.kind === 'app-outage' && incident.target === id && inWindow(incident, at);
	}

	/** Whether the incident takes machine `id` out of service at some point, whatever the clock says. */
	strikes(id: string) {
		const incident = this.scheduled();
		return incident?.kind === 'app-outage' && incident.target === id;
	}

	/** Whether machine `id` is slowed, but running, at `at`. */
	throttled(id: string, at: number) {
		const incident = this.scheduled();
		return incident?.kind === 'disk-pressure' && incident.target === id && inWindow(incident, at);
	}

	/**
	 * When machine `id` loses the work it holds from `at` to `end`: the moment its power goes, or `at` when the
	 * work arrives with the power already off. Undefined when the work finishes.
	 */
	lostAt(id: string, at: number, end: number) {
		const incident = this.scheduled();
		if (incident?.kind !== 'app-outage' || incident.target !== id) return undefined;
		if (at >= incident.end * 1000 || end <= incident.start * 1000) return undefined;
		return Math.max(at, incident.start * 1000);
	}

	/** Whether requests forwarded at `at` are routed around the incident's target. */
	rerouted(at: number) {
		const incident = this.scheduled();
		return !!incident && at >= incident.start * 1000 + routingLagMs && at < incident.end * 1000 + routingLagMs;
	}
}
