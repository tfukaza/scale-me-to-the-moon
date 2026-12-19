import { newestDistinct } from '../../game/resources/package-store';
import { newestPostCount } from '../../game/resources/collection-assembly';

export interface FeedAudience {
	readonly authors: Readonly<Record<string, readonly string[]>>;
}

export function followedAuthors(audience: FeedAudience, reader: string, above = 0) {
	return Object.entries(audience.authors).filter(([, followers]) =>
		followers.length > above && followers.includes(reader)).map(([author]) => author);
}

/** A publication has one identity through storage, log retries and fan-out.
 * IDs increase in commit order, independently of request and log offsets. */
export interface Publication {
	readonly id: number;
	readonly dataset: string;
	readonly author?: string;
	/** Position amongst commits and read openings in engine event order. */
	readonly position: number;
}

export interface FeedReply {
	expected: number[];
	returned: number[];
}

const pageSize = newestPostCount;
export const postRetention = 128;

export function packFeed(pages: readonly number[][]) {
	return newestDistinct(pages.flat(), pageSize);
}

/** Customer history survives loss or restoration of the player's storage.
 * Each outstanding visit holds its original immutable page until it ends. */
export function publicationHistory() {
	return {
		issued: 0,
		position: 0,
		latest: {} as Record<string, number[]>,
		visits: {} as Record<number, number[]>,
	};
}
type History = ReturnType<typeof publicationHistory>;

const authorKey = (dataset: string | undefined, author: string) => JSON.stringify([dataset, author]);

export function publish(history: History, dataset: string, author?: string): Publication {
	const id = ++history.issued;
	// A city without explicit owners has a single public feed.
	for (const key of ['', 'owner/' + dataset,
		...(author === undefined ? [] : [authorKey(dataset, author), authorKey(undefined, author)])])
		history.latest[key] = [id, ...(history.latest[key] ?? [])].slice(0, pageSize);
	return { id, dataset, position: ++history.position, author };
}

export function openFeed(history: History, ticket: number, dataset?: string, authors?: readonly string[]) {
	history.visits[ticket] = authors
		? authors.flatMap(author => history.latest[authorKey(dataset, author)] ?? []).sort((a, b) => b - a).slice(0, pageSize)
		: history.latest[dataset === undefined ? '' : 'owner/' + dataset] ?? [];
	// The source sees a snapshot boundary, never a post ID or expected page.
	return ++history.position;
}

export function storePost(posts: Publication[], post: Publication) {
	posts.unshift({ ...post });
	if (posts.length > postRetention) posts.length = postRetention;
}

/** Materialized lists keep publication order even when the log catches up out of order. */
export function insertInboxPost(posts: Publication[], post: Publication) {
	const at = posts.findIndex(previous => previous.id <= post.id);
	if (at < 0) {
		if (posts.length < postRetention) posts.push(post);
	} else if (posts[at].id !== post.id) {
		posts.splice(at, 0, post);
		if (posts.length > postRetention) posts.length = postRetention;
	}
}

/** Query only the physical source. A concurrent post cannot displace a post
 * from the requested edition. Keep gaps, duplicates and actual source order. */
export function readFeed(posts: readonly Publication[] | undefined, cutoff: number, dataset?: string, authors?: readonly string[]) {
	const ids: number[] = [];
	for (const post of posts ?? []) {
		if (post.position > cutoff || (dataset !== undefined && dataset !== post.dataset)) continue;
		if (authors && (post.author === undefined || !authors.includes(post.author))) continue;
		ids.push(post.id);
		if (ids.length === pageSize) break;
	}
	return ids;
}

export function closeFeed(history: History, ticket: number, returned?: number[]): FeedReply | undefined {
	const expected = history.visits[ticket];
	delete history.visits[ticket];
	if (expected && returned) return { expected: expected.slice(), returned };
}

export function newestPost(ids: readonly number[]) {
	let latest: number | undefined;
	for (const id of ids) if (latest === undefined || id > latest) latest = id;
	return latest;
}

export function exactFeed({ expected, returned }: FeedReply) {
	return expected.length === returned.length && expected.every((id, i) => id === returned[i]);
}
