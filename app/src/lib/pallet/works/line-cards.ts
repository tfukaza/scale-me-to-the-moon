import { wired } from './fitting';
import { credits, recovery } from '../../construction/profiles';
import { bench, fit, type Work, type LineCard, type Goal } from './line-core';

const depot = bench(['app', 'Server platform', 'nodejs'], ['queue', 'RabbitMQ', 'rabbitmq'], ['worker', 'Server platform 2', 'nodejs'], ['worker', 'Server platform 3', 'nodejs']);
const ledger = [...depot, { kind: 'store' as const, name: 'PostgreSQL', type: 'postgresql' as const }];
// The queue decides which job comes next. A separate NGINX gate
// chooses a connected, free server. Append the new sockets so old
// builds keep their queue policies and their existing storage pad.
export function withServerPool(card: LineCard): LineCard {
	const gate = card.pads.length;
	const cables = [
		wired(1, fit(gate, 'upstream', 'Queue feed', 'Send ready jobs from RabbitMQ to NGINX.',
			['Off', false], ['Connected', true]), 'source'),
		wired(gate, fit(2, 'serverA', 'Server platform 2', 'Connect Server platform 2 to the load balancer.',
			['Off', false], ['Connected', true]), 'both'),
		wired(gate, fit(3, 'serverB', 'Server platform 3', 'Connect Server platform 3 to the load balancer.',
			['Off', false], ['Connected', true]), 'both'),
	];
	const route = fit(gate, 'routing', 'Routing',
		'Round robin alternates available servers. A preferred server takes each job when free. A busy or disconnected server is skipped.',
		['Round robin', 'round-robin'], ['Server platform 2 first', 'first'], ['Server platform 3 first', 'last']);
	return {
		...card,
		aisles: [[0, 1], gate === 4 ? [gate] : [4, gate], [2, 3]],
		pads: [...card.pads, { kind: 'app', name: 'Load balancer', type: 'nginx' }],
		fixed: { ...card.fixed, balancer: gate },
		sockets: [...card.sockets, ...cables, route],
		start: [...card.start, 1, 1, 1, 0],
	};
}
const nJobs = (n: number, make: (key: number) => Work) => Array.from({ length: n }, (_, i) => make(i + 1));
const produce = (
	kind: string, key: number, at: number, work: number, expiry: number, queueClass: Work['queueClass'] = 'standard',
): Work => ({
	kind,
	queueClass,
	key,
	at,
	work,
	expiry,
	operation: 'produce',
});
const turn = (field: 'first' | 'second' | 'third', i: number) =>
	fit(
		1,
		field,
		'Turn ' + i,
		'Use this turn only when both classes are waiting.',
		['Routine', false],
		['Urgent', true],
	);
export const dispatch: LineCard = {
	id: 'dispatch',
	goal: 1,
	title: 'The morning truck',
	brief:
		'Two workers print one label each per second. Clear 7 urgent labels within 2.1 s each and 5 routine within 6.1 s. Both trucks need a turn.',
	lesson:
		'Strict priority can starve the routine truck. Weighted turns split the same two workers between deadlines.',
	pads: depot,
	sockets: [turn('first', 1), turn('second', 2), turn('third', 3)],
	start: [0, 0, 0],
	fixed: { discipline: 'weighted' },
	load: {
		mode: 'jobs',
		duration: 12000,
		lease: 5,
		priority: 'express',
		work: [
			...nJobs(8, (k) => produce('Routine', k, 0, 1000, 6100)),
			...nJobs(10, (k) => {
				const at = Math.ceil(k / 2) * 1000;
				return produce('Urgent', k + 8, at, 1000, at + 2100, 'express');
			}),
		],
	},
	goals: [
		['priority', 'Urgent in 2.1 s', 7],
		['other', 'Routine in 6.1 s', 5],
		['lease', 'Lease', 10, true, '$/hr'],
	],
};

const ordering = fit(
	1,
	'group',
	'FIFO key',
	'A key stays occupied until its current job finishes. Different keys can run together.',
	['Job', 'request'],
	['All', 'global'],
	['Order', 'record'],
);
const parcel = (
	operation: Work['operation'],
	key: number,
	at: number,
	work: number,
	expiry: number,
	unavailable = false,
): Work => ({ operation, key, at, work, expiry, unavailable, kind: operation });
const order = { id: 'fulfillment', pads: depot };
export const fulfillment: LineCard[] = [
	{
		...order,
		goal: 1,
		title: 'The last backpack',
		brief:
			'Reserve stock before shipping. Order 4 wants the sold-out bag. Send orders 1–3 by 8.1 s and keep the empty box off the van.',
		lesson:
			'Ordering alone still sends the empty box. A continuation can wait for a successful reservation before it enters RabbitMQ.',
		sockets: [
			fit(
				0,
				'chain',
				'Send ship',
				'Release the shipping job at checkout or when its reservation succeeds.',
				['Now', false],
				['On success', true],
			),
			ordering,
		],
		start: [0, 0],
		load: {
			mode: 'jobs',
			lease: 5,
			duration: 16000,
			work: [1, 2, 3, 4].flatMap((k) => [
				parcel('reserve', k, 0, 3000, 8100, k === 4),
				parcel('ship', k, 0, 1000, 8100, k === 4),
			]),
		},
		goals: [
			['correct', 'Shipped by 8.1 s', 3],
			['early', 'Sent early', 0, true],
			['soldOut', 'Empty boxes', 0, true],
		],
	},
	{
		...order,
		goal: 2,
		title: 'A call from Lina',
		brief:
			'Three customers edit their address. Each print request follows 250 ms later. Send all three correct labels by 8.1 s. No old addresses.',
		lesson:
			'Keyed FIFO makes a label wait for its own update. One global key also orders unrelated customers and misses pickup.',
		sockets: [ordering],
		start: [0],
		load: {
			mode: 'jobs',
			lease: 5,
			duration: 12500,
			work: [1, 2, 3].flatMap((k) => [
				parcel('edit', k, (k - 1) * 1000, 3000, 8100),
				parcel('print', k, (k - 1) * 1000 + 250, 1000, 8100),
			]),
		},
		goals: [
			['correct', 'Fresh by 8.1 s', 3],
			['early', 'Old labels', 0, true],
		],
	},
	{
		...order,
		goal: 3,
		title: 'Two confirmations',
		pads: ledger,
		brief:
			'Payment and stock slips arrive once, in either order. The server platform restarts at 5 s. Require both slips per order and ship four by 11 s.',
		lesson:
			'Matching by order joins independent events. Saving each slip in PostgreSQL costs 50 ms here but protects half-finished pairs through restart.',
		sockets: [
			fit(
				0,
				'fields',
				'Wait for',
				'Release a job once the named slips arrive for its order.',
				['Stock', ['stock']],
				['Payment', ['payment']],
				['Both', ['payment', 'stock']],
			),
			fit(
				4,
				'durable',
				'Slips',
				'RAM is cleared on restart. Saving each slip takes 50 ms.',
				['RAM', false],
				['Save', true],
			),
		],
		start: [2, 0],
		load: {
			mode: 'jobs',
			lease: 5,
			duration: 12000,
			work: nJobs(4, (k) => parcel('ship', k, 0, 1000, 11000)),
			restart: 5000,
			signals: {
				required: ['stock', 'payment'],
				writeMs: 50,
				arrivals: [
					[0, 1],
					[2, 6],
					[7, 3],
					[8, 9],
				].flatMap(([a, b], i) => [
					{ key: i + 1, field: 'payment', label: 'Payment', at: a * 1000 },
					{ key: i + 1, field: 'stock', label: 'Stock', at: b * 1000 },
				]),
			},
		},
		goals: [
			['correct', 'Shipped by 11 s', 4],
			['early', 'Missing slips', 0, true],
		],
	},
];

const film = {
	id: 'premiere',
	pads: bench(
		['client', 'Public fiber'],
		['queue', 'RabbitMQ', 'rabbitmq'],
		['worker', 'FFmpeg A', 'ffmpeg'],
		['worker', 'FFmpeg B', 'ffmpeg'],
		['store', 'S3', 's3'],
	),
	sockets: [
		fit(
			1,
			'discipline',
			'Next job',
			'Each preview takes 1 s. HD takes 4 s. A busy slot must finish.',
			['FIFO', 'fifo'],
			['Preview', 'strict'],
		),
		fit(2, 'slots', 'Slots A', 'One FFmpeg encode per slot, $8/hr each.', ['1', 1], ['2', 2], ['3', 3]),
		fit(3, 'extra', 'Slots B', 'Add a second encoder at $8/hr per slot.', ['Off', 0], ['1', 1], ['2', 2]),
		wired(
			4,
			fit(
				2,
				'privateA',
				'Output A',
				'Private S3 stays reachable when public uploads fail.',
				['Local', false],
				['S3', true],
			),
			'target',
		),
		wired(
			4,
			fit(
				3,
				'privateB',
				'Output B',
				'Only the encoder holding the file can send it to S3.',
				['Local', false],
				['S3', true],
			),
			'target',
		),
	],
};
const filmLease: Goal = ['lease', 'Lease', 24, true, '$/hr'];
export const premiere: LineCard[] = [
	{
		...film,
		goal: 1,
		title: 'Six seconds to curtain',
		start: [0, 0, 0, 0, 0],
		brief:
			'Eight films need local previews by 6 s and HD copies by 40 s. Rent FFmpeg slots at $8/hr each, up to $24/hr.',
		lesson:
			'More slots let encodes overlap. Giving previews the next free slot prevents long HD encodes blocking the lobby.',
		load: {
			mode: 'jobs',
			lease: 8,
			priority: 'express',
			duration: 40000,
			publish: false,
			work: nJobs(8, (k) => produce('Preview', k, 0, 1000, 6000, 'express')).flatMap((p) => [
				p,
				produce('HD', p.key, 0, 4000, 40000),
			]),
		},
		goals: [['priority', 'Previews by 6 s', 8], ['other', 'HD by 40 s', 8], filmLease],
	},
	{
		...film,
		goal: 2,
		title: 'The uplink goes dark',
		start: [1, 0, 1, 0, 0],
		brief:
			'Two films arrive now and one at 3 s. Public uploads fail at 2 s. Publish two HD files to private S3 by 6 s for $24/hr or less.',
		lesson:
			'Finishing an encode leaves a local file. Each producing machine needs an output path. The blocked upload still needs a retry.',
		load: {
			mode: 'jobs',
			lease: 8,
			priority: 'express',
			duration: 6000,
			publish: true,
			incident: { start: 2000, end: 10000 },
			work: [produce('HD', 1, 0, 4000, 6000), produce('HD', 3, 0, 4000, 6000), produce('HD', 2, 3000, 4000, 6000)],
		},
		goals: [['other', 'Encoded by 6 s', 2], ['published', 'On S3 by 6 s', 2], filmLease],
	},
];

const farm = {
	id: 'render-farm',
	pads: bench(['app', 'Server platform', 'nodejs'], ['queue', 'RabbitMQ', 'rabbitmq'], ['worker', 'Blender A', 'blender'], ['worker', 'Blender B', 'blender']),
	sockets: [
		fit(
			1,
			'reserved',
			'Preview lane',
			'Start with three slots. Split off slots for half-second previews. Finals take 6 s.',
			['Shared', 0],
			['1 slot', 1],
			['2 slots', 2],
		),
		fit(
			2,
			'lend',
			'Idle final',
			'When the queues split, let idle final slots take a waiting preview.',
			['Wait', false],
			['Preview', true],
		),
		fit(
			3,
			'borrow',
			'Idle preview',
			'When split, let idle preview slots take finals. They keep each job until done.',
			['Wait', false],
			['Final', true],
		),
		fit(
			3,
			'extra',
			'Extra slots',
			'Add capacity to the preview lane, or the common pool if shared. Each adds $6/hr.',
			['Base', 0],
			['+1', 1],
			['+2', 2],
		),
	],
	fixed: { slots: 3 },
};
function review(
	goal: number,
	title: string,
	brief: string,
	lesson: string,
	start: number[],
	burst?: number,
): LineCard {
	const arrivals: Work[] = [];
	for (let at = 2000; at < 26000; at += 1000) {
		const count = burst && at >= burst && at < burst + 3000 ? 5 : 1;
		for (let i = 0; i < count; i++) {
			const sent = at + (i * 1000) / count;
			arrivals.push(produce('Preview', arrivals.length + 5, sent, 500, sent + 1500, 'express'));
		}
	}
	return {
		...farm,
		goal,
		title,
		brief,
		lesson,
		start,
		load: {
			mode: 'jobs',
			duration: 30000,
			priority: 'express',
			base: 11,
			lease: 6,
			work: [...nJobs(4, (k) => produce('Final', k, 0, 6000, 20000)), ...arrivals],
		},
		goals: [
			['quickRate', 'Previews in 1.5 s', 95, false, '%'],
			['other', 'Finals by 20 s', 4],
			['lease', 'Lease', 35, true, '$/hr'],
		],
	};
}
export const renderFarm = [
	review(
		1,
		'The lighting edit',
		'Four finals start the day. One preview arrives each second from 2 s. Keep 95% within 1.5 s, four finals by 20 s and rent within $35/hr.',
		'An idle preview slot that borrows a six-second final can still be busy when an artist needs it.',
		[0, 0, 0, 0],
	),
	review(
		2,
		'The whole team checks',
		'Five previews per second at 14–17 s. Keep 95% within 1.5 s, four finals by 20 s and rent within $35/hr.',
		'When finals drain, their workers can help with the late rush. Compare lending a slot with renting another.',
		[1, 0, 0, 0],
		14000,
	),
	review(
		3,
		'An early review',
		'The rush moves to 6–9 s. Finals are still waiting. Keep 95% of previews within 1.5 s, four finals by 20 s and rent within $35/hr.',
		'An idle-only loan cannot displace a running job. Extra capacity absorbs the early review without delaying the director.',
		[1, 1, 0, 0],
		6000,
	),
];

const creditOptions = [
	fit(
		1,
		'confirm',
		'ACK',
		'At handoff the queue forgets immediately. Otherwise wait for a successful commit.',
		['Handoff', 'handoff'],
		['Commit', 'commit'],
	),
	fit(
		4,
		'receipt',
		'Unique key',
		'Only a new key adds ten points. Buyer IDs can span several orders.',
		['None', 'append'],
		['Buyer', 'group'],
		['Order', 'once'],
	),
	fit(
		2,
		'validate',
		'Both workers',
		'Reject unreadable messages before writing. They still consume attempts.',
		['Accept all', false],
		['Validate', true],
	),
	fit(
		1,
		'tries',
		'Attempts',
		'Includes the first delivery. Exhausted jobs go to quarantine.',
		['1', 1],
		['2', 2],
		['3', 3],
		['6', 6],
	),
	fit(
		1,
		'delay',
		'Retry after',
		'After a failed delivery, wait this long before another worker can try.',
		['Now', 0],
		['1 s', 1000],
		['2 s', 2000],
		['4 s', 4000],
	),
];
function orders(goal: number, source: typeof credits, start: number[], lesson: string): LineCard {
	return {
		id: 'receipts',
		goal,
		pads: ledger,
		sockets: creditOptions,
		start,
		title: source.title,
		lesson,
		brief: source.brief + ' Settle six valid credits once and quarantine the damaged order by 12 s.',
		load: {
			mode: 'jobs',
			lease: 5,
			duration: source.duration,
			work: source.records.map(({ row, at, offlineUntil, fault }) => ({
				kind: 'Order',
				key: row.id,
				operation: 'credit',
				at,
				work: source.service,
				credit: { buyer: row.group, amount: row.value, valid: row.valid, offlineUntil, fault },
			})),
		},
		goals: [
			['settled', 'Settled once', 6],
			['duplicate', 'Extra credits', 0, true],
			['invalid', 'Invalid credits', 0, true],
			['quarantine', 'Bad jobs isolated', 1],
			['lost', 'Lost or misfiled', 0, true],
		],
	};
}
export const receipts = [
	orders(
		1,
		credits,
		[0, 0, 1, 1, 0],
		'An ACK can disappear after a successful write. A unique receipt and balance change in one operation prevent double credit.',
	),
	orders(
		2,
		recovery,
		[1, 2, 1, 1, 0],
		'Immediate retries can run out before the shard returns. Long pauses can leave the damaged order in circulation past closing.',
	),
];
