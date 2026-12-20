import type { Demand, Fault } from '../../game/infrastructure/plan';
import { deck, mount, positions } from './fitting';
import type { Fixture } from './fleet-model';
import { measureScale, type ScaleMetric, type ScalePolicy } from './scale-run';
import { profileGoal, type Scenario } from './scenario';

export interface ScaleCard extends Fixture<ScalePolicy, ScaleMetric> {
	kind: 'scale';
	demand: Demand;
}

const id = 'moonshot';
const pads = deck(['client', 'Crews'], ['app', 'Kubernetes', 'kube-service'], ['worker', 'Server platforms', 'api-host']);
const counts = [2, 4, 8, 16, 24, 32, 48, 64];
const pin = mount<ScalePolicy>();
const sockets = [
	pin(2, 'warm', 'Warm', 'Hosts ready from the start. Pay 0.08 cr/s each, even when idle. A Pod still needs 1 s to start.', positions([1, ...counts])),
	pin(2, 'reserved', 'Reserved', 'Extra places held through a shortage. Pay 0.05 cr/s each for the whole run. The hosts still need 3 s to boot.', positions([0, ...counts.slice(0, -1)])),
	pin(2, 'limit', 'Host limit', 'Total spaces for warm hosts, then reservations, then ordinary rentals. Each rental costs 0.08 cr/s while booting or running.', positions(counts)),
	pin(1, 'base', 'Base Pods', 'Copies requested from the start. Each Node.js Pod takes a whole host and serves about 88 schematics/s.', positions(counts)),
	pin(1, 'max', 'Max Pods', 'Kubernetes requests one Pod per 66 reads/s up to this cap. Base takes priority. Four lower readings start the scale-down.', positions(counts)),
	pin(1, 'zones', 'Zones', 'Spread the fleet over independent power supplies. A cut on supply A stops every Pod on A.', [['1', 1], ['2', 2], ['4', 4]]),
];

interface Release {
	title: string;
	followup: string;
	brief: string;
	lesson: string;
	duration: number;
	/** Half-open intervals in seconds, then schematic requests per second. */
	waves: [number, number, number][];
	faults?: Fault[];
	start: number[];
	served: number;
	peak: number;
	budget: number;
}

const shortage = (until: number): Fault => ({ kind: 'shortage', target: 'West', at: 0, until });
const launch: Release['waves'] = [
	[2, 5, 600], [5, 9, 1200], [9, 25, 120], [25, 31, 2800], [31, 38, 4600], [38, 39, 120],
];

const releases: Release[] = [
	{
		title: 'The first download',
		followup: '300 crews/s open Sky. One host fits one Node.js Pod serving about 88 reads/s.',
		brief: 'From 2 to 10 s the shops open 300 schematics/s. Two hosts are ready. Each Pod needs one host, takes 1 s to start and serves about 88 reads/s.',
		lesson: 'Compare ready hosts with ready Pods. A spare building cannot answer until Kubernetes starts a copy of the service there.',
		start: [1, 0, 0, 0, 0, 0],
		duration: 12,
		waves: [[2, 10, 300]],
		served: 99, peak: 290, budget: 4,
	},
	{
		title: 'The second line',
		followup: 'Demand doubles at 5 s. A reserved host costs less but takes 3 s to boot.',
		brief: 'Crews open 300 schematics/s from 2 s and 600/s from 5 to 13 s. A warm host costs 0.08 cr/s. A reservation costs 0.05 cr/s for the whole run, including time before boot.',
		lesson: 'Three seconds for a cold host and one for its Pod can fit before the second line opens. Compare when the request for capacity went out.',
		start: [2, 0, 1, 1, 1, 0],
		duration: 16,
		waves: [[2, 5, 300], [5, 13, 600], [13, 15, 120]],
		served: 99, peak: 590, budget: 9,
	},
	{
		title: 'Sold out',
		followup: 'Ordinary rentals sell out until 13 s. Reservations can still boot.',
		brief: '600 reads/s at 2 s grow to 1,200/s from 6 to 14 s. From 0 to 13 s only reserved hosts can boot. Already running machines stay on.',
		lesson: 'A reservation guarantees a place during a shortage. Early crews still need warm machines while the rest of the site boots.',
		start: [2, 2, 2, 2, 2, 0],
		duration: 20,
		waves: [[2, 6, 600], [6, 14, 1200], [14, 19, 180]],
		faults: [shortage(13)],
		served: 99, peak: 1180, budget: 22,
	},
	{
		title: 'A short broadcast',
		followup: 'Rentals return. The crowd peaks late, after a long lull.',
		brief: '300 reads/s from 2 s drop to 120/s at 6 s. The rehearsal draws 1,500/s at 23 s, then 2,400/s from 29 to 36 s. Ordinary hosts bill from boot until shutdown.',
		lesson: 'The rehearsal can trigger rentals for the broadcast. Use the bill to compare the cost of starting early with waiting through the lull.',
		start: [3, 3, 3, 3, 3, 0],
		duration: 38,
		waves: [[2, 6, 300], [6, 23, 120], [23, 29, 1500], [29, 36, 2400], [36, 37, 120]],
		served: 90, peak: 2300, budget: 55,
	},
	{
		title: 'The moon launch',
		followup: 'Crews get first access during a shortage. Public demand hits 4,600/s.',
		brief: '600/s at 2 s doubles at 5 s. No new ordinary rentals until 14 s. After a lull from 9 s, 2,800/s arrive at 25 s and 4,600/s from 31 to 38 s.',
		lesson: 'A record second can hide misses at the opening. Compare the first two surges with the moment the last row of buildings starts serving.',
		start: [3, 3, 5, 3, 5, 0],
		duration: 40,
		waves: launch,
		faults: [shortage(14)],
		served: 93, peak: 4500, budget: 101,
	},
	{
		title: 'A dark launch pad',
		followup: 'Same launch, tighter service. Every host on supply A loses power from 26 to 32 s.',
		brief: 'Keep the early crews through the rental shortage until 14 s. Demand jumps to 2,800/s at 25 s and 4,600/s at 31 s. Supply A fails from 26 to 32 s. More rent is approved.',
		lesson: 'Count the copies outside A at the cut. Independent power keeps them serving while replacement hosts boot and their Pods start.',
		start: [3, 5, 7, 5, 7, 0],
		duration: 40,
		waves: launch,
		faults: [shortage(14), { kind: 'zone', target: 'West/A', at: 26, until: 32 }],
		served: 96.5, peak: 4500, budget: 123,
	},
];

const deadline = 100;
export const scaleCourse: Scenario = {
	id,
	rank: 'Staff',
	title: 'Moonshot',
	premise: 'Nova crews need the Sky rocket schematic within 100 ms. Run the same Node.js service through the launch. Each building fits one Pod. Warm hosts cost 0.08 cr/s, reservations 0.05 cr/s even when idle.',
	goals: releases.map(({ title, brief, lesson, followup, duration, start, waves, faults, served, peak, budget }, i) =>
		profileGoal<ScaleCard>(measureScale, {
			id, goal: i + 1, kind: 'scale', title, brief, lesson,
			pads, sockets, links: [[0, 2], [1, 2]], cargo: 'order',
			start,
			promise: served + '% in ' + deadline + ' ms · ' + peak + '/s · ' + budget + ' cr',
			demand: {
				duration, prices: { 'on-demand': 8, reserved: 5 },
				requests: waves.map(([at, until, rate]) => ({ at, until, rate, deadline, service: 'web', version: 1 })),
				faults,
			},
			targets: [
				['served', 'Within ' + deadline + ' ms', served, false, '%'],
				['peak', 'Best second', peak, false, '/s'],
				['bill', 'Rent', budget, true, 'cr'],
			],
		}, followup),
	),
};
