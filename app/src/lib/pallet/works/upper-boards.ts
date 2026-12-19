import { piece } from '../../game/resources/order';
import { advancedFleet } from './advanced-fleet';
import { staffCalendars, type Calendar } from './advanced-fleet-calendar';
import { seniorClusters, type Cluster } from './advanced-fleet-cluster';
import { scenarioBoard } from './scenario';
import { staffAI } from './staff-ai';

const farm = seniorClusters.find((c) => c.id === 'overnight-farm' && c.goal === 2)!;
const paired: Cluster = {
	...farm,
	goal: 3,
	start: [1, 1, 1, 2, 1, 1, 2],
	demand: {
		...farm.demand,
		jobs: [
			...farm.demand.jobs!.filter((j) => j.service === 'video'),
			...[2, 4, 14, 16].map((at) => ({ at, count: 1, service: 'exports', workMs: 2000 })),
		],
	},
	lesson:
		'Four kits still need eight seconds of work. A scheduled worker takes one parcel and exits. Inspect the gap between the last two arrivals and the next worker start.',
};
export const pairedExports = scenarioBoard<Cluster>(advancedFleet.run, paired);
const spotScreening: Cluster = {
	...paired,
	goal: 4,
	start: [1, 1, 1, 2, 1, 2, 2],
	demand: { ...paired.demand, faults: [{ at: 6, until: 9, kind: 'spot', target: 'West' }] },
	targets: paired.targets.map((t) => t[0] === 'cost' ? ['cost', 'Lease', 7, true, 'cr'] : t),
	lesson:
		'A master finished before the interruption stays finished. Only work in flight returns to the queue. Compare the cost of uninterrupted service with the time left to restart.',
};
export const cheaperScreening = scenarioBoard<Cluster>(advancedFleet.run, spotScreening);
export const missingSecond = scenarioBoard<Cluster>(advancedFleet.run, {
	...spotScreening,
	goal: 5,
	start: [1, 0, 1, 2, 1, 2, 2],
	demand: {
		...spotScreening.demand,
		faults: [...spotScreening.demand.faults!, { kind: 'crash', target: 'agent', at: 9, until: 10 }],
	},
	targets: paired.targets.map((t) => t[0] === 'cost' ? ['cost', 'Lease', 8, true, 'cr'] : t),
	lesson:
		'The host logger takes a single slot. When it restarts, every reader on that host loses its log for a second. A sidecar records replies inside each reader Pod and needs its own slot.',
});

const computer = staffAI.cards.find((c) => c.id === 'llm-serving' && c.goal === 2)!;
function flightTest(goal: number, interval: number, loseSlot: boolean, lease: number, start: number[], lesson: string) {
	return scenarioBoard<typeof computer>(staffAI.run, {
		...computer,
		goal,
		start,
		lesson,
		load: {
			kind: 'inference',
			loseSlot,
			// Two nine-tank reports followed by two short cone questions in each wave.
			orders: Array.from({ length: 12 }, (_, i) => {
				const at = 100 + Math.floor(i / 4) * interval + (i % 4) * 100;
				const report = i % 4 < 2;
				return { at, stamp: piece(report ? 4 : 0, i + 1), amount: report ? 9 : 1 };
			}),
		},
		goals: [
			{ metric: 'Correct outcomes', threshold: 12 },
			{ metric: 'First token p95 (ms)', threshold: 800, maximum: true },
			{ metric: 'Chats', threshold: 6 },
			{ metric: 'Summaries', threshold: 6 },
			{ metric: 'Latency p95 (ms)', threshold: 1800, maximum: true },
			{ metric: 'Lease ($/hr)', threshold: lease, maximum: true },
		],
	});
}
export const rehearsal = flightTest(
	3, 2000, false, 23, [1, 0, 2, 1, 0],
	'Compare the end of one report with the start of the next wave. An idle slot reserved for one queue still costs as much as a busy one.',
);
export const liftoff = flightTest(
	4, 1000, true, 38, [0, 0, 2, 0, 0],
	'A cone can get its first token quickly while tank reports back up. A second route lets a free slot take waiting work. Watch which queue can borrow and which answers still occupy those slots.',
);

// Keep one warehouse for all four forecasts. The annual library board only
// had five controls. Its first four already exist on the six-month board.
const [growth, cut, forecasts, annual] = staffCalendars;
const contractSockets = [...growth.sockets, annual.sockets[4]];
function contract(card: Calendar, promise: string, budget: number, purchase?: number) {
	const targets: Calendar['targets'][number][] = card.targets.map(([metric, name, limit, ...rest]) =>
		[metric, name, metric === 'cost' ? budget : limit, ...rest]);
	if (purchase !== undefined) targets.push(['purchase', 'Up-front hardware', purchase, true, 'cr']);
	return scenarioBoard<Calendar>(advancedFleet.run, {
		...card, sockets: contractSockets, planner: true, targets, promise,
		season: { ...card.season, budget },
		start: card === annual ? [0, 3, 0, 0, 2, 1, 2, 0] : [...card.start, 0],
	});
}
export const contracts = [
	contract(growth, '99.8% · 15,000 cr · 1,600 up front', 15000, 1600),
	contract(cut, '99% · 8,500 cr · 1,600 up front', 8500, 1600),
	contract(forecasts, '99% · 7,750 mean · 2,400 up front', 7750, 2400),
	contract(annual, '99.5% · 12,600 cr over one year', 12600),
];
