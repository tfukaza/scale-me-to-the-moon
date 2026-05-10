import { describe, it, expect, beforeEach } from 'vitest';
import { Agent, type ScenarioContext } from '../Agent';
import type {
	AgentBackend, ButtonName, ButtonClick, ClickListener, RequestHandle,
} from '../agent-types';
import type { Result } from '../MockBackend';

/**
 * Test backend that lets us control handle resolution explicitly. Each
 * issued request returns an unresolved handle. Tests call
 * `resolve('register', {ok: true, ...})` to flip the most recent handle
 * for that button to resolved, simulating a network round-trip.
 */
class FakeBackend implements AgentBackend {
	pending: { button: ButtonName; handle: RequestHandle<unknown>; }[] = [];
	clicks: ButtonClick[] = [];
	private listeners: ClickListener[] = [];
	private nextId = 0;

	onClick(listener: ClickListener): () => void {
		this.listeners.push(listener);
		return () => { this.listeners = this.listeners.filter((l) => l !== listener); };
	}

	onRequestSent(): () => void {
		// Tests don't exercise outgoing-line hooks; no-op subscription.
		return () => {};
	}

	private issue<T>(button: ButtonName, agentId: string, args: Record<string, unknown>): RequestHandle<T> {
		const handle: RequestHandle<T> = {
			button, requestId: `fake-${this.nextId++}`,
			agentId, args, issuedAt: 0, resolved: false,
		};
		this.pending.push({ button, handle: handle as RequestHandle<unknown> });
		return handle;
	}

	resolveLatest<T>(button: ButtonName, result: Result<T>): void {
		const idx = this.pending.findIndex((p) => p.button === button && !p.handle.resolved);
		if (idx === -1) throw new Error(`no pending ${button} handle`);
		const entry = this.pending[idx];
		entry.handle.resolved = true;
		(entry.handle as RequestHandle<T>).result = result;
		this.pending.splice(idx, 1);
		const click: ButtonClick = {
			timestamp: 0, agent_id: entry.handle.agentId, button: entry.handle.button,
			args: entry.handle.args, ok: result.ok, latency_ms: result.latency_ms,
			summary: result.ok ? `${button} ok` : `${button} fail`,
		};
		this.clicks.push(click);
		for (const l of this.listeners) l(click);
	}

	register(agent_id: string, _now: number, args: { username: string; password: string }) {
		return this.issue<{ username: string }>('register', agent_id, { username: args.username });
	}
	login(agent_id: string, _now: number, args: { username: string; password: string }) {
		return this.issue<{ username: string }>('login', agent_id, { username: args.username });
	}
	claim_blogger_identity(agent_id: string, _now: number, args: { username: string; desired_name: string }) {
		return this.issue<{ blogger_id: string }>('claim_blogger_identity', agent_id, { desired_name: args.desired_name });
	}
	publish_post(agent_id: string, _now: number, args: { username: string; size: number }) {
		return this.issue<{ post_id: string }>('publish_post', agent_id, { size: args.size });
	}
	list_bloggers(agent_id: string, _now: number) {
		return this.issue<{ blogger_ids: string[] }>('list_bloggers', agent_id, {});
	}
	search(agent_id: string, _now: number, args: { query: string }) {
		return this.issue<{ post_ids: string[] }>('search', agent_id, { query: args.query });
	}
	fetch_feed(agent_id: string, _now: number, args: { blogger_id: string }) {
		return this.issue<{ posts: { post_id: string; blogger_id: string }[] }>('fetch_feed', agent_id, { blogger_id: args.blogger_id });
	}
	fetch_post(agent_id: string, _now: number, args: { post_id: string }) {
		return this.issue<{ post_id: string; blogger_id: string; size: number }>('fetch_post', agent_id, { post_id: args.post_id });
	}
}

const ctx: ScenarioContext = { pickQuery: () => 'pi' };

const ok = <T>(data: T, latency_ms = 100): Result<T> => ({ ok: true, data, latency_ms });
const fail = <T>(reason: string, latency_ms = 100): Result<T> => ({ ok: false, reason, latency_ms });

describe('Agent state machine', () => {
	let backend: FakeBackend;
	let agent: Agent;

	beforeEach(() => {
		backend = new FakeBackend();
		agent = new Agent({ id: 'a1', role: 'poster', username: 'alice', password: 'pw', spawnAt: 0 });
	});

	it('issues a register on first tick after spawn', () => {
		agent.tick(0.1, 0.5, backend, ctx);
		expect(backend.pending.length).toBe(1);
		expect(backend.pending[0].button).toBe('register');
	});

	it('parks while register is pending — no second emit', () => {
		agent.tick(0.1, 0.5, backend, ctx);
		// Register is in flight. Subsequent ticks shouldn't issue more.
		agent.tick(0.1, 0.6, backend, ctx);
		agent.tick(0.1, 0.7, backend, ctx);
		expect(backend.pending.length).toBe(1);
	});

	it('progresses register → login → claim for a poster', () => {
		// Tick 1: issue register
		agent.tick(0.1, 0.5, backend, ctx);
		expect(backend.pending[0].button).toBe('register');

		backend.resolveLatest('register', ok({ username: 'alice' }));
		// Tick 2: process register, issue login
		agent.tick(0.1, 0.6, backend, ctx);
		expect(backend.pending.length).toBe(1);
		expect(backend.pending[0].button).toBe('login');

		backend.resolveLatest('login', ok({ username: 'alice' }));
		agent.tick(0.1, 0.7, backend, ctx);
		expect(backend.pending[0].button).toBe('claim_blogger_identity');

		backend.resolveLatest('claim_blogger_identity', ok({ blogger_id: 'b-1' }));
		agent.tick(0.1, 0.8, backend, ctx);
		expect(agent.phase).toBe('active');
		expect(agent.bloggerId).toBe('b-1');
	});

	it('reader: register → login → list_bloggers → active', () => {
		const reader = new Agent({ id: 'r1', role: 'reader', username: 'bob', password: 'pw', spawnAt: 0 });
		reader.tick(0.1, 0.5, backend, ctx);
		backend.resolveLatest('register', ok({ username: 'bob' }));
		reader.tick(0.1, 0.6, backend, ctx);
		backend.resolveLatest('login', ok({ username: 'bob' }));
		reader.tick(0.1, 0.7, backend, ctx);
		expect(backend.pending[0].button).toBe('list_bloggers');

		backend.resolveLatest('list_bloggers', ok({ blogger_ids: ['b-1', 'b-2', 'b-3', 'b-4'] }));
		reader.tick(0.1, 0.8, backend, ctx);
		expect(reader.phase).toBe('active');
		expect(reader.followedBloggers.length).toBeGreaterThan(0);
	});

	it('repeated register failures churn the agent', () => {
		// Each iteration: tick to issue/re-issue, then resolve as failure.
		// The agent churns once retries exceed retryBudget (default 3 → after
		// 4 failures), at which point it stops re-emitting.
		for (let i = 0; i < 10 && agent.phase !== 'churned'; i++) {
			agent.tick(0.1, 0.5 + i * 0.1, backend, ctx);
			if (backend.pending.length > 0) {
				backend.resolveLatest(backend.pending[0].button, fail('username_taken'));
			}
		}
		// One more tick to process the final resolved failure.
		agent.tick(0.1, 5, backend, ctx);
		expect(agent.phase).toBe('churned');
	});

	it('chained search → fetch_post emits both calls in sequence', () => {
		// Drive agent to active phase first.
		agent.tick(0.1, 0.5, backend, ctx);
		backend.resolveLatest('register', ok({ username: 'alice' }));
		agent.tick(0.1, 0.6, backend, ctx);
		backend.resolveLatest('login', ok({ username: 'alice' }));
		agent.tick(0.1, 0.7, backend, ctx);
		backend.resolveLatest('claim_blogger_identity', ok({ blogger_id: 'b-1' }));
		agent.tick(0.1, 0.8, backend, ctx);
		expect(agent.phase).toBe('active');

		// Now make the agent a reader doing the search flow. We have to swap
		// phases manually since posters publish, not search. Easier to use
		// a fresh reader.
		const reader = new Agent({ id: 'r1', role: 'reader', username: 'bob', password: 'pw', spawnAt: 0 });
		const rb = new FakeBackend();
		reader.tick(0.1, 0.5, rb, ctx);
		rb.resolveLatest('register', ok({ username: 'bob' }));
		reader.tick(0.1, 0.6, rb, ctx);
		rb.resolveLatest('login', ok({ username: 'bob' }));
		reader.tick(0.1, 0.7, rb, ctx);
		rb.resolveLatest('list_bloggers', ok({ blogger_ids: ['b-1'] }));
		reader.tick(0.1, 0.8, rb, ctx);
		expect(reader.phase).toBe('active');

		// Force the reader to take an action this tick by zeroing spawnTimer.
		// Then nudge Math.random low (< 0.3) so it picks search. We can't
		// stub random easily here without instrumenting, so loop until we
		// observe a search emission (rather than feed). Most ticks of an
		// active reader emit a request — we just need search occasionally.
		let searchSeen = false;
		for (let t = 0; t < 100 && !searchSeen; t++) {
			// Force the spawn timer to fire by ticking with a big dt.
			reader.tick(20, 1 + t * 0.1, rb, ctx);
			const last = rb.pending[rb.pending.length - 1];
			if (last && last.button === 'search') {
				searchSeen = true;
				rb.resolveLatest('search', ok({ post_ids: ['p-1'] }));
				// Next tick should chain into fetch_post.
				reader.tick(0.1, 1 + t * 0.1 + 1, rb, ctx);
				expect(rb.pending.find((p) => p.button === 'fetch_post')).toBeDefined();
			} else if (last && last.button === 'fetch_feed') {
				// Resolve and continue looping; we want to see search.
				rb.resolveLatest('fetch_feed', ok({ posts: [] }));
				reader.tick(0.1, 1 + t * 0.1 + 1, rb, ctx);
			}
		}
		expect(searchSeen).toBe(true);
	});

	it('satisfaction drops after consistent failures', () => {
		const initialSat = agent.satisfaction;
		for (let i = 0; i < 5; i++) {
			agent.tick(0.1, 0.5 + i * 0.1, backend, ctx);
			if (backend.pending[0]) {
				backend.resolveLatest(backend.pending[0].button, fail('injected'));
			}
		}
		// One more tick to process the last resolved failure.
		agent.tick(0.1, 2, backend, ctx);
		expect(agent.satisfaction).toBeLessThan(initialSat);
	});
});
