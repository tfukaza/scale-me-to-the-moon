// Per-instance agent state and tick logic.
//
// Agent.tick is now a state machine over RequestHandle: each tick, the agent
// either (a) processes a freshly-resolved handle and clears it, (b) sits idle
// while a pending handle is unresolved, or (c) picks a fresh action and
// issues a new request (storing the handle as `pendingHandle`).
//
// In sync mode (POC, SyncFrontend), the handle returned from issuing is
// already resolved — but we still wait one tick to process it, keeping
// the code path uniform between sync and network modes.

import type { AgentBackend, ButtonName, RequestHandle } from './agent-types';
import type { Result } from './MockBackend';
import { logEvent } from '../dev/event-log';

// Per-button latency tolerance. quality drops linearly as latency increases:
//   0ms → quality 100
//   tolerance → quality 50
//   2 × tolerance and beyond → quality 0
const STEP_TOLERANCE_MS: Record<ButtonName, number> = {
	register: 800,
	login: 600,
	claim_blogger_identity: 800,
	publish_post: 1000,
	list_bloggers: 500,
	search: 600,
	fetch_feed: 500,
	fetch_post: 400,
};

function opQuality<T>(result: Result<T> | undefined, button: ButtonName): number {
	if (!result || !result.ok) return 0;
	const tolerance = STEP_TOLERANCE_MS[button];
	const ratio = result.latency_ms / (tolerance * 2);
	return Math.max(0, 100 * (1 - ratio));
}

function classifyByQuality(quality: number, ok: boolean, dataMatch: boolean): Outcome {
	if (!ok) return 'failed';
	if (!dataMatch) return 'wrong-data';
	if (quality < 60) return 'slow';
	return 'success';
}

export type LifecyclePhase = 'spawning' | 'onboarding' | 'active' | 'churned';
export type RoleId = 'poster' | 'reader';

export type Outcome = 'success' | 'slow' | 'failed' | 'wrong-data';

export interface HistoryEntry {
	timestamp: number;
	action: string;
	outcome: Outcome;
	note?: string;
}

export interface AgentInit {
	id: string;
	role: RoleId;
	username: string;
	password: string;
	spawnAt: number;
}

/**
 * Tags on a pending handle so the agent knows what to do once it resolves.
 * Includes per-flow state for chained sequences (search→fetch_post,
 * feed→fetch_post).
 */
type PendingKind =
	| { kind: 'register' }
	| { kind: 'login' }
	| { kind: 'claim' }
	| { kind: 'list_for_following' }       // onboarding step 2 for readers
	| { kind: 'publish' }
	| { kind: 'search_first'; query: string }
	| { kind: 'search_fetch_post'; query: string; postId: string; searchQuality: number }
	| { kind: 'feed_fetch'; targetBloggerId: string }
	| { kind: 'feed_fetch_post'; targetBloggerId: string; postId: string; feedQuality: number };

export class Agent {
	readonly id: string;
	readonly role: RoleId;
	readonly username: string;
	readonly password: string;

	phase: LifecyclePhase = 'spawning';
	satisfaction: number = 50;
	history: HistoryEntry[] = [];
	currentAction: string = 'spawning';

	// Visual position (used by the dashboard's wander visualization)
	x: number;
	y: number;
	vx: number = 0;
	vy: number = 0;

	// Onboarding progress
	private onboardingStep: number = 0;
	private onboardingRetries: number = 0;

	// Active-phase scheduling
	private spawnTimer: number;

	// Role-specific state
	bloggerId: string | null = null;
	lastPostId: string | null = null;
	followedBloggers: string[] = [];

	// State-machine fields for the handle/await flow.
	private pendingHandle: RequestHandle<unknown> | null = null;
	private pendingKind: PendingKind | null = null;

	private historyMax = 20;
	private retryBudget = 3;
	private spawnAt: number;

	constructor(init: AgentInit) {
		this.id = init.id;
		this.role = init.role;
		this.username = init.username;
		this.password = init.password;
		this.spawnAt = init.spawnAt;
		this.x = 100 + Math.random() * 400;
		this.y = 100 + Math.random() * 200;
		this.spawnTimer = init.role === 'poster'
			? 8 + Math.random() * 8    // posters: post every 8–16s
			: 4 + Math.random() * 4;   // readers: act every 4–8s
	}

	tick(dt: number, now: number, frontend: AgentBackend, scenario: ScenarioContext): void {
		this.wander(dt);

		if (now < this.spawnAt) {
			this.currentAction = 'arriving…';
			return;
		}

		if (this.phase === 'churned') return;

		if (this.phase === 'spawning') {
			this.phase = 'onboarding';
			this.onboardingStep = 0;
			this.currentAction = 'about to register';
			logEvent('agent.phase_changed', 'info', {
				agentId: this.id, role: this.role, from: 'spawning', to: 'onboarding',
			});
		}

		// Process resolved handles before picking a new action.
		if (this.pendingHandle && this.pendingHandle.resolved) {
			this.processResolved(now, frontend, scenario);
			this.pendingHandle = null;
			this.pendingKind = null;
		}

		// Still waiting? Stay parked.
		if (this.pendingHandle) {
			this.currentAction = `waiting on ${this.pendingHandle.button}`;
			return;
		}

		// No pending → pick the next action.
		if (this.phase === 'onboarding') {
			this.advanceOnboarding(now, frontend);
			return;
		}

		if (this.phase === 'active') {
			this.spawnTimer -= dt * this.activityMultiplier();
			if (this.spawnTimer <= 0) {
				this.takeRoleAction(now, frontend, scenario);
				this.spawnTimer = this.role === 'poster'
					? 8 + Math.random() * 8
					: 4 + Math.random() * 4;
			} else {
				this.currentAction = 'idle';
			}
		}
	}

	private wander(dt: number): void {
		this.vx += (Math.random() - 0.5) * dt * 8;
		this.vy += (Math.random() - 0.5) * dt * 8;
		this.vx *= 0.92;
		this.vy *= 0.92;
		this.x += this.vx;
		this.y += this.vy;
		if (this.x < 40) { this.x = 40; this.vx = 0; }
		if (this.x > 640) { this.x = 640; this.vx = 0; }
		if (this.y < 40) { this.y = 40; this.vy = 0; }
		if (this.y > 340) { this.y = 340; this.vy = 0; }
	}

	// ─── Issue: enter the next state, fire the request, store handle ───

	private advanceOnboarding(now: number, frontend: AgentBackend): void {
		const step = this.onboardingStep;

		if (step === 0) {
			this.currentAction = 'registering';
			this.pendingHandle = frontend.register(this.id, now, { username: this.username, password: this.password });
			this.pendingKind = { kind: 'register' };
			return;
		}

		if (step === 1) {
			this.currentAction = 'logging in';
			this.pendingHandle = frontend.login(this.id, now, { username: this.username, password: this.password });
			this.pendingKind = { kind: 'login' };
			return;
		}

		if (step === 2) {
			if (this.role === 'poster') {
				this.currentAction = 'claiming blog identity';
				this.pendingHandle = frontend.claim_blogger_identity(this.id, now, {
					username: this.username,
					desired_name: this.username.replace(/^poster-/, '').slice(0, 8),
				});
				this.pendingKind = { kind: 'claim' };
				return;
			}
			if (this.role === 'reader') {
				this.currentAction = 'looking for bloggers to follow';
				this.pendingHandle = frontend.list_bloggers(this.id, now);
				this.pendingKind = { kind: 'list_for_following' };
				return;
			}
		}

		if (step >= 3) {
			this.phase = 'active';
			this.currentAction = 'idle';
			// Tick will pick up the active branch on the next call. Posters
			// publish their first post immediately (handled by takeRoleAction
			// scheduling on the next tick when spawnTimer ≤ 0).
		}
	}

	private takeRoleAction(now: number, frontend: AgentBackend, scenario: ScenarioContext): void {
		if (this.role === 'poster') {
			this.currentAction = 'publishing a post';
			this.pendingHandle = frontend.publish_post(this.id, now, {
				username: this.username,
				size: 1 + Math.floor(Math.random() * 4),
			});
			this.pendingKind = { kind: 'publish' };
			return;
		}

		if (this.role === 'reader') {
			const roll = Math.random();
			if (roll < 0.3) this.startSearchFlow(now, frontend, scenario);
			else this.startReadFeedFlow(now, frontend);
		}
	}

	private startSearchFlow(now: number, frontend: AgentBackend, scenario: ScenarioContext): void {
		this.currentAction = 'searching';
		const query = scenario.pickQuery();
		this.pendingHandle = frontend.search(this.id, now, { query });
		this.pendingKind = { kind: 'search_first', query };
	}

	private startReadFeedFlow(now: number, frontend: AgentBackend): void {
		if (this.followedBloggers.length === 0) {
			this.applyQuality(now, 'read_feed', 0, 'failed', 'no bloggers followed');
			return;
		}
		this.currentAction = 'checking a feed';
		const target = this.followedBloggers[Math.floor(Math.random() * this.followedBloggers.length)];
		this.pendingHandle = frontend.fetch_feed(this.id, now, { blogger_id: target });
		this.pendingKind = { kind: 'feed_fetch', targetBloggerId: target };
	}

	// ─── Process: handle a resolved handle, transition state, possibly chain ───

	private processResolved(now: number, frontend: AgentBackend, scenario: ScenarioContext): void {
		const handle = this.pendingHandle;
		const kind = this.pendingKind;
		if (!handle || !kind || !handle.result) return;
		void scenario;

		switch (kind.kind) {
			case 'register':
				this.processOnboardingStep(now, 'register', handle.result, true);
				return;

			case 'login':
				this.processOnboardingStep(now, 'login', handle.result, true);
				return;

			case 'claim': {
				const r = handle.result as Result<{ blogger_id: string }>;
				if (r.ok) {
					this.bloggerId = r.data.blogger_id;
				}
				this.processOnboardingStep(now, 'claim_blogger_identity', r, true);
				return;
			}

			case 'list_for_following': {
				const r = handle.result as Result<{ blogger_ids: string[] }>;
				if (!r.ok) {
					this.handleOnboardingFailure(now, 'list_bloggers', r.reason);
					return;
				}
				const all = r.data.blogger_ids;
				if (all.length === 0) {
					// No bloggers yet — silently retry next tick. Don't penalize.
					this.recordHistory(now, 'list_bloggers', 'slow', 'no bloggers around yet');
					return;
				}
				const k = Math.min(all.length, 3 + Math.floor(Math.random() * 5));
				this.followedBloggers = pickN(all, k);
				this.onboardingStep++;
				const q = opQuality(r, 'list_bloggers');
				this.applyQuality(now, 'list_bloggers', q, classifyByQuality(q, true, true), `following ${k}`);
				if (this.onboardingStep >= 3) {
					this.phase = 'active';
					this.currentAction = 'idle';
				}
				return;
			}

			case 'publish': {
				const r = handle.result as Result<{ post_id: string }>;
				if (r.ok) this.lastPostId = r.data.post_id;
				const q = opQuality(r, 'publish_post');
				this.applyQuality(now, 'publish_post', q, classifyByQuality(q, r.ok, true), r.ok ? undefined : r.reason);
				return;
			}

			case 'search_first': {
				const r = handle.result as Result<{ post_ids: string[] }>;
				const q = opQuality(r, 'search');
				if (!r.ok) {
					this.applyQuality(now, 'search', q, 'failed', r.reason);
					return;
				}
				if (r.data.post_ids.length === 0) {
					this.applyQuality(now, 'search', q, classifyByQuality(q, true, true), `"${kind.query}" had no results`);
					return;
				}
				// Chain: fetch the top result.
				const postId = r.data.post_ids[0];
				this.currentAction = 'reading top result';
				this.pendingHandle = frontend.fetch_post(this.id, now, { post_id: postId });
				this.pendingKind = { kind: 'search_fetch_post', query: kind.query, postId, searchQuality: q };
				return;
			}

			case 'search_fetch_post': {
				const r = handle.result as Result<{ post_id: string; blogger_id: string; size: number }>;
				const q2 = opQuality(r, 'fetch_post');
				const dataMatch = r.ok && r.data.post_id === kind.postId;
				const flowQuality = dataMatch ? (kind.searchQuality + q2) / 2 : 0;
				this.applyQuality(now, 'search', flowQuality, classifyByQuality(flowQuality, r.ok, dataMatch), r.ok ? `read ${kind.postId}` : r.reason);
				return;
			}

			case 'feed_fetch': {
				const r = handle.result as Result<{ posts: { post_id: string; blogger_id: string }[] }>;
				const q1 = opQuality(r, 'fetch_feed');
				if (!r.ok) {
					this.applyQuality(now, 'fetch_feed', q1, 'failed', r.reason);
					return;
				}
				if (r.data.posts.length === 0) {
					this.applyQuality(now, 'fetch_feed', q1, classifyByQuality(q1, true, true), `${kind.targetBloggerId} has nothing posted`);
					return;
				}
				const wrongAuthor = r.data.posts.some((p) => p.blogger_id !== kind.targetBloggerId);
				if (wrongAuthor) {
					this.applyQuality(now, 'fetch_feed', 0, 'wrong-data', 'wrong blogger in response');
					return;
				}
				// Chain: fetch the latest post.
				const postId = r.data.posts[0].post_id;
				this.currentAction = 'reading latest post';
				this.pendingHandle = frontend.fetch_post(this.id, now, { post_id: postId });
				this.pendingKind = { kind: 'feed_fetch_post', targetBloggerId: kind.targetBloggerId, postId, feedQuality: q1 };
				return;
			}

			case 'feed_fetch_post': {
				const r = handle.result as Result<{ post_id: string; blogger_id: string; size: number }>;
				const q2 = opQuality(r, 'fetch_post');
				const dataMatch = r.ok && r.data.post_id === kind.postId;
				const flowQuality = dataMatch ? (kind.feedQuality + q2) / 2 : 0;
				this.applyQuality(now, 'read_feed', flowQuality, classifyByQuality(flowQuality, r.ok, dataMatch), r.ok ? `${kind.targetBloggerId} latest` : r.reason);
				return;
			}
		}
	}

	private processOnboardingStep<T>(now: number, button: ButtonName, result: Result<T>, dataMatch: boolean): void {
		if (result.ok) {
			this.onboardingStep++;
			this.onboardingRetries = 0;
			const q = opQuality(result, button);
			this.applyQuality(now, button, q, classifyByQuality(q, true, dataMatch));
			if (this.onboardingStep >= 3 && (this.role !== 'reader' || this.followedBloggers.length > 0)) {
				this.phase = 'active';
				this.currentAction = 'idle';
				logEvent('agent.phase_changed', 'info', {
					agentId: this.id, role: this.role, from: 'onboarding', to: 'active',
				});
			}
		} else {
			this.handleOnboardingFailure(now, button, result.reason);
		}
	}

	private handleOnboardingFailure(now: number, action: string, reason: string): void {
		this.onboardingRetries++;
		this.applyQuality(now, action, 0, 'failed', reason);
		if (this.onboardingRetries > this.retryBudget) {
			const prev = this.phase;
			this.phase = 'churned';
			this.currentAction = 'gave up';
			logEvent('agent.churned', 'warn', {
				agentId: this.id, role: this.role, reason: 'onboarding_retries_exhausted',
				lastFailingAction: action, lastReason: reason,
				retries: this.onboardingRetries, satisfaction: this.satisfaction,
				prevPhase: prev,
			});
		}
	}

	private applyQuality(now: number, action: string, quality: number, outcome: Outcome, note?: string): void {
		this.recordHistory(now, action, outcome, note);
		const alpha = 0.25;
		const prevSat = this.satisfaction;
		this.satisfaction = clamp(this.satisfaction * (1 - alpha) + quality * alpha, 0, 100);
		// Log satisfaction-threshold crossings (50 = warning territory, 10 = churn).
		if (prevSat >= 50 && this.satisfaction < 50) {
			logEvent('agent.satisfaction.cross', 'info', {
				agentId: this.id, role: this.role, threshold: 50,
				prev: prevSat, now: this.satisfaction, action, outcome,
			});
		} else if (prevSat >= 10 && this.satisfaction < 10) {
			logEvent('agent.satisfaction.cross', 'warn', {
				agentId: this.id, role: this.role, threshold: 10,
				prev: prevSat, now: this.satisfaction, action, outcome,
			});
		}
		if (this.satisfaction < 10) {
			this.phase = 'churned';
			this.currentAction = 'left the platform';
			logEvent('agent.churned', 'warn', {
				agentId: this.id, role: this.role, reason: 'satisfaction_below_10',
				satisfaction: this.satisfaction,
			});
		}
	}

	private recordHistory(now: number, action: string, outcome: Outcome, note?: string): void {
		this.history.unshift({ timestamp: now, action, outcome, note });
		if (this.history.length > this.historyMax) this.history.length = this.historyMax;
	}

	private activityMultiplier(): number {
		// Happier = act more often (decrement the spawn timer faster).
		return Math.max(0.3, this.satisfaction / 50);
	}
}

export interface ScenarioContext {
	pickQuery(): string;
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

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v));
}
