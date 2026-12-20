import { roofWidth, roofTiles, origin, intake, reply, belt, roofGrid, fork, lookupGrid, defaultRoof } from '../../game/resources/node-program';
import type { Direction } from '../../game/resources/module-grid';
import { programPins, programSockets } from './roof-program';
import { profileGoal, type Scenario } from './scenario';
import type { Build, Line, OrderCard } from './types';
import { emptyBuild } from './build-graph';
import { kitPath, packPath, type KitCard } from './kit-path';
import { tableProgram } from './table-program';
import { depotRounds } from './depot-orders';
import { recipeProgram, type RecipeCard } from './recipe-program';
import { crafting, repairsLab, rushLab, type Layout, type Card } from './crafting';
import { kitLine } from './kit-line';
import { workClass, type LineCard, type StationPlan } from './line-core';

// A customer keeps one installation. Each measurement replaces the workload
// and promises, while its equipment and pin order stay compatible.
interface Round<T extends OrderCard> {
	card: T;
	followup?: string;
}
function scenario<T extends OrderCard>(
	id: string, title: string, premise: string, line: Line<T>, rounds: readonly Round<T>[], saveId = id,
): Scenario {
	return {
		id, rank: 'New Grad', title, premise,
		goals: rounds.map(({ card, followup }, i) =>
			profileGoal<T>(line.run, { ...card, id: saveId, goal: i + 1 }, followup)),
	};
}
function profile<T extends OrderCard>(line: Line<T>, id: string, goal = 1) {
	const card = line.cards.find(c => c.id === id && c.goal === goal);
	if (!card) throw new Error('Missing workshop profile ' + id + '/' + goal);
	return card;
}

const rae = { id: 'p1', name: 'Rae', subject: 'kit 1' };
const nozzle = profile(kitPath, 'first-server');
const local = profile(kitPath, 'guestbook');
const handoff = kitPath.extra!.get(local)!;
const launch = profile(kitPath, 'catalog');
const bell = profile(kitPath, 'catalog', 2);
const lanes = launch.sockets[0];
// The launch dock stands on the starting platform. The player places any
// number of Node.js platforms, PostgreSQL servers and load balancers and
// runs fibers between them. Wiring alone decides the request path: the dock
// feeds a load balancer or one Node.js, the balancer takes turns between the
// platforms wired to it, and a platform wired to PostgreSQL shares its rows.
// A platform without that fiber needs a SQLite file fitted on it.
const palette: KitCard['palette'] = [
	{ type: 'nodejs', kind: 'app', name: 'Server platform' },
	{ type: 'postgresql', kind: 'store', name: 'PostgreSQL' },
	{ type: 'nginx', kind: 'app', name: 'Load balancer' },
];
const serviceParts: KitCard['sockets'] = [
	{
		...lanes, building: 'postgresql', dialLabel: true,
		help: 'Each lane runs one query at a time and adds 3 credits. Every rented PostgreSQL server pays for its lanes.',
	},
];
// Every server platform carries its own modules (`PlacedBuilding.roof`), so
// the card has no shared program sockets. `roof` keeps the module speed.
const roof = { offset: serviceParts.length, width: roofWidth, speed: 4 };
const shop = { pads: [handoff.pads[0]], palette, sockets: serviceParts, roof, fixed: { api: 2 }, links: undefined };
// A platform that sends every tray to its Call: In → Belt → Call, with a
// Reply under each return well.
const served = roofGrid({ 1: origin, 4: { kind: 'in', direction: 0 }, 5: belt(3), 6: reply, 7: reply });
// Starting constructions. Buildings with a null site are seated by the floor.
// Host order is placement order: the first platform is host 1 in an outage.
const dock = { id: 0, type: 'dock', site: { x: 0, y: 0 } } as const;
const node = (id: number) => ({ id, type: 'nodejs', site: null, size: defaultRoof, roof: served, sqlite: true } as const);
const balancedPair: Build = {
	buildings: [dock, node(1), node(2), { id: 3, type: 'nginx', site: null }],
	cables: [{ a: 0, b: 3 }, { a: 3, b: 1 }, { a: 3, b: 2 }],
};
const sharedRows: Build = {
	buildings: [...balancedPair.buildings, { id: 4, type: 'postgresql', site: null }],
	cables: [...balancedPair.cables, { a: 1, b: 4 }, { a: 2, b: 4 }],
};
// Keep kit 1 for Rae. Each later crew asks for a different unedited kit.
// Packing regenerates the stamps and shelf contents for these new IDs.
function busyDay(batch: KitCard, settings: number[], promise: string, brief: string, budget = 14) {
	const requests = [
		...local.load.requests,
		...batch.load.requests.map(r => ({ ...r, key: r.key + 1, at: r.at + 250 })),
	];
	return packPath({
		...batch, ...shop, start: settings, startBuild: sharedRows, promise, brief,
		load: { ...handoff.load, outages: undefined, requests },
		callers: [...local.load.requests.map(() => rae),
			...requests.slice(local.load.requests.length).map(({ key }, i) => ({
				id: 'crew-' + i, name: 'Crew ' + (i + 1), subject: 'kit ' + (key + 1),
			}))],
		check: [{ metric: 'good', target: requests.length }, { metric: 'budget', target: budget, max: true }],
	});
}
const service = scenario('kit-service', 'Learn the Basics',
	'New to Scale Me to the Moon? This tutorial teaches the basics of the game: build a small backend, run it and make sure every rocket crew gets the right parts.',
	kitPath, [
		{ followup: 'Save the nozzle. Return two matching copies.', card: {
			...nozzle, ...shop, callers: nozzle.load.requests.map(() => rae), fixed: { api: 2 }, load: nozzle.load,
			title: 'The night shift', promise: '3 trips · 80 ms each · no rental',
			brief: 'Place a server platform, run a fiber from the launch dock and fit its modules. Fit SQLite so the platform has a local file. One loaded tray brings a nozzle and two empty trays request copies. Every tray must reach Call before Reply.',
			lesson: 'One local file held the new nozzle for both pickups. The receipt confirmed the save. The copies showed which revision the crew could actually read.',
			start: [0], startBuild: emptyBuild(),
			check: [{ metric: 'good', target: 3 }, { metric: 'rent', target: 0, max: true }],
		} },
		{ followup: 'A rolling deploy. Save on one platform, pick up on the other.', card: {
			...handoff, ...shop, callers: handoff.load.requests.map(() => rae), start: [0], startBuild: balancedPair,
			promise: 'Save on one · read on the other · 70 ms each · 11 cr',
			brief: 'Both server platforms start with fins. A rolling deploy restarts Server platform 2 until 60 ms, so Server platform takes the save. Server platform then restarts at 70 ms, so the pickup, 90 ms later, must go to Server platform 2. Return the new part within 70 ms per trip. The platforms cost 8 credits together, plus 3 per disk lane. Spend at most 11.',
			check: [{ metric: 'good', target: 2 }, { metric: 'budget', target: 11, max: true }],
		} },
		{ followup: 'After pickup, 12 crews arrive 15 ms apart.', card: busyDay(launch, [0],
			'14 trips · 90 ms each · 14 cr',
			'Repeat the save and the pickup on the second platform. Then twelve crews order different kits 15 ms apart. Serve all 14 trips within 90 ms each. The hosts cost 8 credits together and each disk lane costs 3. Spend at most 14.') },
		{ followup: 'After pickup, 20 crews arrive together.', card: busyDay(bell, [1],
			'22 trips · 350 ms each · 16 cr',
			'Keep the handoff working. Then twenty crews arrive together. Serve every trip within 350 ms and spend at most 16 credits. Each server platform costs 4 and each disk lane 3. Watch where the trays wait: on a platform, or on disk?', 16) },
	], 'kit-service-platforms');

const depot = scenario('blueprint-depot', 'The blueprint depot',
	'Find the newest cones that fit a pilot’s engine. Decide what PostgreSQL should return and what the server platform can check on the belt.',
	tableProgram, depotRounds, 'blueprint-depot-roof');

const press = repairsLab.cards[0];
const pressRoof = { offset: press.sockets.length, width: roofWidth, speed: 4, options: { pack: true, showSettings: true } };
const pressSockets = [...press.sockets, ...programSockets<Layout>(1, roofTiles, undefined, pressRoof.options)];
const assembly = roofGrid({ 0: origin, 4: intake, 5: { kind: 'pack', direction: 1 }, 9: reply });
function launchCrew(c: Card, fields: number[], limits: RecipeCard['limits'], brief: string, grid = assembly): RecipeCard {
	const { id, goal, pads, stock, orders, spares, changes, launchAt, editAt, title, lesson } = c;
	const promise = 'Save ' + limits.save + ' ms' + (spares ? ' · Spares ' + limits.spare + ' ms' : '') +
		' · Rockets ' + limits.rocket + ' ms';
	return {
		id, goal, title, lesson, pads, stock, orders, spares, changes, launchAt, editAt, limits, promise,
		brief: brief + ' Every pickup needs the revision.',
		cargo: 'order', links: [[0, 1], [1, 2]], sockets: pressSockets, roof: pressRoof,
		start: [...fields, ...programPins(grid, undefined, pressRoof.options)],
	};
}
const rockets = scenario('launch-crews', 'Six launch crews',
	'Build a library for six launch crews. Each rocket pairs a cone with an engine. Each engine pairs a tank with a nozzle. Keep a copy inside the plan or fetch a shared part by key.',
	recipeProgram, [
		{ followup: 'Update the cone on two rockets. All six crews arrive 92 ms later.', card: launchCrew(crafting.cards[0], [0, 0, 0, 0, 0], { save: 55, rocket: 205 },
			'Two rockets need a new cone. Six crews pick up 92 ms later. The conveyor sends loose plans to Reply. Fit a machine that packs each plan into a rocket.',
			assembly.with(5, belt(1))) },
		{ followup: 'One nozzle is in all six plans. Dispatch needs a faster recall.',
			card: launchCrew(crafting.cards[1], [0, 0, 0, 0, 0], { save: 40, rocket: 240 },
				'Replace the shared nozzle. Copies inside other plans must be rewritten. A key adds a lookup at pickup.') },
		{ followup: 'One tank changes too. Each engine already holds a tank and a nozzle, and serves three rockets.',
			card: launchCrew(crafting.cards[2], [0, 1, 0, 0, 0], { save: 60, rocket: 240 },
				'Change the shared nozzle and one tank together. Each of the two engine designs serves three crews.') },
		{ followup: 'Two repair crews need engines before the rockets. They give you 232 ms to prepare.',
			card: launchCrew(repairsLab.cards[1], [0, 0, 1, 0, 0], { save: 95, spare: 75, rocket: 260 },
				'Both engines change. Repairs arrive after 232 ms. A finished engine takes longer to publish but needs no assembly at pickup.') },
		{ followup: 'Orders arrive just 6 ms after a tank edit begins.',
			card: launchCrew(rushLab.cards[0], [0, 0, 1, 0, 1], { save: 105, spare: 95, rocket: 275 },
				'Only one tank changes. While the press prepares finished engines, a pickup can overtake the save and get yesterday’s tank.') },
		{ followup: 'All three cone designs change too. Dispatch can give the press a 102 ms head start.',
			card: launchCrew({
				...rushLab.cards[1],
				changes: [...rushLab.cards[1].changes, [0, 3], [1, 3], [2, 3]],
				lesson: 'Each cone served two rockets. A key kept those six plans out of the rewrite. The repair crews took finished engines while the rocket crews allowed time to fetch the cones.',
			}, [0, 0, 1, 0, 0], { save: 115, spare: 75, rocket: 335 },
				'Change all three cones, the shared nozzle and one tank. Each cone fits two rockets. Two repair crews and six launch crews arrive after 102 ms.') },
	], 'launch-crews-roof');


const tickets = profile(kitPath, 'edge-cdn');
const revision = profile(kitPath, 'edge-cdn', 2);
const museum = profile(kitPath, 'edge-cdn', 3);
const shelf = [
	{ ...tickets.sockets[1], help: 'Purge removes the saved address from the cache. The signal leaves PostgreSQL after the save commits.' },
	{ ...tickets.sockets[2], help: 'Shared replaces the kit at one address. Per edition keeps both. A fixed ticket always uses the original address.' },
	{ ...profile(kitPath, 'blog', 2).sockets[3], help: 'Gold tab marks next out. FIFO drops the first arrival. LRU drops the least recently used copy.' },
];
const exhibitTools = { cache: true, showSettings: true };
// A short transverse belt lets a cache miss reach the second Call
// within the first visitor's 75 ms window. Leave room for a save lane.
const printDesk = {
	roof: { offset: shelf.length, width: roofWidth, speed: 4, options: exhibitTools },
	sockets: [...shelf, ...programSockets(1, roofTiles, undefined, exhibitTools)],
	pads: [...tickets.pads.slice(0, 3), { kind: 'cache', name: 'Cache' }],
	links: [[0, 1], [1, 2], [1, 3], [2, 3]],
	fixed: { cache: 2 },
} as const;

// Direct entry keeps the same origin lane as the earlier goal. Advancing
// with a saved build carries the player's own cells and policies instead.
const direct = programPins(lookupGrid('storage'), undefined, exhibitTools);
const shelfFirst = programPins(lookupGrid('storage', 'cache'), undefined, exhibitTools);
// Saves bypass Redis. A cold read and a save converge at the same
// Postgres inlet, while a warm read can reply without touching disk.
const separateSaves = programPins(fork(
	{ kind: 'filter', direction: 0, found: 0, miss: 3 },
	{ ...origin, source: 'cache' }, origin, true,
), undefined, exhibitTools);
const visitors = ['Sol', 'Nia', 'Ivo', 'Bea', 'Mina', 'Ken'].map((name, i) =>
	({ id: 'visitor-' + i, name, subject: 'the fins kit' }));
const sol = visitors[0];
const bo = { id: 'visitor-6', name: 'Bo', subject: 'the nozzle kit' };
const tao = { id: 'visitor-7', name: 'Tao', subject: 'kit 3' };
const curator = { ...rae, subject: 'kit 1 with a nozzle' };
const collectors = [curator, sol, bo, sol];
function tour(edition: 1 | 2, title: string): KitCard {
	return packPath({
		...museum, ...printDesk, title, start: [1, 1, edition - 1, ...separateSaves], revisit: true,
		callers: [...collectors, tao, edition === 1 ? sol : bo],
		promise: '6 trips · 80 ms each · 3 origin reads',
		brief: 'Rae saves the nozzle. Collectors scan for fins, nozzle and fins again. Tao needs kit 3, then ' +
			(edition === 1 ? 'Sol wants fins.' : 'Bo wants the nozzle.') +
			' Which copy leaves when the two places fill? FIFO removes the first arrival. LRU removes the least recently used copy.',
		lesson: edition === 1
			? 'Sol touched the fins just before Tao arrived. Keeping the recently used copy saved her last trip to PostgreSQL.'
			: 'The fins arrived first. Removing them left a nozzle for Bo. The same two spaces served a different crowd because you changed which copy survived.',
		load: { ...museum.load, requests: [
			...museum.load.requests,
			{ at: 335, key: 2, ticket: 1, expect: 1 },
			{ at: 420, key: 0, ticket: edition, expect: edition },
		] },
		check: [{ metric: 'good', target: 6 }, { metric: 'saved', target: 5 }, { metric: 'fetches', target: 3, max: true }],
	});
}
const exhibit = scenario('museum-tickets', 'The museum’s launch tickets',
	'Run the museum print desk. A ticket asks for a rocket kit. PostgreSQL holds the originals. The cache has room for two copies.',
	kitPath, [
		{ followup: 'Six scans request the same fins.', card: {
			...tickets, ...printDesk, callers: visitors, start: [0, 0, 0, ...direct],
			promise: '6 scans · 75 ms each · 1 origin read',
			brief: 'Sol and five friends scan the same fins ticket. Count trips to PostgreSQL. On the server platform, a Call can ask the cache. Found returns a copy. Miss returns the empty ticket. Fetching the original after a miss fills the shelf.',
			lesson: 'Sol paid for a shelf check and an origin read. The next five visitors could take copies from the shelf. Even the first visitor had to get her kit on time.',
		} },
		{ followup: 'Save a nozzle at 155 ms. Read it at 207 ms.', card: {
			...revision, ...printDesk, start: [0, 0, 0, ...shelfFirst],
			load: { ...revision.load, requests: revision.load.requests.map((r, i) => i === 3 ? { ...r, at: 207 } : r) },
			callers: [sol, visitors[1], curator, bo, { ...visitors[2], subject: bo.subject }],
			promise: '5 trips · 75 ms each · 2 origin reads',
			brief: 'Two scans need fins. Rae sends a nozzle at 155 ms. Bo scans at 207 ms and needs the nozzle, as does the last visitor. The cache sends saves down Miss. Only PostgreSQL can commit a save. When does the old copy leave the shelf?',
			lesson: 'A purge takes time to reach the shelf. The faster save let the removal arrive before Bo looked. His scan fetched the nozzle and left a fresh copy for the next visitor.',
		} },
		{ followup: 'Save a nozzle. Serve fins → nozzle → fins.', card: {
			...museum, ...printDesk, callers: collectors, start: [1, 0, 0, ...separateSaves],
			promise: '4 trips · 80 ms each · 2 origin reads',
			brief: 'Rae saves the nozzle first. Sol wants the original fins, Bo wants the nozzle, then Sol asks for fins again. Compare the addresses on their saved tickets. Can the origin still supply both editions?',
			lesson: 'Each ticket kept its own address. Even an empty cache could fetch the fins after Rae saved the nozzle. Removing a cached copy cannot restore an overwritten original.',
		} },
		{ followup: 'Save a nozzle. Serve fins → nozzle → fins → kit 3 → fins.', card: tour(1, 'One more exhibit') },
		{ followup: 'Save a nozzle. Serve fins → nozzle → fins → kit 3 → nozzle.', card: tour(2, 'The last visitor') },
	], 'museum-tickets-roof');

const premiere = profile(kitLine, 'premiere');
const cut = profile(kitLine, 'premiere', 2);
const filmCrew = (key: number) => ({ id: 'film-' + key, name: 'Crew ' + key });
if (cut.load.mode !== 'jobs') throw new Error('Expected film uploads');
const uploads = { ...cut.load, work: cut.load.work.map(job => ({ ...job, customer: filmCrew(job.key) })) };
// The two Calls set the outgoing priority. RabbitMQ takes the highest
// waiting stamp, with arrival order breaking ties. The encoders keep
// their own slot and archive controls on the service floor.
const encoders = premiere.sockets.slice(1);
const producer = { offset: encoders.length, width: roofWidth, speed: 4, options: { broker: true } };
const studio = {
	roof: producer,
	pads: [{ kind: 'app', name: 'Server platform', type: 'nodejs' as const }, ...premiere.pads.slice(1)],
	links: [[0, 1], [1, 2], [1, 3]],
	fixed: { discipline: 'strict' },
	sockets: [...encoders, ...programSockets<StationPlan>(0, roofTiles, undefined, producer.options)],
} as const;
function filmStart(equipment: number[], sorted = true) {
	const grid = fork({ kind: 'filter', direction: 0, match: sorted ? '0' : undefined, found: 3, miss: 0 },
		{ ...origin, priority: sorted }, origin);
	return [...equipment, ...programPins(grid, undefined, producer.options)];
}
function screening(
	count: number, preview: number, hd: number, budget: number, publish: boolean,
): Pick<LineCard, 'load' | 'goals'> {
	const batch = premiere.load;
	if (batch.mode !== 'jobs') throw new Error('Expected paired launch films');
	return {
		load: {
			...batch, publish, duration: hd,
			work: batch.work.slice(0, count * 2).map(job => ({
				...job, customer: filmCrew(job.key), expiry: workClass(job) === batch.priority ? preview : hd,
			})),
		},
		goals: [
			['priority', 'Previews by ' + preview / 1000 + ' s', count],
			['other', 'HD by ' + hd / 1000 + ' s', count],
			...(publish ? [['published', 'On S3 in time', count * 2] as const] : []),
			['confirmed', 'Queue receipts', count * 2],
			['lease', 'Lease', budget, true, '$/hr'],
		],
	};
}
const films = scenario<LineCard>('launch-replays', 'Launch replays',
	'Run the launch dock’s replay service. Each film needs a preview and an HD encode. RabbitMQ sends a receipt for each job it accepts. An FFmpeg slot costs $8/hr and finishes one file before taking the next.',
	kitLine, [
		{ followup: 'Encode each film twice. Return all eight receipts.', card: {
			...premiere, ...studio, ...screening(4, 5000, 22000, 8, false), start: filmStart([0, 0, 0, 0], false),
			title: 'Dress rehearsal', promise: '4 previews by 5 s · HD by 22 s · $8/hr',
			brief: 'Each of four films sends a preview (1 s) then HD (4 s). Filter routes tickets to Calls. Each Call stamps a job for RabbitMQ. A free slot takes priority jobs first. Return all eight receipts. Who waits behind HD #1?',
			lesson: 'A receipt tells the crew its job reached the queue. When every job has the same stamp, HD #1 holds the slot for four seconds before preview #2 can start.',
		} },
		{ followup: 'Opening night doubles the number of films and the budget.', card: {
			...premiere, ...studio, ...screening(8, 6500, 40000, 16, false), start: filmStart([0, 0, 0, 0]),
			title: 'Opening night', promise: '8 previews by 6.5 s · HD by 40 s · $16/hr',
			brief: 'Eight films arrive together. Return 16 receipts and finish both versions of every film. On the service floor, compare more slots on A with a second encoder. Each slot costs $8/hr.',
			lesson: 'An idle slot can accept an HD job before the next preview reaches RabbitMQ. Priority helps waiting jobs, but it cannot interrupt work already running.',
		} },
		{ followup: 'The archive needs a private copy even if the public uplink fails.', card: {
			...cut, ...studio, load: uploads, start: filmStart([0, 1, 0, 0]), promise: '2 HD files in S3 by 6 s · $16/hr',
			brief: 'HD only. Films 1 and 3 arrive now. The public fiber fails at 2 s. Film 2 tries to upload at 3 s. Return two receipts and store both files in private S3. Which encoder holds each copy?',
			goals: [['published', 'On S3 by 6 s', 2], ['other', 'Encoded by 6 s', 2], ['confirmed', 'Queue receipts', 2], ['lease', 'Lease', 16, true, '$/hr']],
			lesson: 'The public outage blocked the third upload. The two jobs already in RabbitMQ could finish. Each encoder needed a private path from the machine holding its file to S3.',
		} },
		{ followup: 'The uplink returns. Every preview and full replay now needs an archive copy.', card: {
			...premiere, ...studio, ...screening(8, 4500, 16500, 24, true), start: filmStart([0, 1, 1, 1]),
			title: 'The launch archive', promise: 'S3 · 8 previews by 4.5 s · HD by 16.5 s · $24/hr',
			brief: 'Eight films arrive together. Return 16 receipts. The crews need both versions of every film in S3 by their deadlines. Follow the last preview from the queue to the archive.',
			lesson: 'The stamp decides which waiting job gets a slot. More slots let files run together. Each file reaches the crew only after its encoder finishes the private upload.',
		} },
	], 'launch-replays-roof');

export const gradScenarios: Scenario[] = [{ ...service, tutorial: true }, depot, rockets, exhibit, films];
