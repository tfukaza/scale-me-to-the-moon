// SyncFrontend — the original POC behavior, now adapted to the
// RequestHandle<T> contract. Each method calls MockBackend immediately and
// wraps the result in a pre-resolved handle, firing the click listener
// inline. The main game uses NetworkFrontend (bridge.ts) instead.

import type { MockBackend, Result } from './MockBackend';
import type {
	ButtonName, ButtonClick, ClickListener, RequestHandle, AgentBackend,
	RequestSent, RequestSentListener,
} from './agent-types';

// Re-export the shared types so existing import sites keep working.
export type { ButtonName, ButtonClick, ClickListener, AgentBackend, RequestHandle };

export class SyncFrontend implements AgentBackend {
	private listeners: ClickListener[] = [];
	private sentListeners: RequestSentListener[] = [];
	private nextId: number = 0;

	constructor(private backend: MockBackend) {}

	onClick(listener: ClickListener): () => void {
		this.listeners.push(listener);
		return () => {
			this.listeners = this.listeners.filter((l) => l !== listener);
		};
	}

	onRequestSent(listener: RequestSentListener): () => void {
		this.sentListeners.push(listener);
		return () => {
			this.sentListeners = this.sentListeners.filter((l) => l !== listener);
		};
	}

	private emitSent(sent: RequestSent): void {
		for (const l of this.sentListeners) l(sent);
	}

	private emit(click: ButtonClick): void {
		for (const l of this.listeners) l(click);
	}

	private resolveImmediately<T>(
		button: ButtonName,
		agentId: string,
		now: number,
		args: Record<string, unknown>,
		summaryFor: (r: Result<T>) => string,
		result: Result<T>,
	): RequestHandle<T> {
		const requestId = `sync-${this.nextId++}`;
		const handle: RequestHandle<T> = {
			button, requestId,
			agentId, args, issuedAt: now,
			resolved: true, result,
		};
		// Sync mode collapses send + complete into one tick; fire both anyway so
		// downstream listeners see a consistent event sequence.
		this.emitSent({ timestamp: now, agent_id: agentId, button, requestId });
		this.emit({
			timestamp: now, agent_id: agentId, button, args,
			ok: result.ok, latency_ms: result.latency_ms,
			summary: summaryFor(result),
		});
		return handle;
	}

	register(agent_id: string, now: number, args: { username: string; password: string }): RequestHandle<{ username: string }> {
		const result = this.backend.register({ ...args, agent_id });
		return this.resolveImmediately('register', agent_id, now, { username: args.username }, (r) =>
			r.ok ? `registered as ${args.username} (${r.latency_ms.toFixed(0)}ms)` : `register failed: ${r.reason}`,
			result,
		);
	}

	login(agent_id: string, now: number, args: { username: string; password: string }): RequestHandle<{ username: string }> {
		const result = this.backend.login(args);
		return this.resolveImmediately('login', agent_id, now, { username: args.username }, (r) =>
			r.ok ? `logged in (${r.latency_ms.toFixed(0)}ms)` : `login failed: ${r.reason}`,
			result,
		);
	}

	claim_blogger_identity(agent_id: string, now: number, args: { username: string; desired_name: string }): RequestHandle<{ blogger_id: string }> {
		const result = this.backend.claim_blogger_identity(args);
		return this.resolveImmediately('claim_blogger_identity', agent_id, now, { desired_name: args.desired_name }, (r) =>
			r.ok ? `claimed ${r.data.blogger_id} (${r.latency_ms.toFixed(0)}ms)` : `claim failed: ${r.reason}`,
			result,
		);
	}

	publish_post(agent_id: string, now: number, args: { username: string; size: number }): RequestHandle<{ post_id: string }> {
		const result = this.backend.publish_post({ ...args, now });
		return this.resolveImmediately('publish_post', agent_id, now, { size: args.size }, (r) =>
			r.ok ? `published ${r.data.post_id} (${r.latency_ms.toFixed(0)}ms)` : `publish failed: ${r.reason}`,
			result,
		);
	}

	list_bloggers(agent_id: string, now: number): RequestHandle<{ blogger_ids: string[] }> {
		const result = this.backend.list_bloggers();
		return this.resolveImmediately('list_bloggers', agent_id, now, {}, (r) =>
			r.ok ? `saw ${r.data.blogger_ids.length} bloggers (${r.latency_ms.toFixed(0)}ms)` : `list failed: ${r.reason}`,
			result,
		);
	}

	search(agent_id: string, now: number, args: { query: string }): RequestHandle<{ post_ids: string[] }> {
		const result = this.backend.search(args);
		return this.resolveImmediately('search', agent_id, now, { query: args.query }, (r) =>
			r.ok ? `searched "${args.query}" → ${r.data.post_ids.length} results (${r.latency_ms.toFixed(0)}ms)` : `search failed: ${r.reason}`,
			result,
		);
	}

	fetch_feed(agent_id: string, now: number, args: { blogger_id: string }): RequestHandle<{ posts: { post_id: string; blogger_id: string }[] }> {
		const result = this.backend.fetch_feed(args);
		return this.resolveImmediately('fetch_feed', agent_id, now, { blogger_id: args.blogger_id }, (r) =>
			r.ok ? `feed of ${args.blogger_id} → ${r.data.posts.length} posts (${r.latency_ms.toFixed(0)}ms)` : `fetch_feed failed: ${r.reason}`,
			result,
		);
	}

	fetch_post(agent_id: string, now: number, args: { post_id: string }): RequestHandle<{ post_id: string; blogger_id: string; size: number }> {
		const result = this.backend.fetch_post(args);
		return this.resolveImmediately('fetch_post', agent_id, now, { post_id: args.post_id }, (r) =>
			r.ok ? `read ${args.post_id} (${r.latency_ms.toFixed(0)}ms)` : `fetch_post failed: ${r.reason}`,
			result,
		);
	}
}

/**
 * Backwards-compat alias. Previously this was the only Frontend; now the
 * interface is `AgentBackend` and the sync impl is `SyncFrontend`.
 * @deprecated import `SyncFrontend` directly.
 */
export const Frontend = SyncFrontend;
export type Frontend = SyncFrontend;
