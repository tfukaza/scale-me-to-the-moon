import type { Packet, PacketMeta, NodeDef, EdgeDef, RoutingRule, HttpStatus } from '../types';
import { DEFAULT_MAX_THREADS } from '../types';
import { RoutingEngine, LOOPBACK_IP } from '../routing';
import { ConnectionPool } from '../pool';
import { DataStore } from '../store';
import { ComputeEngine, COMPUTE_COSTS, type ComputeTask } from '../compute';
import { GameNode, type EmitResult } from './base';
import { logEvent } from '../../dev/event-log';

/**
 * Server node — application server with virtual CPU (vHz) compute model.
 *
 * Servers use a ComputeEngine instead of a simple ProcessingQueue.
 * Each request goes through two phases:
 *   Phase 1 (parse): Parse incoming request, apply routing rules, emit query to DB
 *   Phase 2 (respond): Process DB response, build HTTP response, emit back
 *
 * Connection modes:
 *   - 'direct': new connection per query (high overhead, CPU wasted during wait)
 *   - 'pool-sync': pooled connections, sync threads (no setup overhead, but CPU consumed during wait)
 *   - 'pool-async': pooled connections, async coroutines (CPU freed during wait)
 */
export class ServerNode extends GameNode {
	private router: RoutingEngine;
	readonly pools: Map<string, ConnectionPool> = new Map();
	readonly store: DataStore | null;
	readonly compute: ComputeEngine;
	readonly connectionMode: 'direct' | 'pool-sync' | 'pool-async';

	/**
	 * Pending emits: when a task finishes its parse phase, these are the
	 * emit results to send. Keyed by task ID.
	 */
	private pendingEmits: Map<string, EmitResult[]> = new Map();

	/**
	 * Tasks waiting for a DB response. Keyed by userRequestId so we can
	 * find the task when the response arrives.
	 *
	 * Future (process segment model): will be re-keyed by queryCorrelationId
	 * instead of userRequestId, enabling multiple concurrent queries per process
	 * and multiple processes per user request. See docs/compute-model.md
	 * "Query correlation ID" section.
	 */
	private waitingTasks: Map<string, string> = new Map(); // userRequestId → taskId

	/**
	 * Per-rule active task counter. Enforces RoutingRule.maxThreads — when a
	 * request matches a rule whose active count is already at the cap, the
	 * packet is dropped instead of admitted. Decrements on task completion.
	 * See docs/compute-model.md §"Per-process thread limit (trigger node)".
	 */
	private activeByRuleId: Map<string, number> = new Map();

	constructor(def: NodeDef) {
		super(def);

		this.router = new RoutingEngine(def.routingRules ?? []);
		this.connectionMode = def.connectionMode ?? 'direct';

		// ComputeEngine replaces ProcessingQueue for servers
		this.compute = new ComputeEngine(
			def.cpuSpeed ?? 50,
			def.maxQueueSize, // max concurrent tasks = queue size
			def.coreCount ?? 1,
		);

		// Connection pools
		if (def.connectionPools) {
			for (const [targetId, size] of Object.entries(def.connectionPools)) {
				this.pools.set(targetId, new ConnectionPool(targetId, size));
			}
		}

		// Embedded data store. Eviction policy defaults to FIFO for legacy
		// scenarios; agent-driven scenarios with frequently-read foundational
		// records (Moonberry Pi blogger entries) should opt into LRU.
		this.store = def.maxStoreBytes
			? new DataStore(def.maxStoreBytes, def.evictionPolicy ?? 'fifo')
			: null;
	}

	/**
	 * Override: servers use ComputeEngine, not ProcessingQueue.
	 * The base class queue is still available but servers bypass it.
	 */
	override getProcessingDelay(_packet: Packet): number {
		// Not used — servers use compute costs
		return 0;
	}

	/**
	 * Accept a packet for processing. This replaces the queue.enqueue path
	 * for servers. Returns false if at capacity.
	 */
	acceptPacket(packet: Packet): boolean {
		if (packet.meta.purpose === 'query_response' || packet.meta.purpose === 'write_ack') {
			// Phase 2: DB response arrived — resume the waiting task
			return this.handleDbResponse(packet);
		}

		// Pre-match the rule so we can (a) enforce the per-rule thread cap and
		// (b) size the compute cost correctly. Embedded loopback paths run as a
		// single segment within one tick, so the full segment cost is charged
		// up front. See docs/compute-model.md §"Embedded DB" and §"Per-process
		// thread limit".
		const previewRule = this.router.match(packet.meta);

		// Enforce the rule's per-process thread cap (RoutingRule.maxThreads).
		// At capacity → drop. Phase 1 doesn't queue across the cap.
		if (previewRule) {
			const cap = previewRule.maxThreads ?? DEFAULT_MAX_THREADS;
			const active = this.activeByRuleId.get(previewRule.id) ?? 0;
			if (active >= cap) {
				logEvent('server.thread_cap_drop', 'warn', {
					nodeId: this.def.id, ruleId: previewRule.id,
					active, cap, requestId: packet.meta.userRequestId,
				});
				this.drop();
				return false;
			}
		}

		const isLoopback = previewRule?.action.targetIp === LOOPBACK_IP;

		let computeCost: number;
		if (isLoopback) {
			computeCost =
				COMPUTE_COSTS.parseRequest +
				COMPUTE_COSTS.embeddedStoreOp +
				COMPUTE_COSTS.buildResponse;
		} else {
			// Future (process segment model): this becomes segment 1 cost, derived
			// from the process node graph. See docs/compute-model.md "Process Segment Execution".
			computeCost = COMPUTE_COSTS.parseRequest;
			if (this.connectionMode === 'direct') {
				computeCost += COMPUTE_COSTS.connectionSetup;
			}
		}

		const taskId = this.compute.addTask(packet, computeCost, 'parse', previewRule?.id);
		if (taskId === null) {
			logEvent('server.compute_full', 'warn', {
				nodeId: this.def.id, ruleId: previewRule?.id,
				maxSlots: this.compute.maxSlots, taskCount: this.compute.taskCount,
				requestId: packet.meta.userRequestId,
			});
			this.drop();
			return false;
		}

		if (previewRule) {
			this.activeByRuleId.set(previewRule.id, (this.activeByRuleId.get(previewRule.id) ?? 0) + 1);
		}
		return true;
	}

	/**
	 * Process one frame of compute. Returns emit results for the simulation.
	 * This is called by the simulation instead of the normal queue tick.
	 */
	computeTick(dt: number, edges: EdgeDef[]): EmitResult[] {
		const allEmits: EmitResult[] = [];

		// Tick the compute engine
		const finished = this.compute.tick(dt);

		for (const task of finished) {
			this.totalProcessed++;

			if (task.phase === 'parse') {
				// Parse phase complete — apply routing rules and emit
				const emits = this.routePacket(task, edges);
				allEmits.push(...emits);
			} else if (task.phase === 'respond') {
				// Response phase complete — emit HTTP response
				const emits = this.buildResponse(task, edges);
				allEmits.push(...emits);

				// Clean up waiting task tracking
				this.waitingTasks.delete(task.packet.meta.userRequestId);
			}
		}

		// Compute.tick() left finished tasks in place so routePacket /
		// buildResponse could transition them (suspend for async hibernation,
		// or set cyclesRemaining = Infinity for sync waiting). Now compact
		// out anything still flagged as completed-and-untouched (loopback
		// returns, respond-phase finishers).
		this.compute.removeCompletedTasks();

		// Reconcile the per-rule active counter against live engine state.
		// Tasks that have left the engine (finished or unwound) free their
		// slot here. Doing it as a sweep avoids subtle bugs where a phase
		// transition or hibernation path forgets to decrement explicitly.
		this.reconcileActiveByRule();

		return allEmits;
	}

	/** Rebuild activeByRuleId from the engine's current task list. */
	private reconcileActiveByRule(): void {
		this.activeByRuleId.clear();
		for (const task of this.compute.allTasks) {
			if (task.ruleId) {
				this.activeByRuleId.set(task.ruleId, (this.activeByRuleId.get(task.ruleId) ?? 0) + 1);
			}
		}
	}

	/**
	 * Replace the server's routing rules at runtime. Updates the underlying
	 * RoutingEngine so subsequent matches use the new rules, and mutates
	 * `def.routingRules` so external readers (UI, stats) see the same state.
	 *
	 * Without this, `node.routingRules = newRules` on the NodeDef alone
	 * leaves the RoutingEngine pointing at the original array — any change
	 * (including the per-process thread count) would have no effect on the
	 * running simulation.
	 */
	setRoutingRules(rules: RoutingRule[]): void {
		this.def.routingRules = rules;
		this.router.setRules(rules);
	}

	/** Update the per-core CPU speed at runtime (player-adjustable). */
	setCpuSpeed(vHz: number): void {
		const clamped = Math.max(1, Math.floor(vHz));
		this.def.cpuSpeed = clamped;
		this.compute.cpuSpeed = clamped;
	}

	/** Update the core count at runtime — enables true parallel execution. */
	setCoreCount(cores: number): void {
		const clamped = Math.max(1, Math.floor(cores));
		this.def.coreCount = clamped;
		this.compute.coreCount = clamped;
	}

	/** Release a connection pool slot (called by simulation when response arrives) */
	releasePoolSlot(targetNodeId: string): void {
		const pool = this.pools.get(targetNodeId);
		if (pool && pool.used > 0) pool.used--;
	}

	// ─── Private methods ───

	private routePacket(task: ComputeTask, edges: EdgeDef[]): EmitResult[] {
		const rule = this.router.match(task.packet.meta);
		if (!rule) {
			this.drop();
			return [];
		}

		// Embedded-DB loopback: the rule targets this server's own DataStore.
		// Run the store op + response synthesis synchronously in one tick.
		// Do NOT route through the external-DB code path below — that would
		// bump the connection pool, populate waitingTasks, and try to
		// hibernate, none of which apply to loopback. See plan §1 risks.
		if (rule.action.targetIp === LOOPBACK_IP) {
			return this.handleLoopback(task, rule, edges);
		}

		const target = RoutingEngine.resolveTarget(this.def.id, rule.action.targetIp, edges);
		if (!target) {
			this.drop();
			return [];
		}

		// Track pool usage
		if (rule.action.purpose === 'query' || rule.action.purpose === 'write') {
			const edge = edges.find((e) => e.id === target.edgeId);
			if (edge) {
				const targetNodeId = target.direction === 'forward' ? edge.to : edge.from;
				const pool = this.pools.get(targetNodeId);
				if (pool) pool.used++;
			}

			// After emitting query, enter "waiting for DB response" phase
			if (this.connectionMode === 'pool-async') {
				// Async: suspend the task (frees CPU)
				this.compute.suspendTask(task.id);
			} else {
				// Sync or direct: task stays active, consuming CPU while waiting
				// We need to keep the task alive in the compute engine
				// Set it to "waiting" phase with cycles that won't finish
				// (it will be resumed when the response arrives)
				task.phase = 'waiting';
				task.cyclesRemaining = Infinity; // will be resumed when response arrives
			}

			// Track which task is waiting for which request
			this.waitingTasks.set(task.packet.meta.userRequestId, task.id);
		}

		const newMeta: PacketMeta = {
			...task.packet.meta,
			purpose: rule.action.purpose,
			color: rule.action.color,
		};
		if (rule.action.purpose === 'response') {
			newMeta.httpStatus = 200;
		}

		return [{ edgeId: target.edgeId, direction: target.direction, meta: newMeta }];
	}

	/**
	 * Embedded loopback handler. Runs synchronously in the same compute tick:
	 *
	 *   1. Apply the store op (write or read).
	 *   2. Synthesize the matching ack meta (write_ack / query_response),
	 *      including a 404 httpStatus on a read miss.
	 *   3. Re-match against this server's own rules to find the response rule.
	 *   4. Emit a single response packet, preserving any non-200 httpStatus.
	 *
	 * Pool slots are NOT bumped — there is no remote target, and no
	 * releasePoolSlot will ever fire. waitingTasks is NOT populated —
	 * the task completes within one tick and never hibernates.
	 *
	 * If the synthesized ack has no matching response rule, drop ONCE — the
	 * original request rule succeeded; only the response rule was missing.
	 */
	private handleLoopback(task: ComputeTask, rule: RoutingRule, edges: EdgeDef[]): EmitResult[] {
		if (!this.store) {
			// Server declared a loopback rule but has no DataStore — config error.
			this.drop();
			return [];
		}

		const meta = task.packet.meta;
		let synthPurpose: 'write_ack' | 'query_response';
		let httpStatus: HttpStatus | undefined;

		if (rule.action.purpose === 'write') {
			const key = meta.dataKey ?? `auto-${task.id}`;
			const size = meta.dataSize ?? 4;
			this.store.write(key, size);
			logEvent('server.loopback.write', 'debug', {
				nodeId: this.def.id, key, size,
				storeUsed: this.store.usedBytes, storeMax: this.store.maxBytes,
				requestId: meta.userRequestId,
			});
			synthPurpose = 'write_ack';
		} else if (rule.action.purpose === 'query') {
			synthPurpose = 'query_response';
			if (meta.dataKey) {
				// Specific-key lookup. Miss = 404 — a legit application
				// outcome, not a drop.
				if (!this.store.read(meta.dataKey)) {
					httpStatus = 404;
					logEvent('server.loopback.query.miss', 'warn', {
						nodeId: this.def.id, key: meta.dataKey,
						storeUsed: this.store.usedBytes, storeEntries: this.store.entryCount,
						requestId: meta.userRequestId,
					});
				} else {
					logEvent('server.loopback.query.hit', 'debug', {
						nodeId: this.def.id, key: meta.dataKey,
						requestId: meta.userRequestId,
					});
				}
			} else {
				// No dataKey → collection read (e.g. list_bloggers, search).
				// Always succeed — the read still consumed CPU cycles via the
				// parseRequest + embeddedStoreOp segment cost. Returning 404 here
				// would be wrong because there's no key to be missing.
				logEvent('server.loopback.query.collection', 'debug', {
					nodeId: this.def.id, requestId: meta.userRequestId,
				});
			}
		} else {
			// Loopback rule with a non-store purpose (e.g., 'response' or 'request')
			// is meaningless. Treat as a config error.
			this.drop();
			return [];
		}

		const synthMeta: PacketMeta = {
			...meta,
			purpose: synthPurpose,
			...(httpStatus !== undefined ? { httpStatus } : {}),
		};

		const responseRule = this.router.match(synthMeta);
		if (!responseRule) {
			logEvent('server.loopback.no_response_rule', 'error', {
				nodeId: this.def.id, synthPurpose,
				requestId: meta.userRequestId,
			});
			this.drop();
			return [];
		}

		const target = RoutingEngine.resolveTarget(this.def.id, responseRule.action.targetIp, edges);
		if (!target) {
			this.drop();
			return [];
		}

		const responseMeta: PacketMeta = {
			...synthMeta,
			purpose: responseRule.action.purpose,
			color: responseRule.action.color,
		};
		// Preserve a non-200 httpStatus from the synthesis stage (e.g. 404 on a
		// read miss). Only default to 200 when nothing was set. Note: the older
		// emitFromRule helper unconditionally clobbers to 200 — we deliberately
		// don't reuse it here.
		if (responseMeta.purpose === 'response' && responseMeta.httpStatus === undefined) {
			responseMeta.httpStatus = 200;
		}

		return [{ edgeId: target.edgeId, direction: target.direction, meta: responseMeta }];
	}

	private handleDbResponse(packet: Packet): boolean {
		const taskId = this.waitingTasks.get(packet.meta.userRequestId);
		if (!taskId) {
			// No task waiting — this is a standalone response, process normally
			// (e.g., the task already timed out or was dropped)
			const cost = COMPUTE_COSTS.processDbResponse + COMPUTE_COSTS.buildResponse;
			const newTaskId = this.compute.addTask(packet, cost, 'respond');
			return newTaskId !== null;
		}

		// Resume the waiting task with response processing cost
		// Future (process segment model): this becomes segment 2 cost, derived
		// from process nodes after the split point. See docs/compute-model.md.
		const cost = COMPUTE_COSTS.processDbResponse + COMPUTE_COSTS.buildResponse;

		if (this.connectionMode === 'direct') {
			// Direct mode: add connection teardown cost
			this.compute.resumeTask(taskId, cost + COMPUTE_COSTS.connectionTeardown, 'respond');
		} else {
			this.compute.resumeTask(taskId, cost, 'respond');
		}

		// Update the task's packet to carry the response metadata
		const task = this.compute.findTaskByRequestId(packet.meta.userRequestId);
		if (task) {
			task.packet = packet;
		}

		return true;
	}

	private buildResponse(task: ComputeTask, edges: EdgeDef[]): EmitResult[] {
		const rule = this.router.match(task.packet.meta);
		if (!rule) {
			this.drop();
			return [];
		}
		return this.emitFromRule(rule, task.packet, edges);
	}

	private emitFromRule(rule: ReturnType<RoutingEngine['match']>, packet: Packet, edges: EdgeDef[]): EmitResult[] {
		if (!rule) return [];

		const target = RoutingEngine.resolveTarget(this.def.id, rule.action.targetIp, edges);
		if (!target) {
			this.drop();
			return [];
		}

		const newMeta: PacketMeta = {
			...packet.meta,
			purpose: rule.action.purpose,
			color: rule.action.color,
		};
		if (rule.action.purpose === 'response') {
			newMeta.httpStatus = 200;
		}

		return [{ edgeId: target.edgeId, direction: target.direction, meta: newMeta }];
	}

	// ─── Override onPacketProcessed (not used in two-phase model) ───

	onPacketProcessed(_packet: Packet, _edges: EdgeDef[]): EmitResult[] {
		throw new Error('ServerNode uses two-phase compute model');
	}
}
