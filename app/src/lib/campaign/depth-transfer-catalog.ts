import type { Experiment } from './experiment';
import type { Dial, Target } from './runtime';
import { uploadTick } from './depth-transfer-upload';

const assetPolicy: Dial = {
	key: 'assets',
	label: 'Asset policy',
	choices: ['Origin', 'CDN'],
	choiceLabels: { Origin: 'Pass through, no caching', CDN: 'Cache copies' },
	help: 'Pass through sends every request to Node.js. Cache copies lets each location reuse a file at the same address.',
};
const publishing: Dial = {
	key: 'publish',
	label: 'Publishing strategy',
	choices: ['Overwrite', 'Overwrite and purge', 'Publish versioned files'],
	help: 'Overwrite replaces the file at the same address. A purge also asks Cloudflare to discard its copies. Versioned files keep each edition at a separate address.',
};
const mode: Dial = {
	key: 'mode',
	label: 'Ack timing',
	choices: ['Inline', 'Before handoff', 'Buffered'],
	choiceLabels: { Inline: 'After completion', 'Before handoff': 'On first byte', Buffered: 'After enqueue' },
	help: 'First byte returns an ID before storage. After enqueue waits for storage and RabbitMQ. After completion waits for the worker too.',
};
const polling: Dial[] = [
	{
		key: 'poll',
		defaultWhenMissing: '100',
		label: 'Polling interval',
		choices: ['100', '250', '500', '1000'],
		choiceLabels: { 100: '100 ms', 250: '250 ms', 500: '500 ms', 1000: '1,000 ms' },
		help: 'Every dashboard sends a GET at this interval. Faster checks consume more API capacity.',
	},
	{
		key: 'backoff',
		defaultWhenMissing: 'Keep interval',
		label: 'While queued',
		choices: ['Keep interval', 'Back off'],
		choiceLabels: { 'Back off': 'Back off to 1,500 ms' },
		help: 'After a queued response, wait longer before polling again. Running jobs use the normal interval.',
	},
];
const transport: Dial = {
	key: 'transport',
	label: 'Request body',
	choiceLabels: { 'Whole body': 'Buffer entire request', 'Stream chunks': 'Stream to storage' },
	choices: ['Whole body', 'Stream chunks'],
	help: 'Whole-body intake assembles the entire file in API memory. Streaming flushes 2 MiB chunks to staging as they arrive.',
};
const cleanup: Dial = {
	key: 'cleanup',
	label: 'Client disconnect',
	choiceLabels: { 'Keep staged chunks': 'Keep partial upload', 'Discard staged chunks': 'Delete partial upload' },
	choices: ['Keep staged chunks', 'Discard staged chunks'],
	help: 'Retained chunks remain on disk for a future resume. These clients always restart from the beginning.',
};
const target = (metric: string, threshold: number, maximum = false): Target => ({ metric, threshold, maximum });
const edgeTargets = [target('Fast replies within 100 ms', 5), target('Most origin fetches per location', 3, true)];
const edge = {
	tier: 'New Grad',
	model: 'staticAssets',
	stack: ['Cloudflare', 'Node.js'],
	duration: 8,
	interval: 50,
	observations: ['Viewer requests offered', 'Viewer replies delivered', 'Stale viewer replies', 'Origin fetches'],
	measurementVersion: 5,
} as const;
const uploads = {
	tier: 'Junior',
	model: 'uploadIntake',
	stack: ['Node.js', 'RabbitMQ', 'Celery'],
	interval: uploadTick,
	duration: 7,
	measurementVersion: 5,
	gradingVersion: 2,
	observations: ['Status requests', 'Rejected uploads', 'Worst polling delay (ms)'],
} as const;
const ackTargets = (count: number) => [
	target('Valid acks within 500 ms', count),
	target('Jobs completed by deadline', count),
	target('Unknown job IDs', 0, true),
];
const dashboard = (count: number) => target('All dashboards updated within 600 ms (jobs)', count);
export const transferRecipes: Experiment[] = [
	{
		...edge,
		id: 'edge-opening',
		title: 'Opening day',
		objective: 'Deliver all 13 ticket scans. Answer at least five within 100 ms and fetch from Node.js at most three times per location.',
		dials: [assetPolicy],
		configuration: { event: 'opening', regions: 'Two locations' },
		targets: [target('Viewer replies delivered', 13), ...edgeTargets],
	},
	{
		...edge,
		id: 'edge-ticket',
		title: 'A last-minute correction',
		objective:
			'Fans scan the QR code printed on their ticket to open the festival poster. Answer at least five scans within 100 ms, fetch from Node.js at most three times per location, and show the corrected poster to every scan from 5 s on.',
		dials: [assetPolicy, publishing],
		configuration: { posterLink: 'printed', regions: 'Two locations' },
		targets: [
			target('Incorrect replies outside correction window', 0, true),
			target('Viewer replies delivered', 13),
			...edgeTargets,
		],
	},
	{
		...edge,
		id: 'edge-cdn',
		title: 'The collector’s edition',
		objective: 'The festival app gets the latest poster link at 4 s. Keep saved links working for last year’s artwork, too. Deliver every requested edition, with five replies within 100 ms and at most three origin fetches per location.',
		observations: ['Correct saved links', 'Correct current requests', 'Wrong editions', 'Origin fetches'],
		dials: [
			assetPolicy, publishing,
			{
				key: 'regions',
				label: 'Audience',
				choices: ['One location', 'Two locations'],
				help: 'The far location opens a shared link without a copy of last year’s poster.',
			},
		],
		targets: [target('Correct editions (%)', 100), target('Saved links correct (%)', 100), ...edgeTargets],
		configuration: { event: 'gallery', regions: 'Two locations' },
	},
	{
		...uploads,
		id: 'buffer-admission',
		title: 'When should the API acknowledge an upload?',
		objective:
			'Artists think their uploads failed while they wait for previews. Return a job ID within 500 ms of the final byte. The first status poll must work. Finish all four previews by 4.5 s.',
		configuration: { batch: 'small' },
		dials: [mode],
		targets: ackTargets(4),
		observations: ['Last file ready (ms)'],
	},
	{
		...uploads,
		id: 'upload-status',
		title: 'Can polling overwhelm the API?',
		duration: 10,
		objective:
			'Four judges track each of six previews. Two more artists submit while the dashboards poll. Accept all eight uploads within 500 ms of the final byte, finish by 8 s and show every judge each completion within 600 ms.',
		configuration: { batch: 'panel' },
		dials: [mode, ...polling],
		targets: [...ackTargets(8), dashboard(8)],
	},
	{
		...uploads,
		id: 'async-receipt',
		title: 'Handle overlapping video uploads',
		objective:
			'Three videos overlap. A fourth artist disconnects after 6 MiB and will restart from zero. Keep acks within 500 ms and polling delay within 600 ms. Finish three previews by 6 s within 8 MiB of API buffers. Delete partial data.',
		configuration: { batch: 'large' },
		dials: [transport, mode, cleanup, ...polling],
		targets: [
			...ackTargets(3),
			dashboard(3),
			target('Peak API body memory (MiB)', 8, true),
			target('Orphaned upload data (MiB)', 0, true),
			target('Incomplete uploads accepted', 0, true),
		],
		observations: ['Staging writes', 'Status requests', 'Worst polling delay (ms)'],
	},
];
