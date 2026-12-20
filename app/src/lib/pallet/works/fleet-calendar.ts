import { servicePlan } from '../../campaign/calendar-service';
import { seasonById, servicesByChapter } from '../../campaign/seasons';
import type { ServiceDemand } from '../../game/resources/service-line';
import {
	day,
	demandAt,
	hour,
	initialPolicy,
	portfolio,
	type Policy,
	type Season,
} from '../../game/resources/portfolio';
import { deck, fit, mount, positions } from './fitting';
import { Slip, type Fixture } from './fleet-model';
import { CalendarJournal } from './schedule-trace';
import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { pack } from './fleet-orders';
import type { Application } from './types';

type Controls = Policy & { workers: number };
type Reading = 'service' | 'delivered' | 'cost' | 'longest';
export interface CalendarCard extends Fixture<Controls, Reading> {
	kind: 'calendar';
	season: Season;
	demand?: ServiceDemand;
	/** Item stamped on one full lot of work. The installed line sets throughput. */
	lot?: number;
}

const pin = mount<Controls>();
const capacity = pin(
	2,
	'extra',
	'Extra hosts',
	'Add these rentals to the minimum during the scheduled wave. A rental costs 8 credits per day including startup.',
	positions([0, 2, 4, 5, 6]),
);
const lead = pin(
	2,
	'lead',
	'Start early',
	'Start leasing this many hours before day four. A host boots in six hours and each new Pod takes one more.',
	positions([0, 4, 6, 7, 8], ' h'),
);
const idle = pin(
	2,
	'idle',
	'Idle hold',
	'Keep spare cloud hosts for another wave or start releasing them. Billing continues through the drain.',
	positions([0, 6, 24, 25, 48], ' h'),
);
const minimum = pin(
	2,
	'minimum',
	'Rental floor',
	'Keep at least this many rental hosts even when purchased machines take over.',
	positions([0, 1, 2, 3, 4]),
);
const covered = pin(
	3,
	'covered',
	'Cover per hour',
	'A contract covers up to this many rented hosts each hour. Unused coverage expires. It supplies no machines.',
	positions([0, 2, 3, 4, 8]),
);
const term = pin(
	3,
	'term',
	'Term',
	'Pay for the whole term on a contract starting day one. The daily rate per host falls from 6 to 5 to 4 credits.',
	positions([30, 90, 180], ' d'),
);
const workers = pin(
	4,
	'workers',
	'Worker share',
	'Split ready capacity between Celery and the server platform. Ingress gets what remains. Compare accepted and published work.',
	positions([30, 40, 50, 60, 70], '%'),
);
const buy = pin(
	4,
	'buy',
	'Order hosts',
	'Order on day one. Each host costs 400 credits up front and 1 per day after delivery on day fifteen.',
	positions([0, 2, 3, 4, 6]),
);
const batch = deck(
	['client', 'Intake'],
	['app', 'Server platform', 'nodejs'],
	['worker', 'Rentals', 'node-cloud'],
	['store', 'Billing', 'terminal'],
	['worker', 'Celery', 'celery'],
);

function calendar(
	id: string,
	goal: number,
	title: string,
	brief: string,
	lesson: string,
	pads: CalendarCard['pads'],
	sockets: CalendarCard['sockets'],
	start: number[],
): CalendarCard {
	const season = seasonById.get(id)!.plans[goal - 1],
		demand = servicesByChapter[id];
	const targets: Array<CalendarCard['targets'][number]> = [['service', 'Served', season.service, false, '%']];
	if (demand) targets.push(['delivered', 'Published', season.service, false, '%']);
	targets.push(['longest', 'Longest shortage', 12, true, 'h'], ['cost', 'Total bill', season.budget, true, 'cr']);
	return { id, goal, title, brief, lesson, pads, sockets, start, targets, season, demand, kind: 'calendar' };
}
const hardware = deck(
	['client', 'Studio'],
	['app', 'Render farm', 'encoding-station'],
	['worker', 'Rentals', 'node-cloud'],
	['store', 'Billing', 'terminal'],
	['replica', 'Depot', 'node-server'],
);
const purchase = [minimum, idle, buy, covered, term];

export const calendarCards: CalendarCard[] = [
	calendar(
		'room-to-grow',
		1,
		'Doors on day four',
		'Nova needs two hosts normally and six on days four and five. Each host has space for two app Pods. Rent enough for the opening without exhausting the weekly grant.',
		'A warm host saves six hours. Check how many Pods were already serving when the rush began. A spare machine alone cannot answer a request.',
		deck(['client', 'Tickets'], ['app', 'Server platform', 'nodejs'], ['worker', 'Rentals', 'node-cloud'], ['store', 'Billing', 'terminal']),
		[
			capacity,
			lead,
			pin(
				2,
				'dynamic',
				'Rentals',
				'Fixed uses only the rental floor and timer. Dynamic also requests hosts for desired Pods.',
				[
					['Fixed', 0],
					['Dynamic', 1],
				],
			),
			pin(
				1,
				'replicas',
				'Base Pods',
				'Request at least this many app copies even before the rush. Each one needs a slot.',
				positions([4, 6, 8, 10, 12]),
			),
		],
		[0, 0, 1, 0],
	),
	calendar(
		'second-rush',
		1,
		'Lunch twice',
		'Lunchbox needs seven hosts on days 4–6 and 8–9, two otherwise. Workers need half the capacity. Fill orders within four hours through the quiet day.',
		'Compare the costs of an idle day and a second cold start. Accepting a request and publishing a completed order consume different parts of the fleet.',
		batch,
		[
			capacity,
			lead,
			pin(
				2,
				'duration',
				'Lease window',
				'Keep the extra fleet scheduled this many days starting day four, then apply the idle policy.',
				positions([2, 3, 4, 6, 8], ' d'),
			),
			idle,
			workers,
		],
		[0, 0, 1, 2, 2],
	),
	calendar(
		'buy-or-rent',
		1,
		'Five days of trailers',
		'Paper Kite needs two hosts for a month and four more on days 6–10. Rental hosts cost 8 credits a day. A purchased machine takes two weeks to arrive.',
		'Check when purchased machines arrived relative to the work. A short job can finish before a delivery. Idle hours after the rush still cost rent.',
		hardware,
		purchase,
		[2, 2, 0, 0, 0],
	),
	calendar(
		'buy-or-rent',
		2,
		'A season of episodes',
		'Four hosts must work every day for 90 days. Compare a rental at 8 credits per host per day with a contract or an order for machines.',
		'Long use can recover a purchase price. Rentals bridge the delivery delay. A contract discounts rented hours and leaves unused hours on the bill.',
		hardware,
		purchase,
		[2, 2, 0, 0, 0],
	),
	calendar(
		'hosting-bill',
		1,
		'Three paydays',
		'Payroll needs three hosts most days and eight on the last five days of each 30-day month. Batches need 60% of the work and must finish within eight hours.',
		'Compare the bill for the quiet hours against the price of paying for every peak hour in advance. Check delivery even when the API keeps up.',
		batch,
		[minimum, idle, covered, term, workers],
		[2, 2, 0, 0, 2],
	),
];

const amount = (n: number) => Number(n.toFixed(2));

interface Cohort {
	start: number;
	demand: number;
	pods: number;
	accepted: number;
	published: number;
	end: number;
}

/** The service measures divisible work. Show one part per whole lot, keep
 * fractional credit in the ledger and never credit work to a later order. */
class LotLedger {
	private readonly daily: Cohort[] = [];
	private readonly pending = new Map<number, Cohort>();
	private cumulative = 0;
	private biggestGap?: Cohort;
	private gap = 0;
	private current!: Cohort;
	constructor(
		private readonly slip: Slip,
		private readonly part: number,
		private readonly deadline?: number,
	) {}

	open(start: number, demand: number) {
		this.current = { start, demand, accepted: 0, published: 0, pods: 0, end: start + hour };
		this.pending.set(start / hour, this.current);
	}
	readonly publish = (arrival: number, hourNo: number, lots: number) => {
		const row = this.pending.get(arrival)!;
		row.published += lots;
		row.end = (hourNo + 1) * hour;
	};

	close(accepted: number, pods: number) {
		const order = this.current;
		order.pods = pods;
		order.accepted = accepted - this.cumulative;
		this.cumulative = accepted;
		if (this.deadline === undefined) order.published = order.accepted;
		const now = order.start + hour;
		for (const [id, row] of this.pending) {
			const due = row.start + ((this.deadline ?? 0) + 1) * hour;
			if (now < due && now < this.slip.duration) break;
			this.pending.delete(id);
			if (row.published + 1e-8 < row.demand) row.end = now;
			if (now >= due && row.accepted - row.published > this.gap + 1e-8) {
				this.gap = row.accepted - row.published;
				this.biggestGap = row;
			}
			const d = Math.floor(row.start / day);
			const other = this.daily[d];
			// A single sample per day. Maximize the shortfall using the unrounded observation.
			if (!other || row.demand - row.published > other.demand - other.published + 1e-8) this.daily[d] = row;
		}
	}

	report(cost: number, unused: number, idle: number) {
		if (this.biggestGap && !this.daily.includes(this.biggestGap)) this.daily.push(this.biggestGap);
		let peak = -Infinity;
		for (const row of this.daily) {
			const id = row.start / hour;
			const label = 'Day ' + (Math.floor(id / 24) + 1) + ' · hour ' + ((id % 24) + 1);
			const wanted = Array.from({ length: row.demand }, (_, i) => piece(this.part, i + 1));
			const actual = wanted.slice(0, Math.floor(row.published + 1e-8));
			const ok = actual.length === wanted.length;
			const shipment = this.deadline !== undefined;
			const text =
				label +
				' · ' +
				row.pods +
				' Pods · ' +
				amount(row.accepted) +
				'/' +
				row.demand +
				(shipment ? ' accepted · ' + amount(row.published) + ' published.' : ' lots finished.');
			const mark = this.slip.mark(row.end, shipment ? 4 : 1, ok ? 'reply' : 'drop', id, text, shipment ? 1 : 2);
			pack(
				mark,
				requestSlip(row.start, 'Create', 'Package', label, wanted),
				wanted,
				actual,
				ok ? 'Result' : 'Held',
			);
			if (shipment)
				mark.input = {
					label: 'Intake',
					text: amount(row.accepted) + ' lots accepted by the server platform. Each part represents a full lot.',
					order: inspectOrder(wanted, wanted.slice(0, Math.floor(row.accepted + 1e-8))).order,
				};
			if (row.accepted + 1e-8 < row.demand && !this.slip.focus.has('service')) {
				this.slip.focus.set('service', mark);
				this.slip.focus.set('longest', mark);
			}
			if (row === this.biggestGap || (!ok && !this.slip.focus.has('delivered')))
				this.slip.focus.set('delivered', mark);
			if (row.demand > peak) {
				peak = row.demand;
				this.slip.review = {
					box: mark,
					note:
						amount(cost) +
						' cr total · ' +
						amount(unused) +
						' unused coverage · ' +
						amount(idle) +
						' idle at list price · one part per full lot',
				};
			}
		}
	}
}

export function calendarRun(card: Application<CalendarCard>, pins: readonly number[], seed: number) {
	const { season, demand } = card;
	const { workers, ...policy } = fit<Controls>(
		{ ...initialPolicy, start: season.peak, duration: season.length, workers: 50 },
		card.sockets,
		pins,
	);
	const plan = demand
		? servicePlan(demand, { stages: ['Node.js', 'RabbitMQ', 'Celery', 'PostgreSQL'], workers, buffer: 8 })
		: undefined;
	const trial = portfolio(season, policy, seed, plan);
	const {
			run,
			fleets: [fleet],
		} = trial,
		s = new Slip(run.duration);
	// All Junior schedules have one forecast. The portfolio is the only source of
	// elapsed hours, bills, host starts, demand, published work and readiness.
	const waves = new Map(fleet.forecast.waves);
	const journal = new CalendarJournal();
	const lots = card.lot === undefined ? undefined : new LotLedger(s, card.lot, demand?.deadline);
	if (lots && fleet.flow) fleet.flow.onPublish = lots.publish;
	let previousPods = -1;
	if (policy.covered)
		s.mark(
			0,
			3,
			'write',
			policy.covered,
			'Contract begins for ' + policy.covered + ' hosts over ' + policy.term + ' days.',
		);
	let starts = 0,
		ready = -1,
		active = -1,
		delivered = 0,
		rentals = -1;
	while (!run.done) {
		const start = run.time,
			d = start / day + 1;
		const load = waves.get(d);
		if (load !== undefined) {
			s.mark(
				start,
				0,
				'read',
				d,
				'Day ' + d + (lots ? ' · order ' + load + ' lots per hour.' : ' · demand now needs ' + load + ' hosts.'),
			);
			s.mark(
				start,
				1,
				'read',
				d,
				lots && plan
					? 'At a balanced split each host handles ' + plan.line.throughput + ' lots per hour.'
					: 'Intake needs ' + load + ' host equivalents.',
				0,
			);
		}
		lots?.open(start, demandAt(fleet.forecast, Math.floor(start / day) + 1));
		run.step();
		journal.record(start, fleet);
		if (lots) {
			lots.close(fleet.accepted, fleet.running);
			if (fleet.running !== previousPods) {
				s.mark(start, 1, 'work', fleet.running, fleet.running + ' Pods serving this hour.', 2);
				previousPods = fleet.running;
			}
		}
		const at = run.time,
			report = fleet.report();
		if (report.starts > starts) {
			const count = report.starts - starts;
			s.mark(
				start,
				2,
				'wait',
				starts,
				count +
					(count === 1 ? ' rental began' : ' rentals began') +
					' booting. ' +
					report.starts +
					' starts so far.',
				1,
				Math.min(run.duration, start + 6 * hour),
			);
			starts = report.starts;
		}
		let available = 0;
		for (const host of fleet.hosts) if (host.phase === 'ready') available++;
		if (available !== rentals) {
			s.mark(
				start,
				2,
				available === 0 ? 'off' : 'work',
				available,
				'Ready rentals · ' + available + '. Startup takes six hours. Each Pod needs another hour.',
			);
			rentals = available;
		}
		if (at % day !== 0) continue;
		const r = fleet.history.at(-1)!;
		const date = 'Day ' + r.day + ' · ';
		if (r.incident)
			s.mark(at - day, 4, 'write', r.day, date + r.incident + ' · ' + r.owned + ' purchased hosts on site.', 3);
		if (r.ready !== ready || r.pods !== active || r.pending || r.starting || r.stopping) {
			s.mark(
				at,
				2,
				r.pending ? 'wait' : 'work',
				r.day,
				date +
					r.ready +
					' hosts ready at close. ' +
					r.pods +
					'/' +
					r.desired +
					' Pods running. Peak pending ' +
					r.pending +
					'.',
			);
			ready = r.ready;
			active = r.pods;
		}
		s.mark(
			at,
			1,
			r.missed ? 'drop' : 'reply',
			r.day,
			date + r.missed + '% unmet. ' + r.demand + ' host equivalents requested.',
			2,
		);
		if (fleet.flow) {
			const flow = fleet.flow.report();
			s.mark(
				at,
				4,
				flow.pending ? 'wait' : 'write',
				r.day,
				date +
					amount(flow.published - delivered) +
					(lots ? ' lots published. ' : ' host-hours published. ') +
					amount(flow.pending) +
					' still queued.',
				1,
			);
			delivered = flow.published;
		}
		s.mark(
			at,
			3,
			'write',
			r.day,
			date + r.cost + ' cr today. ' + r.unused + ' cr of coverage unused. ' + r.spent + ' cr spent.',
			2,
		);
	}
	const r = fleet.report();
	if (r.remaining)
		s.mark(
			run.time,
			3,
			'write',
			0,
			'Plus ' + amount(r.remaining) + ' cr due after the season on the signed contract.',
		);
	if (lots) {
		lots.report(r.cost, r.unused, r.idle);
		const bill = s.mark(
			run.time,
			3,
			'write',
			0,
			amount(r.cost) +
				' cr total · ' +
				amount(r.unused) +
				' unused coverage · ' +
				amount(r.idle) +
				' idle at list price',
		);
		bill.stage = 'Ledger';
		s.focus.set('cost', bill);
	}
	return s.receipt(card.targets, { ...trial.metrics(), delivered: fleet.flow?.report().delivered ?? 0 }, journal.fittings(card.pads));
}
