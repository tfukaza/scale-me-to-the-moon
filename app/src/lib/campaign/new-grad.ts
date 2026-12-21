// New Grad: the launch dock's order desk, run live. Learn the Basics teaches the controls by serving the dock at
// all; the Order Desk then keeps the same kind of traffic and asks for one more idea per level: survive a restart,
// ride out a rush, then stop paying for what you do not need.
import type { BuildingRecord, CableRecord, FloorRecord } from '../game/placeables/defs';
import type { RequestClass } from '../game/service/workload';
import type { LiveChapter, LiveLevel } from './level';
import { valueColumns } from '../game/resources/statement';
import { building } from '../game/placeables/layouts';

const cable = (id: string, from: string, to: string): CableRecord => ({ id, type: 'cable', from, to });

const orders = (perSecond: number): RequestClass =>
	({ id: 'orders', label: 'Crew orders', op: 'page', perSecond, sizeMB: 0.1, hot: 0.3, keys: 50, promiseMs: 200 });

/** The order book: every crew has two orders in it, and the database keeps each one's part and quantity. */
const orderBook: Pick<LiveLevel, 'tables' | 'users'> = {
	tables: [{ name: 'orders', key: 'id', owner: 'crew', rows: 256, columns: [
		valueColumns.part,
		valueColumns.qty,
	] }],
	users: { count: 128, slots: 2 },
};
const placeOrder = 'POST /orders', checkOrder = 'GET /orders/:id';
/** Crews place orders and check on the ones they placed. */
const orderDesk = (place: number, check: number): RequestClass[] => [
	{ id: 'place', label: 'Crews placing an order', op: 'page', write: true, endpoint: placeOrder, table: 'orders', perSecond: place, sizeMB: 0.1, hot: 0.05, keys: 256, promiseMs: 200 },
	{ id: 'check', label: 'Crews checking an order', op: 'page', endpoint: checkOrder, table: 'orders', perSecond: check, sizeMB: 0.1, hot: 0.05, keys: 256, promiseMs: 200 },
];

const modem = building('modem', 'modem', 0, 0);
const single: FloorRecord = {
	buildings: [modem, building('nodejs', 'nodejs', 7, 0), building('postgresql', 'postgresql', 14, 0)],
	cables: [cable('cable-1', 'modem', 'nodejs'), cable('cable-2', 'nodejs', 'postgresql')],
};
const balanced = (postgres?: number, third = false): FloorRecord => ({
	buildings: [
		modem, building('nginx', 'nginx', 5, 0),
		building('nodejs', 'nodejs', 11, -4), building('nodejs-2', 'nodejs', 11, 4),
		...(third ? [building('nodejs-3', 'nodejs', 11, 10)] : []),
		building('postgresql', 'postgresql', 18, 0, postgres),
	],
	cables: [
		cable('cable-1', 'modem', 'nginx'), cable('cable-2', 'nginx', 'nodejs'), cable('cable-3', 'nginx', 'nodejs-2'),
		cable('cable-4', 'nodejs', 'postgresql'), cable('cable-5', 'nodejs-2', 'postgresql'),
		...(third ? [cable('cable-6', 'nginx', 'nodejs-3'), cable('cable-7', 'nodejs-3', 'postgresql')] : []),
	],
});

/** The tutorial: one level that teaches the controls by building the smallest backend that answers. */
export const basics: LiveChapter = {
	id: 'basics', rank: 'New Grad', title: 'Learn the Basics', tutorial: true,
	premise: 'New to Scale Me to the Moon? Build a small backend step by step and keep every rocket crew answered.',
	levels: [
		{
			id: 'learn-the-basics', title: 'Learn the Basics',
			brief: 'Welcome to the launch dock. Rocket crews place orders for parts (POST /orders) and check on the ones they placed (GET /orders/:id), and nothing answers them yet. Build the smallest backend that does: a server platform to run the app and a PostgreSQL database to keep the orders. A crew counts an order answered only when what comes back is right: a placed order has to be saved, and a checked order has to be their own. Keep 95% answered within 200 ms.',
			coach: [
				{ text: 'Orders are already arriving, and the clock is running. Press Space or Pause to stop it while you build.',
					target: 'time.pause', done: { any: ['paused', { built: 'nodejs' }] } },
				{ text: 'A server platform runs the app that answers each order. Open Buildings.',
					target: 'tool.buildings', done: { any: ['picker', { placing: 'nodejs' }, { built: 'nodejs' }] } },
				{ text: 'Pick Server platform.', target: 'picker.nodejs', when: 'picker',
					done: { any: [{ placing: 'nodejs' }, { built: 'nodejs' }] } },
				{ text: 'Press on the floor and drag out a platform about 6 wide and 4 deep: this app needs room for two Query modules. Let go to build it. Esc puts the tool away.', done: { built: 'nodejs' } },
				{ text: 'The app keeps every order in a database. Open Buildings again.',
					target: 'tool.buildings', done: { any: ['picker', { placing: 'postgresql' }, { built: 'postgresql' }] } },
				{ text: 'Pick PostgreSQL.', target: 'picker.postgresql', when: 'picker',
					done: { any: [{ placing: 'postgresql' }, { built: 'postgresql' }] } },
				{ text: 'Click the floor to build it, a little past the server platform.', done: { built: 'postgresql' } },
				{ text: 'Orders reach a building only over a fiber. Press on the launch dock and pull a fiber onto an edge of the server platform. An Ethernet module appears where it plugs in.',
					target: 'building.modem', done: { wired: ['modem', 'nodejs'] } },
				{ text: 'Now pull one from an edge cell of the platform that faces PostgreSQL. A Query module appears where it leaves: a Query is where the app asks the database something. It takes three cells along the edge.',
					target: 'building.nodejs', done: { wired: ['nodejs', 'postgresql'] } },
				{ text: 'Each order walks the platform\'s modules. Click the server platform to open them.',
					target: 'building.nodejs', done: { any: ['platform', { asks: 'select' }] } },
				{ text: 'A Query asks nothing until it is told what. Click the Query on the platform.',
					target: 'building.nodejs', when: 'platform', done: { any: ['settings', { asks: 'select' }] } },
				{ text: 'Start with the crews checking an order: they send its number and want that order back. Set this Query to SELECT.',
					target: 'module.statement.select', when: 'settings', done: { asks: 'select' } },
				{ text: 'Pick Belt and click cells to lay a path from the Ethernet module to the back of the Query. R turns a belt before you place it.',
					target: 'module.belt', when: 'platform', done: { fitted: 'turn' } },
				{ text: 'The answer comes out beside the Query. Lay a belt from there, then pick Reply and fit it at the end of that belt.',
					target: 'module.reply', when: 'platform', done: { fitted: 'reply' } },
				{ text: 'The path is complete. Press Space or Play to run the desk.',
					target: 'time.pause', when: { all: ['paused', { not: { asks: 'insert' } }] }, done: { not: 'paused' } },
				{ text: 'Open Objectives. Crews checking an order are answered now. Crews placing one are not: a SELECT brings a row back and saves nothing.',
					target: 'tool.objectives', when: { not: { asks: 'insert' } }, done: { any: ['objectives', { fittedCount: ['query', 2] }] } },
				{ text: 'Placing an order needs a Query of its own. Pull a second fiber from another free cell on the platform\'s edge onto PostgreSQL.',
					target: 'building.nodejs', done: { fittedCount: ['query', 2] } },
				{ text: 'Click the new Query and set it to INSERT: it saves the order the crew sent.',
					target: 'module.statement.insert', done: { asks: 'insert' } },
				{ text: 'Now each order has to reach the right Query. Pick Router and fit it on the path after the Ethernet module, in place of a belt.',
					target: 'module.router', when: 'platform', done: { fitted: 'router' } },
				{ text: 'Click the Router. On its left outlet, 1 ←, add the condition endpoint = ' + placeOrder + '. Those trays leave there, and the rest go straight on.',
					target: 'routes.outlet.1', done: { matches: placeOrder } },
				{ text: 'Lay belts from the Router\'s left to the INSERT Query and straight on to the SELECT Query. Give the new Query\'s answer a belt and a Reply as well.',
					target: 'module.belt', when: 'platform', done: { fittedCount: ['reply', 2] } },
				{ text: 'Press Space or Play to run the desk again.', target: 'time.pause', when: 'paused', done: { not: 'paused' } },
				{ text: 'Keep the Uptime lamp lit for the whole streak to finish the level. If it goes out, Objectives says which orders went wrong and why.',
					target: 'objectives.goals', when: 'objectives', done: 'won' },
				{ text: 'Open Objectives to watch the streak.', target: 'tool.objectives', when: { not: 'objectives' }, done: 'won' },
			],
			start: { buildings: [modem], cables: [] },
			palette: ['nodejs', 'postgresql', 'redis'],
			workload: orderDesk(6, 14),
			...orderBook,
			timeline: { events: [] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }],
			holdMs: 1000,
		},
	],
};

export const newGrad: LiveChapter = {
	id: 'order-desk', rank: 'New Grad', title: 'The Order Desk',
	premise: 'Rocket crews order parts through the launch dock. Keep the desk answering while the dock gets busier.',
	levels: [
		{
			id: 'rolling-restart', title: 'Rolling restart',
			brief: 'Every two seconds a deploy restarts the server platform for 0.3 s, and every order sent to it fails. Put an NGINX load balancer in front of two platforms so one keeps answering while the other restarts. The order on a platform when it restarts is still lost, so keep 90% answered.',
			hints: ['Place NGINX and a second server platform.', 'Run fibers from the dock to NGINX, and from NGINX to both platforms.',
				'Run a fiber from the new platform to PostgreSQL. Remove the fiber from the dock to the old platform.'],
			start: single,
			palette: ['nodejs', 'postgresql', 'nginx', 'redis'],
			workload: [orders(20)],
			timeline: { loopMs: 2000, events: [{ at: 800, event: { kind: 'outage', target: 'nodejs', forMs: 300, label: 'Deploy restarts Server platform' } }] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 90 }],
			holdMs: 2500,
		},
		{
			id: 'launch-rush', title: 'Launch rush',
			brief: 'Before each launch, orders triple for 0.4 s. The platforms keep up, but PostgreSQL at performance 1 answers about 60 queries a second and the queue behind it makes every order late. Raise database performance.',
			hints: ['Select PostgreSQL and raise its performance.', 'Watch p95 during the next rush.'],
			start: balanced(),
			palette: ['nodejs', 'postgresql', 'nginx', 'redis'],
			workload: [orders(30)],
			timeline: { loopMs: 2000, events: [{ at: 1000, event: { kind: 'burst', factor: 3, forMs: 400, label: 'Pre-launch rush' } }] },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'p95', atMost: 150 }],
			holdMs: 3000,
		},
		{
			id: 'paying-the-bills', title: 'Paying the bills',
			brief: 'The rushes are over, but platforms still restart at random. Each answered order earns $0.15 and every machine charges rent. The desk was built for the rush and loses money. Keep 90% uptime without losing money.',
			hints: ['Compare Revenue and Rent.', 'Performance upgrades and platforms you no longer need both cost rent.',
				'Keep two platforms behind NGINX so a restart never takes the desk down.'],
			start: balanced(2, true),
			palette: ['nodejs', 'postgresql', 'nginx', 'redis'],
			workload: [orders(30)],
			timeline: {
				events: [],
				random: { meanGapMs: 1500, table: [
					{ weight: 1, event: { kind: 'outage', target: 'nodejs', forMs: 300, label: 'Server platform restarts' } },
					{ weight: 1, event: { kind: 'outage', target: 'nodejs-2', forMs: 300, label: 'Server platform 2 restarts' } },
					{ weight: 1, event: { kind: 'outage', target: 'nodejs-3', forMs: 300, label: 'Server platform 3 restarts' } },
				] },
			},
			economy: { startCash: 40, pricePerReply: 0.15, rentScale: 0.1, buildScale: 1 },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 90 }, { meter: 'profitRate', atLeast: 0 }],
			holdMs: 4000,
		},
	],
};
