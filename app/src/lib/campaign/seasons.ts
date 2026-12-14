import { scenarioTitle } from './series';
import type { Season, Forecast, Policy } from '../game/resources/portfolio';
import type { Chapter, ScenarioType } from './chapters';
import type { ServiceDemand } from '../game/resources/service-line';
export const servicesByChapter: Readonly<Partial<Record<string, ServiceDemand>>> = {
	'second-rush': { output: 'records', workerShare: 0.5, deadline: 4, cacheable: 0 },
	'hosting-bill': { output: 'records', workerShare: 0.6, deadline: 8, cacheable: 0 },
	'live-sports': {
		output: 'files',
		workerShare: 0.65,
		deadline: 1,
		cacheable: 0.7,
		pause: { first: 12, last: 14, hours: 1 },
	},
	'render-platform': {
		output: 'files',
		workerShare: 0.8,
		deadline: 6,
		cacheable: 0,
		pause: { first: 46, last: 65, hours: 3 },
	},
};
export interface CalendarChapter extends Chapter {
	type: ScenarioType;
	plans: Season[];
	policyFields?: readonly (keyof Policy)[];
	lesson: string;
	experiment: string;
}
const expected = (...waves: Forecast['waves']): Forecast => ({ name: 'Expected', waves });
const growth = expected([1, 4], [31, 6], [61, 9], [91, 16], [99, 9], [151, 12]);
const forecastSet = [
	growth,
	{
		name: 'Slow',
		waves: [
			[1, 4],
			[61, 6],
			[91, 12],
			[99, 6],
			[151, 8],
		],
	},
	{
		name: 'Rapid',
		waves: [
			[1, 4],
			[20, 7],
			[48, 11],
			[91, 18],
			[99, 12],
			[151, 15],
		],
	},
] satisfies Forecast[];
const plan = (
	days: number,
	budget: number,
	service: number,
	peak: number,
	length: number,
	...forecasts: Forecast[]
): Season => ({ days, budget, service, peak, length, forecasts });
const staff = (budget: number, forecasts = [growth]): Season => ({
	...plan(180, budget, 99, 91, 8, ...forecasts),
	delay: 110,
	failure: 130,
});
const campaignPolicies: Partial<Record<string, readonly (keyof Policy)[]>> = {
	'second-rush': ['minimum', 'idle', 'extra', 'start', 'duration', 'lead'],
	'hosting-bill': ['minimum', 'idle', 'covered', 'term', 'begin', 'renew'],
};
function entry(
	tier: Chapter['tier'],
	id: string,
	title: string,
	brief: string,
	lesson: string,
	experiment: string,
	plans: Season[],
	type: ScenarioType = 'Campaign',
): CalendarChapter {
	return {
		tier,
		id,
		...scenarioTitle(id, title),
		brief,
		lesson,
		experiment,
		plans,
		policyFields: campaignPolicies[id],
		type,
		workloads: plans.map((_, i) => id + '-season-' + (i + 1)),
	};
}
export const seasons = [
	entry(
		'Junior',
		'room-to-grow',
		'Room to grow',
		'Nova Box Office opens sales on day 4. Fans need seat maps before the best seats disappear.',
		'A Pod runs a copy of the app. A node is the machine it needs. Dynamic provisioning waits for demand. A ready node saves six hours in this exercise, but a new Pod still takes an hour to start.',
		'Measure first. Inspect day 4, then schedule four extra nodes six hours early. Compare lost demand. Use Fixed provisioning and raise the minimum replicas to 12 so the Pods can start before doors open and allow another hour of lead time.',
		[plan(7, 260, 99, 4, 2, expected([1, 2], [4, 6], [6, 2]))],
		'Tutorial',
	),
	entry(
		'Junior',
		'second-rush',
		'The second rush',
		'Lunchbox delivers meals. A second promotion follows a short lull. Keep both rushes moving on the same budget.',
		'Short delays release idle hosts sooner. A second spike can arrive while replacements are still booting.',
		'Compare zero and 24 hours of idle time. Compare starts and unmet demand on days 4 and 8.',
		[plan(14, 560, 98, 4, 3, expected([1, 2], [4, 7], [7, 2], [8, 7], [10, 2]))],
	),
	entry(
		'Junior',
		'buy-or-rent',
		'Buy or rent?',
		'Paper Kite Studio needs extra machines for a five-day trailer job. Then a new customer orders a whole series. Compare the costs of renting and buying.',
		'Small rentals boot in six hours. Buying costs 400 credits today, then one per day from delivery two weeks later. Both supply one host. A commitment discounts rent even though you pay on unused days.',
		'Measure the rental bill. Try zero hours of idle delay so rented hosts leave as soon as the job ends. For the long contract, order four small servers on day 1, keep dynamic provisioning on and lower the cloud minimum to zero after comparing the bill. Try a 90-day commitment instead.',
		[plan(30, 670, 98, 6, 5, expected([1, 2], [6, 6], [11, 2])), plan(90, 2400, 99, 1, 90, expected([1, 4]))],
		'Tutorial',
	),
	entry(
		'Junior',
		'hosting-bill',
		'The hosting bill',
		'Orbit Payroll closes its books every 30 days. Staff still need payslips while batches run.',
		'Base demand recurs every day. A contract covers a fixed amount each hour. Unused coverage expires each hour.',
		'Cover the quiet workload for 90 days. Compare that bill with a contract covering the peak.',
		[plan(90, 2000, 98, 26, 5, expected([1, 3], [26, 8], [31, 3], [56, 8], [61, 3], [86, 8]))],
	),
	entry(
		'Senior',
		'live-sports',
		'Build a live sports platform',
		'Northstar Sports expects a final on day 12. Overtime and a replay may extend the audience surge.',
		'The two forecasts agree on kickoff. They differ on when you can safely release the extra machines.',
		'Measure once. Switch from Expected to Overtime and check how many hosts are ready when the original schedule ends on day 15.',
		[
			plan(30, 1500, 99, 12, 3, expected([1, 4], [12, 16], [15, 4]), {
				name: 'Overtime',
				waves: [
					[1, 4],
					[12, 16],
					[18, 7],
					[22, 4],
				],
			}),
		],
	),
	entry(
		'Senior',
		'render-platform',
		'Build a rendering platform',
		'Kite Cloud serves two studios. One customer doubles its compute order halfway through the season.',
		'If you buy hardware, one machine goes offline for days 50–52. A failed large machine takes three equivalents out of service.',
		'Compare small and large purchases. Check the rental bill during delivery and the shortage after the failure.',
		[{ ...plan(90, 4700, 99, 46, 20, expected([1, 6], [46, 12], [66, 6])), failure: 50 }],
	),
	entry(
		'Staff',
		'capacity-plan',
		'The capacity plan',
		'You have six months to serve a growing company. Finance cuts the budget after the first forecast. Then sales changes the outlook.',
		'Hardware deliveries due on days 110–124 arrive on day 125. If you own machines, one goes offline on days 130–132.',
		'Compare an elastic fleet with a committed baseline. Look at unused coverage and the longest shortage before signing a longer contract.',
		[{ ...staff(15000), service: 99.8 }, staff(8500), staff(8900, forecastSet)],
	),
	entry(
		'Staff',
		'cloud-migration',
		'The cloud migration',
		'Atlas Archive needs a year of hosting while moving its customers in two waves. A supply delay and a server outage threaten the cutover.',
		'Every cloud equivalent serving data over the private link adds 2 cr per day. Owned machines keep costing money after customers move away.',
		'Compare an owned baseline with a fully leased year. Inspect the final renewal obligation.',
		[
			{
				...plan(365, 13200, 99.5, 121, 60, expected([1, 5], [60, 8], [121, 14], [181, 9], [250, 6])),
				delay: 15,
				failure: 152,
				transferRate: 2,
			},
		],
	),
];
export const seasonById = new Map(seasons.map((s) => [s.id, s]));
