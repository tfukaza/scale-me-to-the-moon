import type { Packet, PacketMeta, NodeDef, EdgeDef, RoutingRule, HttpStatus } from '../types';
import { DEFAULT_MAX_THREADS } from '../types';
import { RoutingEngine, LOOPBACK_IP } from '../routing';
import { ConnectionPool } from '../pool';
import { DataStore } from '../store';
import { ComputeEngine, COMPUTE_COSTS, type ComputeTask } from '../compute';
import { PipelineWalker } from '../pipeline-walker';
import type { SimEntity, Capacity } from '../sim-entity';
import { GameNode, type EmitResult } from './base';
import { logEvent } from '../../dev/event-log';

// ─── Pipeline visual constants ───
//
// Per-link work cost (cycles) and link speed (cycles/sec) for the
// in-server pipeline. Link traversal time = cost / linkSpeed, applied
// privately per visitor (the user's hard rule: "same link → same dot
// speed, always" — never shared with the server's CPU pool). Calibrated
// so a typical link visit takes a few hundred game-ms — visibly fast
// but not instantaneous, keeping the dot animation legible.
const PIPELINE_LINK_COST = 1;
const PIPELINE_LINK_SPEED = 4; // 1/4 = 250ms traversal at game time
// Per-pipeline-node cycle costs come straight from `COMPUTE_COSTS` so
// the entities expose the real sim cycle figures (e.g. trigger = 4 from
// parseRequest, ok = 2 from buildResponse). Today these are
// informational — `ComputeEngine` is still authoritative for cycle
// burning — but they make the SimEntity contract honest: any consumer
// inspecting an entity sees its actual work cost, not a placeholder.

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
	 * Visual walker — tracks each in-flight packet's pipeline position
	 * for the renderer. Independent timing on links (private speed,
	 * constant per visitor) decouples link transit from the server CPU
	 * pool, so two dots on the same link always move at the same
	 * pixels-per-second regardless of how busy the CPU is. The walker
	 * is currently a parallel observer; ComputeEngine remains the sim
	 * source of truth (see plan: federated-zooming-lantern).
	 */
	readonly walker: PipelineWalker = new PipelineWalker();
	/** Per-rule visual path through the pipeline (entity ids). */
	private pathByRuleId: Map<string, readonly string[]> = new Map();
	/** Entity id of the embedded-db node per rule (for parking on dispatch). */
	private dbEntityByRuleId: Map<string, string> = new Map();
	/** Entity id of the ok node per rule (for fast-forward on loopback completion). */
	private okEntityByRuleId: Map<string, string> = new Map();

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
	 * and multiple processes per user request. See docs/game/infrastructure.md
	 * "Query correlation ID" section.
	 */
	private waitingTasks: Map<string, string> = new Map(); // userRequestId → taskId

	/**
	 * Per-rule active task counter. Enforces RoutingRule.maxThreads — when a
	 * request matches a rule whose active count is already at the cap, the
	 * packet is dropped instead of admitted. Decrements on task completion.
	 * See docs/game/infrastructure.md §"Per-process thread limit (trigger node)".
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

		// Build the per-rule visual pipelines (queue → link → trigger →
		// link → embedded-db → link → ok). Entities are SimEntity peers
		// with explicit Capacity (compute / link / passive) so the walker
		// can apply the right pacing rules per entity kind.
		const rules = def.routingRules ?? [];
		for (const rule of rules) {
			if (rule.match.purpose !== undefined && rule.match.purpose !== 'request') continue;
			this.installPipelineForRule(rule);
		}
	}

	/**
	 * Build the visual pipeline (entities + path) for a single request
	 * rule and register it with the walker. Topology mirrors what
	 * `process-graph.ts` derives for the renderer.
	 */
	private installPipelineForRule(rule: RoutingRule): void {
		const ruleId = rule.id;
		const queueId   = `${ruleId}::queue`;
		const link0Id   = `${ruleId}::link0`;
		const triggerId = `${ruleId}::trigger`;
		const link1Id   = `${ruleId}::link1`;
		const dbId      = `${ruleId}::db`;
		const link2Id   = `${ruleId}::link2`;
		const okId      = `${ruleId}::ok`;

		// Compute entities here carry `vHz: 0` as a marker: their
		// actual capacity is the *host* server's CPU pool (each visit
		// shares the server's `cpuSpeed × coreCount` via ComputeEngine).
		// `costFor` returns the real per-node cycle cost from
		// `COMPUTE_COSTS` — same numbers ComputeEngine charges for
		// each piece of work.
		const passive: SimEntity = { id: queueId,   capacity: { kind: 'passive' },                            costFor: () => 0 };
		const link0:   SimEntity = { id: link0Id,   capacity: { kind: 'link', linkSpeed: PIPELINE_LINK_SPEED }, costFor: () => PIPELINE_LINK_COST };
		const trigger: SimEntity = { id: triggerId, capacity: { kind: 'compute', vHz: 0 },                    costFor: () => COMPUTE_COSTS.parseRequest };
		const link1:   SimEntity = { id: link1Id,   capacity: { kind: 'link', linkSpeed: PIPELINE_LINK_SPEED }, costFor: () => PIPELINE_LINK_COST };
		const db:      SimEntity = { id: dbId,      capacity: { kind: 'compute', vHz: 0 },                    costFor: () => COMPUTE_COSTS.embeddedStoreOp };
		const link2:   SimEntity = { id: link2Id,   capacity: { kind: 'link', linkSpeed: PIPELINE_LINK_SPEED }, costFor: () => PIPELINE_LINK_COST };
		const ok:      SimEntity = { id: okId,      capacity: { kind: 'compute', vHz: 0 },                    costFor: () => COMPUTE_COSTS.buildResponse };

		for (const e of [passive, link0, trigger, link1, db, link2, ok]) {
			this.walker.setEntity(e);
		}
		const path: readonly string[] = [queueId, link0Id, triggerId, link1Id, dbId, link2Id, okId];
		this.pathByRuleId.set(ruleId, path);
		this.dbEntityByRuleId.set(ruleId, dbId);
		this.okEntityByRuleId.set(ruleId, okId);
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

		// Pre-match the rule so we can enforce the per-rule thread cap. The
		// segment-1 cost (`parseRequest`) is the only thing charged upfront
		// here; segment 2 (`processDbResponse + buildResponse`) is charged
		// later by `handleDbResponse` when the DB reply arrives. This is
		// the spec's two-segment process model — the parse segment hibernates
		// while the DB hop happens, so the CPU isn't wasted reserving cycles
		// for response work that hasn't started yet. Loopback rules going
		// through a real edge (e.g. Moonberry Pi → embedded SQLite) take
		// the same two-segment path; only the synchronous handleLoopback
		// fallback (no real edge) collapses both into one tick.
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

		// Segment 1 cost — `parseRequest` (the trigger node's work) plus
		// `connectionSetup` for direct-mode pools. Segment 2's cost is
		// charged separately on DB response (see `handleDbResponse`).
		let computeCost = COMPUTE_COSTS.parseRequest;
		if (this.connectionMode === 'direct') {
			computeCost += COMPUTE_COSTS.connectionSetup;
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
			// Mirror into the visual walker so the renderer can place the
			// dot on the pipeline. Walker auto-walks through the leading
			// passive (queue) and the first link, parking at the trigger
			// node (a compute entity) until the sim signals advance.
			const path = this.pathByRuleId.get(previewRule.id);
			if (path) this.walker.admit({ packet, path, ruleId: previewRule.id });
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
		// Tick the visual walker — advances dots autonomously through link
		// entities at private link speeds. Compute-node hops are signaled
		// below as ComputeEngine phases complete.
		this.walker.tick(dt);

		for (const task of finished) {
			this.totalProcessed++;

			if (task.phase === 'parse') {
				// Parse phase complete — signal the walker that the
				// trigger node is done so the dot can advance through
				// link1 toward embedded-db, then apply routing rules.
				this.walker.advanceFromNode(task.packet.meta.userRequestId);
				const emits = this.routePacket(task, edges);
				allEmits.push(...emits);
			} else if (task.phase === 'respond') {
				// Response phase complete — emit HTTP response and let
				// the walker run the dot off the end of its path.
				this.walker.advanceFromNode(task.packet.meta.userRequestId);
				const emits = this.buildResponse(task, edges);
				allEmits.push(...emits);

				// Clean up waiting task tracking
				this.waitingTasks.delete(task.packet.meta.userRequestId);
				this.walker.dropByRequestId(task.packet.meta.userRequestId);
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

	// ─── SimEntity override ───
	//
	// ServerNode owns a compute pool — `cpuSpeed × coreCount` total
	// vHz, capped per-tick by `coreCount`. This is independent of any
	// other compute entity (DatabaseNode, future workers, etc.); each
	// node has its own pool. Today the cycle accounting still flows
	// through `ComputeEngine`, but the capacity declaration here is
	// the canonical single source of truth and matches what the walker
	// exposes.
	override get capacity(): Capacity {
		return {
			kind: 'compute',
			vHz: (this.def.cpuSpeed ?? 50) * (this.def.coreCount ?? 1),
			coreCount: this.def.coreCount ?? 1,
		};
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

			// Visual sync: park the dot on the embedded-db node with
			// state='waiting'. The walker will hold there until the DB
			// response arrives.
			const dbId = task.ruleId ? this.dbEntityByRuleId.get(task.ruleId) : undefined;
			if (dbId) this.walker.parkAt(task.packet.meta.userRequestId, dbId, 'waiting');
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

		// Loopback completes within one tick — fast-forward the dot to
		// the ok node and let the walker drop it on terminal hop. This
		// is the simplest faithful visualisation of "all phases ran in
		// one tick"; the dot zips through.
		const okId = task.ruleId ? this.okEntityByRuleId.get(task.ruleId) : undefined;
		if (okId) this.walker.parkAt(meta.userRequestId, okId, 'compute');
		this.walker.dropByRequestId(meta.userRequestId);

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
		// from process nodes after the split point. See docs/game/infrastructure.md.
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

		// Visual sync: resume the dot from the embedded-db waiting park,
		// hopping it onto link2 so it walks toward the ok node at constant
		// per-link speed.
		this.walker.resume(packet.meta.userRequestId, packet.meta);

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
