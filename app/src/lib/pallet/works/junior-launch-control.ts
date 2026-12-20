import type { Demand, Fault, Infrastructure } from '../../game/infrastructure/plan';
import { clusterRun, type ClusterCard } from './fleet-cluster';
import { juniorFleet } from './junior-fleet';
import { profileGoal, type Scenario } from './scenario';

const id = 'launch-control';
const title = 'Launch control';

function installation(id: string) {
	const card = juniorFleet.cards.find((c) => c.id === id);
	if (card?.kind !== 'cluster' || card.shipment?.kind !== 'lookup')
		throw new Error('Expected a blueprint service for ' + id);
	return card;
}

// Use the two identical racks from the outage exercise. Only the contract
// on H2 changes. Every shift has the same four slots and the same controls.
const site = installation('keep-three');
const [h1, h2] = site.plan.hosts;
const plan: Infrastructure = { ...site.plan, hosts: [h1, { ...h2, purchase: 'on-demand' }] };
const [copies, spread, power] = site.sockets;
const [, auto, limit, lease, on, off] = installation('opening-night').sockets;
const sockets: ClusterCard['sockets'] = [
	{ ...copies, help: 'Drag across the server platform stamps to set the minimum. Each Pod needs one host slot and 1 s to start. Once ready, it serves about 88 Sky reads/s.' },
	{
		...spread,
		options: spread.options.slice(0, 2),
		parts: spread.parts.slice(0, 2),
		help: 'Pack fills a busy host first. Spread places copies on separate ready hosts when possible. A running Pod stays on its host.',
	},
	{ ...power, help: 'H1 always uses zone A. H2 can share its power or use an independent supply in B.' },
	{ ...auto, help: 'Follow load uses the previous second’s reads to request one Pod per 66 reads/s. After four quiet seconds, the controller can release extra Pods.' },
	{
		...limit,
		options: limit.options.slice(0, 3),
		parts: limit.parts.slice(0, 3),
		help: 'Follow load can ask for up to this many Pods in total. Base Pods are always requested. Each machine has two slots.',
	},
	{
		...lease,
		help: 'Warm starts ready. Timer starts at the set time. On demand starts when a Pod cannot fit. A cold H2 boots in 3 s. H2 costs 0.16 credits/s including boot and idle time.',
	},
	on,
	off,
];

interface ShiftPlan {
	title: string;
	brief: string;
	followup?: string;
	lesson: string;
	start: readonly number[];
	budget: number;
	service: number;
	duration: number;
	/** Half-open demand windows in seconds, at a constant read rate. */
	waves: [at: number, until: number, reads: number][];
	outage?: Fault;
}

const shifts: ShiftPlan[] = [
	{
		title: 'The first shift',
		followup: '150 crews/s want the Sky blueprint. Each Pod runs one Node.js container serving about 88 reads/s.',
		brief: 'From 2 to 15 s, crews request 150 Sky blueprints/s. Each Node.js Pod takes 1 s to start, uses one slot and serves about 88 reads/s. H1 and rental H2 have two slots each.',
		lesson: 'Check the returned Sky parts and the number of ready Pods. Several containers can serve different crews on one host, sharing its two slots.',
		start: [0, 0, 0, 0, 2, 2, 2, 0],
		budget: 1.4,
		service: 99,
		duration: 16,
		waves: [[2, 15, 150]],
	},
	{
		title: 'H1 loses power',
		followup: 'H1 goes dark at 6 s with 80 crews a second still asking for Sky.',
		brief: 'Serve 80 Sky reads/s from 2 to 15 s. H1 loses power at 6 s. Power returns at 12 s, then H1 needs 8 s to boot. Which Pods can still answer at 6 s?',
		lesson: 'The service can send a read to any ready Pod. Copies lost with H1 take time to replace, even with free slots elsewhere.',
		start: [1, 0, 0, 0, 2, 2, 2, 0],
		budget: 3.9,
		service: 99,
		duration: 16,
		waves: [[2, 15, 80]],
		outage: { kind: 'host', target: h1.id, at: 6, until: 12 },
	},
	{
		title: 'One power supply',
		followup: 'All of zone A fails at 6 s and demand doubles to 160 reads/s.',
		brief: 'Serve 160 Sky reads/s from 2 to 15 s. All of zone A loses power from 6 to 12 s. H1 uses A and needs 8 s to restart. Check both hosts when power fails.',
		lesson: 'Two machines on the same supply fail together. Even on an independent supply, one surviving Pod cannot answer 160 crews a second.',
		start: [1, 1, 0, 0, 2, 0, 2, 0],
		budget: 3.9,
		service: 99,
		duration: 16,
		waves: [[2, 15, 160]],
		outage: { kind: 'zone', target: h1.region + '/' + h1.zone, at: 6, until: 12 },
	},
	{
		title: 'Launch window',
		followup: 'Power is back. The rush lasts from 8 to 16 s and H2 bills for boot time.',
		brief: 'Sky reads jump from 40 to 320/s at 8 s and fall at 16 s. A cold H2 takes 3 s to boot, then Pods need 1 s. Rent runs during boot. Compare the first missed read with the bill.',
		lesson: 'A paid second of startup buys no replies yet. The lift in demand has a known start and end, so the timer can trade idle rent for readiness.',
		start: [3, 1, 1, 0, 2, 0, 2, 0],
		budget: 3.4,
		service: 99,
		duration: 20,
		waves: [[2, 8, 40], [8, 16, 320], [16, 19, 40]],
	},
	{
		title: 'Two countdowns',
		followup: 'Two countdowns start at 4 and 28 s, each with a 5 s rehearsal.',
		brief: 'At 4 s and 28 s, Sky demand rises from 40 to 140 reads/s for 5 s, then 320/s for 4 s. Follow load uses the previous second’s demand. A cold host and its Pods need 4 s.',
		lesson: 'The Pod controller requests copies. A waiting Pod can trigger a rental. During the lull, returning H2 saves credits at the cost of another boot before the next peak.',
		start: [3, 1, 1, 0, 2, 1, 1, 1],
		budget: 7,
		service: 96,
		duration: 43,
		waves: [[2, 4, 40], [4, 9, 140], [9, 13, 320], [13, 28, 40], [28, 33, 140], [33, 37, 320], [37, 42, 40]],
	},
	{
		title: 'Final clearance',
		followup: 'Zone A fails at 6 s. The biggest crowd arrives at 20 s.',
		brief: 'Zone A fails from 6 to 11 s. H1 in A then needs 8 s to boot. Sky reads rise from 40 to 160/s at 6 s and hit 320/s from 20 to 24 s. A cold H2 and its Pods need 4 s.',
		lesson: 'At the power cut, only copies already running on independent power can answer immediately. At peak demand the recovered host must also have time to start its Pods.',
		start: [1, 1, 1, 1, 2, 2, 1, 1],
		budget: 5.6,
		service: 99,
		duration: 26,
		waves: [[2, 6, 40], [6, 20, 160], [20, 24, 320], [24, 25, 40]],
		outage: { kind: 'zone', target: h1.region + '/' + h1.zone, at: 6, until: 11 },
	},
];

const deadline = 200;
export const launchControl: Scenario = {
	id,
	rank: 'Junior',
	title,
	premise: 'Nova crews need the nose cone, fins and nozzle from Sky within 200 ms. Kubernetes places each Node.js container in a Pod. Keep enough copies ready without wasting rent.',
	goals: shifts.map((shift, i) => {
		const { duration, waves, outage, service, budget, followup, ...story } = shift;
		const demand: Demand = {
			duration,
			requests: waves.map(([at, until, rate]) => ({
				at, until, rate, deadline, service: plan.workloads[0].service,
			})),
			faults: outage ? [outage] : [],
		};
		return profileGoal<ClusterCard>(clusterRun, {
			...site,
			...story,
			id,
			goal: i + 1,
			plan,
			sockets,
			demand,
			promise: service + '% in ' + deadline + ' ms · ' + budget + ' cr',
			targets: [
				['service', 'Within ' + deadline + ' ms', service, false, '%'],
				['cost', 'Cost', budget, true, 'cr'],
			],
		}, followup);
	}),
};
