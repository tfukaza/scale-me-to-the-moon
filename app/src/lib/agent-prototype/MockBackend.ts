// Mock backend for the agent system prototype.
// Stores everything in memory. The "perfect oracle" can be perturbed via
// `config` so we can verify that agent satisfaction reacts correctly:
//   - latencyMs / latencyJitter: simulated response time annotation
//   - failureRate: probability the request comes back as an error (drop, 5xx,
//     whatever — from the agent's perspective it's just a failed action)

export interface UserRecord {
	username: string;
	password: string;
	owner_agent_id: string;
	blogger_id: string | null;
}

export interface BloggerRecord {
	blogger_id: string;
	owner_username: string;
	post_ids: string[];
}

export interface PostRecord {
	post_id: string;
	blogger_id: string;
	published_at: number;
	size: number;
	topics: string[];
}

export type Result<T> =
	| { ok: true; data: T; latency_ms: number }
	| { ok: false; reason: string; latency_ms: number };

export interface BackendConfig {
	latencyMs: number;
	latencyJitter: number;
	failureRate: number;
}

const TOPIC_POOL = [
	'moonberry', 'pi', 'rocket', 'orbit', 'nebula',
	'pizza', 'cats', 'gardening', 'travel', 'coffee',
];

export class MockBackend {
	private users = new Map<string, UserRecord>();
	private bloggers = new Map<string, BloggerRecord>();
	private posts = new Map<string, PostRecord>();
	private nextBloggerId = 1;
	private nextPostId = 1;

	config: BackendConfig = {
		latencyMs: 0,
		latencyJitter: 0,
		failureRate: 0,
	};

	private rollLatency(): number {
		const base = this.config.latencyMs;
		const jitter = this.config.latencyJitter;
		if (jitter <= 0) return base;
		return Math.max(0, base + (Math.random() * 2 - 1) * jitter);
	}

	private rollFailure(): boolean {
		return Math.random() < this.config.failureRate;
	}

	private fail<T>(reason: string): Result<T> {
		return { ok: false, reason, latency_ms: this.rollLatency() };
	}

	private succeed<T>(data: T): Result<T> {
		return { ok: true, data, latency_ms: this.rollLatency() };
	}

	register(args: { username: string; password: string; agent_id: string }): Result<{ username: string }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		if (this.users.has(args.username)) return this.fail('username_taken');
		this.users.set(args.username, {
			username: args.username,
			password: args.password,
			owner_agent_id: args.agent_id,
			blogger_id: null,
		});
		return this.succeed({ username: args.username });
	}

	login(args: { username: string; password: string }): Result<{ username: string }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		const user = this.users.get(args.username);
		if (!user) return this.fail('no_such_user');
		if (user.password !== args.password) return this.fail('bad_password');
		return this.succeed({ username: args.username });
	}

	claim_blogger_identity(args: { username: string; desired_name: string }): Result<{ blogger_id: string }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		const user = this.users.get(args.username);
		if (!user) return this.fail('no_such_user');
		if (user.blogger_id) return this.fail('already_has_blogger');
		const bloggerId = `blogger-${this.nextBloggerId++}-${args.desired_name}`;
		this.bloggers.set(bloggerId, {
			blogger_id: bloggerId,
			owner_username: args.username,
			post_ids: [],
		});
		user.blogger_id = bloggerId;
		return this.succeed({ blogger_id: bloggerId });
	}

	publish_post(args: { username: string; size: number; now: number }): Result<{ post_id: string }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		const user = this.users.get(args.username);
		if (!user) return this.fail('no_such_user');
		if (!user.blogger_id) return this.fail('no_blogger_identity');
		const blogger = this.bloggers.get(user.blogger_id);
		if (!blogger) return this.fail('blogger_missing');
		const postId = `post-${this.nextPostId++}`;
		const topics = pickN(TOPIC_POOL, 1 + Math.floor(Math.random() * 2));
		this.posts.set(postId, {
			post_id: postId,
			blogger_id: blogger.blogger_id,
			published_at: args.now,
			size: args.size,
			topics,
		});
		blogger.post_ids.unshift(postId);
		return this.succeed({ post_id: postId });
	}

	list_bloggers(): Result<{ blogger_ids: string[] }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		return this.succeed({ blogger_ids: Array.from(this.bloggers.keys()) });
	}

	search(args: { query: string }): Result<{ post_ids: string[] }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		const q = args.query.toLowerCase();
		const matches: string[] = [];
		for (const post of this.posts.values()) {
			if (post.topics.includes(q)) matches.push(post.post_id);
		}
		return this.succeed({ post_ids: matches.slice(0, 10) });
	}

	fetch_feed(args: { blogger_id: string }): Result<{ posts: { post_id: string; blogger_id: string }[] }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		const blogger = this.bloggers.get(args.blogger_id);
		if (!blogger) return this.fail('no_such_blogger');
		const posts = blogger.post_ids.slice(0, 5).map((pid) => {
			const p = this.posts.get(pid)!;
			return { post_id: p.post_id, blogger_id: p.blogger_id };
		});
		return this.succeed({ posts });
	}

	fetch_post(args: { post_id: string }): Result<{ post_id: string; blogger_id: string; size: number }> {
		if (this.rollFailure()) return this.fail('injected_failure');
		const post = this.posts.get(args.post_id);
		if (!post) return this.fail('no_such_post');
		return this.succeed({ post_id: post.post_id, blogger_id: post.blogger_id, size: post.size });
	}

	// Debug accessors for the page's state panel
	debug_users(): UserRecord[] { return Array.from(this.users.values()); }
	debug_bloggers(): BloggerRecord[] { return Array.from(this.bloggers.values()); }
	debug_posts(): PostRecord[] { return Array.from(this.posts.values()); }
	debug_topics(): readonly string[] { return TOPIC_POOL; }

	reset(): void {
		this.users.clear();
		this.bloggers.clear();
		this.posts.clear();
		this.nextBloggerId = 1;
		this.nextPostId = 1;
	}
}

function pickN<T>(arr: readonly T[], n: number): T[] {
	const copy = [...arr];
	const out: T[] = [];
	for (let i = 0; i < n && copy.length > 0; i++) {
		const idx = Math.floor(Math.random() * copy.length);
		out.push(copy.splice(idx, 1)[0]);
	}
	return out;
}
