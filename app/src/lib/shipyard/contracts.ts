import type { Demand, Fault } from '../game/infrastructure/plan';
import type { LineFrame } from '../game/infrastructure/service-line';

// A revision is the handle shared by the durable row and its cached copies.
// Changing an asset or its name cannot change service, cache or grading.
export type Fins = 'blue' | 'orange';
export type Drawings = Readonly<Partial<Record<number, Fins>>>;
const sky: Drawings = { 1: 'blue', 2: 'orange' };
const finalSky: Drawings = { 1: 'orange' };
export interface Contract {
	drawings: Drawings;
	name: string;
	description: string;
	demand: Demand;
	target: number;
	budget: number;
	saves: number;
}
type Wave = [number, number, number, number?, 'db'?];
function traffic(duration: number, waves: Wave[], faults: Fault[] = [], edits = [1.2]): Demand {
	return {
		duration,
		prices: { 'on-demand': 8, reserved: 5 },
		faults,
		records: edits.map((at, i) => ({
			at,
			service: 'db',
			via: 'api',
			action: 'write',
			key: 'Sky',
			version: i + 1,
		})),
		requests: waves.map(([at, until, rate, version = 1, via = 'render']) => ({
			at,
			until,
			rate,
			service: 'api',
			via,
			key: 'Sky',
			deadline: 160,
			version,
		})),
	};
}
function revisionRush(until: number, faults: Fault[] = []) {
	return traffic(
		until + 1,
		[
			[2, 6, 8, 1, 'db'],
			[2, 6, 100],
			[7, until, 8, 2, 'db'],
			[7, until, 100, 2],
		],
		faults,
		[1.2, 6],
	);
}
const sold: Fault = { kind: 'shortage', target: 'West', at: 0, until: 10 };
const cut: Fault = { kind: 'zone', target: 'West/A', at: 12, until: 18 };
export const contracts: Contract[] = [
	{
		drawings: sky,
		name: 'Sky on file',
		description:
			'Sky’s blue fins arrive at 1.2 s. Save the drawing. From 2 s, 40 crews/s open the drawing. Return it in 160 ms. Find the gap in the fabric.',
		demand: traffic(10, [[2, 9, 40, 1, 'db']]),
		target: 99,
		budget: 8,
		saves: 1,
	},
	{
		drawings: sky,
		name: 'Print shop',
		description:
			'Keep 8 opens/s. Another 30 crews/s want to print Sky’s fins. A renderer reads the drawing and sends the print to a replicator.',
		demand: traffic(10, [
			[2, 9, 8, 1, 'db'],
			[2, 9, 30],
		]),
		target: 99,
		budget: 8,
		saves: 1,
	},
	{
		drawings: sky,
		name: 'One hot drawing',
		description: 'Keep 8 drawing reads/s. Now 100 crews/s ask for a print. The table can read about 60/s.',
		demand: traffic(10, [
			[2, 9, 8, 1, 'db'],
			[2, 9, 100],
		]),
		target: 99,
		budget: 8,
		saves: 1,
	},
	{
		drawings: sky,
		name: 'The wrong fins',
		description:
			'At 6 s Sky’s fins change to orange. From 7 s, all 8 opens and 100 prints/s must show the new fins.',
		demand: revisionRush(11),
		target: 99,
		budget: 9,
		saves: 2,
	},
	{
		drawings: sky,
		name: 'Dark archive',
		description:
			'Serve 8 opens and 100 prints/s through 24 s. Feed A cuts out at 12 s. Reboot starts at 18 s. Keep serving orange fins.',
		demand: revisionRush(24, [cut]),
		target: 99,
		budget: 15,
		saves: 2,
	},
	{
		drawings: finalSky,
		name: 'The broadcast',
		description:
			'Keep 8 opens/s. Sky is final. 40 prints/s at 2 s, 2,900 at 7 s and 5,600 at 10 s. No elastic rentals until 10 s. Each API or renderer handles 88/s.',
		demand: traffic(
			19,
			[
				[2, 18, 8, 1, 'db'],
				[2, 7, 40],
				[7, 10, 2900],
				[10, 18, 5600],
			],
			[sold],
		),
		target: 98,
		budget: 150,
		saves: 1,
	},
	{
		drawings: finalSky,
		name: 'Every launch site',
		description:
			'Keep 8 opens/s. Print for every pad. 40/s at 2 s · 3,000/s at 8 s · 5,600 at 13 s · 8,150 at 20 s · 10,500 at 25 s. Elastic rentals open at 10 s.',
		demand: traffic(
			34,
			[
				[2, 33, 8, 1, 'db'],
				[2, 8, 40],
				[8, 13, 3000],
				[13, 20, 5600],
				[20, 25, 8150],
				[25, 33, 10500],
			],
			[sold],
		),
		target: 98,
		budget: 410,
		saves: 1,
	},
];
export function checks(f: LineFrame, job: Contract) {
	return [
		{ name: 'Save receipts', value: f.writes, target: job.saves },
		{
			name: 'Correct replies in time',
			value: f.sent ? (100 * f.served) / f.sent : 0,
			target: job.target,
			unit: '%',
		},
		{ name: 'Rent', value: f.bill, target: job.budget, max: true, unit: 'cr' },
	];
}
export function result(f: LineFrame, job: Contract) {
	const { served, missed } = f;
	const decided = served + missed;
	const [saved, met, affordable] = checks(f, job).map((c) =>
		c.max ? c.value <= c.target + 1e-8 : c.value >= c.target,
	);
	return {
		met,
		affordable,
		saved,
		won: met && affordable && saved,
		score: decided ? (Math.floor((served * 10000) / decided) / 100).toFixed(2) + '%' : '—',
	};
}
