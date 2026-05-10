// AgentSimulation owns the population of agents and ticks them in time.

import { Agent, type RoleId, type ScenarioContext } from './Agent';
import type { ButtonClick, AgentBackend } from './agent-types';

export interface SimulationConfig {
	posterCount: number;
	readerCount: number;
	posterRampSeconds: number;
	readerRampSeconds: number;
	readerStartDelay: number;
	queryPool: readonly string[];
}

export class AgentSimulation {
	agents: Agent[] = [];
	now: number = 0; // game seconds

	private _trafficMultiplier: number = 1;
	/**
	 * "TRAFFIC ×" — scales agent population. Stateful agents are network-bound
	 * (one request in flight at a time, ~7s round-trip on Moonberry Pi), so
	 * scaling per-agent dt doesn't move the needle. The slider scales the
	 * agent count instead: more users on the platform ⇒ more concurrent
	 * traffic. Multiplier ≥ 1 spawns more agents on the fly; multiplier < 1
	 * leaves the population alone but only ticks the first N agents
	 * (excess agents freeze in place — they don't churn).
	 */
	get trafficMultiplier(): number {
		return this._trafficMultiplier;
	}
	set trafficMultiplier(m: number) {
		this._trafficMultiplier = Math.max(0.1, m);
		this.maybeSpawnExtras();
	}

	private feed: ButtonClick[] = [];
	private feedMax = 50;
	private unsubFeed: (() => void) | null = null;

	private posterIdx: number = 0;
	private readerIdx: number = 0;

	constructor(
		private frontend: AgentBackend,
		private config: SimulationConfig,
	) {
		this.spawnInitialPopulation();
		this.unsubFeed = this.frontend.onClick((c) => {
			this.feed.unshift(c);
			if (this.feed.length > this.feedMax) this.feed.length = this.feedMax;
		});
	}

	dispose(): void {
		if (this.unsubFeed) {
			this.unsubFeed();
			this.unsubFeed = null;
		}
	}

	private spawnInitialPopulation(): void {
		// Spawn times are randomly distributed across the ramp window rather
		// than evenly spaced. The deterministic schedule (i/N × ramp) caused
		// all agents to hit the `register` endpoint in lockstep, especially
		// with maybeSpawnExtras adding more bursty arrivals on slider changes.
		// Random offsets within [0, ramp] decorrelate the registers and let
		// the server's per-rule thread cap absorb traffic without timing out.
		const posterRamp = this.config.posterRampSeconds;
		for (let i = 0; i < this.config.posterCount; i++) {
			this.spawnPoster(Math.random() * posterRamp);
		}

		const readerStart = this.config.readerStartDelay;
		const readerRamp = this.config.readerRampSeconds;
		for (let i = 0; i < this.config.readerCount; i++) {
			this.spawnReader(readerStart + Math.random() * readerRamp);
		}
	}

	private spawnPoster(spawnAt: number): void {
		this.posterIdx++;
		const id = `poster-${this.posterIdx}`;
		const username = `${id}-${randSuffix()}`;
		const password = `pw-${randSuffix()}`;
		this.agents.push(new Agent({ id, role: 'poster', username, password, spawnAt }));
	}

	private spawnReader(spawnAt: number): void {
		this.readerIdx++;
		const id = `reader-${this.readerIdx}`;
		const username = `${id}-${randSuffix()}`;
		const password = `pw-${randSuffix()}`;
		this.agents.push(new Agent({ id, role: 'reader', username, password, spawnAt }));
	}

	/**
	 * Spawn additional agents to reach the target count for the current
	 * multiplier. Decreases never churn — they only stop ticking the tail
	 * (see `tick`). Idempotent: if already at or above target, no-op.
	 */
	private maybeSpawnExtras(): void {
		const targetPoster = Math.ceil(this.config.posterCount * this._trafficMultiplier);
		const targetReader = Math.ceil(this.config.readerCount * this._trafficMultiplier);

		const havePoster = this.posterIdx;
		const haveReader = this.readerIdx;

		// New arrivals appear over a wide jittered window so the traffic-bump
		// doesn't immediately hammer `register`. Each register holds a per-rule
		// thread for the full network round-trip (~3.6s), so the cap of 8 only
		// admits ~2 registers/sec — anything above that backs up. Spreading
		// arrivals over ~15s keeps the register stream sustainable up to ~3×.
		const POSTER_SPREAD = 12;
		const READER_SPREAD = 15;
		for (let i = havePoster; i < targetPoster; i++) {
			this.spawnPoster(this.now + Math.random() * POSTER_SPREAD);
		}
		for (let i = haveReader; i < targetReader; i++) {
			this.spawnReader(this.now + 0.5 + Math.random() * READER_SPREAD);
		}
	}

	tick(dt: number): void {
		this.now += dt;
		const ctx: ScenarioContext = {
			pickQuery: () => {
				const pool = this.config.queryPool;
				return pool[Math.floor(Math.random() * pool.length)];
			},
		};

		// Determine how many agents are "active" this tick. With multiplier=1
		// it's everyone; with multiplier<1 a tail freezes; with multiplier>1
		// new spawns are already in this.agents (from maybeSpawnExtras when
		// the multiplier was raised).
		const baselineTotal = this.config.posterCount + this.config.readerCount;
		const targetTotal = Math.ceil(baselineTotal * this._trafficMultiplier);
		const activeCount = Math.min(this.agents.length, targetTotal);

		for (let i = 0; i < activeCount; i++) {
			this.agents[i].tick(dt, this.now, this.frontend, ctx);
		}
	}

	getActivityFeed(): readonly ButtonClick[] {
		return this.feed;
	}

	getAgentById(id: string): Agent | undefined {
		return this.agents.find((a) => a.id === id);
	}

	countByPhase(): Record<string, number> {
		const out: Record<string, number> = { spawning: 0, onboarding: 0, active: 0, churned: 0 };
		for (const a of this.agents) out[a.phase]++;
		return out;
	}

	countByRole(role: RoleId, predicate?: (a: Agent) => boolean): number {
		let n = 0;
		for (const a of this.agents) {
			if (a.role !== role) continue;
			if (predicate && !predicate(a)) continue;
			n++;
		}
		return n;
	}

	meanReaderSatisfaction(): number {
		let sum = 0;
		let n = 0;
		for (const a of this.agents) {
			if (a.role !== 'reader') continue;
			if (a.phase !== 'active') continue;
			sum += a.satisfaction;
			n++;
		}
		return n === 0 ? 50 : sum / n;
	}
}

function randSuffix(): string {
	// 8 chars from base36 (≈ 2.8 trillion possibilities). Long enough that
	// collisions across high-multiplier agent populations are negligible
	// even when the player ramps the slider repeatedly. The username field
	// is generated once per Agent instance and never changes — agents that
	// retry register after a network drop always reuse their original name,
	// which is why NetworkFrontend.register treats username_taken as
	// idempotent success.
	return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}
