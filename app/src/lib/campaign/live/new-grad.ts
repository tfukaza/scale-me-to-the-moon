// New Grad: the launch dock's order desk, run live. Each level keeps the same kind of traffic and asks for one
// more idea: serve it at all, survive a restart, ride out a rush, then stop paying for what you do not need.
import type { BuildingRecord, CableRecord, FloorRecord } from '../../game/placeables/defs';
import type { RequestClass } from '../../factory/workload';
import type { LiveChapter } from './level';

const building = (id: string, type: string, u: number, v: number, level?: number): BuildingRecord =>
	({ id, type, at: { u, v }, ...(level ? { settings: { level } } : {}) });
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

export const newGrad: LiveChapter = {
	id: 'order-desk', rank: 'New Grad', title: 'The Order Desk', tutorial: true,
	premise: 'Rocket crews order parts through the launch dock. Keep the desk answering while the dock gets busier.',
	levels: [
		{
			id: 'doors-open', title: 'Doors open',
			brief: 'Crews are already calling the dock. Build a server platform and a PostgreSQL database, then cable the dock to the platform and the platform to the database. Keep 95% of orders answered within 200 ms.',
			hints: ['Open Buildings, pick Server platform and click the floor. Space pauses while you build.', 'Do the same for PostgreSQL.',
				'Pull a fiber from the dock to the platform, then from the platform to the database.'],
			start: { buildings: [modem], cables: [] },
			palette: ['nodejs', 'postgresql', 'redis'],
			workload: [orders(20)],
			timeline: { events: [] },
			goals: [{ meter: 'uptime', atLeast: 95 }],
			holdMs: 1000,
		},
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
