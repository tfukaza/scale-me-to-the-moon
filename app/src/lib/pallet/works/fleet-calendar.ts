import { servicePlan } from '../../campaign/calendar-service';
import { seasonById, servicesByChapter } from '../../campaign/seasons';
import type { ServiceDemand } from '../../game/resources/service-line';
import { day, hour, initialPolicy, portfolio, type Policy, type Season } from '../../game/resources/portfolio';
import { deck, fit, mount, positions } from './fitting';
import { Slip, type Fixture } from './fleet-model';

type Controls = Policy & { workers: number };
type Reading = 'service' | 'delivered' | 'cost' | 'longest';
export interface CalendarCard extends Fixture<Controls, Reading> {
	kind: 'calendar';
	season: Season;
	demand?: ServiceDemand;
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
	'Split ready capacity between Celery and Node.js. Ingress gets what remains. Compare accepted and published work.',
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
	['app', 'Node.js'],
	['worker', 'Rentals'],
	['store', 'Billing'],
	['worker', 'Celery'],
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
	['app', 'Render farm'],
	['worker', 'Rentals'],
	['store', 'Billing'],
	['replica', 'Depot'],
);
const purchase = [minimum, idle, buy, covered, term];

export const calendarCards: CalendarCard[] = [
	calendar(
		'room-to-grow',
		1,
		'Doors on day four',
		'Nova needs two hosts normally and six on days four and five. Each host has space for two app Pods. Rent enough for the opening without exhausting the weekly grant.',
		'A warm host saves six hours. Check how many Pods were already serving when the rush began. A spare machine alone cannot answer a request.',
		deck(['client', 'Tickets'], ['app', 'Node.js'], ['worker', 'Rentals'], ['store', 'Billing']),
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

export function calendarRun(card: CalendarCard, pins: readonly number[], seed: number) {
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
			s.mark(start, 0, 'read', d, 'Day ' + d + ' · demand now needs ' + load + ' hosts.');
			s.mark(start, 1, 'read', d, 'Intake needs ' + load + ' host equivalents.', 0);
		}
		run.step();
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
					' host-hours published. ' +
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
	return s.receipt(card.targets, { ...trial.metrics(), delivered: fleet.flow?.report().delivered ?? 0 });
}
