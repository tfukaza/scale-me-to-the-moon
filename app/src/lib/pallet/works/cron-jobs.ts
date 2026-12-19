import { piece, type Piece } from '../../game/resources/order';
import { deck, socket, type Port } from './fitting';
import { runRefresh, type RefreshCard, type Timers } from './scheduled-reads';
import type { Line } from './types';

const cone = piece(0, 'X'),
	nozzle = piece(2, 'B'),
	tank = piece(4, 'T');
const stock = [cone, nozzle, tank];
const labels = ['Cone X', 'Nozzle B', 'Tank T'];
const pin = socket<Timers>();
function terminal(pad: number, lane: 'a' | 'b'): Port<Timers>[] {
	const masks: [string, Piece[]][] = Array.from({ length: 1 << stock.length }, (_, mask) => {
		const parts = stock.filter((_, i) => mask & (1 << i));
		return [parts.length ? parts.map((p) => p.key).join('+') : 'Parked', parts];
	});
	return [
		{
			...pin(
				pad,
				lane,
				'Parcel',
				'Cron sends a Read parcel on a timer. Pick the stamps to fetch together from PostgreSQL. Empty parks this terminal. Both terminals share one Node.js worker. Redis gets the whole batch at once.',
				...masks,
			),
			symbols: stock.map((p, i) => ({ part: p.part, name: labels[i] })),
		},
		pin(
			pad,
			lane === 'a' ? 'firstA' : 'firstB',
			'First dispatch',
			'Each hop takes 4 ms. Per stamp, PostgreSQL reads in 3 ms and Redis writes or reads in 1 ms. Each machine handles one batch at a time.',
			['+0 ms', 0],
			['+150 ms', 150],
			['+300 ms', 300],
			['+450 ms', 450],
		),
		pin(
			pad,
			lane === 'a' ? 'everyA' : 'everyB',
			'Repeat',
			'Send again even if the last parcel is still running. Each parcel takes 60 ms plus 80 ms per stamp. The shift stops sending at 4,000 ms. All work counts.',
			['Every 500 ms', 500],
			['Every 1 s', 1000],
			['Every 2 s', 2000],
		),
	];
}
const pads = deck(
	['client', 'Crews'],
	['cache', 'Redis', 'redis'],
	['cron', 'Cron A'],
	['app', 'Node.js', 'nodejs'],
	['cron', 'Cron B'],
	['store', 'PostgreSQL', 'postgresql'],
);
const sockets = [...terminal(2, 'a'), ...terminal(4, 'b')];
const seconds = [0, 1000, 2000, 3000],
	halves = seconds.flatMap((s) => [s, s + 500]);
const revision = (parts: Piece[], n: number) => parts.map((p) => piece(p.part, p.key, n + 2));
const flight: RefreshCard = {
	id: 'cron-jobs',
	goal: 1,
	title: 'First flight',
	cargo: 'order',
	brief:
		'Cron sends stamped reads on a timer to fill Redis. Each second all three blueprints change at +100 ms. Crews ask for them at +550 ms. Serve 4 pickups with 1,320 ms of CPU. Each batch costs 60 ms + 80 per stamp.',
	lesson:
		'Cron fired without a customer. A single batch paid the setup cost once per round. The snapshot had to follow the edit and the whole batch had to reach Redis before pickup.',
	pads,
	sockets,
	start: [7, 0, 1, 0, 0, 1],
	stop: 4000,
	setup: 60,
	perPart: 80,
	object: 'Blueprint',
	initial: stock,
	updates: seconds.map((s, i) => ({ at: s + 100, parts: revision(stock, i) })),
	pickups: seconds.map((s, i) => ({ at: s + 550, want: revision(stock, i) })),
	goals: [
		['fresh', 'Current pickups', 4],
		['cpu', 'Worker time', 1320, true, 'ms'],
	],
};
const split: RefreshCard = {
	...flight,
	goal: 2,
	title: 'Split departures',
	brief:
		'Every 500 ms, nozzle B changes at +100 ms and crews ask at +370 ms. Every second, cone X and tank T change at +240 ms and crews ask at +600 ms. Keep Redis current for all 12 pickups with 2,080 ms of CPU.',
	lesson:
		'The nozzle needed more frequent refreshes. Sending slower parts on that timer made the nozzle wait and copied unchanged rows. Independent batches shared one worker.',
	start: [7, 1, 1, 0, 0, 1],
	updates: [
		...halves.map((s, i) => ({ at: s + 100, parts: revision([nozzle], i) })),
		...seconds.map((s, i) => ({ at: s + 240, parts: revision([cone, tank], i) })),
	],
	pickups: [
		...halves.map((s, i) => ({ at: s + 370, want: revision([nozzle], i) })),
		...seconds.map((s, i) => ({ at: s + 600, want: revision([cone, tank], i) })),
	],
	goals: [
		['fresh', 'Current pickups', 12],
		['cpu', 'Worker time', 2080, true, 'ms'],
	],
};
const inspection: RefreshCard = {
	...flight,
	goal: 3,
	title: 'The inspection log',
	object: 'Receipt',
	brief:
		'Poll job receipts. Cone X advances at +100 ms every second. Every 2 s nozzle B advances at +100 ms and tank T at +240 ms. Inspectors check X at +410 ms and B + T at +550 ms every second. Serve all 8 checks with 1,180 ms of CPU.',
	lesson:
		'Inspectors can reuse a receipt until the job advances. Grouping by update rate saves CPU. Grouping by release time can also work, even when the tank has to wait its turn. What matters is when the copy reaches Redis.',
	start: [2, 1, 0, 5, 2, 1],
	stages: new Map([
		['X', ['queued', 'forming', 'testing', 'packing', 'ready']],
		['B', ['queued', 'testing', 'ready']],
		['T', ['queued', 'filling', 'ready']],
	]),
	updates: [
		...seconds.map((s, i) => ({ at: s + 100, parts: revision([cone], i) })),
		...[0, 2000].flatMap((s, i) => [
			{ at: s + 100, parts: revision([nozzle], i) },
			{ at: s + 240, parts: revision([tank], i) },
		]),
	],
	pickups: seconds.flatMap((s, i) => [
		{ at: s + 410, want: revision([cone], i) },
		{ at: s + 550, want: revision([nozzle, tank], Math.floor(i / 2)) },
	]),
	goals: [
		['fresh', 'Current checks', 8],
		['cpu', 'Worker time', 1180, true, 'ms'],
	],
};
export const cronJobs: Line<RefreshCard> = { cards: [flight, split, inspection], run: runRefresh };
