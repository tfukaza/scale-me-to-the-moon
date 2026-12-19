import { day, hour, type Policy } from '../../game/resources/portfolio';
import { waveStart, type CalendarReplay, type Cohort, type ForecastRun } from './calendar-replay';
import { closedHour, sampleIndex } from './fleet-trace';

export type FleetPanel = 'orders' | 'rentals' | 'depot' | 'billing';

export interface FleetRecovery {
	readonly from: number;
	readonly at: number;
	readonly hours: number;
	readonly reason: string;
}

export interface FleetContractComparison {
	/** The chosen forecast's bill and the graded charge across the whole portfolio. */
	readonly cost: number;
	readonly priorCost?: number;
	readonly charge: number;
	readonly priorCharge?: number;
	readonly changedForecasts?: readonly number[];
}

export interface FleetComparison {
	readonly at: number;
	readonly current?: Cohort;
	readonly prior?: Cohort;
	/** Accrued through this close. Outstanding commitments belong in the final bill. */
	readonly spent?: number;
	readonly priorSpent?: number;
	readonly reason?: string;
	readonly recovery?: FleetRecovery;
	/** The last order is still short. No recovery was observed. */
	readonly unresolved?: { from: number; hours: number };
	/** Hours to full service from the same close under the previous policy. */
	readonly priorRecovery?: number;
	readonly contract?: FleetContractComparison;
}

function sameWorkload(a: CalendarReplay, b: CalendarReplay) {
	const left = a.season, right = b.season;
	if (a.part !== b.part || a.forecasts.length !== b.forecasts.length) return false;
	if (left === right) return true;
	return left.days === right.days && left.peak === right.peak &&
		left.length === right.length && left.failure === right.failure && left.delay === right.delay &&
		left.transferRate === right.transferRate && left.forecasts.length === right.forecasts.length &&
		left.forecasts.every(({ waves }, i) => {
			const other = right.forecasts[i].waves;
			return waves.length === other.length && waves.every(([date, demand], j) =>
				date === other[j][0] && demand === other[j][1]);
		});
}

/** Capacity can change without an order changing. Walk the union of
 * journal boundaries so equal totals cannot hide a different missed hour. */
function sameOrders(a: ForecastRun, b: ForecastRun) {
	let i = 0, j = 0;
	while (i < a.shifts.length || j < b.shifts.length) {
		const at = Math.min(a.shifts[i]?.at ?? Infinity, b.shifts[j]?.at ?? Infinity);
		if (a.shifts[i]?.at === at) i++;
		if (b.shifts[j]?.at === at) j++;
		const x = a.shifts[i - 1], y = b.shifts[j - 1];
		if (!x || !y || x.served !== y.served || x.wanted !== y.wanted) return false;
	}
	return true;
}

function shortage(row: Cohort, policy: Policy) {
	const reasons: string[] = [];
	if (row.offline) reasons.push('Owned host offline');
	const limit = policy.maximum * (policy.large ? 3 : 1);
	if (row.pending && row.ready - row.owned + row.starting >= limit && row.owned + limit < row.wanted)
		reasons.push('Rental cap reached');
	if (row.starting && row.ready < row.wanted) reasons.push('Rentals booting');
	if (row.warming) reasons.push(row.warming + (row.warming === 1 ? ' Pod starting' : ' Pods starting'));
	if (!reasons.length && row.pending) reasons.push('Pods waiting for hosts');
	if (!reasons.length && row.pods >= policy.maxPods && row.pods < 2 * row.wanted) reasons.push('Pod cap reached');
	return reasons.join(' · ') || 'Only part of the order filled';
}

function restored(row: Cohort, before: Cohort) {
	if (row.wanted < before.wanted && row.wanted <= before.served) return 'Demand fell to ' + row.wanted + ' lots/h';
	if (row.pods > before.pods) {
		if (row.offline) return 'Pods running with an owned host still offline';
		if (row.wanted < before.wanted) return 'More Pods running · demand fell';
		return 'More Pods running';
	}
	return 'Full service restored';
}

/** Find the first filled order, even if the shortage crosses a wave.
 * A lower order can end a shortage without a single new Pod. */
function recovery(run: ForecastRun, from: number): FleetRecovery | undefined {
	const i = sampleIndex(run, from);
	if (i < 0) return;
	for (let j = i; j < run.shifts.length; j++) {
		const row = run.shifts[j];
		if (row.served < row.wanted) continue;
		if (j === i) return { from, at: from, hours: 0, reason: 'Already filled' };
		return { from, at: row.at, hours: (row.at - from) / hour, reason: restored(row, run.shifts[j - 1]) };
	}
}

function comparisonHour(calendar: CalendarReplay, run: ForecastRun, prior?: ForecastRun) {
	const peak = waveStart(calendar.season.peak);
	if (!run.gap) return peak;
	const length = recovery(run, peak)?.hours;
	const before = prior?.shifts[sampleIndex(prior, run.gap)];
	const newlyMissed = before && before.served >= before.wanted;
	if (length !== undefined && run.bill.longest > length &&
		(newlyMissed || run.bill.longest > (calendar.shortageLimit ?? Infinity))) return run.gap;
	return peak;
}

function atClose(run: ForecastRun, at: number): Cohort | undefined {
	const sample = run.shifts[sampleIndex(run, at)];
	return sample && sample.at !== at ? { ...sample, at } : sample;
}

export function compareFleet(calendar: CalendarReplay, forecast: number, time: number,
	previous?: CalendarReplay, opening?: number): FleetComparison {
	const end = calendar.season.days * day;
	const at = Math.max(0, closedHour(Math.min(time, end)));
	const index = calendar.forecasts[forecast] ? forecast : 0;
	const run = calendar.forecasts[index];
	if (!at || !run) return { at };
	const priorCalendar = previous && sameWorkload(calendar, previous) ? previous : undefined;
	const old = priorCalendar?.forecasts[index];
	const current = atClose(run, at);
	const prior = old && atClose(old, at);
	const before = run.shifts[sampleIndex(run, at - hour)];
	const missed = before && before.served < before.wanted ? before :
		prior && prior.served < prior.wanted ? prior : undefined;
	const reason = current && current.served < current.wanted ? shortage(current, calendar.policy) :
		current && missed ? restored(current, missed) : undefined;
	const position = at / hour - 1;
	const now = { at, current, prior, reason, spent: run.accrued[position], priorSpent: old?.accrued[position] };
	if (at < end) return now;

	const from = opening !== undefined && opening >= hour && opening <= end ?
		closedHour(opening) : comparisonHour(calendar, run, old);
	const resolved = recovery(run, from);
	const changedForecasts = priorCalendar && calendar.forecasts.flatMap((log, i) =>
		sameOrders(log, priorCalendar.forecasts[i]) ? [] : [i]);
	const unresolved = run.shortAtClose
		? { from: end - (run.shortAtClose - 1) * hour, hours: run.shortAtClose }
		: undefined;
	return {
		...now,
		unresolved, recovery: !unresolved && resolved?.hours ? resolved : undefined,
		priorRecovery: old && recovery(old, from)?.hours,
		contract: {
			cost: run.bill.cost, priorCost: old?.bill.cost,
			charge: calendar.cost, priorCharge: priorCalendar?.cost,
			changedForecasts,
		},
	};
}
