import { createWorld } from '../game/world';
import { type RunEvidence, type RunVisual } from '../game/runtime';
import type { Model } from './experiment';

export const blogLayouts = ['PostgreSQL tables', 'MongoDB references', 'MongoDB embedded author'] as const;
export const blogIndexOptions = ['No author index', 'Index newest posts by author'] as const;
export const blogCopyOptions = ['Update copies in background', 'Wait for copies'] as const;
export const blogProfiles = ['Browse', 'Read surge', 'Small blog import'] as const;
export const blogDeadline = 200;
export const blogDuration = 4;
export const blogInterval = 50;

type Layout = typeof blogLayouts[number];
type Workload = typeof blogProfiles[number];
type ReadKind = 'Post pages' | 'Author pages';
type ReadSample = 'Post page' | 'Author page' | 'Published post' | 'Before acknowledgement' | 'After acknowledgement' | 'Stale post page';
type Post = { id: number; author: number; title: string; publishedAt: number };
type Profile = { author: number; name: string; version: number };
type Job = (start: number) => { units: number; complete: (end: number) => void };
type Outcome = { offered: number; delivered: number; onTime: number; stale: number; late: number; examined: number };

const readKinds: ReadKind[] = ['Post pages', 'Author pages'];
const counters = (): Outcome => ({ offered: 0, delivered: 0, onTime: 0, stale: 0, late: 0, examined: 0 });
const newestLimit = 5;
const publishedPost = { id: 121, author: 1, title: 'Observing the moon' };
const renameAt = 1200;

type BlogEvent =
	| { kind: 'author'; author: number }
	| { kind: 'post'; id: number; sample?: ReadSample }
	| { kind: 'publish'; post: Omit<Post, 'publishedAt'> }
	| { kind: 'rename' | 'complete' };

class BlogSchemaTrial {
	private readonly world = createWorld<null, BlogEvent, ReturnType<BlogSchemaTrial['metrics']>>({
		initial: () => null,
		handle: (_, event, world) => this.dispatch(event, world.timeMs),
		view: () => this.metrics(),
	}, 7143);
	private completeJob?: (at: number) => void;
	private dispatch(event: BlogEvent, at: number) {
		switch (event.kind) {
			case 'author': return this.authorPage(at, event.author);
			case 'post': return this.postPage(at, event.id, event.sample);
			case 'publish': return this.publish(at, event.post);
			case 'rename': return this.rename(at);
			case 'complete':
				this.completeJob!(at);
				if (this.nextJob < this.jobs.length) this.startJob(at);
				else {
					this.busy = false;
					this.jobs.length = this.nextJob = 0;
					this.completeJob = undefined;
				}
		}
	}
	private readonly jobs: Job[] = [];
	private nextJob = 0;
	private busy = false;
	private readonly posts = new Map<number, Post>();
	private readonly profiles = new Map<number, Profile>([
		[1, { author: 1, name: 'Ada', version: 1 }], [2, { author: 2, name: 'Bo', version: 1 }], [3, { author: 3, name: 'Cy', version: 1 }],
	]);
	private readonly authorIndex = new Map<number, number[]>();
	private readonly embeddedProfiles = new Map<number, Profile>();
	private readonly acknowledged = new Map<number, Profile>(this.profiles);
	private readonly reads = { 'Post pages': counters(), 'Author pages': counters() };
	private readonly samples = new Map<ReadSample, string[]>();
	private readonly renameEvents: [string, string, string][] = [];
	private publishesOffered = 0;
	private publishesOnTime = 0;
	private slowestPublish = 0;
	private postPublishedAt?: number;
	private verified = 0;
	private renameAckAt?: number;
	private renameWrites = 0;
	private copiesPending = 0;
	private indexWrites = 0;

	constructor(private readonly layout: Layout, private readonly indexed: boolean, workload: Workload,
		private readonly renameWave: boolean, private readonly waitForCopies: boolean, probe?: { role: string; count: 1 | 5 }) {
		const importWave = workload === 'Small blog import';
		const readSurge = workload === 'Read surge';
		const openingPosts = importWave ? 12 : 120;
		for (let id = 1; id <= openingPosts; id++) {
			const author = importWave ? 1 + (id - 1) % 3 : id <= 72 ? 1 : id <= 96 ? 2 : 3;
			this.insert({ id, author, title: 'Post ' + id, publishedAt: id - openingPosts - 1 }, this.profiles.get(author)!);
		}
		if (probe) {
			for (let i = 0; i < probe.count; i++) this.world.schedule(0, probe.role === 'Author' ?
				{kind:'publish', post: { ...publishedPost, id:publishedPost.id + i }} : {kind:'post', id:1 + i});
			return;
		}
		const readerCount = importWave ? 16 : readSurge ? 180 : 64;
		for (let i = 0; i < readerCount; i++) {
			const at = importWave ? (i < 4 ? 50 + i * 180 : 1100 + (i - 4) * 220) : 50 + i * (readSurge ? 4 : 45);
			const id = 1 + Math.floor(this.world.random() * openingPosts);
			const author = this.renameWave ? 1 : 1 + i % 3;
			const authorEvery = readSurge ? 12 : 4;
			this.world.schedule(at, i % authorEvery === authorEvery - 1 ? { kind: 'author', author }
				: { kind: 'post', id: this.renameWave && i % 2 === 0 ? 72 : id });
		}
		this.world.schedule(600, { kind: 'publish', post: publishedPost });
		if (importWave) for (let i = 1; i < 34; i++) {
			const at = 600 + i;
			const post = { id: publishedPost.id + i, author: 1 + i % 3, title: 'Imported post ' + i };
			this.world.schedule(at, { kind: 'publish', post });
		}
		const verifyAt = readSurge ? 1300 : 950;
		this.world.schedule(verifyAt, { kind: 'post', id: publishedPost.id, sample: 'Published post' });
		if (this.renameWave) {
			this.world.schedule(renameAt, { kind: 'rename' });
			this.world.schedule(1201, { kind: 'post', id: 72, sample: 'Before acknowledgement' });
			this.world.schedule(1245, { kind: 'post', id: 72 });
			this.world.schedule(2050, { kind: 'post', id: 72 });
		}
	}

	private get embedded() { return this.layout === blogLayouts[2]; }

	private insert(post: Post, profile: Profile) {
		this.posts.set(post.id, post);
		if (this.embedded) this.embeddedProfiles.set(post.id, profile);
		if (this.indexed) {
			let ids = this.authorIndex.get(post.author);
			if (!ids) this.authorIndex.set(post.author, ids = []);
			ids.unshift(post.id); // Publication times increase as writes finish on the shared queue.
		}
	}

	private enqueue(at: number, job: Job) {
		this.jobs.push(job);
		if (!this.busy) this.startJob(at);
	}
	private startJob(at: number) {
		const job = this.jobs[this.nextJob++];
		this.busy = true;
		const { units, complete } = job(at);
		// One work unit per 3 ms on the shared simulated database.
		const end = at + 3 * units;
		this.completeJob = complete;
		this.world.schedule(end, { kind: 'complete' });
	}

	private publish(at: number, post: Omit<Post, 'publishedAt'>) {
		this.publishesOffered++;
		this.enqueue(at, () => {
			const profile = this.profiles.get(post.author);
			return { units: 2 + Number(this.indexed), complete: end => {
				// PostgreSQL enforces the author reference. The document layouts check it in the app.
				if (!profile) return;
				this.insert({ ...post, publishedAt: end }, profile);
				this.indexWrites += Number(this.indexed);
				const latency = end - at;
				if (latency <= blogDeadline) this.publishesOnTime++;
				this.slowestPublish = Math.max(this.slowestPublish, latency);
				if (post.id === publishedPost.id) this.postPublishedAt = end;
			} };
		});
	}

	private rename(at: number) {
		this.renameEvents.push(['Rename requested', String(at), 'Profiles edits Ada’s display name']);
		this.enqueue(at, () => ({ units: 1, complete: end => {
			const updated = { author: 1, name: 'Ada Moon', version: this.profiles.get(1)!.version + 1 };
			this.profiles.set(1, updated);
			this.renameWrites++;
			this.renameEvents.push(['Profile written', String(end), updated.name + ' · v' + updated.version]);
			if (!this.embedded || !this.waitForCopies) this.acknowledgeRename(end, updated);
			if (!this.embedded) return;
			const ids: number[] = [];
			// Copy propagation is app work. The name is outside the newest-posts index.
			for (const post of this.posts.values()) if (post.author === 1) ids.push(post.id);
			this.copiesPending = ids.length;
			this.copyNext(end, ids, 0, updated);
		} }));
	}

	private acknowledgeRename(at: number, profile: Profile) {
		this.renameAckAt = at;
		this.acknowledged.set(1, profile);
		this.renameEvents.push(['Rename acknowledged', String(at), 'New reads now expect ' + profile.name]);
	}

	private copyNext(at: number, ids: readonly number[], index: number, profile: Profile) {
		this.enqueue(at, () => ({ units: 2, complete: end => {
			this.embeddedProfiles.set(ids[index], profile);
			this.renameWrites++;
			this.copiesPending--;
			if (this.copiesPending) this.copyNext(end, ids, index + 1, profile);
			else {
				this.renameEvents.push(['Last copy updated', String(end), ids.length + ' post documents updated']);
				if (this.waitForCopies) this.acknowledgeRename(end, profile);
			}
		} }));
	}

	private postPage(at: number, id: number, sample: ReadSample = 'Post page') {
		const author = this.posts.get(id)?.author ?? (id === publishedPost.id ? publishedPost.author : undefined);
		const expected = author === undefined ? undefined : this.acknowledged.get(author);
		const read = this.reads['Post pages'];
		read.offered++;
		this.enqueue(at, () => {
			const post = this.posts.get(id);
			const profile = this.embedded ? this.embeddedProfiles.get(id) : post && this.profiles.get(post.author);
			const examined = 1 + Number(!!post && !this.embedded);
			const path = this.embedded ? 'posts document · embedded name'
				: this.layout === blogLayouts[0] ? 'posts → authors · join on author_id' : 'posts → authors · resolve authorId';
			return { units: examined, complete: end => {
				const matchesAuthor = !!post && !!profile && !!expected && profile.author === expected.author;
				const stale = matchesAuthor && profile.version < expected.version;
				const correct = matchesAuthor && (profile.version > expected.version ||
					(profile.version === expected.version && profile.name === expected.name));
				const status = this.deliver(read, at, end, examined, correct, stale);
				const row = [sample + ' · #' + id, at + ' → ' + end, path, String(examined),
					profile ? profile.name + ' · v' + profile.version : 'Missing post',
					expected ? expected.name + ' · v' + expected.version : '—', status];
				this.recordSample(sample, row);
				if (stale) this.recordSample('Stale post page', ['Stale post page · #' + id, ...row.slice(1)]);
				if (sample === 'Post page' && correct && author === 1 && this.renameAckAt !== undefined && at >= this.renameAckAt)
					this.recordSample('After acknowledgement', ['After acknowledgement · #' + id, ...row.slice(1)]);
				if (sample === 'Published post' && correct && post.title === publishedPost.title && this.postPublishedAt !== undefined && at >= this.postPublishedAt) {
					this.verified++;
					this.recordSample('Published post', [...row.slice(0, 4), post.title + ' · ' + row[4], row[5], status], true);
				}
			} };
		});
	}

	private authorPage(at: number, author: number) {
		const read = this.reads['Author pages'];
		read.offered++;
		this.enqueue(at, () => {
			// Grade the index against an independent scan in publication order. Only charge the actual query plan.
			const matching: Post[] = [];
			for (const post of this.posts.values()) if (post.author === author) matching.push(post);
			const newest = matching.sort((a, b) => b.publishedAt - a.publishedAt || b.id - a.id).slice(0, newestLimit).map(post => post.id);
			const result = this.indexed ? (this.authorIndex.get(author) ?? []).slice(0, newestLimit) : newest;
			const examined = this.indexed ? result.length : this.posts.size;
			const correct = result.length === newest.length && result.every((id, i) => id === newest[i]);
			return { units: examined + 1, complete: end => {
				const status = this.deliver(read, at, end, examined, correct, false);
				this.recordSample('Author page', ['Author page · #' + author, at + ' → ' + end,
					this.indexed ? 'posts · author and publication order index' : 'posts · scan and sort', String(examined),
					result.join(', '), newest.join(', '), status]);
			} };
		});
	}

	private deliver(read: Outcome, at: number, end: number, examined: number, correct: boolean, stale: boolean) {
		const late = end - at > blogDeadline;
		read.delivered++;
		read.examined += examined;
		if (late) read.late++;
		if (stale) read.stale++;
		if (correct && !late) read.onTime++;
		return stale ? (late ? 'Stale and late' : 'Stale') : !correct ? 'Incorrect' : late ? 'Late' : 'Correct and on time';
	}

	private recordSample(key: ReadSample, row: string[], replace = false) {
		if (replace || !this.samples.has(key)) this.samples.set(key, row);
	}

	step(time: number) { this.world.advanceTo(time + blogInterval); }

	metrics() {
		const result: Record<string, number> = {
			'Published posts verified': this.verified,
			'Index writes on publish': this.indexWrites,
			'Publishes offered': this.publishesOffered,
			'Publishes within 200 ms (%)': this.publishesOffered ? 100 * this.publishesOnTime / this.publishesOffered : 0,
			'Slowest completed publish (ms)': this.slowestPublish,
		};
		for (const kind of readKinds) {
			const read = this.reads[kind];
			result[kind + ' correct and on time (%)'] = read.offered ? read.onTime * 100 / read.offered : 0;
			result[kind + ' offered'] = read.offered;
			result[kind + ' late'] = read.late;
			result[kind + ' missing'] = read.offered - read.delivered;
			result[kind + ' records examined per reply'] = read.delivered ? read.examined / read.delivered : 0;
		}
		if (this.renameWave) {
			result['Renames acknowledged within 200 ms'] = Number(this.renameAckAt !== undefined && this.renameAckAt - renameAt <= blogDeadline);
			result['Stale post pages'] = this.reads['Post pages'].stale;
			result['Writes per rename'] = this.renameWrites;
			if (this.renameAckAt !== undefined) result['Rename acknowledgement (ms)'] = this.renameAckAt - renameAt;
		}
		return result;
	}

	evidence(): RunEvidence[] {
		const inspect: RunEvidence = {
			title: 'Inspect requests', columns: ['Request', 'Start → reply (ms)', 'Storage path', 'Records examined', 'Returned', 'Expected at admission / query', 'Outcome'],
			rows: [...this.samples.values()],
		};
		const sql = this.layout === blogLayouts[0];
		const primary = sql ? 'posts.id' : 'posts._id';
		const author = sql ? 'posts.author_id' : 'posts.authorId';
		const publication = sql ? 'published_at' : 'publishedAt';
		const schema: RunEvidence = {
			title: 'Blog storage keys', columns: ['Operation', 'Keys used', 'Data owner'], rows: [
				['Find a post', primary + ' (primary key)', 'Publishing'],
				['Display the author name', this.embedded ? 'posts.author.name · copied per post' : author + (sql ? ' → authors.id (foreign key)' : ' → authors._id (reference)'), 'Profiles owns the current name'],
				['Find newest posts', this.indexed ? '(' + author + ', ' + publication + ' DESC, ' + primary + ' DESC)' : 'Scan posts and sort by ' + publication + ' and ' + primary, 'Publishing'],
			],
		};
		return this.renameWave ? [inspect, {
			title: 'Author rename', columns: ['Event', 'Time (ms)', 'What changed'], rows: this.renameEvents,
		}, schema] : [inspect, schema];
	}

	visuals(): RunVisual[] {
		const model = this.layout === blogLayouts[0] ? 'posts.author_id → authors.id'
			: this.embedded ? 'posts.author holds a copy of the name' : 'posts.authorId → authors._id';
		return [{ label: this.layout, detail: model },
			{ label: 'Shared database queue', detail: (this.jobs.length - this.nextJob + Number(this.busy)) + ' operations queued or running' },
			{ label: 'Publishing', detail: this.publishesOnTime + '/' + this.publishesOffered + ' publishes within 200 ms · ' + this.indexWrites + ' index writes' },
			...(this.renameWave ? [{ label: 'Author rename', detail: this.copiesPending ? this.copiesPending + ' copies to update'
				: this.renameAckAt !== undefined ? 'Rename acknowledged'
				: this.renameEvents.length ? 'Waiting for acknowledgement' : 'Rename scheduled at 1.2 s' }] : [])];
	}
}

export const blogSchema: Model = settings => {
	const layout = blogLayouts.find(candidate => candidate === settings.layout) ?? blogLayouts[0];
	const workload = blogProfiles.find(candidate => candidate === settings.profile) ?? blogProfiles[0];
	const trial = new BlogSchemaTrial(layout, settings.index === blogIndexOptions[1], workload,
		settings.stage === 'rename', settings.copies === blogCopyOptions[1]);
	return { roles: ['Reader','Author'], practice: (role,count) => {
		const test = new BlogSchemaTrial(layout, settings.index === blogIndexOptions[1], workload,
			settings.stage === 'rename', settings.copies === blogCopyOptions[1], {role,count});
		test.step(blogDuration * 1000);
		const m = test.metrics();
		return [(role === 'Author' ? m['Publishes within 200 ms (%)'] : m['Post pages correct and on time (%)']) + '% within 200 ms'];
	}, step: time => trial.step(time), apply() {}, metrics: () => trial.metrics(), evidence: () => trial.evidence(), visuals: () => trial.visuals() };
};
