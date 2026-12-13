import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { fifo } from '../game/work-queue';
import type { RunEvidence, RunVisual, SimulationComponent } from '../game/runtime';
import { blogJobCosts, blogProfiles, blogRename, blogWorkloads, type BlogRename, type BlogWorkProfile } from './blog-workloads';
import type { Model } from './experiment';

export { blogProfiles } from './blog-workloads';

export const blogLayouts = ['PostgreSQL tables', 'MongoDB references', 'MongoDB embedded author'] as const;
export const blogIndexOptions = ['No author index', 'Index newest posts by author'] as const;
export const blogCopyOptions = ['Update copies in background', 'Wait for copies'] as const;
export const blogDeadline = 200;
export const blogDuration = 4;
export const blogInterval = 50;

type Layout = typeof blogLayouts[number];
type ReadKind = 'Post pages' | 'Author pages';
type ReadSample = 'Post page' | 'Author page' | 'Published post' | 'Before acknowledgement' | 'After acknowledgement' | 'Stale post page' | 'Slow publish' | 'Late read';
type Post = { id: number; author: number; title: string; publishedAt: number };
type Profile = { author: number; name: string; version: number };
/** What an operation does: it reads what it needs as the database starts on it, and says how long it takes and what it leaves. */
type Work = () => { durationMs: number; complete: (end: number) => void };
/** One operation waiting for, or running on, the database. */
interface Operation extends Delivery {
	readonly work: Work;
	/** What the operation leaves behind, known once the database has started on it. */
	complete?: (end: number) => void;
}
interface BlogDesign {
	readonly layout: Layout;
	readonly indexed: boolean;
	readonly waitForCopies: boolean;
}
type Outcome = { offered: number; delivered: number; onTime: number; stale: number; late: number; examined: number };

const readKinds: ReadKind[] = ['Post pages', 'Author pages'];
const counters = (): Outcome => ({ offered: 0, delivered: 0, onTime: 0, stale: 0, late: 0, examined: 0 });
const newestLimit = 5;
const publishedPost = { id: 121, author: 1, title: 'Observing the moon' };

type BlogEvent =
	| { kind: 'author'; author: number }
	| { kind: 'post'; id: number; sample?: ReadSample }
	| { kind: 'publish'; post: Omit<Post, 'publishedAt'> }
	| { kind: 'rename'; change: BlogRename }
	| { kind: 'done' };

class BlogSchemaTrial {
	private readonly engine: Engine<BlogEvent>;
	/** Every read and write waits here for the one database, which takes them in arrival order. */
	private readonly queue = new BrokerQueue<Operation>({ capacity: Infinity, policy: fifo, ack: 'commit', deliveries: Infinity });
	private readonly database = new WorkerSlots<Operation, BrokerQueue<Operation>>();
	private readonly finishes: Wakes;
	private operations = 0;
	/** True while a finished operation is leaving its result: what it adds waits its turn behind the line. */
	private completing = false;

	private dispatch(event: BlogEvent, at: number) {
		switch (event.kind) {
			case 'author': return this.authorPage(at, event.author);
			case 'post': return this.postPage(at, event.id, event.sample);
			case 'publish': return this.publish(at, event.post);
			case 'rename': return this.rename(at, event.change);
			case 'done': return this.finish(at);
		}
	}

	private enqueue(work: Work, at: number) {
		const id = ++this.operations;
		this.queue.admit({ id, kind: '', key: id, eligible: at, attempts: 0, state: 'waiting', work });
		if (!this.completing) this.serve(at);
	}

	/** The database starts on the next operation in line if it is free. */
	private serve(at: number) {
		this.database.dispatch(at, () => true, operation => {
			const { durationMs, complete } = operation.work();
			if (!Number.isFinite(durationMs) || durationMs <= 0) throw new RangeError('Service duration must be positive and finite');
			operation.complete = complete;
			this.finishes.at(at + durationMs);
			return durationMs;
		});
	}

	/** The operation under way is done at `at`: it leaves its result, then the next one in line starts. */
	private finish(at: number) {
		this.finishes.begin(at);
		this.completing = true;
		this.database.finish(at, (operation, _slot, queue) => {
			queue.settle(operation);
			operation.complete?.(at);
		});
		this.completing = false;
		this.serve(at);
	}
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
	private slowPublishCount = 0;
	private indexWrites = 0;

	constructor(private readonly design: BlogDesign, private readonly workload: BlogWorkProfile, probe?: { role: string; count: 1 | 5 }) {
		this.engine = new Engine<BlogEvent>({
			open: () => undefined,
			close() {},
			handle: (at, event) => this.dispatch(event, at),
		}, workload.seed, { intervalMs: blogInterval, durationMs: blogDuration * 1000 });
		// Work that ends at a moment belongs to the interval that ends there.
		this.finishes = new Wakes(at => this.engine.schedule(at, { kind: 'done' }, 'boundary'));
		this.database.add('database', [this.queue]);
		const { demand, rename } = workload;
		for (let id = 1; id <= demand.openingPosts; id++) {
			const author = demand.authorForPost(id);
			this.insert({ id, author, title: 'Post ' + id, publishedAt: id - demand.openingPosts - 1 }, this.profiles.get(author)!);
		}
		if (probe) {
			for (let i = 0; i < probe.count; i++) this.engine.schedule(0, probe.role === 'Author' ?
				{kind:'publish', post: { ...publishedPost, id:publishedPost.id + i }} : {kind:'post', id:1 + i});
			return;
		}
		for (let i = 0; i < demand.readerCount; i++) {
			const id = 1 + Math.floor(this.engine.random() * demand.openingPosts);
			const author = rename?.author ?? 1 + i % 3;
			this.engine.schedule(demand.readerTime(i), i % demand.authorPageEvery === demand.authorPageEvery - 1 ? { kind: 'author', author }
				: { kind: 'post', id: rename && i % 2 === 0 ? rename.post : id });
		}
		this.engine.schedule(600, { kind: 'publish', post: publishedPost });
		for (let i = 1; i < demand.publishes; i++) {
			const at = 600 + i;
			const post = { id: publishedPost.id + i, author: 1 + i % 3, title: 'Imported post ' + i };
			this.engine.schedule(at, { kind: 'publish', post });
		}
		this.engine.schedule(demand.verifyAt, { kind: 'post', id: publishedPost.id, sample: 'Published post' });
		if (rename) {
			this.engine.schedule(rename.at, { kind: 'rename', change: rename });
			rename.readsAt.forEach((at, index) => {
				this.engine.schedule(at, { kind: 'post', id: rename.post, sample: index === 0 ? 'Before acknowledgement' : undefined });
			});
		}
	}

	private get embedded() { return this.design.layout === blogLayouts[2]; }

	private insert(post: Post, profile: Profile) {
		this.posts.set(post.id, post);
		if (this.embedded) this.embeddedProfiles.set(post.id, profile);
		if (this.design.indexed) {
			let ids = this.authorIndex.get(post.author);
			if (!ids) this.authorIndex.set(post.author, ids = []);
			ids.unshift(post.id); // Publication times increase as writes finish on the shared queue.
		}
	}

	private publish(at: number, post: Omit<Post, 'publishedAt'>) {
		this.publishesOffered++;
		this.enqueue(() => {
			const profile = this.profiles.get(post.author);
			return { durationMs: this.workload.costs.publish(this.design.indexed), complete: end => {
				// PostgreSQL enforces the author reference. The document layouts check it in the app.
				if (!profile) return;
				this.insert({ ...post, publishedAt: end }, profile);
				this.indexWrites += Number(this.design.indexed);
				const latency = end - at;
				if (latency <= blogDeadline) this.publishesOnTime++;
				else {
					this.slowPublishCount++;
					this.recordSample('Slow publish', ['Publish · #' + post.id, at + ' → ' + end,
						this.design.indexed ? 'Insert post + index entry' : 'Insert post', '1', 'Committed', 'Acknowledged within 200 ms', 'Late']);
				}
				this.slowestPublish = Math.max(this.slowestPublish, latency);
				if (post.id === publishedPost.id) this.postPublishedAt = end;
			} };
		}, at);
	}

	private rename(at: number, change: BlogRename) {
		this.renameEvents.push(['Rename requested', String(at), 'Profiles edits Ada’s display name']);
		this.enqueue(() => ({ durationMs: this.workload.costs.rename, complete: end => {
			const updated = { author: change.author, name: change.name, version: this.profiles.get(change.author)!.version + 1 };
			this.profiles.set(updated.author, updated);
			this.renameWrites++;
			this.renameEvents.push(['Profile written', String(end), updated.name + ' · v' + updated.version]);
			if (!this.embedded || !this.design.waitForCopies) this.acknowledgeRename(end, updated);
			if (!this.embedded) return;
			const ids: number[] = [];
			// Copy propagation is app work. The name is outside the newest-posts index.
			for (const post of this.posts.values()) if (post.author === change.author) ids.push(post.id);
			this.copiesPending = ids.length;
			this.copyNext(end, ids, 0, updated);
		} }), at);
	}

	private acknowledgeRename(at: number, profile: Profile) {
		this.renameAckAt = at;
		this.acknowledged.set(1, profile);
		this.renameEvents.push(['Rename acknowledged', String(at), 'New reads now expect ' + profile.name]);
	}

	private copyNext(at: number, ids: readonly number[], index: number, profile: Profile) {
		this.enqueue(() => ({ durationMs: this.workload.costs.copyName, complete: end => {
			this.embeddedProfiles.set(ids[index], profile);
			this.renameWrites++;
			this.copiesPending--;
			if (this.copiesPending) this.copyNext(end, ids, index + 1, profile);
			else {
				this.renameEvents.push(['Last copy updated', String(end), ids.length + ' post documents updated']);
				if (this.design.waitForCopies) this.acknowledgeRename(end, profile);
			}
		} }), at);
	}

	private postPage(at: number, id: number, sample: ReadSample = 'Post page') {
		const author = this.posts.get(id)?.author ?? (id === publishedPost.id ? publishedPost.author : undefined);
		const expected = author === undefined ? undefined : this.acknowledged.get(author);
		const read = this.reads['Post pages'];
		read.offered++;
		this.enqueue(() => {
			const post = this.posts.get(id);
			const profile = this.embedded ? this.embeddedProfiles.get(id) : post && this.profiles.get(post.author);
			const examined = 1 + Number(!!post && !this.embedded);
			const path = this.embedded ? 'posts document · embedded name'
				: this.design.layout === blogLayouts[0] ? 'posts → authors · join on author_id' : 'posts → authors · resolve authorId';
			return { durationMs: this.workload.costs.postPage(examined), complete: end => {
				const matchesAuthor = !!post && !!profile && !!expected && profile.author === expected.author;
				const stale = matchesAuthor && profile.version < expected.version;
				const correct = matchesAuthor && (profile.version > expected.version ||
					(profile.version === expected.version && profile.name === expected.name));
				const status = this.deliver(read, at, end, examined, correct, stale);
				const row = [sample + ' · #' + id, at + ' → ' + end, path, String(examined),
					profile ? profile.name + ' · v' + profile.version : 'Missing post',
					expected ? expected.name + ' · v' + expected.version : '—', status];
				this.recordSample(sample, row);
				if (end - at > blogDeadline) this.recordSample('Late read', row);
				if (stale) this.recordSample('Stale post page', ['Stale post page · #' + id, ...row.slice(1)]);
				if (sample === 'Post page' && correct && author === this.workload.rename?.author && this.renameAckAt !== undefined && at >= this.renameAckAt)
					this.recordSample('After acknowledgement', ['After acknowledgement · #' + id, ...row.slice(1)]);
				if (sample === 'Published post' && correct && post.title === publishedPost.title && this.postPublishedAt !== undefined && at >= this.postPublishedAt) {
					this.verified++;
					this.recordSample('Published post', [...row.slice(0, 4), post.title + ' · ' + row[4], row[5], status], true);
				}
			} };
		}, at);
	}

	private authorPage(at: number, author: number) {
		const read = this.reads['Author pages'];
		read.offered++;
		this.enqueue(() => {
			// Grade the index against an independent scan in publication order. Only charge the actual query plan.
			const matching: Post[] = [];
			for (const post of this.posts.values()) if (post.author === author) matching.push(post);
			const newest = matching.sort((a, b) => b.publishedAt - a.publishedAt || b.id - a.id).slice(0, newestLimit).map(post => post.id);
			const result = this.design.indexed ? (this.authorIndex.get(author) ?? []).slice(0, newestLimit) : newest;
			const examined = this.design.indexed ? result.length : this.posts.size;
			const correct = result.length === newest.length && result.every((id, i) => id === newest[i]);
			return { durationMs: this.workload.costs.authorPage(examined), complete: end => {
				const status = this.deliver(read, at, end, examined, correct, false);
				const row = ['Author page · #' + author, at + ' → ' + end,
					this.design.indexed ? 'posts · author and publication order index' : 'posts · scan and sort', String(examined),
					result.join(', '), newest.join(', '), status];
				this.recordSample('Author page', row);
				if (end - at > blogDeadline) this.recordSample('Late read', row);
			} };
		}, at);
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

	step(time: number) { this.engine.advanceTo(time + blogInterval); }
	/** Plays the whole run. */
	finishRun() { this.engine.advanceTo(blogDuration * 1000); }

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
		if (this.workload.rename) {
			result['Renames acknowledged within 200 ms'] = Number(this.renameAckAt !== undefined && this.renameAckAt - this.workload.rename.at <= blogDeadline);
			result['Stale post pages'] = this.reads['Post pages'].stale;
			result['Writes per rename'] = this.renameWrites;
			if (this.renameAckAt !== undefined) result['Rename acknowledgement (ms)'] = this.renameAckAt - this.workload.rename.at;
		}
		return result;
	}

	evidence(): RunEvidence[] {
		const missed = this.samples.get('Stale post page') ?? (this.slowPublishCount > this.publishesOffered * 0.05 ? this.samples.get('Slow publish') : undefined)
			?? this.samples.get('Late read');
		const inspect: RunEvidence = {
			title: 'Blog requests', columns: ['Request', 'Start → reply (ms)', 'Storage path', 'Records examined', 'Returned', 'Expected at admission / query', 'Outcome'],
			rows: missed ? [missed, ...Array.from(new Set(this.samples.values())).filter(row => row !== missed)] : [...this.samples.values()],
			issue: missed ? missed[0] + ' · ' + missed[6] + ' (' + missed[1] + ' ms)' : undefined,
		};
		const sql = this.design.layout === blogLayouts[0];
		const primary = sql ? 'posts.id' : 'posts._id';
		const author = sql ? 'posts.author_id' : 'posts.authorId';
		const publication = sql ? 'published_at' : 'publishedAt';
		const schema: RunEvidence = {
			title: 'Blog storage keys', columns: ['Operation', 'Keys used', 'Data owner'], rows: [
				['Find a post', primary + ' (primary key)', 'Publishing'],
				['Display the author name', this.embedded ? 'posts.author.name · copied per post' : author + (sql ? ' → authors.id (foreign key)' : ' → authors._id (reference)'), 'Profiles owns the current name'],
				['Find newest posts', this.design.indexed ? '(' + author + ', ' + publication + ' DESC, ' + primary + ' DESC)' : 'Scan posts and sort by ' + publication + ' and ' + primary, 'Publishing'],
			],
		};
		if (this.workload.rename && this.renameAckAt !== undefined && this.renameAckAt - this.workload.rename.at > blogDeadline)
			return [{ title: 'Author rename', columns: ['Event', 'Time (ms)', 'What changed'], rows: this.renameEvents,
				issue: 'Ada waited ' + (this.renameAckAt - this.workload.rename.at) + ' ms for confirmation of the new byline.' }, inspect, schema];
		return this.workload.rename ? [inspect, {
			title: 'Author rename', columns: ['Event', 'Time (ms)', 'What changed'], rows: this.renameEvents,
		}, schema] : [inspect, schema];
	}

	visuals(): RunVisual[] {
		const model = this.design.layout === blogLayouts[0] ? 'posts.author_id → authors.id'
			: this.embedded ? 'posts.author holds a copy of the name' : 'posts.authorId → authors._id';
		return [{ label: this.design.layout, detail: model },
			{ label: 'Shared database queue', detail: this.queue.jobs.length + ' operations queued or running' },
			{ label: 'Publishing', detail: this.publishesOnTime + '/' + this.publishesOffered + ' publishes within 200 ms · ' + this.indexWrites + ' index writes' },
			...(this.workload.rename ? [{ label: 'Author rename', detail: this.copiesPending ? this.copiesPending + ' copies to update'
				: this.renameAckAt !== undefined ? 'Rename acknowledged'
				: this.renameEvents.length ? 'Waiting for acknowledgement' : 'Rename scheduled at 1.2 s' }] : [])];
	}
}

export function blogSimulation(design: BlogDesign, workload: BlogWorkProfile): SimulationComponent<string> {
	const trial = new BlogSchemaTrial(design, workload);
	return { roles: ['Reader', 'Author'], practice: (role, count) => {
		const test = new BlogSchemaTrial(design, workload, { role, count });
		test.finishRun();
		const metrics = test.metrics();
		return [(role === 'Author' ? metrics['Publishes within 200 ms (%)'] : metrics['Post pages correct and on time (%)']) + '% within 200 ms'];
	}, step: time => trial.step(time), apply() {}, metrics: () => trial.metrics(), evidence: () => trial.evidence(), visuals: () => trial.visuals() };
}

export const blogSchema: Model = settings => {
	const layout = blogLayouts.find(candidate => candidate === settings.layout) ?? blogLayouts[0];
	const workload = blogProfiles.find(candidate => candidate === settings.profile) ?? blogProfiles[0];
	return blogSimulation({ layout, indexed: settings.index === blogIndexOptions[1], waitForCopies: settings.copies === blogCopyOptions[1] }, {
		demand: blogWorkloads[workload], costs: blogJobCosts, rename: settings.stage === 'rename' ? blogRename : undefined, seed: 7143,
	});
};
