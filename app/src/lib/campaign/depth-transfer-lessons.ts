import type { Installation } from './equipment';
import { lab, policy, wire, type Lesson } from './lesson-design';

function statusPath(board: Installation) {
	wire(board,'app','db');
	wire(board,'worker','db');
}
const strategies = ['Overwrite', 'Overwrite and purge', 'Publish versioned files'];
export const transferLessons: Record<string, Lesson> = {
	'edge-opening': lab('How far does a repeat scan travel?',
		'A nearby server can save a copy and answer the next scan without contacting the festival.',
		'Replay the same 13 scans from two locations.',
		'CDN cache policy', ['Pass through, no caching', 'Cache copies'], 'Fast replies within 100 ms',
		'The first scan at each location still needs the origin. Repeat scans can use a local copy.',
		'Wire Cloudflare between Public fiber and Node.js and compare both policies.',
		(board, i) => {
			wire(board, 'fiber', 'cdn', 'app');
			policy(board, 'edge-opening', 'cdn', 'assets', i ? 'CDN' : 'Origin');
		}),
	'edge-ticket': lab('Can a printed ticket show a new stage?',
		'The printed link cannot change. Replacing the file leaves old copies in circulation.',
		'The stage changes at 4 s. Everyone scanning from 5 s needs the correction.',
		'Publishing strategy', strategies, 'Incorrect replies outside correction window',
		'A purge clears copies at the same address. A new address leaves paper tickets pointing to the original.',
		'Compare the publishing strategies on Node.js.',
		(board, i) => policy(board, 'edge-ticket', 'app', 'publish', strategies[i])),
	'edge-cdn': lab('Can fans still open last year’s poster?',
		'The app receives the latest link when a new poster is published. Bookmarks keep their original address.',
		'The new edition appears at 4 s. Someone opens an old link at a location that has never seen the original.',
		'Publishing strategy', strategies, 'Correct editions (%)',
		'A purge cannot restore an overwritten file. Separate addresses let the origin answer both requests.',
		'Compare the editions returned for the homepage and saved links after publication.',
		(board, i) => policy(board, 'edge-cdn', 'app', 'publish', strategies[i])),
	'buffer-admission': {
		...lab('When should the API send an ack?',
			'A synchronous API holds the connection open until the preview is ready. That works for a 250 ms thumbnail. A 1,250 ms render misses the same 500 ms deadline. An asynchronous API can acknowledge (ack) the upload and let a worker finish later.',
			'Four artists send 4 MiB images to the same two worker slots. Change the moment the API releases a job ID and watch the first poll for each image.',
			'Release the job ID', ['After completion', 'On first byte', 'After enqueue'], 'Valid acks within 500 ms',
			'202 Accepted means processing may still be pending. Here the API promises more. It must store the complete file, record the job and enqueue it before returning the ID. An early ID can return 404 on the first poll.',
			'Compare ack timing on Node.js. Will the first GET find a job, and will the artist wait more than 500 ms?',
			(board, i) => policy(board, 'buffer-admission', 'app', 'mode', ['Inline','Before handoff','Buffered'][i])),
		comparison: [{ metric: 'Valid acks within 500 ms', label: 'Usable in time' },
			{ metric: 'Unknown job IDs', label: 'Missing jobs' }, { metric: 'Jobs completed by deadline', label: 'Previews ready' }],
	},
	'upload-status': lab('How much traffic does polling generate?',
		'The API could confirm acceptance locally. Now four judges monitor each preview. Node.js writes a row in PostgreSQL and reads it for each GET. Celery updates that same row from Queued to Running to Completed.',
		'Poll the same eight jobs with two worker slots.', 'Polling interval',['100 ms','500 ms','1,000 ms'],'Status requests',
		'Each GET competes with new uploads for Node.js. If a request would wait over 100 ms, this API returns 503. Poll less while queued to save capacity, or lease more API capacity. A longer interval also delays the next update.',
		'Build PostgreSQL. Connect Node.js and Celery to it. Set the judges’ polling interval on Public fiber. Measure and compare uploads with polling delay.',
		(board,i)=>{statusPath(board);policy(board,'upload-status','fiber','poll',['100','500','1000'][i]);}),
	'async-receipt': {
		...lab('Who owns the bytes when a client leaves?',
			'Whole-body intake holds each unfinished request in API memory. Streaming moves each 2 MiB chunk into staging before accepting the next. An interrupted stream can leave a partial file behind. Keeping its chunks supports a future resume when the client and server implement that protocol.',
			'Send the ack after enqueue. Four video transfers overlap on the same API. One creator disconnects after 6 MiB and their editor restarts uploads from zero.',
			'Body and staging policy', ['Whole body', 'Stream and retain partial', 'Stream and discard partial'], 'Peak API body memory (MiB)',
			'Whole-body intake writes each complete file once. A streaming receiver trades additional staging writes for bounded memory per active request. Cleanup determines how much unfinished data survives the disconnect. Compare those resource costs with the count of complete files available to creators.',
			'Inspect request buffering and disconnect handling on Node.js. One editor now tracks each video. Keep the status connections and check polling on Public fiber.',
			(board, i) => {
				statusPath(board);
				policy(board, 'async-receipt', 'app', 'mode', 'Buffered');
				policy(board, 'async-receipt', 'app', 'transport', i === 0 ? 'Whole body' : 'Stream chunks');
				policy(board, 'async-receipt', 'app', 'cleanup', i === 2 ? 'Discard staged chunks' : 'Keep staged chunks');
			}),
		comparison: [{ metric: 'Peak API body memory (MiB)', label: 'Peak MiB' }, { metric: 'Orphaned upload data (MiB)', label: 'Abandoned MiB' },
			{ metric: 'Staging writes', label: 'Staging writes' }],
	},
};
