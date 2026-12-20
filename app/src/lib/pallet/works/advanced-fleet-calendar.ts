import { servicePlan, type Service } from '../../campaign/calendar-service';
import { seasonById, servicesByChapter } from '../../campaign/seasons';
import {
	day,
	hour,
	demandAt,
	initialPolicy,
	portfolio,
	type Policy,
	type Season,
} from '../../game/resources/portfolio';
import type { ServiceDemand } from '../../game/resources/service-line';
import { deck, fit, mount, positions } from './fitting';
import { Slip, type Fixture } from './fleet-model';
import { CalendarJournal } from './schedule-trace';
import { ContractJournal, contractRates, packLots } from './calendar-replay';
import type { Application, Mark } from './types';

type Operations = Policy & { edge: boolean; buffer: number; workers: number };
type Measure = 'service' | 'longest' | 'cost' | 'delivered' | 'purchase';
export interface Calendar extends Fixture<Operations, Measure> {
	kind: 'portfolio';
	/** Expose the hourly fleet, order book and per-forecast statement. */
	planner?: boolean;
	season: Season;
	demand?: ServiceDemand;
	part: number;
	idle: number;
}
const pin = mount<Operations>();
const coverage = pin(
	3,
	'covered',
	'Coverage',
	'Cover this many rental equivalents every hour, even when idle. A contract never boots a machine.',
	positions([0, 2, 4, 6, 12]),
);
const term = pin(
	3,
	'term',
	'Term',
	'Pay 6, 5 or 4 credits per covered equivalent per day for the full 30, 90 or 180 days.',
	positions([30, 90, 180], ' d'),
);
const minimum = pin(
	2,
	'minimum',
	'Warm floor',
	'Rent this many hosts continuously. A standard host costs 8 credits per day, including boot and shutdown.',
	positions([0, 2, 4, 6]),
);
const buffer = pin(
	4,
	'buffer',
	'RabbitMQ',
	'Hold these lots while workers are down. Unplugging the queue loses overflow. Each 128 spaces cost 1 credit per day.',
	positions([0, 4, 8, 16, 32, 64]),
);
const workers = pin(
	1,
	'workers',
	'FFmpeg share',
	'Give FFmpeg this percentage of ready capacity. The server platform takes the remainder. Track accepted work and published work separately.',
	positions([50, 65, 70, 80, 90], '%'),
);
const lead = pin(
	2,
	'lead',
	'Lead time',
	'Rent extra hosts this many hours early. Machines boot in 6 h, then new Pods take 1 h to start.',
	positions([0, 4, 6, 7, 8], ' h'),
);
const extra = pin(
	2,
	'extra',
	'Peak hosts',
	'Raise the warm floor by this many rentals during the scheduled peak.',
	positions([0, 4, 8, 12]),
);
const purchase = pin(
	4,
	'buy',
	'Buy hosts',
	'Order small machines for 400 credits each on day 1. Delivery normally takes 14 days. Operations cost 1 credit per day from delivery.',
	positions([0, 4, 6, 7, 9]),
);
const workforce = deck(
	['client', 'Crews'],
	['app', 'Server platform', 'nodejs'],
	['worker', 'Rentals', 'node-cloud'],
	['store', 'Billing', 'terminal'],
	['queue', 'RabbitMQ', 'rabbitmq'],
	['worker', 'FFmpeg', 'ffmpeg'],
);
const warehouse = deck(
	['client', 'Crews'],
	['app', 'Assembly', 'pod-press'],
	['worker', 'Rentals', 'node-cloud'],
	['store', 'Billing', 'terminal'],
	['replica', 'Hardware'],
);
const sports = [
	workers,
	buffer,
	minimum,
	extra,
	lead,
	pin(
		2,
		'dynamic',
		'Provision',
		'Fixed follows the schedule. Dynamic also rents for Pods waiting for space.',
		[
			['Fixed', 0],
			['Dynamic', 1],
		],
	),
	coverage,
	pin(
		5,
		'edge',
		'Cloudflare',
		'With Cloudflare, 70% of the intake work can use cached copies. FFmpeg still owes the complete launch package.',
		[
			['Direct', false],
			['Edge', true],
		],
	),
];
const studio = [workers, buffer, coverage, term, { ...purchase, pad: 2 }, minimum];
const planning = [
	minimum,
	pin(
		2,
		'maximum',
		'Rental limit',
		'This ceiling caps all rental requests, including scheduled additions. Watch Rapid growth for delays.',
		positions([10, 12, 16, 18]),
	),
	extra,
	lead,
	purchase,
	coverage,
	term,
];
const migration = [
	minimum,
	purchase,
	coverage,
	term,
	pin(
		3,
		'renew',
		'Auto-renew',
		'When coverage expires, sign the same term again. The entire remaining balance is due at close.',
		[
			['Off', 0],
			['On', 1],
		],
	),
];

function schedule(
	id: string,
	goal: number,
	sockets: Calendar['sockets'],
	start: number[],
	part: number,
	title: string,
	brief: string,
	lesson: string,
	idle = initialPolicy.idle,
): Calendar {
	const season = seasonById.get(id)!.plans[goal - 1];
	const demand = servicesByChapter[id];
	const targets: Calendar['targets'][number][] = [
		['service', demand ? 'Accepted' : 'Served', season.service, false, '%'],
	];
	if (demand) targets.push(['delivered', 'Published', season.service, false, '%']);
	const multi = season.forecasts.length > 1;
	targets.push(
		['longest', 'Longest shortage', 12, true, 'h'],
		['cost', multi ? (demand ? 'Highest bill' : 'Mean bill') : 'Total bill', season.budget, true, 'cr'],
	);
	return {
		id,
		goal,
		kind: 'portfolio',
		idle,
		cargo: 'order',
		season,
		demand,
		part,
		pads: demand ? workforce : warehouse,
		sockets,
		start,
		title,
		brief,
		lesson,
		targets,
	};
}
export const seniorCalendars = [
	schedule(
		'live-sports',
		1,
		sports,
		[0, 0, 1, 0, 0, 0, 0, 0],
		3,
		'Overtime',
		'Four capsule lots/h jump to 16 on day 12. The three-day peak could last six. Workers pause the first hour on days 12–14. Publish to S3 within 1 h. Both forecasts must fit the budget.',
		'RabbitMQ holds accepted lots while FFmpeg pauses. More workers can clear the queue faster, but leave less capacity for new arrivals. Scheduled rentals end on day 15 even during overtime.',
		0,
	),
	schedule(
		'render-platform',
		1,
		studio,
		[0, 2, 0, 0, 0, 1],
		5,
		'Two studios',
		'Assemble six array lots/h for 90 days, twelve on days 46–65. Workers stop for the first 3 h each peak day. Publish to S3 within 6 h. One owned host fails on days 50–52.',
		'At 80% worker share each host handles 1.35 lots/h. Compare rejected lots, those still waiting, and finished lots. A larger contract cannot absorb a queue overflow.',
	),
];
export const staffCalendars = [
	schedule(
		'capacity-plan',
		1,
		planning,
		[1, 3, 0, 0, 0, 0, 0],
		0,
		'Six months of growth',
		'Fill 4, 6, 9 and 12 cone lots/h as demand grows. Day 91 brings 16 lots/h for eight days. Keep service at 99.8%. Two Pods fit each host and deliver one lot/h together.',
		'At the rush, a machine can be ready while its new Pods are still starting. Compare unmet demand in the first hour with the count at day’s end.',
	),
	schedule(
		'capacity-plan',
		2,
		planning,
		[2, 3, 3, 3, 0, 0, 0],
		0,
		'The spending cut',
		'Same 180 days and eight-day peak. Finance cuts the budget to 8,500 credits. A purchased host goes offline on days 130–132. Each host delivers one cone lot/h.',
		'Rentals can bridge a purchase delay. Inspect the cost of retaining a rental floor and the contract hours paid while purchased hosts are serving.',
	),
	schedule(
		'capacity-plan',
		3,
		planning,
		[0, 0, 0, 0, 2, 1, 2],
		0,
		'Three sales forecasts',
		'Keep each 180-day forecast running. Peak demand is 12, 16 or 18 cone lots/h for eight days from day 91. The budget applies to the mean bill. Each forecast must meet service and shortage limits.',
		'The average bill can hide a severe shortage. Inspect the first missed lot during Rapid growth and the unused coverage under Slow growth.',
	),
	schedule(
		'cloud-migration',
		1,
		migration,
		[0, 3, 1, 2, 1],
		4,
		'A year of transfers',
		'Tank demand rises from 5 to 14 lots/h, then falls to 6. Hardware due on day 15 arrives on day 30. One owned host fails on days 152–154. Each rented equivalent serving data adds 2 credits/day for transfer.',
		'A renewal near the end of the year can leave months to pay. Compare transfer charges with expired unused coverage and the balance still due.',
	),
];

function planned(card: Application<Calendar>, pins: readonly number[], seed: number) {
	const { season, demand } = card;
	const { workers, buffer, edge, ...policy } = fit<Operations>(
		{
			...initialPolicy,
			start: season.peak,
			duration: season.length,
			idle: card.idle,
			workers: 50,
			buffer: 0,
			edge: false,
		},
		card.sockets,
		pins,
	);
	const stages: Service[] = ['Node.js'];
	if (buffer) stages.push('RabbitMQ');
	stages.push('FFmpeg', 'S3');
	if (edge) stages.push('Cloudflare');
	return portfolio(
		season,
		policy,
		seed,
		demand ? servicePlan(demand, { stages, workers, buffer }) : undefined,
	);
}

type Fleet = ReturnType<typeof portfolio>['fleets'][number];
function decimal(v: number) {
	return Number(v.toFixed(2));
}

interface OrderHour {
	wanted: number;
	accepted: number;
	published: number;
	pods: number;
	end: number;
}
interface Sample {
	origin: number;
	cohort: OrderHour;
	gap: number;
}

/** One real hourly cohort per demand wave, plus each wave's worst admission and publication gaps.
 * The service may split one lot over several hours. Only whole units fill the visible wells. */
class Lots {
	readonly journal = new CalendarJournal();
	readonly contract?: ContractJournal;
	private readonly due = new Map<number, OrderHour>();
	private accepted = 0;
	private wave = 0;
	private readonly samples = new Map<string, Sample>();
	private onset?: Sample;
	constructor(
		private fleet: Fleet,
		private card: Application<Calendar>,
		private slip: Slip,
	) {
		if (card.planner || card.pads.some(pad => pad.type === 'pod-press')) this.contract = new ContractJournal();
		if (fleet.flow)
			fleet.flow.onPublish = (origin, at, amount) => {
				const cohort = this.due.get(origin)!;
				cohort.published += amount;
				cohort.end = (at + 1) * hour;
			};
	}
	before(at: number) {
		const demand = demandAt(this.fleet.forecast, Math.floor(at / day) + 1);
		this.due.set(at / hour, { wanted: demand, accepted: 0, published: 0, pods: 0, end: at + hour });
	}
	after(at: number) {
		const f = this.fleet;
		const end = at + hour;
		// The host count and the lots it served belong to the same hourly close.
		this.journal.record(end, f);
		const row = this.due.get(at / hour)!;
		row.pods = f.running;
		row.accepted = f.accepted - this.accepted;
		this.accepted = f.accepted;
		this.contract?.record(end, f, row.wanted, row.accepted);
		if (!f.flow) row.published = row.accepted;
		// Keep the first actual order of a new shortage until it sets a
		// record. A buffered service can publish some of its lots later.
		if (f.shortage.current === 1) this.onset = { origin: at / hour, cohort: row, gap: 1 };
		if (this.onset && this.onset.origin === f.shortage.longestStart) {
			this.samples.set('longest', this.onset);
			this.onset = undefined;
		}
		const forecasts = f.forecast.waves;
		for (const [origin, cohort] of this.due) {
			const deadline = (origin + 1 + (this.card.demand?.deadline ?? 0)) * hour;
			if (end < deadline && end < this.slip.duration) break;
			this.due.delete(origin);
			if (cohort.published + 1e-8 < cohort.wanted) cohort.end = end;
			const date = Math.floor(origin / 24) + 1;
			while (this.wave + 1 < forecasts.length && forecasts[this.wave + 1][0] <= date) this.wave++;
			const keep = (metric: string, gap: number) => {
				const key = this.wave + metric;
				if (gap > (this.samples.get(key)?.gap ?? 0) + 1e-8) this.samples.set(key, { cohort, origin, gap });
			};
			keep('first', 1);
			keep('admit', cohort.wanted - cohort.accepted);
			keep('done', cohort.accepted - cohort.published);
		}
	}
	report(forecast: number) {
		const s = this.slip,
			f = this.fleet;
		const stamp = (...args: Parameters<Slip['mark']>) => {
			const mark = s.mark(...args);
			mark.forecast = forecast;
			return mark;
		};
		const name = f.forecast.name;
		const report = f.report();
		const nameplate = name + ' · ';
		for (const row of f.history) {
			const start = (row.day - 1) * day;
			if (row.incident)
				stamp(
					start + hour,
					f.flow ? 2 : 4,
					'work',
					row.day,
					nameplate + 'day ' + row.day + ' · ' + row.incident + '.',
				);
			if (row.starting || row.pending || row.stopping)
				stamp(
					start + day,
					2,
					'work',
					row.day,
					nameplate +
						'day ' +
						row.day +
						' · ' +
						row.ready +
						' ready at close · ' +
						row.pending +
						' peak pending Pods · ' +
						row.missed +
						'% unmet.',
					1,
				);
		}
		const seen = new Set<number>();
		let first: Mark | undefined, service: Mark | undefined, delivered: Mark | undefined, shortage: Mark | undefined;
		let deficit = 0,
			gap = 0;
		for (const { origin, cohort } of this.samples.values()) {
			const { wanted, accepted, published, pods, end } = cohort;
			if (seen.has(origin)) continue;
			seen.add(origin);
			const label = nameplate + 'day ' + (Math.floor(origin / 24) + 1) + ' · hour ' + ((origin % 24) + 1);
			const ok = published + 1e-8 >= wanted;
			const text =
				label +
				' · ' +
				pods +
				' Pods · ' +
				decimal(accepted) +
				'/' +
				wanted +
				(f.flow ? ' admitted · ' + decimal(published) + ' published.' : ' served.');
			const at = origin * hour;
			stamp(at, 1, 'read', origin, label + ' · ' + wanted + ' lots ordered.', 0);
			if (f.flow && accepted > published + 1e-8)
				stamp(
					at,
					4,
					'wait',
					origin,
					label + ' · ' + decimal(accepted - published) + ' admitted lots missed publication.',
					1,
					end,
				);
			const mark = packLots(
				stamp(end, 0, ok ? 'reply' : 'drop', origin, text, f.flow ? 5 : 1),
				at, label, this.card.part, wanted, published, f.flow ? accepted : undefined,
			);
			if (origin === f.shortage.longestStart) shortage = mark;
			if (wanted - accepted > deficit + 1e-8) {
				deficit = wanted - accepted;
				service = mark;
			}
			if (accepted - published > gap + 1e-8) {
				gap = accepted - published;
				delivered = mark;
			}
			if (!first || (ok && !first.slip?.complete)) first = mark;
		}
		const flow = f.flow?.report();
		const text =
			nameplate +
			Number(report.service.toFixed(4)) +
			'% served · ' +
			report.longest +
			' h longest shortage · ' +
			(flow
				? Number(flow.delivered.toFixed(4)) +
					'% published · ' +
					decimal(flow.rejected) +
					' rejected · ' +
					decimal(flow.expired) +
					' expired.'
				: '');
		const bill =
			nameplate +
			decimal(report.cost) +
			' cr · ' +
			decimal(report.transfer) +
			' transfer · ' +
			decimal(report.unused) +
			' unused · ' +
			decimal(report.remaining) +
			' outstanding.';
		stamp(s.duration, 1, 'work', 0, text);
		const ledger = stamp(s.duration, 3, 'write', 0, bill, 2);
		const fittings = this.journal.fittings(this.card.pads);
		if (this.contract && !this.card.planner) {
			const press = this.card.pads.findIndex(pad => pad.type === 'pod-press');
			if (press >= 0) fittings[press].pressHistory = this.contract.closes;
		}
		return {
			forecast: name,
			fittings,
			first: first!,
			service,
			shortage,
			missing: delivered ?? service,
			ledger,
			bill,
			report,
			delivered: flow?.delivered ?? 100,
		};
	}
}
export function runCalendar(card: Application<Calendar>, pins: readonly number[], seed: number) {
	const trial = planned(card, pins, seed);
	const { run, fleets } = trial;
	const slip = new Slip(run.duration);
	const ledgers = fleets.map((f) => new Lots(f, card, slip));
	while (!run.done) {
		const at = run.time;
		for (const l of ledgers) l.before(at);
		run.step();
		for (const l of ledgers) l.after(at);
	}
	const results = ledgers.map((l, i) => l.report(i));
	const metrics = trial.metrics();
	const expensive = results.reduce((a, b) => (a.report.cost > b.report.cost ? a : b));
	const cost = Math.round((card.demand ? expensive.report.cost : metrics.cost) * 1e7) / 1e7;
	const delivered = Math.min(...results.map((r) => r.delivered));
	const worst = results.find((r) => r.report.service === metrics.service);
	const longest = results.find((r) => r.report.longest === metrics.longest);
	const missing = results.find((r) => r.delivered === delivered);
	if (worst?.service) slip.focus.set('service', worst.service);
	if (longest?.shortage) slip.focus.set('longest', longest.shortage);
	if (missing?.missing) slip.focus.set('delivered', missing.missing);
	// A portfolio has one budget verdict. Keep each itemized bill, then
	// trace the same aggregate the player is graded on when the season ends.
	let bill = expensive.ledger;
	if (results.length > 1) {
		const basis = card.demand ? 'Highest' : 'Mean';
		const charges = results.map((r) => r.forecast + ' ' + decimal(r.report.cost));
		const summary = [basis + ' ' + decimal(cost) + ' cr', ...charges].join(' · ');
		bill = slip.mark(slip.duration, expensive.ledger.pad, 'work', 0, summary);
	}
	slip.focus.set('cost', bill);
	slip.review = { box: expensive.first, note: results.map((r) => r.bill).join(' ') };
	// The same forecast supplies the example shipment and the machines.
	// Keep the portfolio's mean or maximum in the graded ledger above.
	const purchase = expensive.report.purchase;
	const receipt = slip.receipt(card.targets, { ...metrics, cost, delivered, purchase }, expensive.fittings);
	if (card.planner) {
		const limit = (kind: Measure) => card.targets.find(t => t[0] === kind)?.[2];
		const missed = metrics.service < (limit('service') ?? 0) ? worst :
			metrics.longest > (limit('longest') ?? Infinity) ? longest : undefined;
		receipt.calendar = {
			cost, season: card.season, part: card.part, policy: fleets[0].p,
			budget: limit('cost'), minimumService: limit('service'), basis: card.demand ? 'Highest' : 'Mean',
			...contractRates(fleets[0]), upfront: limit('purchase'), shortageLimit: limit('longest'),
			focus: results.indexOf(missed ?? expensive),
			forecasts: ledgers.map((l, i) => l.contract!.report(fleets[i], results[i].fittings, i, card.part, card.pads)),
		};
	}
	return receipt;
}
