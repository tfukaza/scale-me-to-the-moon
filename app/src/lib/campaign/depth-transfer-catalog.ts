import type { Experiment } from './experiment';
import type { Dial, Target } from './runtime';
import { uploadTick } from './depth-transfer-upload';

const assetPolicy: Dial = {
	key: 'assets', label: 'Asset policy', choices: ['Origin', 'CDN', 'CDN + invalidate', 'CDN + versioned URLs'],
	choiceLabels: { Origin: 'Pass through, no caching', CDN: 'Cache copies', 'CDN + invalidate': 'Cache, purge on publish', 'CDN + versioned URLs': 'Cache, versioned URLs' },
	help: 'Pass through sends every request on to Node.js. Cache copies keeps a copy of each URL at every location. A purge tells each location to drop its copy when a file changes, and reaches the far location a second later. Versioned URLs publish each change under a new URL.',
};
const mode: Dial = {
	key: 'mode', label: 'Receipt timing', choices: ['Inline', 'Before handoff', 'Buffered'],
	choiceLabels: { Inline: 'After processing', 'Before handoff': 'On first byte', Buffered: 'After durable job handoff' },
	help: 'A creator polls the returned job ID immediately. The job becomes durable after the entire body is staged and the broker accepts the handoff.',
};
const transport: Dial = { key: 'transport', label: 'Request body', choices: ['Whole body', 'Stream chunks'],
	help: 'Whole-body intake assembles the entire file in API memory. Streaming flushes 2 MiB chunks to staging as they arrive.' };
const cleanup: Dial = { key: 'cleanup', label: 'Interrupted transfer', choices: ['Keep staged chunks', 'Discard staged chunks'],
	help: 'Retained chunks remain on disk for a future resume. These clients always restart from the beginning.' };
const target = (metric: string, threshold: number, maximum = false): Target => ({ metric, threshold, maximum });
const edgeTargets = [target('Fast replies within 100 ms', 5), target('Most origin fetches per location', 3, true)];
const edge = { tier: 'New Grad', model: 'staticAssets', stack: ['Cloudflare', 'Node.js'], duration: 8, interval: 50,
	observations: ['Viewer requests offered', 'Viewer replies delivered', 'Stale viewer replies', 'Origin fetches'], measurementVersion: 4 } as const;
const uploads = { tier: 'Junior', model: 'uploadIntake', stack: ['Node.js','RabbitMQ','Celery'], interval: uploadTick,
	duration: 7, measurementVersion: 4, observations: ['Peak API body memory (MiB)', 'Last file ready (ms)', 'Abandoned staging (MiB)'] } as const;
const receiptTargets = (count: number) => [target('Pollable receipts within 500 ms of final byte', count),
	target('Complete files ready by deadline', count), target('Receipts with missing job state', 0, true)];
export const transferRecipes: Experiment[] = [
	{ ...edge, id: 'edge-ticket', title: 'Ticket scans',
		objective: 'Fans scan the QR code printed on their ticket to open the festival poster. Answer at least five scans within 100 ms, fetch from Node.js at most three times per location, and show the corrected poster to every scan from 5 s on.',
		dials: [assetPolicy], configuration: { posterLink: 'printed', regions: 'Two locations' },
		targets: [target('Incorrect replies outside correction window', 0, true), target('Viewer replies delivered', 13), ...edgeTargets] },
	{ ...edge, id: 'edge-cdn', title: 'The festival app',
		objective: 'Fans now open the poster from the festival app, which can change its link when the correction goes live at 4 s. Every fan must get the corrected poster from that moment, near or far. Keep at least five replies within 100 ms and at most three fetches from Node.js per location.',
		dials: [assetPolicy, { key: 'regions', label: 'Audience', choices: ['One location','Two locations'],
			help: 'Each location keeps its own copies. A purge reaches the far location one second after publication.' }],
		targets: [target('Fresh asset delivery (%)', 100), ...edgeTargets], configuration: { regions: 'Two locations' } },
	{ ...uploads, id: 'buffer-admission', title: 'Give creators a working receipt',
		objective: 'Four artists submit 4 MiB images to the festival. Their editor immediately polls GET /jobs/{id} to track processing. Return a usable receipt within 500 ms of each final byte and make all four previews ready by 4.5 s.',
		configuration: { batch: 'small' }, dials: [mode], targets: receiptTargets(4) },
	{ ...uploads, id: 'async-receipt', title: 'Handle overlapping video uploads',
		objective: 'Three 12–16 MiB videos overlap with a fourth creator who disconnects after 6 MiB and will restart. Keep the editor’s receipt contract, publish all three complete files by 6 s, stay within 8 MiB of body memory, and reclaim the interrupted transfer.',
		configuration: { batch: 'large' }, dials: [transport, mode, cleanup], targets: [...receiptTargets(3),
			target('Peak API body memory (MiB)', 8, true), target('Abandoned staging (MiB)', 0, true), target('Incomplete files published', 0, true)] },
];
