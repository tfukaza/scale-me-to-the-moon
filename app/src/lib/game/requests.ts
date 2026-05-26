import type { UserRequest, ScenarioDef, UserProfile } from './types';
import { DISPLAY_TIME_SCALE } from './types';

/**
 * RequestTracker manages the lifecycle of user requests:
 * creation, timeout checking, fulfillment, and cleanup.
 */
export class RequestTracker {
	private requests: UserRequest[] = [];
	private gameTime: number = 0;

	totalServed: number = 0;
	totalTimedOut: number = 0;
	totalBadLatency: number = 0;
	latencySum: number = 0;

	/** Reusable buffer for `checkTimeouts` — avoids per-tick allocation. */
	private _timedOutBuf: UserRequest[] = [];

	/** All active and recently-completed requests */
	get allRequests(): readonly UserRequest[] {
		return this.requests;
	}

	get activeCount(): number {
		let count = 0;
		for (const r of this.requests) {
			if (r.state === 'waiting') count++;
		}
		return count;
	}

	get avgLatency(): number {
		return this.totalServed > 0 ? this.latencySum / this.totalServed : 0;
	}

	/** Create a new user request and track it */
	create(
		id: string,
		type: string,
		profileId: string,
		userName: string,
		timeout: number,
	): UserRequest {
		const req: UserRequest = {
			id,
			type: type as UserRequest['type'],
			userProfileId: profileId,
			userName,
			createdAt: this.gameTime,
			completedAt: null,
			timeout,
			state: 'waiting',
		};
		this.requests.push(req);
		return req;
	}

	/**
	 * Mark a request as fulfilled and compute latency. Returns the request
	 * (with `latencyAcceptable` resolved) so the caller can fold the outcome
	 * into per-user satisfaction; returns null if it wasn't a fresh fulfill.
	 */
	fulfill(userRequestId: string, profiles: UserProfile[]): UserRequest | null {
		const req = this.requests.find((r) => r.id === userRequestId);
		if (req && req.state === 'waiting') {
			req.state = 'fulfilled';
			req.completedAt = this.gameTime;
			const latency = this.gameTime - req.createdAt;
			this.totalServed++;
			this.latencySum += latency;

			// Check if latency was acceptable
			const profile = profiles.find((p) => p.id === req.userProfileId);
			if (profile) {
				req.latencyAcceptable = latency <= profile.latencyTolerance;
				if (!req.latencyAcceptable) {
					this.totalBadLatency++;
				}
			}
			return req;
		}
		return null;
	}

	/**
	 * Check for timed-out requests. Returns a reusable read-only view of
	 * the requests that flipped to `failed` on this tick (empty most ticks);
	 * the sim layer fans them out to listeners. The buffer is reused across
	 * calls — copy if you need to retain it past the next tick.
	 */
	checkTimeouts(): readonly UserRequest[] {
		this._timedOutBuf.length = 0;
		for (const req of this.requests) {
			if (req.state !== 'waiting') continue;
			if (this.gameTime - req.createdAt > req.timeout) {
				req.state = 'failed';
				req.completedAt = this.gameTime;
				this.totalTimedOut++;
				this._timedOutBuf.push(req);
			}
		}
		return this._timedOutBuf;
	}

	/** Clean up old completed/failed requests */
	cleanup(): void {
		let writeIdx = 0;
		for (let i = 0; i < this.requests.length; i++) {
			const r = this.requests[i];
			if (r.state === 'waiting' || this.gameTime - (r.completedAt ?? 0) < 2000) {
				this.requests[writeIdx++] = r;
			}
		}
		this.requests.length = writeIdx;
	}

	/** Update the current game time */
	setGameTime(t: number): void {
		this.gameTime = t;
	}

	/** Reset all state */
	reset(): void {
		this.requests.length = 0;
		this.totalServed = 0;
		this.totalTimedOut = 0;
		this.totalBadLatency = 0;
		this.latencySum = 0;
		this.gameTime = 0;
	}
}
