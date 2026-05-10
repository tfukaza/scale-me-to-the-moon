// Bridge between the agent prototype and the main game's network simulation.
//
// Today the prototype's Frontend.ts is synchronous: agents call register/login/etc.
// and get an immediate Result<T> back. The real game is async — packets traverse
// the network with latency. This bridge provides a third option, "fire a real
// packet, wait for the response":
//
//   1. Agent calls Frontend.register(...) — Frontend computes typed mock data
//      via MockBackend, then asks bridge.dispatch() to put the request on the
//      wire. Bridge stamps a userRequestId, calls sim.emitRequest, and stores
//      the in-flight entry.
//   2. Bridge returns a RequestHandle<T> that's NOT yet resolved.
//   3. Agent.tick checks handle.resolved on subsequent ticks; while waiting
//      the agent stays parked.
//   4. When the response packet arrives back at the internet node,
//      Simulation.onResponseArrival fires. Bridge looks up the pending entry,
//      computes round-trip latency, and resolves the handle.
//   5. Agent processes the resolved handle next tick.

import type { PacketMeta, Packet, PacketSize, RequestType, HttpMethod } from '../game/types';
import { DISPLAY_TIME_SCALE } from '../game/types';
import type { Simulation } from '../game/simulation-v2';
import type { ButtonName, ButtonClick, ClickListener, RequestHandle, RequestSent, RequestSentListener } from './agent-types';
import type { Result } from './MockBackend';
import { logEvent } from '../dev/event-log';

// Re-export so existing call sites can keep importing RequestHandle from bridge.
export type { RequestHandle };

interface PendingEntry {
	handle: RequestHandle<unknown>;
	/** Pre-computed MockBackend result, to be delivered when the network response lands. */
	mockResult: Result<unknown>;
}

export interface BridgeOptions {
	/** Max wait, in scaled-game ms, before timing out a pending request. */
	timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30000;

export class RequestBridge {
	private pending: Map<string, PendingEntry> = new Map();
	private nextId: number = 0;
	private gameTime: number = 0;
	private timeoutMs: number;
	private listeners: ClickListener[] = [];
	private sentListeners: RequestSentListener[] = [];

	constructor(private sim: Simulation, opts: BridgeOptions = {}) {
		this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
		// Wire to the Phase B onResponseArrival callback. If something else
		// installs a callback later, the bridge's hook gets stomped — so the
		// bridge expects to be the sole owner.
		sim.onResponseArrival = (requestId, packet) => this.onResponseArrival(requestId, packet);
	}

	/** Subscribe to button-click events (powers the dashboard's activity log). */
	onClick(listener: ClickListener): () => void {
		this.listeners.push(listener);
		return () => {
			this.listeners = this.listeners.filter((l) => l !== listener);
		};
	}

	/**
	 * Subscribe to "request sent" events. Fires immediately when an agent
	 * dispatches a request (before the network round-trip), letting the UI
	 * draw outgoing animations without waiting for completion.
	 */
	onRequestSent(listener: RequestSentListener): () => void {
		this.sentListeners.push(listener);
		return () => {
			this.sentListeners = this.sentListeners.filter((l) => l !== listener);
		};
	}

	/** Advance bridge time and sweep timeouts. Called from AgentSimulation.tick. */
	advanceTime(dtMs: number): void {
		this.gameTime += dtMs;
		this.sweepTimeouts();
	}

	/** Issue a request packet. Returns an unresolved handle the caller polls. */
	dispatch<T>(args: {
		button: ButtonName;
		agentId: string;
		requestType: RequestType;
		httpMethod: HttpMethod;
		endpoint: string;
		clickArgs: Record<string, unknown>;
		mockResult: Result<T>;
		/**
		 * Optional dataKey for the embedded DataStore. Writes use this to
		 * persist the entry; queries use it to look up. Leave undefined for
		 * collection reads (e.g. list_bloggers, search) — the loopback
		 * handler treats those as always-200.
		 */
		dataKey?: string;
		/** Optional payload size for writes; loopback uses this in store.write. */
		dataSize?: PacketSize;
	}): RequestHandle<T> {
		const requestId = `agent-${this.nextId++}`;
		const handle: RequestHandle<T> = {
			button: args.button,
			requestId,
			agentId: args.agentId,
			args: args.clickArgs,
			issuedAt: this.gameTime,
			resolved: false,
		};

		const meta: PacketMeta = {
			userRequestId: requestId,
			requestType: args.requestType,
			purpose: 'request',
			httpMethod: args.httpMethod,
			endpoint: args.endpoint,
			...(args.dataKey != null ? { dataKey: args.dataKey } : {}),
			...(args.dataSize != null ? { dataSize: args.dataSize } : {}),
		};

		// Fire the "request sent" event up front. Even if the adapter rejects
		// the packet, the agent did *try* to send — and the renderer's outgoing
		// line is a UI cue that the click happened.
		const sent: RequestSent = {
			timestamp: this.gameTime / 1000,
			agent_id: args.agentId,
			button: args.button,
			requestId,
		};
		for (const l of this.sentListeners) l(sent);

		const accepted = this.sim.emitRequest(meta, requestId);
		if (!accepted) {
			logEvent('packet.admit_dropped', 'warn', {
				requestId, agentId: args.agentId, button: args.button,
				endpoint: args.endpoint, dataKey: args.dataKey,
			});
			// Adapter buffer full — resolve immediately with admit_drop. The
			// network never saw this request, so latency is zero by definition.
			this.resolveHandle(handle, { ok: false, reason: 'admit_dropped', latency_ms: 0 } as Result<T>);
			return handle;
		}

		logEvent('packet.emitted', 'debug', {
			requestId, agentId: args.agentId, button: args.button,
			endpoint: args.endpoint, dataKey: args.dataKey, mockOk: args.mockResult.ok,
		});

		this.pending.set(requestId, {
			handle: handle as RequestHandle<unknown>,
			mockResult: args.mockResult as Result<unknown>,
		});
		return handle;
	}

	/** Snapshot — useful for debugging / dashboard pending counts. */
	get pendingCount(): number {
		return this.pending.size;
	}

	/** Test-only / sim-only entry point — invoked from Simulation.onResponseArrival. */
	private onResponseArrival(requestId: string, packet: Packet): void {
		const entry = this.pending.get(requestId);
		if (!entry) return; // Not an agent-issued request (could be UserManager-emitted).
		this.pending.delete(requestId);

		const rawLatency = this.gameTime - entry.handle.issuedAt;
		const latency_ms = rawLatency / DISPLAY_TIME_SCALE;
		const status = packet.meta.httpStatus;
		const button = entry.handle.button;
		const agentId = entry.handle.agentId;

		let result: Result<unknown>;
		if (status === 200) {
			if (entry.mockResult.ok) {
				result = { ok: true, data: entry.mockResult.data, latency_ms };
				logEvent('packet.fulfilled', 'debug', {
					requestId, agentId, button, latency_ms, status,
				});
			} else {
				result = { ok: false, reason: entry.mockResult.reason ?? 'mock_failed', latency_ms };
				logEvent('bridge.mock_failed_after_200', 'warn', {
					requestId, agentId, button, reason: entry.mockResult.reason,
				});
			}
		} else if (status === 404 && entry.mockResult.ok) {
			// Sim 404 but MockBackend has the data — this is a state divergence
			// (publish_post packet probably got dropped, so the sim store
			// missed the write while MockBackend recorded it locally).
			// MockBackend is the source of truth for typed payloads; deliver
			// the mock data anyway. The simulation's role is performance, not
			// correctness, until schemas land.
			result = { ok: true, data: entry.mockResult.data, latency_ms };
			logEvent('bridge.network_404_with_mock_ok', 'warn', {
				requestId, agentId, button, latency_ms,
				dataKey: packet.meta.dataKey,
			});
		} else {
			result = { ok: false, reason: `http_${status ?? 'unknown'}`, latency_ms };
			logEvent('packet.fulfilled', 'warn', {
				requestId, agentId, button, latency_ms, status,
				reason: result.ok === false ? result.reason : undefined,
			});
		}
		this.resolveHandle(entry.handle, result);
	}

	private sweepTimeouts(): void {
		if (this.pending.size === 0) return;
		const cutoff = this.gameTime - this.timeoutMs;
		for (const [id, entry] of this.pending) {
			if (entry.handle.issuedAt < cutoff) {
				this.pending.delete(id);
				logEvent('packet.timeout', 'warn', {
					requestId: id, agentId: entry.handle.agentId,
					button: entry.handle.button, timeoutMs: this.timeoutMs,
				});
				this.resolveHandle(entry.handle, {
					ok: false,
					reason: 'timeout',
					latency_ms: this.timeoutMs / DISPLAY_TIME_SCALE,
				});
			}
		}
	}

	private resolveHandle(handle: RequestHandle<unknown>, result: Result<unknown>): void {
		handle.resolved = true;
		handle.result = result;

		const summary = result.ok
			? `${handle.button} ok (${result.latency_ms.toFixed(0)}ms)`
			: `${handle.button} failed: ${result.reason} (${result.latency_ms.toFixed(0)}ms)`;
		// `timestamp` on ButtonClick is in seconds (matching sim.now in
		// AgentSimulation, which the dashboard uses as the comparison clock).
		// Bridge.gameTime is in ms — divide so the dashboard's line-fade math
		// works. (Without this, age was negative for the relevant timespan
		// and lines never faded.)
		const click: ButtonClick = {
			timestamp: this.gameTime / 1000,
			agent_id: handle.agentId,
			button: handle.button,
			args: handle.args,
			ok: result.ok,
			latency_ms: result.latency_ms,
			summary,
		};
		for (const l of this.listeners) l(click);
	}
}
