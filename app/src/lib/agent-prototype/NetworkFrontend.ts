// NetworkFrontend — used by the main game. Each agent action becomes a real
// packet on the wire via RequestBridge. The handle returned to the agent is
// unresolved until the response packet arrives back at the internet node.
//
// Typed payloads (post_ids, blogger_ids, etc.) are still computed up front
// by MockBackend — the simulation's DataStore is opaque key-value, it doesn't
// produce typed responses. The bridge stashes the mock payload and delivers
// it to the agent only after the round-trip completes, so the OBSERVED
// latency is real network latency.

import type { RequestType } from '../game/types';
import type { MockBackend } from './MockBackend';
import type {
	AgentBackend, ClickListener, RequestSentListener,
} from './agent-types';
import type { RequestBridge } from './bridge';
import { logEvent } from '../dev/event-log';

export class NetworkFrontend implements AgentBackend {
	constructor(
		private bridge: RequestBridge,
		private mockBackend: MockBackend,
	) {
		// MockBackend should not inject latency or failures — those come from
		// the real network now. Caller is expected to keep the config zeroed,
		// but enforce defensively.
		this.mockBackend.config.latencyMs = 0;
		this.mockBackend.config.latencyJitter = 0;
		// `failureRate` is left alone — the dashboard's failure-rate slider
		// drives it directly to inject backend-side failures.
	}

	onClick(listener: ClickListener): () => void {
		return this.bridge.onClick(listener);
	}

	onRequestSent(listener: RequestSentListener): () => void {
		return this.bridge.onRequestSent(listener);
	}

	register(agent_id: string, _now: number, args: { username: string; password: string }) {
		let mockResult = this.mockBackend.register({ ...args, agent_id });
		// `username_taken` is idempotent for this agent: it means a prior
		// register call (whose network response was probably dropped or timed
		// out) already created the record. The user logically EXISTS, so
		// from the agent's perspective register has succeeded. Promote the
		// failure to a success so the satisfaction EMA doesn't punish a
		// network-induced retry.
		if (!mockResult.ok && mockResult.reason === 'username_taken') {
			logEvent('bridge.idempotent_promotion', 'info', {
				button: 'register', agentId: agent_id, username: args.username,
				reason: 'username_taken',
			});
			mockResult = { ok: true, data: { username: args.username }, latency_ms: mockResult.latency_ms };
		}
		// Persist the user record in the simulated store so login can find it.
		return this.bridge.dispatch<{ username: string }>({
			button: 'register', agentId: agent_id,
			requestType: 'register', httpMethod: 'POST', endpoint: '/api/register',
			clickArgs: { username: args.username },
			dataKey: `user:${args.username}`, dataSize: 2,
			mockResult,
		});
	}

	login(agent_id: string, _now: number, args: { username: string; password: string }) {
		const mockResult = this.mockBackend.login(args);
		// Look up the user record register wrote earlier. Hits if the agent
		// already registered; misses (404) if logging in cold.
		return this.bridge.dispatch<{ username: string }>({
			button: 'login', agentId: agent_id,
			requestType: 'login', httpMethod: 'POST', endpoint: '/api/login',
			clickArgs: { username: args.username },
			dataKey: `user:${args.username}`,
			mockResult,
		});
	}

	claim_blogger_identity(agent_id: string, _now: number, args: { username: string; desired_name: string }) {
		let mockResult = this.mockBackend.claim_blogger_identity(args);
		// Same idempotency story as register — if MockBackend says we already
		// own a blogger identity, that's a successful state from this agent's
		// perspective. Look up the existing blogger_id and promote to success.
		if (!mockResult.ok && mockResult.reason === 'already_has_blogger') {
			const user = this.mockBackend.debug_users().find((u) => u.username === args.username);
			if (user?.blogger_id) {
				logEvent('bridge.idempotent_promotion', 'info', {
					button: 'claim_blogger_identity', agentId: agent_id,
					username: args.username, blogger_id: user.blogger_id,
					reason: 'already_has_blogger',
				});
				mockResult = { ok: true, data: { blogger_id: user.blogger_id }, latency_ms: mockResult.latency_ms };
			}
		}
		// Write the blogger record under the assigned blogger_id (so fetch_feed
		// can later look it up by that same id).
		const dataKey = mockResult.ok ? `blogger:${mockResult.data.blogger_id}` : undefined;
		return this.bridge.dispatch<{ blogger_id: string }>({
			button: 'claim_blogger_identity', agentId: agent_id,
			requestType: 'claim_blogger_identity', httpMethod: 'POST', endpoint: '/api/blogger/claim',
			clickArgs: { desired_name: args.desired_name },
			dataKey, dataSize: 2,
			mockResult,
		});
	}

	publish_post(agent_id: string, now: number, args: { username: string; size: number }) {
		const mockResult = this.mockBackend.publish_post({ ...args, now });
		const dataKey = mockResult.ok ? `post:${mockResult.data.post_id}` : undefined;
		const dataSize = clampSize(args.size);
		return this.bridge.dispatch<{ post_id: string }>({
			button: 'publish_post', agentId: agent_id,
			requestType: 'publish_post', httpMethod: 'POST', endpoint: '/api/posts',
			clickArgs: { size: args.size },
			dataKey, dataSize,
			mockResult,
		});
	}

	list_bloggers(agent_id: string, _now: number) {
		const mockResult = this.mockBackend.list_bloggers();
		// Collection read — no specific dataKey, loopback handler returns 200.
		return this.bridge.dispatch<{ blogger_ids: string[] }>({
			button: 'list_bloggers', agentId: agent_id,
			requestType: 'list_bloggers', httpMethod: 'GET', endpoint: '/api/bloggers',
			clickArgs: {},
			mockResult,
		});
	}

	search(agent_id: string, _now: number, args: { query: string }) {
		const mockResult = this.mockBackend.search(args);
		return this.bridge.dispatch<{ post_ids: string[] }>({
			button: 'search', agentId: agent_id,
			requestType: 'search', httpMethod: 'GET', endpoint: '/api/search',
			clickArgs: { query: args.query },
			mockResult,
		});
	}

	fetch_feed(agent_id: string, _now: number, args: { blogger_id: string }) {
		const mockResult = this.mockBackend.fetch_feed(args);
		// Look up the blogger record. Hits if claim_blogger_identity wrote it.
		return this.bridge.dispatch<{ posts: { post_id: string; blogger_id: string }[] }>({
			button: 'fetch_feed', agentId: agent_id,
			requestType: 'fetch_feed', httpMethod: 'GET', endpoint: '/api/feed',
			clickArgs: { blogger_id: args.blogger_id },
			dataKey: `blogger:${args.blogger_id}`,
			mockResult,
		});
	}

	fetch_post(agent_id: string, _now: number, args: { post_id: string }) {
		const mockResult = this.mockBackend.fetch_post(args);
		// Look up the post by id (publish_post wrote this key).
		return this.bridge.dispatch<{ post_id: string; blogger_id: string; size: number }>({
			button: 'fetch_post', agentId: agent_id,
			requestType: 'fetch_post', httpMethod: 'GET', endpoint: '/api/posts',
			clickArgs: { post_id: args.post_id },
			dataKey: `post:${args.post_id}`,
			mockResult,
		});
	}
}

/** PacketSize is a discrete union of 1|2|4|8 — clamp arbitrary numbers in. */
function clampSize(n: number): 1 | 2 | 4 | 8 {
	if (n <= 1) return 1;
	if (n <= 2) return 2;
	if (n <= 4) return 4;
	return 8;
}
