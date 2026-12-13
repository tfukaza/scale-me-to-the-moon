interface Option {
	label: string;
	result: string;
	steps: readonly string[];
}

export interface WorkshopExercise {
	question: string;
	options: readonly Option[];
}

const option = (label: string, result: string, ...steps: string[]): Option => ({ label, result, steps });
const compare = (question: string, ...options: Option[]): WorkshopExercise => ({ question, options });

// These small examples isolate the mechanism before the player changes the full board.
export const workshopExercises: Readonly<Partial<Record<string, readonly (readonly WorkshopExercise[])[]>>> = {
	'redis-hot-key': [
		[
			compare('Look up the featured post during the surge',
				option('Database has room', 'PostgreSQL starts the lookup right away. The app can return the stored edition as soon as the query finishes.', 'Reader', 'App', 'Database lookup', 'Reply'),
				option('Database is busy', 'This lookup waits behind other readers asking for the same post. The right edition can still arrive after the deadline.', 'Reader', 'App', 'Lookup waits', 'Late reply')),
		],
		[
			compare('Request a post from the cache',
				option('Repeat a popular post', 'A hit serves the copy from memory and avoids a primary read.', 'App', 'Redis hit', 'Reply'),
				option('Request a new post', 'A miss reads the primary and fills Redis. The next request can reuse that copy.', 'App', 'Redis miss', 'PostgreSQL', 'Fill Redis')),
		],
		[
			compare('Read after an edit. The old edition was cached at 0 s and an editor publishes at 3 s.',
				option('2-second TTL, read at 4 s', 'The old copy expired at 2 s. This miss fetches the new edition from PostgreSQL.', 'Copy expires at 2 s', 'Edit at 3 s', 'Miss at 4 s', 'New edition'),
				option('8-second TTL, read at 4 s', 'The cached copy is still eligible. Redis can return the old edition quickly.', 'Edit at 3 s', 'Hit at 4 s', 'Old edition'),
				option('Invalidate on edit', 'Removing the cached key when the write succeeds sends the next read to the primary. Every write path needs to apply the rule.', 'Edit at 3 s', 'Remove cached copy', 'Miss at 4 s', 'New edition'),
				option('Write-through', 'The app updates PostgreSQL and then the cached copy before replying. The next read is a hit on the new edition, and every save pays a second trip.', 'Edit at 3 s', 'PostgreSQL commit', 'Update cached copy', 'Hit at 4 s', 'New edition')),
		],
	],
	'worker-capacity': [
		[
			compare('Submit a video upload',
				option('Render inline', 'The upload request waits until the encode finishes. A slow job can keep a request slot occupied.', 'Upload', 'Encode', 'Reply'),
				option('Queue the render', 'The producer submits a job. The receipt confirms acceptance and the worker completes the result separately.', 'Upload', 'Queue accepts job', 'Receipt', 'Worker renders later')),
		],
		[
			compare('Two preview jobs are ready when the workers are idle',
				option('One connected worker', 'One preview starts. The other waits for the same worker to finish.', 'First preview starts', 'Second preview waits'),
				option('Two connected workers', 'Each worker takes a preview. They finish in parallel, even though each preview takes the same time to render.', 'First preview starts', 'Second preview starts')),
		],
		[
			compare('Free a worker while an HD copy and a later preview are waiting',
				option('Arrival order', 'The older HD job starts. The preview can miss the opening while waiting for the worker.', 'HD starts', 'Preview waits'),
				option('Previews first', 'The preview starts first. Any HD job already running continues, and the waiting HD copy gets a later turn.', 'Preview starts', 'Waiting HD follows')),
		],
	],
	'embedded-store': [
		[
			compare('Send a signature to the guestbook',
				option('Database accepts it', 'The database saves the signature and confirms the write to the web app, which can then tell the visitor it was saved.', 'Visitor signs', 'Database saves', 'App confirms'),
				option('Database is unreachable', 'The app cannot save the signature over the network. It needs to report a failure so the visitor knows the signature was not saved.', 'Visitor signs', 'Database unreachable', 'App reports failure')),
		],
		[
			compare('Check the write result',
				option('Check the receipt', 'The response says the app acknowledged the write. It does not show what a later read returns.', 'Write', 'Acknowledgement'),
				option('Read the saved signature', 'Compare the returned signature with the value sent to verify that the app can retrieve the expected record.', 'Read', 'Stored signature', 'Compare with original')),
		],
		[
			compare('Choose storage for two example deployments',
				option('Single host, modest writes', 'SQLite opens a database file on the same machine and keeps the database inside the app process.', 'Web app', 'SQLite library', 'Local file'),
				option('Several app hosts sharing data', 'A database server gives the apps one shared destination. Independent local files would require a synchronization design.', 'App hosts', 'Network', 'Shared database')),
		],
	],
	'primary-capacity': [
		[
			compare('Eight shoppers ask for product pages at the same time',
				option('Four lookups can finish', 'Four shoppers get answers in this round and four wait. More arrivals can make that line grow.', '8 lookups arrive', '4 finish', '4 wait'),
				option('Eight lookups can finish', 'All eight shoppers get answers in this round. There are no remaining lookups from this group.', '8 lookups arrive', '8 finish', '0 wait')),
		],
		[
			compare('Compare two database sizes that both meet the shopper deadline',
				option('Lease the smaller passing size', 'Shoppers meet the target on this launch, and the shop has more of its budget left.', 'Deadline met', 'Lower lease'),
				option('Lease the larger passing size', 'The shop pays more for extra capacity. A heavier launch would show whether that additional capacity helps.', 'Deadline met', 'Higher lease', 'More capacity')),
		],
	],
	'cache-eviction': [
		[
			compare('Readers request Featured, Archive, Featured again, then New',
				option('First in, first out', 'Featured came in first. Reading it again did not change when it entered, so New takes its slot.', 'Featured removed', 'Archive and New stay'),
				option('Least recently used', 'The second Featured request made it recent. Archive has gone longest without a read, so New takes its slot.', 'Archive removed', 'Featured and New stay')),
		],
		[
			compare('Choose what the next reader requests',
				option('Read Featured', 'LRU kept Featured and can serve it from the cache. FIFO needs another origin fetch.', 'LRU hit', 'FIFO miss'),
				option('Read Archive', 'FIFO kept Archive and can serve it from the cache. LRU needs another origin fetch.', 'FIFO hit', 'LRU miss')),
		],
	],
};
