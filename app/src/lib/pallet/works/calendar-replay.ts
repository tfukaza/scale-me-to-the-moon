import { day, hour, rates, type portfolio, type Season, type Policy } from '../../game/resources/portfolio';
import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { pack } from './fleet-orders';
import type { Fitted, Mark, Pad } from './types';

type Fleet = ReturnType<typeof portfolio>['fleets'][number];
/** The order and the capacity that actually served it, at the hourly close. */
export interface Cohort extends Readonly<Fleet['available']> {
	readonly at: number;
	readonly wanted: number;
	readonly served: number;
	readonly pods: number;
}

export interface ForecastRun {
	readonly name: string;
	readonly openings: readonly { date: number; at: number; wanted: number; shortage: number }[];
	readonly shifts: Cohort[];
	readonly orders: readonly Mark[];
	readonly fittings: Fitted[];
	/** Incurred charges at each hourly close, independent of changes in capacity. */
	readonly accrued: readonly number[];
	readonly bill: ReturnType<Fleet['report']>;
	readonly shortAtClose: number;
	readonly gap?: number;
}

export interface CalendarReplay {
	readonly season: Season;
	readonly part: number;
	readonly policy: Policy;
	readonly forecasts: ForecastRun[];
	readonly focus: number;
	readonly cost: number;
	readonly budget?: number;
	readonly minimumService?: number;
	readonly basis: 'Highest' | 'Mean';
	readonly dailyCover: number;
	readonly peakFloor: number;
	readonly delivery?: number;
	readonly upfront?: number;
	readonly shortageLimit?: number;
}

/** Sampled receipts and hourly replay both use this same packing contract.
 * An admitted lot can still miss publication on a buffered service. */
export function packLots(mark: Mark, at: number, label: string, part: number, wanted: number,
	published: number, admitted?: number) {
	const parts = Array.from({ length: wanted }, (_, i) => piece(part, i + 1));
	const filled = (amount: number) => parts.slice(0, Math.floor(amount + 1e-8));
	pack(mark, requestSlip(at, 'Create', 'Package', label, parts), parts,
		filled(published), published + 1e-8 >= wanted ? 'Result' : 'Held');
	if (admitted !== undefined) {
		mark.input = {
			label: 'Intake',
			text: Number(admitted.toFixed(2)) + ' admitted. A well shows one whole lot.',
			order: inspectOrder(parts, filled(admitted)).order,
		};
	}
	return mark;
}

/** Keep a change point for each distinct hourly order and fleet state.
 * The presentation can seek any forecast without advancing the clock. */
export class ContractJournal {
	private shifts: Cohort[] = [];
	private readonly accrued: number[] = [];
	get closes(): readonly Cohort[] { return this.shifts; }
	private short = 0;
	private readonly streaks: number[] = [];

	record(end: number, fleet: Fleet, wanted: number, served: number) {
		// Even hours with identical equipment and orders incur a fresh charge.
		this.accrued.push(fleet.accrued);
		const next = fleet.forecast.waves[this.streaks.length];
		if (next && end === waveStart(next[0])) {
			this.short = 0;
			this.streaks.push(0);
		}
		const wave = this.streaks.length - 1;
		this.short = served < wanted ? this.short + 1 : 0;
		this.streaks[wave] = Math.max(this.streaks[wave], this.short);
		const { ready, starting, owned, cooling, offline, warming, pending } = fleet.available;
		const pods = fleet.running;
		const last = this.shifts.at(-1);
		if (last && last.wanted === wanted && last.served === served && last.pods === pods &&
			last.ready === ready && last.owned === owned && last.starting === starting &&
			last.cooling === cooling && last.offline === offline &&
			last.warming === warming && last.pending === pending) return;
		this.shifts.push({ at: end, wanted, served, pods, ...fleet.available });
	}

	report(fleet: Fleet, fittings: Fitted[], forecast: number, part: number, pads: readonly Pad[]): ForecastRun {
		const from = pads.findIndex(p => p.kind === 'app');
		const pad = pads.findIndex(p => p.kind === 'client');
		const orders = this.shifts.map(row => {
			const text = fleet.forecast.name + ' · ' + row.pods + ' Pods · ' + row.served + '/' + row.wanted + ' served';
			const at = row.at - hour;
			return packLots({ at: row.at, key: at / hour, from, pad, forecast,
				op: row.served >= row.wanted ? 'reply' : 'drop', text, deliverySummary: text },
				at, fleet.forecast.name + ' · ' + hourLabel(row.at), part, row.wanted, row.served);
		});
		const openings = fleet.forecast.waves.map(([date, wanted], i) => ({
			date, at: waveStart(date), wanted, shortage: this.streaks[i],
		}));
		const bill = fleet.report();
		const { longestStart } = fleet.shortage;
		return {
			name: fleet.forecast.name, openings, shifts: this.shifts, accrued: this.accrued, orders, fittings,
			gap: longestStart === undefined ? undefined : (longestStart + 1) * hour,
			bill, shortAtClose: fleet.shortage.current,
		};
	}
}

export function contractRates(fleet: Fleet) {
	const p = fleet.p;
	return {
		dailyCover: rates[p.term] * p.covered,
		peakFloor: Math.min(p.maximum, p.minimum + p.extra),
		delivery: fleet.history.find(row => row.owned > 0)?.day,
	};
}

export function hourLabel(end: number) {
	const index = Math.max(0, Math.floor(end / hour) - 1);
	return 'Day ' + (Math.floor(index / 24) + 1) + ' · hour ' + (index % 24 + 1);
}

export function waveStart(date: number) {
	return (date - 1) * day + hour;
}
