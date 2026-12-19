import type { Demand, HostPlan } from '../../game/infrastructure/plan';
import { clusterRun, type ClusterCard } from './fleet-cluster';
import { juniorFleet } from './junior-fleet';
import { profileGoal, type Scenario } from './scenario';

// Keep the original two storage exercises as independent practice.
const [single, pair] = juniorFleet.cards.filter((card): card is ClusterCard =>
	card.kind === 'cluster' && card.shipment?.kind === 'row');
const id = 'recovery-line';
const slots = [1, 2];
const starts = ['warm', 1, 2, 3, 4, 'automatic'] as const;
const sockets: ClusterCard['sockets'] = [
	...single.sockets,
	{
		pad: 1, title: 'Writer size', templateUnits: slots,
		help: 'The scheduler reserves these slots for one PostgreSQL Pod wherever it starts. More slots let it serve more calls at once.',
		options: slots.map(n => n + (n === 1 ? ' slot' : ' slots')),
		parts: slots.map(units => ({ units })),
	},
	{
		pad: 3, title: 'H2 rental', leaseClock: starts,
		help: 'Warm starts ready. A timer starts a 3 s boot. Auto waits for a Pod without a host. H2 costs 0.16 credits per second, including boot and idle time.',
		options: starts.map(start => start === 'warm' ? 'Warm' : start === 'automatic' ? 'Auto' : start + ' s'),
		parts: starts.map(start => typeof start === 'number'
			? { start: 'scheduled', from: start }
			: { start: start === 'warm' ? 'always' : 'automatic' }),
	},
];
const rental: HostPlan = { ...pair.plan.hosts[1], purchase: 'on-demand' };
const spare = { ...pair, plan: { ...pair.plan, hosts: [pair.plan.hosts[0], rental] } };
const pickups: Demand = {
	...pair.demand,
	records: [
		{ at: 2, action: 'write', key: '17', service: 'db' },
		...Array.from({ length: 16 }, () => ({ at: 7, action: 'read' as const, key: '17', service: 'db' })),
		{ at: 7, action: 'write', key: '18', service: 'db' },
		{ at: 10, action: 'read', key: '18', service: 'db' },
	],
};

function shift(base: ClusterCard, goal: number, title: string, brief: string, lesson: string,
	start: number[], reads: number, budget: number, followup?: string) {
	return profileGoal<ClusterCard>(clusterRun, {
		...base, id, goal, title, brief, lesson, sockets, start,
		promise: reads + (reads === 1 ? ' pickup' : ' pickups') + ' · ' + budget + ' credits',
		targets: [['reads', 'Pickups', reads], ['cost', 'Cost', budget, true, 'cr']],
	}, followup);
}

export const recoveryLine: Scenario = {
	id, rank: 'Junior', title: 'Recovery line',
	premise: 'Luna Rescue saves capsule and solar array drawings for its pilots. A check confirms a save. A pickup needs both parts back.',
	goals: [
		shift(single, 1, 'Two interruptions',
			'Save kit 17 at 2 s. PostgreSQL restarts in its Pod at 4 s. Kubernetes replaces the Pod at 7 s. Find the drawing at 6 and 10 s. Watch the copper stack on H1.',
			single.lesson, [0, 1, 0, 0], 2, 2),
		shift(spare, 2, 'A powered spare',
			'Save kit 17 at 2 s. H1 loses power from 5 to 11 s. A pilot needs the kit at 8 s. H2 rents by the second. Its breaker sets its zone. The volume stays where it first mounted.',
			spare.lesson, [1, 1, 0, 0], 1, 3.4,
			'H1 loses power at 5 s. H2 joins the floor in B. Who can read the drawing at 8 s?'),
		shift({ ...spare, demand: pickups }, 3, 'The missing save',
			'H1 goes dark at 5 s. At 7 s, sixteen pickups for kit 17 and one save for kit 18 reach the spare together. Kit 18 must come back at 10 s. Each host has two slots. Set the writer size on the scheduler.',
			'The last pickup relied on the earlier save getting a connection. More slots let one writer handle more calls in parallel. The volume still belongs to one Pod.',
			[1, 0, 0, 0], 17, 3.4, 'Sixteen pickups at 7 s. A save arrives behind them. Can the next pilot collect that new kit?'),
		shift({ ...spare, demand: pickups }, 4, 'Pay by the second',
			'Keep all 17 pickups. H1 fails at 5 s. The rush arrives at 7 s. H2 bills 0.16 credits/s even while idle or booting. A cold host needs 3 s, then the Pod needs 1 s. When should the rental start?',
			'A cold rental can start before H1 fails. Paying for a few seconds of overlap gives the replacement time to boot and mount the disk.',
			[1, 0, 1, 0], 17, 3.1, 'Same cut and same pilots, with a smaller budget. H2 bills during its 3 s boot. A Pod needs another second.'),
	],
};
