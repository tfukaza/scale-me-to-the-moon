import type { Installation } from './equipment';
import { lab, policy, wire, type Lesson } from './lesson-design';

const assets = ['CDN', 'CDN + invalidate', 'CDN + versioned URLs'];
function cdnPolicy(board: Installation, id: string, choice: string) {
	wire(board, 'fiber', 'cdn', 'app');
	policy(board, id, 'cdn', 'assets', choice);
}
const edgeColumns = [
	{ metric: 'Stale viewer replies', label: 'Stale replies' },
	{ metric: 'Fast replies within 100 ms', label: 'Fast replies' },
	{ metric: 'Origin fetches', label: 'Origin fetches' },
];
export const transferLessons: Record<string, Lesson> = {
	'edge-ticket': {
		...lab('What does a printed QR code fetch after an edit?',
			'The QR code sends every scan directly to the URL printed on the ticket. With versioning, that URL is Poster-v1. Publishing Poster-v2 creates a separate URL, and every printed ticket still opens Poster-v1. Invalidation keeps the printed URL and clears each edge’s cached copy.',
			'At 4 s the organizer publishes the correction and, with invalidation, sends the purge. It clears the near cache at 4 s and the far cache at 5 s. The far viewer who scans at 4.3 s can still get v1. The promise starts at 5 s.',
			'Publication policy', assets, 'Incorrect replies outside correction window',
			'After the purge reaches a location, its next scan fetches v2 at the same URL. With versioned URLs, a scan keeps requesting Poster-v1 even after 5 s.',
			'Open Cloudflare to inspect its asset policy. Measure the ticket scans to see which bytes came back.',
			(board, i) => cdnPolicy(board, 'edge-ticket', assets[i])),
		comparison: [{ metric: 'Incorrect replies outside correction window', label: 'Late corrections' }, ...edgeColumns.slice(1)],
	},
	'edge-cdn': {
		...lab('The app can update its poster link',
			'This time viewers get the link from the festival app. At publication the app can switch its link from Poster-v1 to Poster-v2. The first request for Poster-v2 at each location fetches the correction from the origin and fills the cache.',
			'With invalidation, the organizer sends the purge when the correction goes live at 4 s. The near cache clears immediately, and the far cache clears at 5 s. The far viewer opens the app at 4.3 s, during that one-second delay.',
			'Publication policy', assets, 'Stale viewer replies',
			'A fast hit can return yesterday’s venue. A cold miss for the new URL pays an origin round trip and returns the corrected poster. The result identifies the version each viewer actually received.',
			'Use the same Cloudflare installation and choose a policy for the app’s immediate freshness promise.',
			(board, i) => cdnPolicy(board, 'edge-cdn', assets[i])),
		comparison: edgeColumns,
	},
	'buffer-admission': {
		...lab('When can an editor use the receipt?',
			'The creator submits POST /uploads and follows the returned ID with GET /jobs/{id}. The service stages the complete body, records a durable job in RabbitMQ, and lets Celery generate the preview. The clients can poll a queued, running, or ready job.',
			'Four artists send 4 MiB images to the same two worker slots. Change the moment the API releases a job ID and watch the first poll for each image.',
			'Release the job ID', ['After processing', 'On first byte', 'After durable handoff'], 'Pollable receipts within 500 ms of final byte',
			'Responding on the first byte produces a missing status record. Waiting for the preview gives a working receipt after the editor’s deadline. A durable handoff lets processing continue after the creator gets a usable ID.',
			'Open Node.js to inspect receipt timing. Trace when the artist can poll and when the preview becomes ready.',
			(board, i) => policy(board, 'buffer-admission', 'app', 'mode', ['Inline','Before handoff','Buffered'][i])),
		comparison: [{ metric: 'Pollable receipts within 500 ms of final byte', label: 'Usable in time' },
			{ metric: 'Receipts with missing job state', label: 'Missing jobs' }, { metric: 'Complete files ready by deadline', label: 'Previews ready' }],
	},
	'async-receipt': {
		...lab('Who owns the bytes when a client leaves?',
			'Whole-body intake holds each unfinished request in API memory. Streaming moves each 2 MiB chunk into staging before accepting the next. An interrupted stream can leave a partial file behind. Keeping its chunks supports a future resume when the client and server implement that protocol.',
			'Hold the receipt at durable handoff. Four video transfers overlap on the same API. One creator disconnects after 6 MiB and their editor restarts uploads from zero.',
			'Body and staging policy', ['Whole body', 'Stream and retain partial', 'Stream and discard partial'], 'Peak API body memory (MiB)',
			'Whole-body intake writes each complete file once. A streaming receiver trades additional staging writes for bounded memory per active request. Cleanup determines how much unfinished data survives the disconnect. Compare those resource costs with the count of complete files available to creators.',
			'Inspect the transfer and receipt policies on Node.js. Use the file trace to diagnose a memory, cleanup, or polling miss.',
			(board, i) => {
				policy(board, 'async-receipt', 'app', 'mode', 'Buffered');
				policy(board, 'async-receipt', 'app', 'transport', i === 0 ? 'Whole body' : 'Stream chunks');
				policy(board, 'async-receipt', 'app', 'cleanup', i === 2 ? 'Discard staged chunks' : 'Keep staged chunks');
			}),
		comparison: [{ metric: 'Peak API body memory (MiB)', label: 'Peak MiB' }, { metric: 'Abandoned staging (MiB)', label: 'Abandoned MiB' },
			{ metric: 'Staging writes', label: 'Staging writes' }],
	},
};
