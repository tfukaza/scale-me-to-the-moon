export { joins } from './join';
import { configure, fit, bench, Tape, type LineCard, type Feed, type StationPlan } from './line-core';
import { runFeed } from './line-feed';
import { type Port } from './fitting';
import type { Line } from './types';

export const names = ['Nose cone', 'Fins', 'Nozzle', 'Capsule', 'Fuel tank', 'Solar array'];
const pads = bench(
	['client', 'Launch dock'],
	['app', 'Node.js', 'nodejs'],
	['queue', 'RabbitMQ', 'rabbitmq'],
	['worker', 'Node.js worker', 'nodejs'],
	['store', 'PostgreSQL', 'postgresql'],
	['cache', 'CDN'],
);
function sieve(
	pad: number,
	field: 'distribute' | 'fetch',
	title: string,
	help: string,
	demand: number[],
): Port<StationPlan> {
	const symbols = names.map((name, i) => ({ name, part: i, reach: demand[i] }));
	const values = Array.from({ length: 2 ** symbols.length }, (_, bits) => {
		const selected = symbols.flatMap((_, i) => (bits & (1 << i) ? [i] : []));
		const value: [string, readonly number[]] = [selected.length + ' / ' + symbols.length, selected];
		return value;
	});
	return { ...fit(pad, field, title, help, ...values), symbols, reach: true };
}
export function packFilters(demand: number[]) {
	return [
		sieve(
			2,
			'distribute',
			'Pack on write',
			'Send each selected part to every linked box when the master changes. One insert takes 20 ms.',
			demand,
		),
		fit(
			1,
			'list',
			'Saved box',
			'Clone the customer’s prepacked box. Cloning the whole box takes one read.',
			['Skip box', false],
			['Clone box', true],
		),
		sieve(
			1,
			'fetch',
			'Add on read',
			'Clone these masters when a request arrives. Each lookup costs 10 ms. The newest fitting copy wins.',
			demand,
		),
	];
}
function order(
	title: string,
	goal: number,
	brief: string,
	lesson: string,
	start: number[],
	burst: number,
	demand: number[],
	writers: number[],
	limit: number,
): LineCard {
	const load: Feed = {
		mode: 'projection',
		duration: 6000,
		stock: names,
		load: { audiences: demand, writers, burst, refreshAfter: 900 },
	};
	return {
		cargo: 'parts',
		id: 'rocket-kits',
		goal,
		title,
		brief,
		lesson,
		start,
		pads,
		load,
		sockets: [
			...packFilters(demand),
			fit(
				5,
				'cache',
				'CDN',
				'Keep a shared copy for eight seconds. Purge removes the old copy when a master changes.',
				['Off', 'none'],
				['Keep 8 s', 'ttl'],
				['Purge', 'invalidate'],
			),
		],
		goals: [
			['onTime', 'Complete in 200 ms', 95, false, '%'],
			['writes', 'Box updates', limit, true],
			['longest', 'Slowest update', 500, true, 'ms'],
			['pending', 'Pending copies', 0, true],
		],
	};
}
const reach = [256, 16, 16, 16, 16, 16];
const quiet = order(
	'A single order',
	1,
	'Ship all six current parts in 200 ms. Only one crew orders. Each change reaches 16 boxes, or 256 for a nose cone. Allow at most ten box updates.',
	'With few requests, assembling on read saves work. The original in PostgreSQL survives each clone.',
	[63, 1, 0, 0],
	1,
	reach,
	[1, 0, 4],
	10,
);
const launch = order(
	'Launch window',
	2,
	'Eight crews order together. Fins, nose cones and tanks change in turn. Ship 95% of kits complete in 200 ms. Allow 40 box updates, each within 500 ms.',
	'Fan-out on write prepares boxes for many reads. Leaving the most widely shared part for request time avoids a burst of 256 updates.',
	[0, 0, 63, 0],
	8,
	reach,
	[1, 0, 4],
	40,
);
const surge = order(
	'A bigger fleet',
	2,
	'Seven crews return per wave. Tanks now fit 32 boxes. Check the 200 ms deadline and 40-update budget again.',
	'Cloning a popular master from a cache saves lookups. An old copy still has the wrong revision.',
	[62, 1, 1, 0],
	7,
	[256, 16, 16, 16, 32, 16],
	[1, 0, 4],
	40,
);
export const kits: Line<LineCard> = {
	cards: [quiet, launch],
	extra: new Map([[launch, surge]]),
	run(c, pins, seed) {
		const plan = configure(c, pins);
		const batch = c.load;
		if (batch.mode !== 'projection') throw Error('Expected a collection');
		const tape = new Tape(batch.duration);
		tape.fitted = c.pads.map((p) => (p.kind === 'cache' ? { offline: plan.cache === 'none' } : {}));
		runFeed(
			{
				...batch,
				load: { ...batch.load, order: 'slot', program: { key: 'slot', distribute: plan.distribute, fetch: plan.fetch } },
			},
			plan,
			seed,
			tape,
		);
		return tape.receipt(c.goals);
	},
};
