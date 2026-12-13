import type { Role, Transit } from './network';
import { enqueueUploads, advanceRenderPool, type Job, type Policy, type RenderWatch } from '../video';
import { newCatalog, type Catalog, type CityAccessCheck } from './access';
import type { CacheLookup } from '../cache-policy';

export type Operation =
	| 'publish'
	| 'read'
	| 'replica'
	| 'checkout'
	| 'shorten'
	| 'redirect'
	| 'message'
	| 'feed'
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
export interface Request {
	id: number;
	operation: Operation;
	start: number;
	key: number;
	token: number;
	manual: boolean;
	from: string;
	path: Transit[][];
	trace: string[];
	visits: string[];
	seenStock?: number;
	committed?: boolean;
	version?: number;
	transportMs?: number;
	checkoutCorrect?: boolean;
	businessRejection?: string;
	openingHeadlines?: Record<string, HeadlineVersion>;
	expectedHeadlineDataset?: string;
	headlineReply?: HeadlineVersion & { dataset: string };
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
export function scale(f: Fleet, now: number) {
	for (const c of f.copies) if (c.phase === 'starting' && now >= c.due) c.phase = 'ready';
	f.copies = f.copies.filter((c) => c.phase !== 'draining' || c.due > now);
	const floor = f.rolloutTarget;
	if (floor !== undefined) {
		const desired = Math.min(f.max, Math.max(f.min, floor));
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
		else if (!f.copies.some(c => c.phase === 'starting')) {
			f.copies.push({ id: f.nextId++, phase: 'starting', due: now + 4, revision: f.revision });
		}
		f.busy = 0;
		return;
	}
	let active = f.copies.filter((c) => c.phase === 'ready' || c.phase === 'starting').length;
	if (f.busy <= Math.max(3, active * 5)) f.quiet++;
	else f.quiet = 0;
	const target = Math.min(
		f.max,
		Math.max(f.min, f.auto && f.busy > active * 8 ? active + 1 : f.auto && f.quiet < 5 ? active : f.min),
	);
	if (target > active) {
		const healthy = f.copies.find((c) => c.phase === 'ready')?.revision ?? f.revision;
		f.copies.push({ id: f.nextId++, phase: 'starting', due: now + 4, revision: healthy });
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
	deleted: boolean;
	catalog?: Catalog;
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
export type StreamKind = 'change' | 'chat' | 'click' | 'location' | 'crawl' | 'health';
export interface RecordEvent {
	id: number;
	at: number;
	kind: StreamKind;
	value: number;
	deleted?: boolean;
}
export interface Stream {
	next: number;
	records: RecordEvent[];
}
export function append(log: Stream, kind: StreamKind, value: number, time: number, deleted?: boolean) {
	log.records.push({ id: ++log.next, kind, value, at: time, deleted });
	while (log.records.length > 128) log.records.shift();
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

export function consume(c: Consumer, log: Stream, limit: number, role: Role = 'analytics') {
	const first = log.records[0]?.id ?? log.next + 1;
	if (c.offset < first - 1) {
		c.skipped += Math.max(0, first - 1 - Math.max(c.offset, c.lastApplied));
		c.offset = first - 1;
	}
	for (const e of log.records) {
		if (e.id <= c.offset) continue;
		if (limit-- <= 0) break;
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
		if (e.kind === 'chat' && role === 'chat') c.outstanding += e.value;
	}
}
export interface Objects {
	uploads: number;
	previews: number;
	full: number;
	jobs: Job<string>[];
}
export function upload(store: Objects) {
	if (store.jobs.length >= 64) return false;
	enqueueUploads(store.jobs, ++store.uploads, 1);
	return true;
}
export function render(store: Objects, workers: readonly string[], policy: Policy, time: number, watch?: RenderWatch<string>) {
	advanceRenderPool(store.jobs, workers, policy, time, time + 1, watch);
	let write = 0;
	for (const job of store.jobs) {
		if (job.done === null) store.jobs[write++] = job;
		else if (job.type === 'Preview') store.previews++;
		else store.full++;
	}
	store.jobs.length = write;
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
	read: 'Read hot article',
	replica: 'Read replica',
	checkout: 'Buy last seat',
	shorten: 'Create short link',
	redirect: 'Follow short link',
	subscribe: 'Connect live session',
	message: 'Post to followers',
	feed: 'Open feed',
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
