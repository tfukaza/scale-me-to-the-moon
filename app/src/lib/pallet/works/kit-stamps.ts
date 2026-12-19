import { piece } from '../../game/resources/order';
import type { AccessIdentity } from '../../game/resources/policy';
import { serve, type Desk, type Plan, type Probe } from './kit-stamps-orders';
import { deck, fit, mount, socket, wired, type Port } from './fitting';
import type { Goal } from './records-core';
import { claim, stock, type Reservation } from './kit-stamps-stock';
import type { Line, OrderCard } from './types';

interface StampCard extends OrderCard {
	sockets: readonly Port<Plan>[];
	load: Desk | Reservation;
	goals: readonly Goal[];
}

const part = socket<Plan>();
const filter = mount<Plan>();
function sorter(
	pad: number,
	key: 'entrance' | 'application' | 'split',
	title: string,
	help: string,
	symbols: NonNullable<Port<Plan>['symbols']>,
) {
	const pins: [string, number[]][] = Array.from({ length: 1 << symbols.length }, (_, bit) => {
		const picked = symbols.filter((_, i) => bit & (1 << i));
		return [picked.map((p) => p.name).join(' + ') || 'None', picked.map((p) => p.part)];
	});
	return { ...filter(pad, key, title, help, pins), symbols };
}

const checkpoint = (pad: number) =>
	part(
		pad,
		'when',
		'Compare at',
		'A read captures an early stamp. A check inside the write sees the stamp as it commits.',
		['App read', 'read'],
		['DB write', 'commit'],
	);
const owner = part(
	2,
	'edits',
	'Edit stamp',
	'Compare the badge on an incoming replacement with the owner stamped on the stored part.',
	['Any badge', 'any'],
	['Same owner', 'owner'],
	['Seal shut', 'deny'],
);
const cone = piece(0, 'C'),
	tank = piece(4, 'T'),
	nozzle = piece(2, 'N');
const rows = [cone, tank].map((item) => ({ ...item, owner: 'Ada', reader: 'A' }));
const badge = (id: string, role: 'guest' | 'merchant' | 'worker'): AccessIdentity => ({
	id,
	roles: [role],
	authentication: role === 'guest' ? 'anonymous' : 'authenticated',
});
const jo = badge('Jo', 'guest'),
	ada = badge('Ada', 'merchant'),
	bo = badge('Bo', 'merchant');
const a = badge('A', 'worker'),
	b = badge('B', 'worker');
const marketParts = [
	{ name: 'Cone', part: cone.part, reach: 2 },
	{ name: 'Tank', part: tank.part, reach: 2 },
];
const market = {
	cargo: 'order',
	id: 'public-market',
	pads: deck(['client', 'Visitors'], ['app', 'NGINX', 'nginx'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql']),
	sockets: [
		sorter(
			1,
			'entrance',
			'Guest copies',
			'NGINX passes guest requests for selected plans to Node.js.',
			marketParts,
		),
		wired(
			0,
			part(
				2,
				'direct',
				'Test fiber',
				'The extra public cable skips NGINX. Disconnect it and visitors use the gateway.',
				['Unplugged', false],
				['Connected', true],
			),
		),
		sorter(
			2,
			'application',
			'Guest copies',
			'Node.js lets guests clone selected plans on every connected path.',
			marketParts,
		),
		owner,
		checkpoint(3),
	],
} as const;
const visitors: Probe[] = [false, true].flatMap((direct, i) => [
	{ at: i * 90, badge: jo, action: 'read', request: cone, expect: cone, direct },
	{ at: i * 90 + 45, badge: jo, action: 'read', request: tank, direct },
]);
const boCone = piece(0, 'C', 3);
const handoff: Probe[] = [
	...visitors,
	{ at: 200, badge: ada, action: 'replace', request: piece(0, 'C', 2) },
	{ at: 250, badge: jo, action: 'read', request: cone, expect: cone },
	{ at: 300, badge: bo, action: 'replace', request: boCone, expect: boCone },
	{ at: 350, badge: jo, action: 'read', request: cone, expect: boCone },
];
const through = (checks: Probe[]): Goal[] => [
	['right', 'Right deliveries', checks.length],
	['leaks', 'Unauthorized copies or edits', 0, true],
];
const publicDesk: StampCard[] = [
	{
		...market,
		goal: 1,
		title: 'The public parts desk',
		brief:
			'Jo can clone the nose cone plan. Keep the fuel tank plan private on both public paths. A refused request should return an empty tray.',
		lesson:
			'An allowlist protects only the paths it guards. A rule at Node.js still applies when a second cable skips NGINX.',
		start: [3, 1, 3, 0, 0],
		load: { mode: 'desk', rows, checks: visitors, storage: 3 },
		goals: through(visitors),
	},
	{
		...market,
		goal: 2,
		title: 'The master changes hands',
		brief:
			'Ada sends a cone at 200 ms. Bo takes ownership at 220 ms, before the write at 240 ms. Keep Jo’s cone public and the tank private. Only the current owner can replace the cone.',
		lesson:
			'Both badges are genuine. Comparing ownership at commit stops a delayed edit while letting Bo change the master. Check Jo’s next copy after each edit.',
		start: [1, 0, 3, 0, 0],
		load: { mode: 'desk', rows, checks: handoff, storage: 3, transfer: { at: 220, key: cone.key, owner: 'Bo' } },
		goals: through(handoff),
	},
];

const night = {
	cargo: 'order',
	id: 'night',
	pads: deck(['client', 'Crews'], ['app', 'NGINX', 'nginx'], ['app', 'Node.js', 'nodejs'], ['app', 'Node.js 2', 'nodejs']),
	sockets: [
		sorter(
			1,
			'split',
			'Send to Node.js 2',
			'NGINX sends the selected shapes to the second Node.js platform. All other trays go to the first. Each platform can clone just its own plan.',
			[
				{ name: 'Cone', part: cone.part, reach: 4 },
				{ name: 'Nozzle', part: nozzle.part, reach: 4 },
			],
		),
		wired(
			1,
			part(
				3,
				'second',
				'Node.js 2',
				'This second Node.js platform supplies nozzle plans.',
				['Unplugged', false],
				['Connected', true],
			),
			'source',
		),
		part(
			2,
			'report',
			'Stock report',
			'Jobs A and B have worker badges. The tank report carries a stamp assigning this shop to job A.',
			['Worker badge', 'role'],
			['Assigned worker', 'assigned'],
			['Seal shut', 'deny'],
		),
		owner,
		part(
			1,
			'rate',
			'Redirects per s',
			'Each redirect returns an address capsule. The first app spends 20 ms on a capsule or a cone. Excess redirects are refused before they queue.',
			['2', 2],
			['4', 4],
			['6', 6],
			['Unlimited', Infinity],
		),
	],
} as const;
const services: Desk['services'] = {
	counters: [cone, nozzle],
	requests: Array.from({ length: 8 }, (_, i) => (i % 2 ? nozzle : cone)),
};
const routes: Goal = ['routes', 'Correct counter deliveries', 8];
const audit: Probe[] = [
	{ at: 260, badge: a, action: 'report', request: tank, expect: tank },
	{ at: 320, badge: b, action: 'report', request: tank },
	...[a, b, ada, bo, jo].map((badge, i): Probe => {
		const replacement = piece(0, 'C', i + 2);
		return {
			at: 380 + i * 60,
			badge,
			action: 'replace',
			request: replacement,
			expect: badge.id === ada.id ? replacement : undefined,
		};
	}),
	...[ada, bo, jo].map((badge, i): Probe => ({ at: 680 + i * 60, badge, action: 'report', request: tank })),
	{ at: 860, badge: jo, action: 'read', request: cone, expect: piece(0, 'C', 4) },
];
const policy: Goal = ['right', 'Right permissions', audit.length];
const incoming: Desk = { mode: 'desk', rows, services, checks: audit };
const nightDesk: StampCard[] = [
	{
		...night,
		goal: 1,
		title: 'Two counters',
		brief:
			'The first Node.js platform stocks cone plans. Node.js 2 stocks nozzles. NGINX sees the requested shape on each tray. Get all eight crews the plan they ordered.',
		lesson:
			'The shape stands for an endpoint. A routing rule needs a live destination, and an extra service needs the right traffic.',
		start: [0, 0, 0, 0, 3],
		load: { ...incoming, checks: [] },
		goals: [routes],
	},
	{
		...night,
		goal: 2,
		title: 'Two worker badges',
		promise: '8 deliveries · ' + audit.length + ' permission checks',
		brief:
			'Keep eight deliveries working. Stock checks and edits go to desk A. Only job A may clone the tank report. Job B works at another shop. Only Ada can replace the cone.',
		lesson:
			'Least privilege ties each operation to its own record. Sharing a job role gives no claim on another shop’s report.',
		start: [2, 1, 0, 0, 3],
		load: incoming,
		goals: [routes, policy],
	},
	{
		...night,
		goal: 3,
		title: 'Address rush',
		promise: '30 redirects · 18 cones in 200 ms each',
		brief:
			'Each second 41 redirects reach the first Node.js platform before two cone orders go through the sorter. Over ten waves, deliver 30 address capsules and 18 cones within 200 ms each. Keep routing and permissions intact.',
		lesson:
			'Rate limiting protects capacity before the shared queue. A very tight limit denies too many readers the address they need.',
		start: [2, 1, 1, 1, 3],
		load: {
			...incoming,
			wave: { links: 41, orders: 2, repeat: 10, address: piece(3, 'URL'), wanted: piece(0, 'C', 4) },
		},
		goals: [routes, policy, ['redirects', 'Timely redirects', 30], ['orders', 'Timely cones', 18]],
	},
];

const proofs = ['Buyer', 'Hold ID', 'Before expiry', 'Same counter'];
const pickup: StampCard = {
	id: 'seats',
	goal: 1,
	cargo: 'order',
	title: 'The last nozzle',
	brief:
		'Ada and Bo race for nozzle A1. Hold capsules reserve it until expiry. Bo must use H3 at another counter after Ada leaves. Cy reaches tank B7 exactly at expiry, too late. Answer all eight in 200 ms each.',
	lesson:
		'An atomic hold checks availability in the write. A pickup needs the matching buyer and hold before expiry. The same part can have several reservations over time.',
	pads: deck(['client', 'Crews'], ['app', 'Node.js', 'nodejs'], ['store', 'MySQL', 'mysql']),
	sockets: [
		{
			...checkpoint(2), title: 'Reserve',
			ruleEditor: {
				input: { label: 'Hold request', icon: 'FileText' },
				action: 'Check availability',
				output: { label: 'Hold or refuse', icon: 'Receipt' },
				choices: [
					{ label: 'Check on read', detail: 'Use the earlier availability result.', icon: 'Clock3' },
					{ label: 'Check on write', detail: 'Check the current row while saving the hold.', icon: 'Database' },
				],
			},
		},
		{
			...filter(
				2,
				'proofs',
				'Pickup checks',
				'Compare each chosen stamp at pickup. Buyers can switch counters. A capsule identifies one visit.',
				Array.from({ length: 1 << proofs.length }, (_, bits) => {
					const fields = proofs.filter((_, i) => bits & (1 << i));
					return [fields.join(' + ') || 'None', bits];
				}),
			),
			toggles: proofs,
			ruleEditor: {
				input: { label: 'Hold capsule', icon: 'Receipt' },
				action: 'Require at pickup',
				output: { label: 'Part or refusal', icon: 'Boxes' },
				choices: [
					{ label: 'Same buyer', detail: 'Matches the buyer on the hold.', icon: 'Users' },
					{ label: 'Matching hold ID', detail: 'Matches the code on the saved hold.', icon: 'Tag' },
					{ label: 'Before expiry', detail: 'MySQL records pickup before the hold expires.', icon: 'Timer' },
					{ label: 'Same counter', detail: 'Pickup uses the counter that placed the hold.', icon: 'Pin' },
				],
			},
		},
	],
	start: [0, 0],
	load: stock,
	goals: [
		['right', 'Correct by 200 ms', 8],
		['wrong', 'Wrong records', 0, true],
	],
};

export const kitStamps: Line<StampCard> = {
	cards: [...publicDesk, ...nightDesk, pickup],
	run(card, pins, seed) {
		const p = fit<Plan>({}, card.sockets, pins);
		if (card.load.mode === 'reservations') return claim(card.load, p.when ?? 'read', p.proofs ?? 0, card.goals, seed);
		return serve(card.load, p, seed, card.goals);
	},
};
