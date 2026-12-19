import type { Role, Transit } from './network';
import { enqueueUploads, type Job } from '../video';
import { newCatalog, type Catalog, type CityAccessCheck } from './access';
import type { CacheLookup } from '../cache-policy';
import { postRetention, storePost, insertInboxPost, type Publication } from './publications';
import type { FilmAddress, FilmRead } from './film-delivery';

export type Operation =
	| 'publish'
	| 'read'
	| 'replica'
	| 'checkout'
	| 'shorten'
	| 'redirect'
	| 'message'
	| 'feed'
	| 'briefing'
	| 'linked-read'
	| 'linked-write'
	| 'search'
	| 'location'
	| 'nearby'
	| 'crawl'
	| 'play'
	| 'subscribe'
	| 'upload'
	| 'price-edit'
	| 'member-preview'
	| 'private-report';
interface HeadlineVersion {
	version: number;
	deleted: boolean;
	recoveryEpoch?: number;
}
export type HeadlineResult = HeadlineVersion & { dataset: string };
export interface CollectionRequest {
	readonly sections: 'posts' | 'posts-and-headline';
	readonly scope: 'public' | 'following';
}
export interface BriefingResult {
	posts: number[];
	headline: HeadlineResult;
}

export function servesPosts(op: Operation) {
	return op === 'feed' || op === 'briefing';
}

export function collectionRequest(op: Operation, hasFollowers: boolean, supplied?: CollectionRequest): CollectionRequest | undefined {
	if (!servesPosts(op)) return;
	return supplied ?? {
		sections: op === 'briefing' ? 'posts-and-headline' : 'posts',
		scope: op === 'feed' && hasFollowers ? 'following' : 'public',
	};
}

export function wantsHeadline(r: Pick<Request, 'operation' | 'collection'>) {
	return r.collection ? r.collection.sections === 'posts-and-headline' : r.operation === 'briefing';
}

/** A local commit can survive either the loss of its replica confirmation
 * or the loss of the subsequent reply to the customer. */
export interface SqlCommit {
	writer: string;
	required: 'local' | 'replica';
	committedAt: number;
	replica?: string;
	appliedAt?: number;
	acknowledgedAt?: number;
}

export interface Request {
	roof?: import('./application-roof').MachineRun;
	branch?: { parent: number; lane: number };
	/** A SQL message that can finish after the roof has stopped waiting. */
	readCallerId?: number;
	id: number;
	operation: Operation;
	promiseMs?: number;
	/** Customer expectation, independent of waitForReplica on the installed Call. */
	requireReplicaAck?: boolean;
	offerOrdinal?: number;
	routingOrder?: number;
	/** A specific dataset at dispatch, independent of the current primary's availability. */
	dataset?: string;
	/** Position within this gateway's incoming stream on a split public route. */
	appOrdinal?: number;
	/** App that actually admitted and ran this request, even if its downstream call failed. */
	handler?: string;
	admissionRefusal?: string;
	routeFailure?: import('./state').CityRouteFailure;
	wanFailure?: import('./state').CityWanFailure;
	/** Time power stopped the booked CPU stroke, before its completion was observed. */
	hostStoppedAt?: number;
	start: number;
	key: number;
	token: number;
	uploadStore?: string;
	uploadReceipt?: UploadReceipt;
	uploadStarted?: number;
	screening?: number;
	film?: FilmAddress;
	filmReply?: FilmRead;
	manual: boolean;
	from: string;
	path: Transit[][];
	trace: string[];
	visits: string[];
	seenStock?: number;
	committed?: boolean;
	/** Fixed at the outgoing Call, independent of later policy and program edits. */
	waitForReplica?: boolean;
	replicaApplyMs?: number;
	sqlCommit?: SqlCommit;
	version?: number;
	transportMs?: number;
	waitMs?: number;
	queryMs?: number;
	reader?: import('./state').ReaderVisit;
	collection?: CollectionRequest;
	/** The subscription list observed when the customer opened the page. */
	following?: readonly string[];
	feedCutoff?: number;
	feedReply?: number[];
	author?: string;
	feedPages?: number[][];
	post?: number;
	checkoutCorrect?: boolean;
	businessRejection?: string;
	openingHeadlines?: Record<string, HeadlineVersion>;
	expectedHeadlineDataset?: string;
	headlineReply?: HeadlineResult;
	briefing?: BriefingResult;
	linked?: import('./linked-tables').LinkedRead;
	edit?: import('../../game/resources/rows').Row;
	mutation?: import('./linked-tables').RecordMutation;
	savedRow?: import('../../game/resources/rows').Row;
	cache?: string;
	cachePath?: Transit[];
	cacheLookup?: CacheLookup;
	savedEdge?: string;
	short?: { writer: string; key: number };
	access?: CityAccessCheck;
	previewStore?: string;
	protectedPayload?: boolean;
}
export interface Copy {
	availableAt?: number;
	id: number;
	phase: 'starting' | 'ready' | 'draining' | 'failed';
	due: number;
	revision: number;
}
export interface Fleet {
	nextId: number;
	min: number;
	max: number;
	reserved: number;
	auto: boolean;
	revision: number;
	copies: Copy[];
	busy: number;
	quiet: number;
	rolloutTarget?: number;
}
export type CloudCapacity = Pick<Fleet, 'min' | 'reserved'>;
export const podBootSeconds = 4;
export const podAdmissionsPerSecond = 12;
export const maxNodeFloors = 3;

export function stopPods(f: Fleet) {
	f.copies.length = 0;
	f.busy = f.quiet = 0;
	delete f.rolloutTarget;
}

/** A parked design can provision its floor before the measurement opens. */
export function provisionFloor(f: Fleet) {
	if (f.copies.length > f.min) f.copies.length = f.min;
	while (f.copies.length < f.min)
		f.copies.push({ id: f.nextId++, phase: 'ready', due: 0, revision: f.revision });
}

export function fleet(): Fleet {
	return {
		min: 1,
		max: 3,
		reserved: 1,
		auto: true,
		revision: 1,
		nextId: 2,
		copies: [{ id: 1, phase: 'ready', due: 0, revision: 1 }],
		busy: 0,
		quiet: 0,
	};
}
export function scale(f: Fleet, now: number, slots = Infinity) {
	const limit = Math.min(f.max, slots);
	const wasStarting = f.copies.some(c => c.phase === 'starting');
	for (const c of f.copies) if (c.phase === 'starting' && now >= c.due) c.phase = 'ready';
	f.copies = f.copies.filter((c) => c.phase !== 'draining' || c.due > now);
	const floor = f.rolloutTarget;
	if (floor !== undefined) {
		const desired = Math.min(limit, Math.max(f.min, floor));
		const ready = f.copies.filter(c => c.phase === 'ready');
		const previous = ready.filter(c => c.revision !== f.revision);
		const updated = ready.length - previous.length;
		let excess = Math.max(0, ready.length - desired);
		for (const c of previous) {
			if (excess-- <= 0) break;
			c.phase = 'draining';
			c.due = now + 2;
		}
		if (updated >= desired) delete f.rolloutTarget;
		else if (f.copies.length < slots && !f.copies.some(c => c.phase === 'starting')) {
			f.copies.push({ id: f.nextId++, phase: 'starting', due: now + podBootSeconds, revision: f.revision });
		}
		f.busy = 0;
		return;
	}
	let active = f.copies.filter((c) => c.phase === 'ready' || c.phase === 'starting').length;
	if (!wasStarting && f.busy <= Math.max(3, active * 5)) f.quiet++;
	else f.quiet = 0;
	const target = Math.min(
		limit,
		Math.max(f.min, f.auto && f.busy > active * 8 ? active + 1 : f.auto && f.quiet < 5 ? active : f.min),
	);
	if (target > active && f.copies.length < slots) {
		const healthy = f.copies.find((c) => c.phase === 'ready')?.revision ?? f.revision;
		f.copies.push({ id: f.nextId++, phase: 'starting', due: now + podBootSeconds, revision: healthy });
	}
	if (target < active)
		for (const c of f.copies)
			if (active > target && c.phase === 'ready') {
				c.phase = 'draining';
				c.due = now + 2;
				active--;
			}
	f.busy = 0;
}
export interface Data {
	dataset?: string;
	recoveryEpoch?: number;
	version: number;
	slots: number;
	holds: Record<number, number>;
	lastCharge: number;
	charges: number;
	oversells: number;
	generation: number;
	latestLocation: number;
	shortLinks: number;
	chats: number;
	posts?: Publication[];
	authorPosts?: Record<string, Publication[]>;
	deleted: boolean;
	catalog?: Catalog;
	tableRows?: import('../../game/resources/rows').Row[];
}
export function database(): Data {
	return {
		generation: 1,
		version: 1,
		slots: 1,
		holds: {},
		lastCharge: 0,
		charges: 0,
		oversells: 0,
		latestLocation: 0,
		shortLinks: 1,
		chats: 0,
		deleted: false,
		catalog: newCatalog(),
	};
}
export interface Snapshot {
	source: string;
	dataset: string;
	at: number;
	data: Data;
}
export type StreamKind = 'change' | 'chat' | 'feed-post' | 'click' | 'location' | 'crawl' | 'health';
export interface RecordEvent {
	id: number;
	at: number;
	kind: StreamKind;
	value: number;
	deleted?: boolean;
	post?: Publication;
}
export interface Stream {
	next: number;
	records: RecordEvent[];
	readyFilms?: import('./film-delivery').FilmTopic;
}
export function append(log: Stream, kind: StreamKind, value: number, time: number, deleted?: boolean, post?: Publication) {
	log.records.push({ id: ++log.next, kind, value, at: time, deleted, post });
	while (log.records.length > postRetention) log.records.shift();
}
export interface Consumer {
	deleted: boolean;
	offset: number;
	version: number;
	location: number;
	messages: number;
	clicks: number;
	skipped: number;
	replays: number;
	lastApplied: number;
	positions: Record<number, number>;
	crawled: number;
	visited: Record<number, boolean>;
	duplicateUrls: number;
	outstanding: number;
	inbox?: Publication[];
	readerInboxes?: Record<string, Publication[]>;
	copyDue?: number;
	subscriptionSource?: string;
	fanout?: { remaining: number; post?: Publication; followers?: readonly string[] }[];
}
export function consumer(): Consumer {
	return {
		offset: 0,
		version: 1,
		deleted: false,
		location: 0,
		messages: 0,
		clicks: 0,
		skipped: 0,
		replays: 0,
		lastApplied: 0,
		positions: {},
		crawled: 0,
		visited: {},
		duplicateUrls: 0,
		outstanding: 0,
	};
}
export function rewind(c: Consumer, log: Stream) {
	const floor = (log.records[0]?.id ?? log.next + 1) - 1;
	c.skipped += Math.max(0, floor - Math.max(c.offset, c.lastApplied));
	c.offset = floor;
}

export function consume(c: Consumer, log: Stream, limit: number, role: Role = 'analytics',
	inbox?: { through: number; authors: Readonly<Record<string, readonly string[]>> }) {
	const first = log.records[0]?.id ?? log.next + 1;
	if (c.offset < first - 1) {
		c.skipped += Math.max(0, first - 1 - Math.max(c.offset, c.lastApplied));
		c.offset = first - 1;
	}
	for (const e of log.records) {
		if (e.id <= c.offset) continue;
		const personal = e.kind === 'feed-post';
		if (personal !== !!inbox) {
			c.offset = e.id;
			continue;
		}
		if (limit-- <= 0) break;
		// A full inbox worker leaves the next event on the log. Retention and
		// offset checks still account for records that expire while it catches up.
		const followers = personal && e.post?.author !== undefined ? inbox?.authors[e.post.author] : undefined;
		const selected = inbox && followers && followers.length > 0 && followers.length <= inbox.through;
		const fanout = (e.kind === 'chat' && !inbox || selected) && role === 'chat' && e.id > c.lastApplied;
		if (fanout && (c.fanout?.length ?? 0) >= postRetention) break;
		c.offset = e.id;
		if (e.id <= c.lastApplied) {
			c.replays++;
			continue;
		}
		c.lastApplied = e.id;
		if (e.kind === 'change') {
			c.version = e.value;
			c.deleted = e.deleted ?? false;
		}
		if (e.kind === 'location') {
			c.location = e.value;
			c.positions[e.value % 4] = (e.value * 7) % 16;
		}
		if (e.kind === 'crawl') {
			if (c.visited[e.value]) c.duplicateUrls++;
			else {
				c.visited[e.value] = true;
				c.crawled++;
			}
		}
		if (e.kind === 'click') c.clicks++;
		if (fanout) {
			c.fanout ??= c.outstanding ? [{ remaining: c.outstanding }] : [];
			const copies = followers?.length ?? e.value;
			c.fanout.push({ remaining: copies, post: e.post, followers });
			c.outstanding += copies;
		}
	}
}

/** Each personal inbox becomes readable as its own copy is serviced. */
export function drain(c: Consumer, limit: number) {
	const delivered = Math.min(c.outstanding, limit);
	c.outstanding -= delivered;
	c.messages += delivered;
	let left = delivered;
	while (left > 0 && c.fanout?.length) {
		const batch = c.fanout[0];
		const count = Math.min(batch.remaining, left);
		if (batch.followers && batch.post) {
			const inboxes = c.readerInboxes ??= {};
			for (let i = 1; i <= count; i++) {
				const key = 'reader/' + batch.followers[batch.remaining - i];
				insertInboxPost(inboxes[key] ??= [], batch.post);
			}
		}
		batch.remaining -= count;
		left -= count;
		if (batch.remaining) break;
		c.fanout.shift();
		if (batch.post && !batch.followers) storePost(c.inbox ??= [], batch.post);
	}
}
export interface Objects {
	uploads: number;
	previews: number;
	full: number;
	jobs: CityRenderJob[];
	films?: Record<number, FilmRenders>;
	/** The original storage receipt attached to each committed upload key. */
	receipts?: Record<number, number>;
	reusedReceipts?: number;
	repeatedUploads?: number;
}
export type RenderStage = 'outbound' | 'encoding' | 'holding' | 'returning';
export interface CityRenderJob extends Job<string> {
	attempt?: number;
	stage?: RenderStage;
	due?: number;
	borrowed?: true;
}
export interface RenderTrace {
	worker?: string;
	assigned?: number;
	started?: number;
	delivered?: number;
}
export interface FilmRenders {
	saved: number;
	Preview?: RenderTrace;
	HD?: RenderTrace;
}
export interface UploadReceipt {
	file: number;
	reused: boolean;
}
export function upload(store: Objects, intent: number, reuse: boolean, at: number): UploadReceipt | undefined {
	const receipts = store.receipts ??= {};
	const original = receipts[intent];
	if (reuse && original !== undefined) {
		store.reusedReceipts = (store.reusedReceipts ?? 0) + 1;
		return { file: original, reused: true };
	}
	// One storage commit admits one Preview job and one HD job together.
	if (store.jobs.length + 2 > 64) return;
	const file = ++store.uploads;
	if (original !== undefined) store.repeatedUploads = (store.repeatedUploads ?? 0) + 1;
	receipts[intent] ??= file;
	(store.films ??= {})[file] = { saved: at };
	enqueueUploads(store.jobs, file, 1);
	return { file, reused: false };
}
export interface Topic {
	role: Role;
	title: string;
	detail: string;
	operations: Operation[];
}
export const topics: Topic[] = [
	{
		role: 'gateway',
		title: 'Public APIs & short links',
		detail:
			'Create a link, follow it, and compare edge caching and admission limits during a redirect burst.',
		operations: ['shorten', 'redirect'],
	},
	{
		role: 'writer',
		title: 'Publishing & catalog',
		detail:
			'Publish a headline, expire the hot key, then compare the writer with an asynchronous reader.',
		operations: ['publish', 'read', 'replica'],
	},
	{
		role: 'chat',
		title: 'Feeds, chat & notifications',
		detail:
			'Disconnect the connection gateway during a celebrity post. Inspect retained deliveries and catch-up after reconnection.',
		operations: ['subscribe', 'message', 'feed'],
	},
	{
		role: 'index',
		title: 'Search & nearby matches',
		detail:
			'Pause indexing while documents and driver locations change. Repeated location updates overwrite the previous position.',
		operations: ['publish', 'crawl', 'location', 'nearby', 'search'],
	},
	{
		role: 'app',
		title: 'Reservations & payments',
		detail: 'Race buyers for the last seat and retry a payment after its acknowledgement was lost.',
		operations: ['checkout'],
	},
	{
		role: 'object',
		title: 'Files & video',
		detail:
			'Accept a durable upload, interrupt a worker, and compare preview-first with arrival-order processing.',
		operations: ['upload', 'play'],
	},
	{
		role: 'log',
		title: 'Streams & analytics',
		detail:
			'Pause one consumer, replay its retained events, and compare independent offsets and expired deliveries.',
		operations: ['redirect', 'message'],
	},
	{
		role: 'reader',
		title: 'Compute & site recovery',
		detail:
			'Scale a pool, partition a site, and compare availability, replication lag and the cost of spare capacity.',
		operations: ['replica', 'publish'],
	},
];
export const verbs: Record<Operation, string> = {
	publish: 'Publish headline',
	read: 'Open article',
	replica: 'Read replica',
	checkout: 'Buy last seat',
	shorten: 'Create short link',
	redirect: 'Follow short link',
	subscribe: 'Connect live session',
	message: 'Post to followers',
	feed: 'Open collection',
	briefing: 'Open launch briefing',
	'linked-read': 'Open schematic',
	'linked-write': 'Save schematic',
	search: 'Search index',
	location: 'Update driver position',
	nearby: 'Find nearby drivers',
	crawl: 'Crawl catalog URL',
	play: 'Play latest preview',
	upload: 'Upload film',
	'price-edit': 'Edit catalog price',
	'member-preview': 'Open member preview',
	'private-report': 'Read private reporting data',
};
