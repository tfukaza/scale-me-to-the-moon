import { hour } from '../../game/resources/portfolio';
import { hourLabel, type CalendarReplay, type Cohort, type ForecastRun } from './calendar-replay';
import { ScheduleTrace } from './schedule-trace';
import { FlightTrace } from './flight-trace';
import type { ReplayPace } from './replay-pace';
import type { Mark, Pad } from './types';

export const detailSlowdown = 60;

export function closedHour(now: number) {
	return Math.floor(now / hour) * hour;
}

/** Select the last measured hour. Repeated rows share their packing
 * inspection, but never the address or timestamp of a different order. */
export function sampleIndex(log: ForecastRun, time: number) {
	return closeIndex(log.shifts, time);
}

export function closeIndex(shifts: readonly Cohort[], time: number) {
	let lo = 0, hi = shifts.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (shifts[mid].at <= time) lo = mid + 1;
		else hi = mid;
	}
	return lo - 1;
}

export class ForecastTrace {
	readonly schedules: (ScheduleTrace | undefined)[];
	readonly flights: FlightTrace;
	get preview() { return this.log.orders[0]; }
	current?: Cohort;
	reply?: Mark;

	constructor(readonly log: ForecastRun, index: number, marks: readonly Mark[], pace: ReplayPace) {
		this.schedules = log.fittings.map(f => f.schedule && new ScheduleTrace(f.schedule, pace));
		// The portfolio journal samples the first and worst order in a wave.
		// Light the return cable on actual changes as well, including recovery.
		const traffic = marks.filter(m => m.forecast === index && !m.order && m.from !== undefined);
		traffic.push(...this.log.orders);
		// An arrival glow must clear before the next hourly close.
		this.flights = new FlightTrace(traffic, pace, pace.screenAt(hour));
	}

	seek(now: number, slowdown: number) {
		for (const schedule of this.schedules) schedule?.seek(now, slowdown);
		this.flights.seek(now);
		const index = sampleIndex(this.log, now);
		this.current = this.log.shifts[index];
		this.reply = this.log.orders[index];
	}

	/** Address the selected hourly tray only on inspection. Playing a year
	 * does not allocate a new request or a parts array for every frame. */
	inspect(now: number) {
		const at = closedHour(now);
		const m = this.log.orders[sampleIndex(this.log, now)];
		if (!m?.request) return;
		const address = this.log.name + ' · ' + hourLabel(at);
		return { ...m, at, key: at / hour - 1, request: { ...m.request, at: at - hour, address } };
	}
}

export class FleetTrace {
	readonly tracks: ForecastTrace[];
	readonly press: number;
	readonly client: number;
	active: ForecastTrace;
	/** Detailed playback resolves one complete press cycle per hourly order.
	 * Normal year playback samples the slower overview to avoid strobing. */
	detailed = false;
	pressTime(now: number) {
		return this.detailed ? (now % hour) * 400 / hour : this.pace.screenAt(now);
	}
	constructor(calendar: CalendarReplay, marks: readonly Mark[], pads: readonly Pad[], private readonly pace: ReplayPace) {
		this.client = pads.findIndex(p => p.kind === 'client');
		this.press = pads.findIndex(p => p.equipment === 'pod-press');
		this.tracks = calendar.forecasts.map((log, i) =>
			new ForecastTrace(log, i, marks, pace));
		this.active = this.tracks[0];
	}

	seek(now: number, forecast: number) {
		this.active = this.tracks[forecast] ?? this.tracks[0];
		this.active.seek(now, this.detailed ? detailSlowdown : 1);
	}
}
