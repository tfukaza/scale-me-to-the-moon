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

	/**
	 * Monitoring: ring buffer of per-rule concurrency over recent ticks. The
	 * UI reads this via {@link getMonitoringSnapshot} to render sparklines —
	 * Svelte does no aggregation, just rendering. Sampled in `computeTick`.
	 */
	private static readonly MONITORING_HISTORY_LEN = 60;
	/** Game-time ms between samples — keeps the buffer cheap and span ~3 sec. */
	private static readonly MONITORING_SAMPLE_INTERVAL_MS = 50;
	/** Per-rule history of in-flight task counts (newest last). */
	private ruleHistory: Map<string, number[]> = new Map();
	/**
	 * Per-rule history of CPU-cycle share (0..1) — what fraction of total
	 * `cores * cpuSpeed` capacity this rule consumed at each sample. Driving
	 * the popup's stacked-area cycles chart, with the trend visible across
	 * the same window as `ruleHistory`.
	 */
	private ruleCyclesHistory: Map<string, number[]> = new Map();
	/**
	 * Total CPU utilization (0..1) at each sample. Sum of all rules' cycle
	 * shares, pre-aggregated here so the renderer doesn't have to.
	 */
	private cpuUtilizationHistory: number[] = new Array(60).fill(0);

	/**
	 * Fired when a packet is dropped at the engine boundary, with the reason
	 * + matched ruleId (if any). Lets the renderer anchor drop bubbles at the
	 * actual drop site (queue node for `compute_full`, trigger for
	 * `thread_cap`) instead of just the server-box corner.
	 */
	onComputeDropDetail: ((info: { nodeId: string; reason: 'thread_cap' | 'compute_full'; ruleId?: string }) => void) | null = null;

	/**
	 * Queue depth (0..1) at each sample = `compute.taskCount / maxSlots`.
	 * Driven on the same sample cadence as `cpuUtilizationHistory` so the
	 * popup can render both charts on a synchronized x-axis.
	 */
	private queueDepthHistory: number[] = new Array(60).fill(0);
	private msSinceLastSample = 0;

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
				this.onComputeDropDetail?.({ nodeId: this.def.id, reason: 'thread_cap', ruleId: previewRule.id });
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
			this.onComputeDropDetail?.({ nodeId: this.def.id, reason: 'compute_full', ruleId: previewRule?.id });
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

		// Sample monitoring history. Throttled to a fixed game-time interval
		// so history-buffer span stays meaningful regardless of frame rate or
		// time-scale. The UI just reads `getMonitoringSnapshot()` — all
		// aggregation lives here.
		this.msSinceLastSample += dt;
		if (this.msSinceLastSample >= ServerNode.MONITORING_SAMPLE_INTERVAL_MS) {
			this.msSinceLastSample = 0;
			this.sampleMonitoring();
		}

		return allEmits;
	}

	/** Push current per-rule active counts + cycle shares into each rule's ring buffer. */
	private sampleMonitoring(): void {
		const rules = this.def.routingRules ?? [];

		// Per-rule active task counts (drives in-flight + cycle share).
		const tasks = this.compute.allTasks;
		let activeTotal = 0;
		const activeByRule = new Map<string, number>();
		for (const t of tasks) {
			if (t.state !== 'active') continue;
			activeTotal++;
			const matchedRule = rules.find(
				(r) =>
					(r.match.purpose === undefined || r.match.purpose === 'request') &&
					(r.match.httpMethod ?? 'ANY') === (t.packet.meta.httpMethod ?? 'ANY') &&
					(r.match.endpoint ?? '*') === (t.packet.meta.endpoint ?? '*'),
			);
			if (matchedRule) {
				activeByRule.set(matchedRule.id, (activeByRule.get(matchedRule.id) ?? 0) + 1);
			}
		}
		const C = this.def.coreCount ?? 1;
		const sharePerActive = activeTotal > 0 ? Math.min(1 / C, 1 / activeTotal) : 0;

		// Total CPU utilization at this sample = activeTotal * sharePerActive,
		// equivalently min(1, M/C). Mirrors ComputeEngine.cpuUtilization for
		// the live frame; we keep our own history independently so it stays in
		// sync with `ruleCyclesHistory` and the stacked-area chart's totals.
		const utilization = Math.min(1, activeTotal * sharePerActive);
		this.cpuUtilizationHistory.push(utilization);
		if (this.cpuUtilizationHistory.length > ServerNode.MONITORING_HISTORY_LEN) {
			this.cpuUtilizationHistory.shift();
		}

		// Queue depth as a fraction of capacity. taskCount includes both
		// active and waiting tasks — the full breadth of "stuff parked in
		// this server". maxSlots = maxQueueSize from the def.
		const slots = this.compute.maxSlots ?? 1;
		const depth = Math.min(1, this.compute.taskCount / Math.max(1, slots));
		this.queueDepthHistory.push(depth);
		if (this.queueDepthHistory.length > ServerNode.MONITORING_HISTORY_LEN) {
			this.queueDepthHistory.shift();
		}

		for (const rule of rules) {
			if (rule.match.purpose !== undefined && rule.match.purpose !== 'request') continue;

			let history = this.ruleHistory.get(rule.id);
			if (!history) {
				history = new Array(ServerNode.MONITORING_HISTORY_LEN).fill(0);
				this.ruleHistory.set(rule.id, history);
			}
			history.push(this.activeByRuleId.get(rule.id) ?? 0);
			if (history.length > ServerNode.MONITORING_HISTORY_LEN) history.shift();

			let cyclesHist = this.ruleCyclesHistory.get(rule.id);
			if (!cyclesHist) {
				cyclesHist = new Array(ServerNode.MONITORING_HISTORY_LEN).fill(0);
				this.ruleCyclesHistory.set(rule.id, cyclesHist);
			}
			const ruleCycles = (activeByRule.get(rule.id) ?? 0) * sharePerActive;
			cyclesHist.push(ruleCycles);
			if (cyclesHist.length > ServerNode.MONITORING_HISTORY_LEN) cyclesHist.shift();
		}
	}

	/**
	 * Cheap per-frame query for renderers that only need the live queue
	 * fullness (no history). The full {@link getMonitoringSnapshot} is too
	 * expensive to call every frame because of the array copies.
	 */
	getQueueState(): { depth: number; maxSlots: number } {
		return {
			depth: this.compute.taskCount,
			maxSlots: this.compute.maxSlots ?? 1,
		};
	}

	/**
	 * Snapshot of per-rule concurrency history + per-task cycle slices for
	 * the monitoring panel. Returns a fresh object (so Svelte sees a new ref)
	 * with copied history arrays (so the UI never mutates internal state).
	 */
	getMonitoringSnapshot(): {
		cpuUtilization: number;
		coreCount: number;
		cpuSpeed: number;
		/** Length of the history arrays. Useful for x-axis labeling. */
		historyLen: number;
		/** ms of game time between consecutive history samples. */
		sampleIntervalMs: number;
		/** Total CPU utilization (0..1) at each sample, pre-aggregated. */
		cpuUtilizationHistory: number[];
		/** Queue depth (0..1 = taskCount/maxSlots) at each sample. */
		queueDepthHistory: number[];
		/** Live current values — drives the headline indicators. */
		queueDepth: number;
		queueMaxSlots: number;
		/** Total drops since scenario start. */
		totalDropped: number;
		rules: Array<{
			id: string;
			label: string;
			method: string;
			endpoint: string;
			inFlight: number;
			/** In-flight task count at each sample, newest last. */
			history: number[];
			/** Fraction of total cycles (0..1) consumed at each sample. */
			cyclesHistory: number[];
		}>;
	} {
		const rules = (this.def.routingRules ?? []).filter(
			(r) => r.match.purpose === undefined || r.match.purpose === 'request',
		);
		const fill = () => new Array(ServerNode.MONITORING_HISTORY_LEN).fill(0);
		const rulesOut = rules.map((r) => {
			const method = r.match.httpMethod ?? 'ANY';
			const endpoint = r.match.endpoint ?? '*';
			const history = this.ruleHistory.get(r.id);
			const cyclesHistory = this.ruleCyclesHistory.get(r.id);
			return {
				id: r.id,
				label: `${method} ${endpoint}`,
				method,
				endpoint,
				inFlight: this.activeByRuleId.get(r.id) ?? 0,
				history: history ? history.slice() : fill(),
				cyclesHistory: cyclesHistory ? cyclesHistory.slice() : fill(),
			};
		});

		const slots = this.compute.maxSlots ?? 1;
		return {
			cpuUtilization: this.compute.cpuUtilization,
			coreCount: this.def.coreCount ?? 1,
			cpuSpeed: this.def.cpuSpeed ?? 50,
			historyLen: ServerNode.MONITORING_HISTORY_LEN,
			sampleIntervalMs: ServerNode.MONITORING_SAMPLE_INTERVAL_MS,
			cpuUtilizationHistory: this.cpuUtilizationHistory.slice(),
			queueDepthHistory: this.queueDepthHistory.slice(),
			queueDepth: this.compute.taskCount,
			queueMaxSlots: slots,
			totalDropped: this.totalDropped,
			rules: rulesOut,
		};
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

		// Try the normal external-DB path first — if a real edge exists to the
		// target IP, send a packet down it. This is the canonical path used
		// by every scenario, including Moonberry Pi's "internal SQLite":
		// there's a 127.0.0.1 edge to a real DB node *inside the server box*,
		// just with very low latency representing same-device IPC.
		const target = RoutingEngine.resolveTarget(this.def.id, rule.action.targetIp, edges);
		if (!target) {
			// No edge to the target IP. Fall back to the embedded synchronous
			// store path *only* if the rule targets the loopback IP and this
			// server actually has a `store` configured. Lets older scenarios
			// keep working while letting Moonberry Pi route through a real DB
			// node by simply adding the edge.
			if (rule.action.targetIp === LOOPBACK_IP && this.store) {
				return this.handleLoopback(task, rule, edges);
			}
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
