import type { Mark } from './types';
import { FeedService } from '../../factory/feed-service';
import { editions } from '../../construction/profiles';
import { bench, fit, type Feed, type Goal, type LineCard, type StationPlan, type Tape } from './line-core';

const desks = bench(
	['client', 'Readers'],
	['app', 'Node.js'],
	['queue', 'RabbitMQ'],
	['worker', 'Celery'],
	['store', 'PostgreSQL'],
);
const readList = fit(
	1,
	'list',
	'Read list',
	'Include saved story IDs for this reader. Merge by ID, newest first.',
	['Skip', false],
	['Include', true],
);
const local = [
	fit(
		2,
		'expandThrough',
		'On publish',
		'Sending copies costs one insert per follower. Originals always stay in PostgreSQL.',
		['Save only', 0],
		['Fan out', Infinity],
	),
	readList,
	fit(
		1,
		'readAbove',
		'Read authors',
		'Look up every followed author directly, or skip these reads.',
		['All', 0],
		['None', Infinity],
	),
];
const mixed = [
	fit(
		2,
		'expandThrough',
		'Send copies',
		'Each author below or equal to the limit sends one ID per follower. Each insert takes 20 ms.',
		['Off', 0],
		['≤ 8', 8],
		['≤ 16', 16],
		['≤ 32', 32],
		['All', Infinity],
	),
	readList,
	fit(
		1,
		'readAbove',
		'Read authors',
		'Fetch stories directly from followed authors above this follower count. Each lookup costs 10 ms.',
		['All', 0],
		['> 8', 8],
		['> 16', 16],
		['> 32', 32],
		['None', Infinity],
	),
	fit(
		4,
		'cache',
		'Author copy',
		'Redis holds shared author IDs for 8 s. Purging drops a copy when its author publishes.',
		['Off', 'none'],
		['8 s', 'ttl'],
		['Purge', 'invalidate'],
	),
];

function edition(
	index: number,
	title: string,
	goal: number,
	id: string,
	start: number[],
	lesson: string,
	budget: Goal[],
	cache = false,
): LineCard {
	const data = editions[index];
	const load: Feed = {
		mode: 'projection',
		duration: data.duration,
		load: {
			audiences: data.links.map((followers) => followers.length),
			writers: data.records.map((post) => post.row.group),
			burst: data.visits.filter((v) => v.at === data.visits[0].at).length,
			refreshAfter: data.visits.some((v) => v.at === data.visits[0].at + 900) ? 900 : undefined,
		},
	};
	return {
		id,
		goal,
		title,
		start,
		lesson,
		load,
		brief: data.brief + ' Serve 95% current within 200 ms.',
		pads: cache
			? bench(
					['client', 'Readers'],
					['app', 'Node.js'],
					['queue', 'RabbitMQ'],
					['worker', 'Celery'],
					['store', 'SQL + Redis'],
				)
			: desks,
		sockets: cache ? mixed : local,
		goals: [['onTime', 'Current in 200 ms', 95, false, '%'], ...budget, ['pending', 'Pending copies', 0, true]],
	};
}
const quiet: Goal = ['writes', 'List writes', 10, true];
const speed: Goal = ['longest', 'Slowest copy', 500, true, 'ms'];
export const readingList = [
	edition(
		0,
		'Quiet desks',
		1,
		'reading-list',
		[1, 1, 1],
		'One visit can afford eight author lookups. Preparing 16 lists per story pays even for readers who never visit.',
		[quiet],
	),
	edition(
		1,
		'Morning rush',
		2,
		'reading-list',
		[0, 0, 0],
		'Prepared lists shift work to publication. One lookup per visitor shortens the read queue, provided copies arrive before breakfast.',
		[speed],
	),
];
export const celebrity = [
	edition(
		2,
		'A guest from orbit',
		1,
		'celebrity',
		[4, 1, 4, 0],
		'One visitor can fetch both authors directly. Sending hundreds of copies instead keeps a local column waiting behind the dispatch from orbit.',
		[quiet],
		true,
	),
	edition(
		3,
		'Landing day',
		2,
		'celebrity',
		[0, 0, 0, 0],
		'The short lists fit the copy budget. Reading the large author directly avoids hundreds of inserts. Every author must still be covered on read.',
		[['writes', 'List writes', 40, true], speed],
		true,
	),
];

/** Observe the real service before its rolling traffic record expires. One slip per publication,
 * per example visit and per sampled worker handoff. The service still processes every subscriber. */
export function runFeed(batch: Feed, plan: StationPlan, seed: number, tape: Tape) {
	const model = new FeedService(
		{ nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		{
			input: 'readers',
			app: 'api',
			db: 'db',
			queue: 'broker',
			worker: 'worker',
			cache:
				plan.cache === 'none' ? undefined : { id: 'cache', ttl: 8000, invalidate: plan.cache === 'invalidate' },
		},
		{
			...batch.load,
			duration: batch.duration,
			first: 200,
			spacing: 1800,
			visitsAfter: 600,
			deadline: 200,
			pageSize: 10,
		},
		plan.expandThrough,
		{ list: plan.list, above: plan.readAbove },
		seed,
	);
	const traffic = model.floor().traffic;
	const starts = new Map<number, number>();
	const deliveries = new Map<number, number>();
	// Follow both ends of each sampled delivery, including the quiet readers.
	// An author ID can cover hundreds of copies, each with its own queue lifetime.
	const waiting = new Map<number, Mark>();
	const visibleReader = (key: number) => key < 16 || key % 16 === 15;
	const cacheWaves = new Set<number>();
	let wave = 0;
	for (let ms = 1000; ms <= batch.duration; ms += 1000) {
		model.advanceTo(ms);
		for (const event of model.events()) {
			const at = Math.round(event.at * 1000);
			if (event.at * 1000 === 200 + 1800 * wave) {
				const author = batch.load.writers[wave++];
				tape.record(at, 4, 'write', author, event.label, 1);
			}
		}
		for (const leg of traffic.legs) {
			if (leg.t0 < ms - 1000 || leg.t0 >= ms || leg.reply) continue;
			if (leg.kind === 'job' && visibleReader(Number(leg.key))) {
				const key = Number(leg.key);
				if (leg.to === 'broker') {
					const mark = tape.record(
						leg.t1,
						2,
						'wait',
						key,
						'Queue insert for reader ' + (key + 1),
						1,
						batch.duration,
					);
					if (mark) waiting.set(leg.id, mark);
				}
				if (leg.from === 'broker') {
					const queued = waiting.get(leg.id);
					if (queued) queued.until = leg.t0;
					waiting.delete(leg.id);
					const pickup = tape.record(leg.t1, 3, 'work', key, 'Insert for reader ' + (key + 1), 2, leg.t0 + 20);
					if (pickup) pickup.departed = leg.t0;
				}
			}
			if (leg.from === 'readers' && leg.kind === 'read') {
				starts.set(leg.id, leg.t0);
				tape.record(
					leg.t1,
					1,
					'read',
					Number(leg.key),
					'Reader ' + (Number(leg.key) + 1) + ' requests newest IDs',
					0,
				);
			}
			if (leg.to === 'cache' && !cacheWaves.has(leg.t0)) {
				cacheWaves.add(leg.t0);
				tape.record(
					leg.t1,
					4,
					leg.kind === 'read' ? 'read' : 'copy',
					Number(leg.key),
					'Redis · Author ' + (Number(leg.key) + 1),
					1,
				);
			}
		}
		for (const stay of traffic.stays) {
			if (stay.node !== 'db' || stay.end < ms - 1000 || stay.end >= ms || !Number.isFinite(stay.end)) continue;
			const key = Number(stay.key);
			if (stay.kind === 'job') {
				const count = (deliveries.get(key) ?? 0) + 1;
				deliveries.set(key, count);
				if (!visibleReader(key)) continue;
				tape.record(stay.end, 4, 'copy', key, 'Reader ' + (key + 1) + ' · Copy ' + count, 3);
			}
			if (stay.kind === 'read') {
				const work = (stay.end - stay.start) / 10;
				tape.record(
					stay.start,
					4,
					'read',
					key,
					work + ' lookups · Wait ' + Math.max(0, stay.start - stay.arrive) + ' ms',
					1,
					stay.end,
				);
			}
		}
		for (const leg of traffic.legs) {
			if (!leg.reply || leg.kind !== 'read' || leg.from !== 'readers' || leg.t1 < ms - 1000 || leg.t1 >= ms)
				continue;
			const sent = starts.get(leg.id);
			if (sent === undefined) continue;
			const example = model.evidence()[0].rows.find((row) => Number(row[0]) === sent);
			const last = Number(leg.key) === batch.load.burst - 1;
			const bad = last && example && example[1] !== example[2];
			const visible = new Set(example?.[2].split(', '));
			const missing = bad && example?.[1].split(', ').find((id) => !visible.has(id));
			const info =
				last && example
					? (missing ? ' · Missing story ' + missing : bad ? ' · Wrong order' : '') +
						' · IDs ' +
						(example[2] || 'none')
					: '';
			tape.record(
				leg.t1,
				0,
				bad || leg.t1 - sent > 200 ? 'drop' : 'reply',
				Number(leg.key),
				'Reader ' + (Number(leg.key) + 1) + ' · ' + (leg.t1 - sent) + ' ms' + info,
				1,
			);
		}
	}
	const result = model.metrics();
	tape.count('onTime', Math.round(result['Timely current lists (%)'] * 100) / 100);
	tape.count('writes', result['List writes']);
	tape.count('longest', result['Longest update (ms)']);
	tape.count('pending', result['Pending updates']);
}
