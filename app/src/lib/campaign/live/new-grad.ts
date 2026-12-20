// New Grad: the launch dock's order desk, run live. Learn the Basics teaches the controls by serving the dock at
// all; the Order Desk then keeps the same kind of traffic and asks for one more idea per level: survive a restart,
// ride out a rush, then stop paying for what you do not need.
import type { BuildingRecord, CableRecord, FloorRecord } from '../../game/placeables/defs';
import type { RequestClass } from '../../factory/workload';
import type { LiveChapter } from './level';
import { building } from '../../game/placeables/layouts';

const cable = (id: string, from: string, to: string): CableRecord => ({ id, type: 'cable', from, to });

const orders = (perSecond: number): RequestClass =>
	({ id: 'orders', label: 'Crew orders', op: 'page', perSecond, sizeMB: 0.1, hot: 0.3, keys: 50, promiseMs: 200 });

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
			brief: 'Welcome to the launch dock. Rocket crews are already ordering parts here, and nothing answers them yet. Build the smallest backend that does: a server platform to run the app and a PostgreSQL database to keep the orders. Then keep 95% of orders answered within 200 ms.',
			coach: [
				{ text: 'Orders are already arriving, and the clock is running. Press Space or Pause to stop it while you build.',
					target: 'time.pause', done: { any: ['paused', { built: 'nodejs' }] } },
				{ text: 'A server platform runs the app that answers each order. Open Buildings.',
					target: 'tool.buildings', done: { any: ['picker', { placing: 'nodejs' }, { built: 'nodejs' }] } },
				{ text: 'Pick Server platform.', target: 'picker.nodejs', when: 'picker',
					done: { any: [{ placing: 'nodejs' }, { built: 'nodejs' }] } },
				{ text: 'Press on the floor and drag out a platform, at least 3 × 3. Let go to build it. Esc puts the tool away.', done: { built: 'nodejs' } },
				{ text: 'The app keeps every order in a database. Open Buildings again.',
					target: 'tool.buildings', done: { any: ['picker', { placing: 'postgresql' }, { built: 'postgresql' }] } },
				{ text: 'Pick PostgreSQL.', target: 'picker.postgresql', when: 'picker',
					done: { any: [{ placing: 'postgresql' }, { built: 'postgresql' }] } },
				{ text: 'Click the floor to build it, a little past the server platform.', done: { built: 'postgresql' } },
				{ text: 'Orders reach a building only over a fiber. Press on the launch dock and pull a fiber onto an edge of the server platform. An In module appears where it plugs in.',
					target: 'building.modem', done: { wired: ['modem', 'nodejs'] } },
				{ text: 'Now pull one from another edge cell of the platform onto PostgreSQL. A Call module appears where it leaves: the Call is where the app asks the database.',
					target: 'building.nodejs', done: { wired: ['nodejs', 'postgresql'] } },
				{ text: 'Each order walks the platform\'s modules. Click the server platform to open them.',
					target: 'building.nodejs', done: { any: ['platform', { all: [{ fitted: 'turn' }, { fitted: 'reply' }] }] } },
				{ text: 'Pick Belt and click cells to lay a path from the In to the back of the Call. R turns a belt before you place it.',
					target: 'module.belt', when: 'platform', done: { fitted: 'turn' } },
				{ text: 'The answer comes out beside the Call. Lay a belt from there, then pick Reply and fit it at the end of that belt.',
					target: 'module.reply', when: 'platform', done: { fitted: 'reply' } },
				{ text: 'The path is complete. Press Space or Play to run the desk again.',
					target: 'time.pause', when: 'paused', done: { not: 'paused' } },
				{ text: 'Open Objectives to see what you promised. Uptime is the share of orders answered in time.',
					target: 'tool.objectives', when: { not: 'objectives' }, done: 'won' },
				{ text: 'Keep the Uptime lamp lit for the whole streak to finish the level.',
					target: 'objectives.goals', done: 'won' },
			],
			start: { buildings: [modem], cables: [] },
			palette: ['nodejs', 'postgresql', 'redis'],
			workload: [orders(20)],
			timeline: { events: [] },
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
			brief: 'Every two seconds a deploy restarts the server platform for 0.3 s, and every order sent to it fails. Put an NGINX load balancer in front of two platforms so one keeps answering while the other restarts.',
			hints: ['Place NGINX and a second server platform.', 'Run fibers from the dock to NGINX, and from NGINX to both platforms.',
				'Run a fiber from the new platform to PostgreSQL. Remove the fiber from the dock to the old platform.'],
			start: single,
			palette: ['nodejs', 'postgresql', 'nginx', 'redis'],
			workload: [orders(20)],
			timeline: { loopMs: 2000, events: [{ at: 800, event: { kind: 'outage', target: 'nodejs', forMs: 300, label: 'Deploy restarts Server platform' } }] },
			goals: [{ meter: 'uptime', atLeast: 95 }],
			holdMs: 2500,
		},
		{
			id: 'launch-rush', title: 'Launch rush',
			brief: 'Before each launch, orders triple for 0.4 s. The platforms keep up, but one PostgreSQL tier answers about 60 queries a second and the queue behind it makes every order late. Raise the database a tier.',
			hints: ['Select PostgreSQL and raise its tier.', 'Watch p95 during the next rush.'],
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
			hints: ['Compare Revenue and Rent.', 'A tier and a platform you no longer need both cost rent.',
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
