import type { Packet } from './types';
import type { SimEntity } from './sim-entity';

/**
 * PipelineWalker — tracks each in-flight packet's position through a
 * pipeline of `SimEntity` peers (queue → link → trigger → link →
 * embedded-db → link → ok). The visual reads this; dots are drawn at
 * `(node.x, node.y)` for packets parked on nodes and via
 * `Link.pointAt(t)` for packets on links, with `t` derived from the
 * walker's per-link wall-time progress.
 *
 * **Capacity rules** (see `sim-entity.ts`):
 *
 * - **Compute entities** (nodes hosted on the server's CPU pool) are
 *   "parked" — the walker does not autonomously advance packets through
 *   them. The host's `ComputeEngine` burns cycles in the sim, and the
 *   sim layer signals the walker via `advanceFromNode(requestId)` when
 *   a node's work is done. This decouples node residence from link
 *   transit.
 *
 * - **Link entities** advance autonomously by wall-time at the link's
 *   own private `linkSpeed`. This is the key invariant: every visitor
 *   on a given link traverses it at the same pixels-per-second
 *   regardless of how many packets are on the server's CPU pool. (User
 *   memory: "same link → same dot speed, always".)
 *
 * - **Passive entities** (queues, etc.) hop through immediately.
 *
 * State `'waiting'` parks a packet at its current entity until
 * `resume(requestId)` is called (e.g. embedded-db waiting for the
 * external DB reply).
 *
 * **Sim/visual seam:** the walker is a visual tracker for now. The sim
 * source-of-truth remains `ComputeEngine`. When ComputeEngine
 * transitions a task's phase, ServerNode mirrors the state change here
 * via `advanceFromNode`/`parkAt`/`resume`. Future: walker subsumes the
 * cycle burner and ComputeEngine goes away.
 */

export type WalkerState = 'compute' | 'waiting';

export interface InFlightPacket {
	id: string;
	packet: Packet;
	ruleId?: string;
	/** Ordered list of entity ids the packet walks through. */
	path: readonly string[];
	/** Index into `path[]` of the current entity. */
	pathIndex: number;
	/** Mirror of `path[pathIndex]` — kept in sync by the walker for fast reads. */
	currentEntityId: string;
	/**
	 * Cycles of work remaining at the current entity. For compute
	 * entities this drains via the host pool each tick; for link
	 * entities it's informational (link transit is wall-time-driven).
	 */
	cyclesRemaining: number;
	/** Total cycles imposed on entry to the current entity. */
	totalCostOnCurrent: number;
	/**
	 * Wall-clock game-time the packet entered its current entity. Used
	 * for link auto-advance and (visually) for breathing/pulse on parked
	 * nodes. Reset on every entity hop.
	 */
	entryTime: number;
	state: WalkerState;
}

export interface WalkerSnapshotPacket {
	id: string;
	requestId: string;
	ruleId?: string;
	currentEntityId: string;
	currentEntityKind: 'compute' | 'link' | 'passive';
	/** 0..1 — how far the packet is through the current entity. */
	progress: number;
	/**
	 * Wall-clock game-ms the packet has spent on its current entity.
	 * Reset to 0 on every entity hop. The visual reads this to drive
	 * fixed-duration animations (e.g. node entry/exit anim windows)
	 * that don't squeeze with concurrency.
	 */
	elapsedMsOnEntity: number;
	/**
	 * Predicted ms remaining on the current entity, given the live host
	 * share / link speed. Drives the visual's exit-anim window — when
	 * `predictedRemainingMs < a` the renderer starts the slot → exit
	 * lerp. `null` when no host is wired (compute entity parked) or the
	 * packet is in `'waiting'`.
	 */
	predictedRemainingMs: number | null;
	state: WalkerState;
	purpose: Packet['meta']['purpose'];
}

export interface WalkerSnapshot {
	packets: readonly WalkerSnapshotPacket[];
	/** Visitors currently parked on compute entities. */
	computeVisitorCount: number;
	/** Visitors currently in waiting state. */
	waitingCount: number;
}

/** Capacity of a host CPU pool (server) shared across compute visitors. */
export interface HostCapacity {
	vHz: number;
	coreCount: number;
}

export class PipelineWalker {
	private entities: Map<string, SimEntity> = new Map();
	private inFlight: Map<string, InFlightPacket> = new Map();
	private byRequestId: Map<string, string> = new Map();
	/**
	 * Pending compute-node advance signals. When the sim reports a
	 * phase is done but the walker's dot is still mid-link, the signal
	 * is queued here and applied as soon as the dot lands on a compute
	 * node. Used in the parallel-observer mode; with autonomous
	 * compute (host capacity set), advances happen on cycle exhaustion
	 * instead.
	 */
	private pendingAdvances: Map<string, number> = new Map();
	/**
	 * When set, the walker autonomously burns cycles on compute
	 * entities using the host pool's `vHz`, shared across all current
	 * compute visitors capped at `coreCount` per tick (same model as
	 * the legacy `ComputeEngine`). Without this set, compute entities
	 * are parked and only advance via `advanceFromNode`.
	 */
	private getHost: (() => HostCapacity | null) | null = null;
	private gameTime = 0;
	private nextId = 0;

	/** Fired when a packet runs off the end of its path. */
	onPacketFinished: ((inflight: InFlightPacket) => void) | null = null;
	/**
	 * Fired when a packet enters a compute entity (after the hop has
	 * applied). The handler may flip the packet to `'waiting'` (e.g.
	 * embedded-db dispatching off-pipeline) or trigger side effects
	 * (loopback store ops, emitting a response, etc.).
	 */
	onPacketEntered: ((inflight: InFlightPacket, entityId: string) => void) | null = null;

	/**
	 * Wire up an autonomous host-capacity provider. Once set, the
	 * walker's tick burns cycles on compute entities at
	 * `min(1, coreCount/N) × vHz × dt/1000` per visitor — the same
	 * shared-pool model the previous `ComputeEngine` used.
	 */
	setHostCapacity(getter: () => HostCapacity | null): void {
		this.getHost = getter;
	}

	/** Register a SimEntity (or replace an existing one). */
	setEntity(entity: SimEntity): void {
		this.entities.set(entity.id, entity);
	}

	/** Look up an entity by id. */
	getEntity(id: string): SimEntity | undefined {
		return this.entities.get(id);
	}

	/** Number of registered entities. */
	get entityCount(): number {
		return this.entities.size;
	}

	/**
	 * Admit a packet onto a path. Returns the in-flight id, or null if
	 * the path is empty / first entity unknown.
	 *
	 * Auto-walks through any leading `passive` entities (e.g. queue) and
	 * starts auto-advancing through any leading link entities.
	 */
	admit(opts: {
		packet: Packet;
		path: readonly string[];
		ruleId?: string;
	}): string | null {
		if (opts.path.length === 0) return null;
		const firstEntity = this.entities.get(opts.path[0]);
		if (!firstEntity) return null;

		const id = `wlk-${this.nextId++}`;
		const cost = firstEntity.costFor(opts.packet);
		const inflight: InFlightPacket = {
			id,
			packet: opts.packet,
			ruleId: opts.ruleId,
			path: opts.path,
			pathIndex: 0,
			currentEntityId: opts.path[0],
			cyclesRemaining: cost,
			totalCostOnCurrent: cost,
			entryTime: this.gameTime,
			state: 'compute',
		};
		this.inFlight.set(id, inflight);
		this.byRequestId.set(opts.packet.meta.userRequestId, id);
		this.onPacketEntered?.(inflight, opts.path[0]);

		// Skip leading passive entities immediately.
		while (true) {
			const cur = this.entities.get(inflight.currentEntityId);
			if (!cur || cur.capacity.kind !== 'passive') break;
			if (!this.hopForward(inflight)) return id;
		}
		return id;
	}

	/**
	 * Sim-driven advance: signal that the work the host CPU was doing on
	 * this packet's current node is finished. Walker hops the packet to
	 * the next entity (consuming any leading link/passive entities
	 * autonomously after that).
	 *
	 * No-op if the packet's current entity is not a compute node, or the
	 * packet is in `'waiting'`. Returns true on success.
	 */
	advanceFromNode(requestId: string): boolean {
		const inflight = this.findByRequestId(requestId);
		if (!inflight) return false;
		if (inflight.state !== 'compute') return false;
		const cur = this.entities.get(inflight.currentEntityId);
		if (cur && cur.capacity.kind === 'compute') {
			return this.hopForward(inflight);
		}
		// Dot is mid-link (or on a passive entity that's about to hop).
		// Defer the signal so it applies when the dot reaches the next
		// compute node. Stack multiple advances if the sim is racing
		// ahead through several phases.
		this.pendingAdvances.set(requestId, (this.pendingAdvances.get(requestId) ?? 0) + 1);
		return true;
	}

	/**
	 * Park the packet at the entity at `targetEntityId` with the given
	 * state. Used for sim → visual sync when an external DB dispatch
	 * happens (parkAt(req, embeddedDb, 'waiting')) or when the response
	 * resumes the task.
	 *
	 * The walker fast-forwards the packet's pathIndex to the target.
	 * Returns true if the entity was found in the path.
	 */
	parkAt(requestId: string, targetEntityId: string, state: WalkerState): boolean {
		const inflight = this.findByRequestId(requestId);
		if (!inflight) return false;
		const idx = inflight.path.indexOf(targetEntityId);
		if (idx < 0) return false;
		inflight.pathIndex = idx;
		inflight.currentEntityId = targetEntityId;
		inflight.entryTime = this.gameTime;
		inflight.state = state;
		return true;
	}

	/**
	 * Resume a packet at its CURRENT entity (no hop). Replaces the
	 * visitor's cycle budget with `cycles`, resets `entryTime`, flips
	 * state to `'compute'`, and optionally swaps in new packet meta
	 * (e.g. the DB response). Use when an external dispatch returns
	 * and you want the walker to spend a brief moment "processing the
	 * response" at the same entity before naturally hopping forward.
	 *
	 * Distinct from `resume()`, which hops immediately.
	 */
	resumeInPlace(requestId: string, cycles: number, packetMeta?: Packet['meta']): boolean {
		const inflight = this.findByRequestId(requestId);
		if (!inflight) return false;
		inflight.state = 'compute';
		if (packetMeta) {
			inflight.packet = { ...inflight.packet, meta: packetMeta };
		}
		inflight.cyclesRemaining = cycles;
		inflight.totalCostOnCurrent = cycles;
		inflight.entryTime = this.gameTime;
		return true;
	}

	/**
	 * Resume a packet from `'waiting'` and hop to the next entity. If
	 * `packetMeta` is given, the in-flight packet's metadata is replaced
	 * (e.g. with the just-arrived response meta).
	 */
	resume(requestId: string, packetMeta?: Packet['meta']): boolean {
		const inflight = this.findByRequestId(requestId);
		if (!inflight) return false;
		if (inflight.state !== 'waiting') return false;
		inflight.state = 'compute';
		if (packetMeta) {
			inflight.packet = { ...inflight.packet, meta: packetMeta };
		}
		return this.hopForward(inflight);
	}

	/** Look up the in-flight packet with this `userRequestId`. */
	findByRequestId(requestId: string): InFlightPacket | null {
		const id = this.byRequestId.get(requestId);
		if (!id) return null;
		return this.inFlight.get(id) ?? null;
	}

	/** Drop a packet by request id (e.g. on timeout). */
	dropByRequestId(requestId: string): boolean {
		const id = this.byRequestId.get(requestId);
		if (!id) return false;
		this.inFlight.delete(id);
		this.byRequestId.delete(requestId);
		this.pendingAdvances.delete(requestId);
		return true;
	}

	/**
	 * Advance one frame.
	 *
	 * - **Link entities** auto-advance by wall-time at private
	 *   `linkSpeed` (constant pixels-per-second per link, never shared
	 *   with anything else).
	 * - **Compute entities** burn cycles via the host pool (when one
	 *   is wired through `setHostCapacity`); without a host, compute
	 *   entities are parked until an external `advanceFromNode` signal.
	 *   Shared `vHz` is divided across all current compute visitors,
	 *   capped per-tick by `coreCount` — same model the legacy
	 *   `ComputeEngine` used.
	 * - **Waiting** packets consume zero cycles (off-pipeline reply
	 *   pending) and don't count against host visitor share.
	 */
	tick(dt: number): void {
		this.gameTime += dt;
		if (this.inFlight.size === 0) return;
		const dtSec = dt / 1000;

		// Resolve host capacity and count compute visitors so each
		// compute-entity visitor can burn its share of vHz this tick.
		const host = this.getHost ? this.getHost() : null;
		let computeVisitors = 0;
		if (host) {
			for (const inflight of this.inFlight.values()) {
				if (inflight.state !== 'compute') continue;
				const e = this.entities.get(inflight.currentEntityId);
				if (e?.capacity.kind === 'compute') computeVisitors++;
			}
		}
		const M = computeVisitors;
		const C = host ? Math.max(1, host.coreCount) : 1;
		const cyclesPerComputeVisitor =
			host && M > 0 ? Math.min(1, C / M) * host.vHz * dtSec : 0;

		const ids = Array.from(this.inFlight.keys());
		for (const id of ids) {
			const inflight = this.inFlight.get(id);
			if (!inflight) continue;
			if (inflight.state !== 'compute') continue;
			const cur = this.entities.get(inflight.currentEntityId);
			if (!cur) continue;

			if (cur.capacity.kind === 'link') {
				// Wall-time advance at the link's private speed.
				const cost = cur.costFor(inflight.packet);
				const traversalMs = cost > 0 ? (cost / cur.capacity.linkSpeed) * 1000 : 0;
				if (traversalMs <= 0 || this.gameTime - inflight.entryTime >= traversalMs) {
					this.hopForward(inflight);
				}
			} else if (cur.capacity.kind === 'compute' && host) {
				// Burn host-shared cycles. Hop forward when the
				// entity's cost is exhausted.
				inflight.cyclesRemaining -= cyclesPerComputeVisitor;
				if (inflight.cyclesRemaining <= 0) {
					this.hopForward(inflight);
				}
			}
		}
	}

	/** Number of in-flight packets. */
	get size(): number {
		return this.inFlight.size;
	}

	/** Visitors parked on compute entities. */
	get computeVisitorCount(): number {
		let n = 0;
		for (const inflight of this.inFlight.values()) {
			if (inflight.state !== 'compute') continue;
			const e = this.entities.get(inflight.currentEntityId);
			if (e?.capacity.kind === 'compute') n++;
		}
		return n;
	}

	/** Visitors parked in waiting state. */
	get waitingCount(): number {
		let n = 0;
		for (const inflight of this.inFlight.values()) {
			if (inflight.state === 'waiting') n++;
		}
		return n;
	}

	/** All in-flight packets (read-only iteration). */
	get all(): IterableIterator<InFlightPacket> {
		return this.inFlight.values();
	}

	clear(): void {
		this.inFlight.clear();
		this.byRequestId.clear();
	}

	/**
	 * Snapshot for the renderer. Per-frame copy. Visuals only read this;
	 * they never mutate walker state.
	 */
	getSnapshot(): WalkerSnapshot {
		const packets: WalkerSnapshotPacket[] = [];
		let computeVisitorCount = 0;
		let waitingCount = 0;

		// Pre-count compute visitors so we can compute each visitor's
		// predicted-remaining-ms based on the same host-share rule the
		// tick loop uses.
		const host = this.getHost ? this.getHost() : null;
		let computeVisitors = 0;
		if (host) {
			for (const inflight of this.inFlight.values()) {
				if (inflight.state !== 'compute') continue;
				const e = this.entities.get(inflight.currentEntityId);
				if (e?.capacity.kind === 'compute') computeVisitors++;
			}
		}
		const M = computeVisitors;
		const C = host ? Math.max(1, host.coreCount) : 1;
		const computeShareCyclesPerSec =
			host && M > 0 ? Math.min(1, C / M) * host.vHz : 0;

		for (const inflight of this.inFlight.values()) {
			const cur = this.entities.get(inflight.currentEntityId);
			if (!cur) continue;
			const kind: 'compute' | 'link' | 'passive' = cur.capacity.kind;
			if (kind === 'compute' && inflight.state === 'compute') computeVisitorCount++;
			if (inflight.state === 'waiting') waitingCount++;
			let progress: number;
			let predictedRemainingMs: number | null = null;
			if (kind === 'link' && cur.capacity.kind === 'link') {
				const cost = cur.costFor(inflight.packet);
				const traversalMs = cost > 0 ? (cost / cur.capacity.linkSpeed) * 1000 : 0;
				if (traversalMs <= 0) progress = 1;
				else progress = Math.max(0, Math.min(1, (this.gameTime - inflight.entryTime) / traversalMs));
				predictedRemainingMs = Math.max(0, traversalMs - (this.gameTime - inflight.entryTime));
			} else if (kind === 'compute') {
				progress = inflight.totalCostOnCurrent > 0
					? Math.max(0, Math.min(1, 1 - inflight.cyclesRemaining / inflight.totalCostOnCurrent))
					: 0;
				if (inflight.state === 'compute' && computeShareCyclesPerSec > 0) {
					predictedRemainingMs = (inflight.cyclesRemaining / computeShareCyclesPerSec) * 1000;
				}
			} else {
				// passive: instantaneous hop, no in-entity progress.
				progress = 0;
				predictedRemainingMs = 0;
			}
			packets.push({
				id: inflight.id,
				requestId: inflight.packet.meta.userRequestId,
				ruleId: inflight.ruleId,
				currentEntityId: inflight.currentEntityId,
				currentEntityKind: kind,
				progress,
				elapsedMsOnEntity: Math.max(0, this.gameTime - inflight.entryTime),
				predictedRemainingMs,
				state: inflight.state,
				purpose: inflight.packet.meta.purpose,
			});
		}
		return { packets, computeVisitorCount, waitingCount };
	}

	/**
	 * Internal: hop the packet to its next entity, walking through any
	 * passive entities. Returns true if the packet still exists after
	 * (false = terminated).
	 */
	private hopForward(inflight: InFlightPacket): boolean {
		while (true) {
			const nextIdx = inflight.pathIndex + 1;
			if (nextIdx >= inflight.path.length) {
				// Terminal.
				this.inFlight.delete(inflight.id);
				this.byRequestId.delete(inflight.packet.meta.userRequestId);
				this.onPacketFinished?.(inflight);
				return false;
			}
			inflight.pathIndex = nextIdx;
			inflight.currentEntityId = inflight.path[nextIdx];
			inflight.entryTime = this.gameTime;
			const next = this.entities.get(inflight.currentEntityId);
			if (!next) {
				// Unknown entity → drop.
				this.inFlight.delete(inflight.id);
				this.byRequestId.delete(inflight.packet.meta.userRequestId);
				return false;
			}
			const cost = next.costFor(inflight.packet);
			inflight.cyclesRemaining = cost;
			inflight.totalCostOnCurrent = cost;
			this.onPacketEntered?.(inflight, inflight.currentEntityId);
			// Passive entities don't hold the packet — keep walking.
			if (next.capacity.kind === 'passive') continue;
			// State may have flipped to 'waiting' inside onPacketEntered
			// (e.g. embedded-db dispatching off-pipeline). Stop walking
			// either way; tick() resumes when state goes back to compute.
			if (inflight.state !== 'compute') return true;
			// Compute landing: apply any pending advance signals that
			// the sim queued while the dot was mid-link. Each pending
			// advance pops the dot through one compute node.
			if (next.capacity.kind === 'compute') {
				const reqId = inflight.packet.meta.userRequestId;
				const pending = this.pendingAdvances.get(reqId) ?? 0;
				if (pending > 0) {
					this.pendingAdvances.set(reqId, pending - 1);
					continue;
				}
			}
			return true;
		}
	}
}
