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

export class PipelineWalker {
	private entities: Map<string, SimEntity> = new Map();
	private inFlight: Map<string, InFlightPacket> = new Map();
	private byRequestId: Map<string, string> = new Map();
	/**
	 * Pending compute-node advance signals. When ComputeEngine reports
	 * a phase is done but the walker's dot is still mid-link, the
	 * signal is queued here and applied as soon as the dot lands on a
	 * compute node. Without this, parse-phase wall-time being shorter
	 * than link wall-time would leave dots stuck at trigger.
	 */
	private pendingAdvances: Map<string, number> = new Map();
	private gameTime = 0;
	private nextId = 0;

	/** Fired when a packet runs off the end of its path. */
	onPacketFinished: ((inflight: InFlightPacket) => void) | null = null;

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
		const inflight: InFlightPacket = {
			id,
			packet: opts.packet,
			ruleId: opts.ruleId,
			path: opts.path,
			pathIndex: 0,
			currentEntityId: opts.path[0],
			entryTime: this.gameTime,
			state: 'compute',
		};
		this.inFlight.set(id, inflight);
		this.byRequestId.set(opts.packet.meta.userRequestId, id);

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
	 * Advance one frame. Currently, only link entities auto-advance
	 * (constant-speed wall-time progression). Compute and passive
	 * entities are driven by sim signals (`advanceFromNode`, hop-on-
	 * admit).
	 */
	tick(dt: number): void {
		this.gameTime += dt;
		if (this.inFlight.size === 0) return;
		const ids = Array.from(this.inFlight.keys());
		for (const id of ids) {
			const inflight = this.inFlight.get(id);
			if (!inflight) continue;
			if (inflight.state !== 'compute') continue;
			const cur = this.entities.get(inflight.currentEntityId);
			if (!cur) continue;
			if (cur.capacity.kind !== 'link') continue;
			// Link auto-advance: progress by wall time at the link's
			// private speed. Cost is measured in cycles; linkSpeed is
			// cycles-per-second; traversal time = cost / linkSpeed.
			const cost = cur.costFor(inflight.packet);
			const traversalMs = cost > 0 ? (cost / cur.capacity.linkSpeed) * 1000 : 0;
			if (traversalMs <= 0 || this.gameTime - inflight.entryTime >= traversalMs) {
				this.hopForward(inflight);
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
		for (const inflight of this.inFlight.values()) {
			const cur = this.entities.get(inflight.currentEntityId);
			if (!cur) continue;
			const kind: 'compute' | 'link' | 'passive' = cur.capacity.kind;
			if (kind === 'compute' && inflight.state === 'compute') computeVisitorCount++;
			if (inflight.state === 'waiting') waitingCount++;
			let progress: number;
			if (kind === 'link' && cur.capacity.kind === 'link') {
				const cost = cur.costFor(inflight.packet);
				const traversalMs = cost > 0 ? (cost / cur.capacity.linkSpeed) * 1000 : 0;
				if (traversalMs <= 0) progress = 1;
				else progress = Math.max(0, Math.min(1, (this.gameTime - inflight.entryTime) / traversalMs));
			} else {
				// compute / passive: parked → no in-entity progress
				progress = 0;
			}
			packets.push({
				id: inflight.id,
				requestId: inflight.packet.meta.userRequestId,
				ruleId: inflight.ruleId,
				currentEntityId: inflight.currentEntityId,
				currentEntityKind: kind,
				progress,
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
			// Passive entities don't hold the packet — keep walking.
			if (next.capacity.kind === 'passive') continue;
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
