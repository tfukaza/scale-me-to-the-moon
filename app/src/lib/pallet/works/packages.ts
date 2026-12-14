import { pairBy } from '../../game/resources/package-store';
import { packPage } from '../../game/resources/packing-slip';
import { messageHopMs } from '../../game/traffic';
import { configure, fit, bench, Tape, type LineCard, type Feed, type StationPlan } from './line-core';
import { runFeed } from './line-feed';
import { Trial } from './records-core';
import { socket, fit as fitPins, type Port } from './fitting';
import type { OrderCard, Receipt, Line } from './types';

const names = ['Nose cone', 'Fins', 'Nozzle', 'Capsule', 'Fuel tank', 'Solar array'];
const pads = bench(
	['client', 'Launch dock'],
	['app', 'Node.js'],
	['queue', 'RabbitMQ'],
	['worker', 'Celery'],
	['store', 'PostgreSQL'],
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
	return { ...fit(pad, field, title, help, ...values), symbols };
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
		tape.fitted = [{}, {}, {}, {}, {}, { offline: plan.cache === 'none' }];
		runFeed(
			{
				...batch,
				load: { ...batch.load, program: { key: 'slot', distribute: plan.distribute, fetch: plan.fetch } },
			},
			plan,
			seed,
			tape,
		);
		return tape.receipt(c.goals);
	},
};

type Pin = 'position' | 'stamp' | 'all';
interface Settings {
	left: Pin;
	right: Pin;
}
interface Piece {
	id: number;
	stamp: number;
	position: number;
}
interface JoinCard extends OrderCard {
	sockets: readonly Port<Settings>[];
	left: readonly Piece[];
	right: readonly Piece[];
	required: readonly (readonly [number, number])[];
}
const coupling = socket<Settings>();
const jaw = (side: 'left' | 'right', title: string) =>
	coupling(
		1,
		side,
		title,
		'The press connects every pair whose selected marks agree. Same stamp gives every part the same mark.',
		['Position', 'position'],
		['Same stamp', 'all'],
		['Connector', 'stamp'],
	);
const twin: JoinCard = {
	cargo: 'assemblies',
	id: 'rocket-kits',
	goal: 3,
	title: 'Twin engines',
	brief:
		'Fit one blue diamond and one gold circle engine. Tanks and nozzles arrive in different orders. Ship exactly the two matching pairs.',
	lesson:
		'An equality join compares a key from each input. Repeated keys can multiply the output. Arrival order cannot guarantee compatibility.',
	pads: bench(['client', 'Launch dock'], ['app', 'Node.js'], ['store', 'Tanks'], ['store', 'Nozzles']),
	sockets: [jaw('left', 'Tank key'), jaw('right', 'Nozzle key')],
	start: [0, 0],
	left: [
		{ id: 1, stamp: 0, position: 0 },
		{ id: 2, stamp: 1, position: 1 },
	],
	right: [
		{ id: 3, stamp: 1, position: 0 },
		{ id: 4, stamp: 0, position: 1 },
	],
	required: [
		[1, 4],
		[2, 3],
	],
};
function join(c: JoinCard, pins: readonly number[], seed: number): Receipt {
	const plan = configureJoin(c, pins);
	const trial = new Trial(seed);
	const pick = (p: Pin) => (item: Piece) => (p === 'all' ? 'constant' : p + '/' + item[p]);
	const pairs = pairBy(c.left, c.right, pick(plan.left), pick(plan.right));
	const attachments: { left: number; right: number }[] = [];
	const width = 1 + Math.max(...c.right.map((r) => r.id));
	const code = (a: number, b: number) => a * width + b;
	const expected = c.required.map(([l, r]) => code(l, r)),
		actual: number[] = [];
	const shape = (x: number) => (x ? 'gold circle' : 'blue diamond');
	trial.mark(0, 1, 'read', 0, 'Order two assemblies', 0);
	for (const [side, rows] of [c.left, c.right].entries())
		for (const part of rows) {
			const at = 12 + side * 14 + part.position * 36;
			const mark = trial.mark(
				at,
				2 + side,
				'read',
				part.id,
				'Clone ' + shape(part.stamp) + ' · position ' + (part.position + 1),
				1,
				at + 10,
			);
			mark.component = side ? 2 : 4;
			mark.connector = part.stamp;
			const loaded = trial.mark(
				at + 10 + messageHopMs,
				1,
				'work',
				part.id,
				(side ? 'Nozzle' : 'Tank') + ' · ' + shape(part.stamp),
				2 + side,
			);
			loaded.component = mark.component;
			loaded.connector = part.stamp;
		}
	for (const [i, { left, right }] of pairs.entries()) {
		const time = trial.lanes.reserve(1, 100, 40);
		trial.at(time, () => {
			const m = trial.mark(
				time,
				1,
				'work',
				i,
				'Tank ' + shape(left.stamp) + ' × nozzle ' + shape(right.stamp),
				undefined,
				time + 40,
			);
			m.pair = { left: left.stamp, right: right.stamp };
			attachments.push(m.pair);
			actual.push(code(left.id, right.id));
		});
	}
	const finish = 100 + messageHopMs + pairs.length * 40;
	trial.at(finish, () => {
		const matched = expected.filter((id) => actual.includes(id)).length;
		const reply = trial.mark(
			finish,
			0,
			'reply',
			0,
			matched +
				' correct pairs · ' +
				actual.length +
				' assembled · ' +
				(actual.length - matched) +
				' incompatible',
			1,
		);
		reply.assemblies = attachments;
		reply.slip = packPage(
			expected.slice().sort((a, b) => a - b),
			actual.slice().sort((a, b) => a - b),
			() => 'primary',
			finish,
			500,
		);
		trial.count('matched', matched);
		trial.count('wrong', actual.length - matched);
	});
	return trial.finish(
		[
			['matched', 'Matching pairs', expected.length],
			['wrong', 'Unwanted pairs', 0, true],
		],
		finish + 65,
	);
}

function configureJoin(card: JoinCard, pins: readonly number[]) {
	return fitPins<Settings>({ left: 'position', right: 'position' }, card.sockets, pins);
}
export const joins: Line<JoinCard> = { cards: [twin], run: join };
