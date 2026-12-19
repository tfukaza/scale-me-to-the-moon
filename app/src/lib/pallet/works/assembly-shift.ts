import { clusterRun, type ClusterCard } from './fleet-cluster';
import { juniorFleet } from './junior-fleet';
import { profileGoal, type Scenario, type ScenarioGoal } from './scenario';

const [platform, burst] = juniorFleet.cards.filter((card): card is ClusterCard =>
	card.kind === 'cluster' && card.id === 'shared-machine',
);
if (platform?.shipment?.kind !== 'assembly' || burst?.shipment?.kind !== 'assembly')
	throw new Error('Missing Assembler board');
const parts = platform.shipment;
const id = 'assembly-shift';
const title = 'Assembly shift';
const crews = [
	{ id: 'crew-rae', name: 'Rae' }, { id: 'crew-sol', name: 'Sol' },
	{ id: 'flight', name: 'Kai' }, { id: 'draft', name: 'Iris' },
	{ id: 'crew-bo', name: 'Bo' }, { id: 'backup', name: 'Tao' },
	{ id: 'isolate', name: 'Paz' }, { id: 'pilot', name: 'Noa' },
	{ id: 'crew-uma', name: 'Uma' }, { id: 'crew-mina', name: 'Mina' },
];
function departures(count: number, due: number) {
	return [{ ...crews[0], leader: true, due }, ...crews.slice(1, count)];
}

function departure(
	base: ClusterCard,
	goal: number,
	name: string,
	brief: string,
	lesson: string,
	start: readonly number[],
	first: number,
	duration: number,
	arrivals: readonly [at: number, count: number][],
): ScenarioGoal {
	const count = arrivals.reduce((n, [, size]) => n + size, 0);
	const card: ClusterCard = {
		...base, id, goal, title: name, brief, lesson, start,
		promise: 'First by ' + first / 1000 + ' s · ' + count + ' by ' + duration + ' s',
		shipment: { ...parts, due: duration * 1000, customers: departures(count, first) },
		demand: {
			duration,
			jobs: arrivals.map(([at, count]) => ({
				at, count, service: base.plan.workloads[0].service, workMs: parts.contents.length * parts.msPerPart,
			})),
		},
		targets: [['first', 'First package', first, true, 'ms'], ['completed', 'Packages finished', count]],
	};
	return profileGoal(clusterRun, card);
}

export const assemblyShift: Scenario = {
	id, rank: 'Junior', title,
	premise: 'Fit container workers on one ten-slot host. Get the lead kit out and the fleet ready.',
	goals: [
		{
			...profileGoal(clusterRun, { ...platform, shipment: {
				...platform.shipment, customers: departures(1, platform.shipment.due),
			} }),
			title: 'One urgent launch',
			brief: 'One five-part kit arrives at 1 s. Each Pod runs one Assembler container and takes one whole kit. A slot takes 10 s, four take 5 s. Drag on Assembler to request Pods and on H1 to size each one. Ship by 6.1 s.',
			followup: 'A five-part kit arrives at 1 s. One Assembler container handles the whole kit. Give its Pod more slots to work faster.',
		},
		{
			...profileGoal(clusterRun, { ...burst, shipment: { ...burst.shipment, customers: crews } }),
			title: 'Ten launches',
			brief: 'Ten kits arrive at 1 s. All ten must ship by 12 s. Each Pod handles one kit at a time and must fit on H1. Compare the copies you requested with the workers that actually started.',
			followup: 'Ten kits at 1 s. Can enough workers fit on H1 to ship them all by 12 s?',
		},
		departure(platform, 3, 'A pair of departures',
			'Four kits arrive at 1 s. Get the leader out by 6.1 s, then ship the rest by 12 s. The same ten slots must cover both departures.',
			'The first receipt measures how soon a worker can finish one kit. The last includes time spent waiting for a free worker. A second wave can reuse the first wave’s slots.',
			[0, 4], 6100, 12, [[1, 4]]),
		departure(platform, 4, 'The late convoy',
			'One kit arrives at 1 s. Four more arrive at 7 s. Deliver the first by 8.1 s and all five by 15 s.',
			'Idle slots cannot work ahead on missing kits. The convoy needs enough workers free at 7 s, while the leader still needs a fast worker. Arrival times decide how much a spare slot helps.',
			[2, 1], 8100, 15, [[1, 1], [7, 4]]),
	],
};
