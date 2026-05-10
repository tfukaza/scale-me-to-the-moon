// Shared types for the agent system. Living in a separate file from
// SyncFrontend / NetworkFrontend / bridge to avoid import cycles.

import type { Result } from './MockBackend';

export type ButtonName =
	| 'register'
	| 'login'
	| 'claim_blogger_identity'
	| 'publish_post'
	| 'list_bloggers'
	| 'search'
	| 'fetch_feed'
	| 'fetch_post';

/**
 * A single agent action invocation, surfaced to the dashboard's activity
 * log when a request resolves (whether immediately for sync mode or after
 * the network round-trip for network mode).
 */
export interface ButtonClick {
	timestamp: number;
	agent_id: string;
	button: ButtonName;
	args: Record<string, unknown>;
	ok: boolean;
	latency_ms: number;
	summary: string;
}

export type ClickListener = (click: ButtonClick) => void;

/**
 * Fired the moment an agent issues a request — *before* the network round-trip.
 * Symmetric with ButtonClick (which fires on completion). Lets the renderer
 * draw outgoing Bezier lines as soon as the click happens, without waiting
 * for the response to arrive.
 */
export interface RequestSent {
	/** Sim time in seconds, matching ButtonClick.timestamp. */
	timestamp: number;
	agent_id: string;
	button: ButtonName;
	requestId: string;
}

export type RequestSentListener = (sent: RequestSent) => void;

/**
 * Handle to an in-flight request. Sync backends return handles whose
 * `resolved` is already true. Network backends return handles that get
 * resolved later when the round-trip packet returns. Agents poll
 * `handle.resolved` each tick.
 */
export interface RequestHandle<T> {
	readonly button: ButtonName;
	readonly requestId: string;
	readonly agentId: string;
	readonly args: Record<string, unknown>;
	/** When the handle was issued, in scaled-game ms. */
	readonly issuedAt: number;
	resolved: boolean;
	result?: Result<T>;
}

/**
 * The contract Agent.tick types against. Both SyncFrontend (POC) and
 * NetworkFrontend (main game with RequestBridge) implement this.
 */
export interface AgentBackend {
	onClick(listener: ClickListener): () => void;
	/** Subscribe to "request issued" events (fires immediately on dispatch). */
	onRequestSent(listener: RequestSentListener): () => void;

	register(agent_id: string, now: number, args: { username: string; password: string }): RequestHandle<{ username: string }>;
	login(agent_id: string, now: number, args: { username: string; password: string }): RequestHandle<{ username: string }>;
	claim_blogger_identity(agent_id: string, now: number, args: { username: string; desired_name: string }): RequestHandle<{ blogger_id: string }>;
	publish_post(agent_id: string, now: number, args: { username: string; size: number }): RequestHandle<{ post_id: string }>;
	list_bloggers(agent_id: string, now: number): RequestHandle<{ blogger_ids: string[] }>;
	search(agent_id: string, now: number, args: { query: string }): RequestHandle<{ post_ids: string[] }>;
	fetch_feed(agent_id: string, now: number, args: { blogger_id: string }): RequestHandle<{ posts: { post_id: string; blogger_id: string }[] }>;
	fetch_post(agent_id: string, now: number, args: { post_id: string }): RequestHandle<{ post_id: string; blogger_id: string; size: number }>;
}
