import type { InfrastructureRun } from '../../game/infrastructure/runtime';
import type { TrafficStay } from '../../game/traffic';
import type { Cluster } from './advanced-fleet-cluster';
import type { Fitted, Mark } from './types';

interface Load {
	pad: number;
	count: NonNullable<Fitted['admissions']>;
	first?: Mark;
}

/** The public entrance and the private dependency can share a host.
 * Record service admissions at their respective mouths before the journal
 * samples responses. DNS misses and severed flights never enter this count. */
export class RegionalIntake {
	private readonly longestWait = new Map<number, { pad: number; at: number; until: number }>();
	private readonly loads = new Map<number, Load>();
	private readonly refused = new Map<number, Load>();

	constructor(private readonly card: Cluster, run: InfrastructureRun, private readonly fitted: Fitted[]) {
		const fiber = card.fiber;
		if (!fiber) return;
		run.onAdmission = (stay, region, entry) => {
			const pad = entry ? card.services[region] : fiber.destination;
			if (pad !== undefined) this.arrive(pad, stay);
		};
	}

	private arrive(pad: number, stay: Readonly<TrafficStay>) {
		let load = this.loads.get(pad);
		if (!load) {
			const count = { reached: 0, waited: 0, refused: 0, events: [] };
			this.fitted[pad].admissions = count;
			load = { pad, count };
			this.loads.set(pad, load);
		}
		const { id, arrive, start } = stay;
		load.count.reached++;
		if (stay.rejected) {
			load.count.refused++;
			// The runtime reports the failed response on this same tick.
			this.refused.set(id, load);
		} else if (start > arrive) {
			load.count.waited++;
			const wait = {
				at: arrive, until: start, pad, key: id, deliveryId: id, op: 'wait', waitingFor: 'read',
				text: '#' + id + ' · waiting for a Pod',
			} satisfies Mark;
			load.count.events.push(wait);
			const prior = this.longestWait.get(id);
			if (!prior || start - arrive > prior.until - prior.at) this.longestWait.set(id, wait);
		}
	}

	/** Retire queue evidence on every response, including unsampled successes.
	 * A refusal occurs at arrival, before the receiving Pod reserves any time. */
	response(id: number, at: number, sample?: Mark, privateDeadline?: number) {
		const wait = this.longestWait.get(id);
		this.longestWait.delete(id);
		const load = this.refused.get(id);
		if (!load) return;
		this.refused.delete(id);
		const { pad } = load;
		const loss = { kind: 'refused' as const, at, from: pad };
		if (!sample) {
			load.count.events.push({ at, pad, key: id, op: 'drop', loss, text: '#' + id + ' refused' });
			return;
		}
		sample.loss = loss;
		const name = this.card.pads[pad].name;
		sample.diagnosis = { pad, summary: name + ' · Pod refused #' + id };
		if (privateDeadline !== undefined) {
			const prior = wait
				? this.card.pads[wait.pad].name + ' queue ' + Number((wait.until - wait.at).toFixed(2)) + ' ms'
				: 'No earlier Pod wait';
			const left = Number((privateDeadline - at).toFixed(2));
			sample.text = prior + ' · ' + name + ' refused #' + id + ' with ' + left + ' ms left';
		} else {
			sample.text = name + ' · #' + id + ' refused · Too little time for a Pod to finish';
		}
		load.first ??= sample;
	}

	/** Prefer a measured capacity problem over a coincidental earlier
	 * fault only when this service explains most of the missing replies. */
	majority(misses: number) {
		for (const { count, first, pad } of this.loads.values()) {
			if (!first || count.refused * 2 <= misses) continue;
			const note = this.card.pads[pad].name + ' · ' + count.reached + ' arrived · ' +
				count.waited + ' waited · ' + count.refused + ' refused';
			return { first, note };
		}
	}

}
