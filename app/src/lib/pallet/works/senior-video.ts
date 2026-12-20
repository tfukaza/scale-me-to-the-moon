import { attachment } from './local-bay';
import { videoActs, videoMetrics as m } from '../../campaign/video-acts';
import { deck, mount, positions, wired } from './fitting';
import { runArchive, type ArchiveCard, type InstallationParts } from './senior-video-line';
import { lostAfterReceipt } from './senior-video-orders';
import type { Line } from './types';

// A pad controls a station and the modules fitted to it. The same sockets
// follow the player's installation through all six loads.
const pads = deck(
	['client', 'Crews'],
	['app', 'Server platform', 'nodejs'],
	['store', 'PostgreSQL', 'postgresql'],
	['queue', 'RabbitMQ', 'rabbitmq'],
	['worker', 'FFmpeg + S3', 'encoding-station'],
	['store', 'Receipts'],
	['app', 'Server platform 2', 'nodejs'],
	['app', 'Load balancer', 'nginx'],
);
pads[6].routesFrom = 1; // Same build policy, independent speed and power.
const pin = mount<InstallationParts>();
const sockets = [
	pin(
		0,
		'edge',
		'Package copies',
		'Cloudflare stores finished packages near crews for $5/hr. Cache hits avoid S3 transfer fees. Blueprint requests still reach the server platform.',
		[
			['Direct', false],
			['CDN', true],
		],
	),
	pin(
		1,
		'app',
		'Server platform',
		'The server platform in site A handles both reads and builds. Each level rents more processing power for $8/hr.',
		positions([1, 2, 3], '× A'),
	),
	wired(7, pin(
		6,
		'spare',
		'Server platform 2',
		'A second server platform in site B. Fiber from the load balancer starts the $8/hr rental. Each CPU level adds $8/hr. It shares the routes and tools. Without CDN, the NGINX load balancer in site A alternates requests between the platforms for $4/hr.',
		[['Off', 0], ...positions([1, 2, 3], '× B')],
	), 'both'),
	pin(
		2,
		'writer',
		'Primary',
		'PostgreSQL in A stores blueprint rows. Each level costs $12/hr. Direct receipt increments for the same model wait on one row lock.',
		positions([1, 2, 3], '× A'),
	),
	pin(
		2,
		'reader',
		'Replica',
		'A PostgreSQL replica in B serves blueprint lookups when the primary is unavailable. Each level costs $7/hr.',
		[['No B', 0], ...positions([1, 2, 3], '× B')],
	),
	pin(
		2,
		'redis',
		'Redis',
		'Keep popular blueprint copies in A, B or both for $5/hr per site. A miss needs a live database.',
		[
			['Off', 0],
			['A', 1],
			['B', 2],
			['A+B', 3],
		],
	),
	attachment(wired(
		1,
		pin(
			3,
			'queue',
			'Intake',
			'Inline builds share the server platform CPU with reads. The client waits for S3. With RabbitMQ, FFmpeg can finish after the receipt.',
			[
				['Inline', false],
				['Queue', true],
			],
		),
		'source',
	), 1, 'ffmpeg', 0),
	pin(
		4,
		'workers',
		'FFmpeg',
		'Each pair of FFmpeg slots rents for $8/hr and takes work from RabbitMQ. One part takes 240 ms. S3 costs $3/hr plus outgoing bytes.',
		[
			['None', 0],
			['2 slots', 1],
			['4 slots', 2],
			['6 slots', 3],
			['8 slots', 4],
		],
	),
	wired(
		1,
		pin(
			5,
			'log',
			'Launch stamps',
			'Update a locked PostgreSQL counter per receipt or append each stamp to Kafka for $7/hr. A log can acknowledge a stamp before it reaches the totals.',
			[
				['Row', false],
				['Kafka', true],
			],
		),
		'source',
	),
	pin(
		5,
		'report',
		'ClickHouse',
		'A ClickHouse worker consumes Kafka batches every second for $8/hr. It sees only receipts sent to the log.',
		[
			['Off', false],
			['Count', true],
		],
	),
];
const levels: Pick<ArchiveCard, 'title' | 'brief' | 'lesson' | 'start' | 'load' | 'raw' | 'review'>[] = [
	{
		title: 'The launch archive',
		brief:
			'Crews read 24 blueprints and 36 two-MB packages per second. Store at least 7 of 8 builds in S3 by 20 s. One may still be in flight. A receipt alone cannot supply a package.',
		lesson:
			'A long build occupied the same worker that read blueprints. Extra CPU or another host can shorten that wait. The lease leaves less money for S3 transfers.',
		start: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
		load: {
			...videoActs[0],
			targets: [...videoActs[0].targets, { metric: m.uploadsStored, threshold: 7 }],
		},
		raw: [3],
		review: 'page',
	},
	{
		title: 'A receipt and a rocket',
		brief:
			'Three-part packages arrive in waves, 72 in 24 s. A receipt is due in 1 s. Store the finished kits within 10 s and leave at most five accepted builds unfinished at close.',
		lesson:
			'Inspect the same package at acknowledgement and storage. Moving work to RabbitMQ can free the server platform, but only active workers drain the queue.',
		start: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
		load: videoActs[1],
		raw: [0, 4, 2],
		review: 'store',
	},
	{
		title: 'Everyone wants model 0',
		brief:
			'Four in five lookups ask for one model. Crews read 120 blueprints and 180 packages per second on average. Keep both fast through the rush and keep building.',
		lesson:
			'Cloudflare copies packages. Redis copies blueprint rows. Moving only the heavy packages off S3 still leaves repeated reads competing at PostgreSQL.',
		start: [0, 0, 0, 0, 0, 0, 1, 2, 0, 0],
		load: videoActs[2],
		raw: [0, 4, 2],
		review: 'segment',
	},
	{
		title: 'Count the launches',
		brief:
			'Crews now send 120 launch receipts per second on average. Most refer to model 0. Count the stamps within 10 s without slowing blueprint reads.',
		lesson:
			'Direct increments for a popular model line up at its counter. With batching, the log can confirm receipt before a worker updates totals. Check how many have actually been counted.',
		start: [1, 1, 0, 0, 0, 1, 1, 2, 0, 0],
		load: videoActs[3],
		raw: [0, 4, 2],
		review: 'view',
	},
	{
		title: 'Two power cuts',
		brief:
			'Site A loses the server platform, PostgreSQL and Redis at 6–12 s. B follows at 16–22 s. Background services span both sites, so keep counting stamps within 10 s and leave at most 5 builds unfinished.',
		lesson:
			'A spare app needs a working path to a blueprint. During an outage the surviving database can handle more work with a larger replica or help from local copies.',
		start: [1, 1, 0, 0, 0, 1, 1, 2, 1, 1],
		load: {
			...videoActs[4],
			targets: [
				...videoActs[4].targets,
				{ metric: m.uploadsProcessing, threshold: 5, maximum: true },
				{ metric: m.countDelay, threshold: 10, maximum: true },
			],
		},
		raw: [0, 4, 2],
		review: 'replica',
	},
	{
		title: 'The final countdown',
		brief:
			'Six builds/s until 29 s. A fails at 8–14 s and B at 20–26 s. Clear every acknowledged build by 30 s, protect the slowest 1% of reads and pay for 730 hours.',
		lesson:
			'A readiness percentile sees only completed work. Failures before receipt count against the site’s 5% limit. Every issued receipt needs a finished package. Extra slots can drain the backlog but raise the monthly bill.',
		start: [1, 1, 2, 0, 1, 3, 1, 2, 1, 1],
		load: {
			...videoActs[5],
			classes: videoActs[5].classes.map((c) => (c.op === 'upload' ? { ...c, perSecond: 6, until: 29 } : c)),
			targets: [
				...videoActs[5].targets,
				{ metric: lostAfterReceipt, threshold: 0, maximum: true },
				{ metric: m.uploadsProcessing, threshold: 0, maximum: true },
			],
		},
		raw: [0, 4, 2],
		review: 'store',
	},
];
export const seniorVideo: Line<ArchiveCard> = {
	cards: levels.map((level, i) => ({
		...level,
		goal: i + 1,
		id: 'video-site',
		pads,
		sockets,
		// The gateway stands between Crews and both platforms whenever
		// Node.js 2 is rented without a CDN; offline ends hide their links.
		links: [[0, 7], [7, 1], [7, 6]],
		// Left to right: Crews, gateway, both platforms, storage, workers.
		aisles: [[0], [7], [1, 6], [2, 3], [4, 5]],
		cargo: 'order',
	})),
	run: runArchive,
};
