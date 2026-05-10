import type { Packet, PacketMeta, NodeDef, EdgeDef, RoutingRule, HttpStatus } from '../types';
import { DEFAULT_MAX_THREADS } from '../types';
import { RoutingEngine, LOOPBACK_IP } from '../routing';
import { ConnectionPool } from '../pool';
import { DataStore } from '../store';
import { COMPUTE_COSTS } from '../compute';
import { PipelineWalker, type InFlightPacket } from '../pipeline-walker';
import type { SimEntity, Capacity } from '../sim-entity';
import { GameNode, type EmitResult } from './base';
import { logEvent } from '../../dev/event-log';

// ─── Pipeline link calibration ───
//
// Per-link cost (cycles) and link speed (cycles/sec) for the in-server
// pipeline. Link traversal time = cost / linkSpeed, applied privately
// per visitor (the user's hard rule: "same link → same dot speed,
// always" — never shared with the server's CPU pool). Intra-server
// links model IPC between processor stages on a single CPU — orders of
// magnitude faster than network. The visual no longer traverses these
// with a dot; instead the line flashes when a packet crosses it. Cost
// stays low (5 ms transit at speed 50) so packets functionally hop
// between stages while the flash gives the visual cue.
export const PIPELINE_LINK_COST = 0.25;
export const PIPELINE_LINK_SPEED = 50;

/**
 * Server node — application server with virtual CPU (vHz) compute model.
 *
 * Each request walks through a per-rule pipeline of `SimEntity` peers
 * managed by a `PipelineWalker`:
 *
 *   queue → link → trigger → link → embedded-db → link → ok
 *
 * The walker owns timing: compute entities (trigger, embedded-db, ok)
 * burn cycles against the server's host pool (`cpuSpeed × coreCount`,
 * shared across all current compute visitors); link entities advance
 * privately at their own `linkSpeed` (constant per-link traversal).
 *
 * Connection modes:
 *   - 'direct'     : new connection per query (high overhead, CPU
 *                    consumed during DB wait)
 *   - 'pool-sync'  : pooled connections, sync threads (no setup
 *                    overhead, but CPU still consumed during wait)
 *   - 'pool-async' : pooled connections, async coroutines (CPU freed
 *                    during DB wait — packet flips to walker
 *                    `'waiting'` state)
 *
 * The legacy `ComputeEngine` is retired; the walker is the sole sim
 * source-of-truth. A thin `compute` facade exposes the old API surface
 * (taskCount / activeTaskCount / suspendedTaskCount / cpuUtilization)
 * for `stats.ts` and unmodified tests, all backed by walker state.
 */
export class ServerNode extends GameNode {
	private router: RoutingEngine;
	readonly pools: Map<string, ConnectionPool> = new Map();
	readonly store: DataStore | null;
	readonly connectionMode: 'direct' | 'pool-sync' | 'pool-async';

	/**
	 * The pipeline walker — sole sim source-of-truth for in-server
	 * timing. Owns per-packet entity position, burns compute cycles on
	 * the host pool, advances links by wall-time at constant speed, and
	 * parks visitors during DB hops.
	 */
	readonly walker: PipelineWalker = new PipelineWalker();

	/** Per-rule path through the walker entities. */
	private pathByRuleId: Map<string, readonly string[]> = new Map();
	/** Entity id of each rule's embedded-db (for parking on dispatch). */
	private dbEntityByRuleId: Map<string, string> = new Map();
	/** Entity id of each rule's ok (used for fast-forwards). */
	private okEntityByRuleId: Map<string, string> = new Map();

	/** Edges captured each tick — walker callbacks read these. */
	private currentEdges: EdgeDef[] = [];
	/** Emit results queued by walker callbacks during the current tick. */
	private pendingEmits: EmitResult[] = [];

	/**
	 * Per-rule active task counter. Enforces RoutingRule.maxThreads —
	 * when a request matches a rule whose active count is already at
	 * the cap, the packet is dropped instead of admitted.
	 */
	private activeByRuleId: Map<string, number> = new Map();

	private static readonly MONITORING_HISTORY_LEN = 60;
	private static readonly MONITORING_SAMPLE_INTERVAL_MS = 50;
	private ruleHistory: Map<string, number[]> = new Map();
	private ruleCyclesHistory: Map<string, number[]> = new Map();
	private cpuUtilizationHistory: number[] = new Array(60).fill(0);
	private queueDepthHistory: number[] = new Array(60).fill(0);
	private msSinceLastSample = 0;

	/**
	 * Fired on a per-rule drop with reason + ruleId so the renderer can
	 * anchor the bubble at the actual drop site.
	 */
	onComputeDropDetail: ((info: { nodeId: string; reason: 'thread_cap' | 'compute_full'; ruleId?: string }) => void) | null = null;

	private _computeFacade: ComputeFacade | null = null;

	constructor(def: NodeDef) {
		super(def);

		this.router = new RoutingEngine(def.routingRules ?? []);
		this.connectionMode = def.connectionMode ?? 'direct';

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

		// Wire walker host (cpuSpeed × coreCount, shared across visitors).
		this.walker.setHostCapacity(() => ({
			vHz: (this.def.cpuSpeed ?? 50) * (this.def.coreCount ?? 1),
			coreCount: this.def.coreCount ?? 1,
		}));

		this.walker.onPacketEntered = (inflight, entityId) => this.onWalkerEntered(inflight, entityId);
		this.walker.onPacketFinished = (inflight) => this.onWalkerFinished(inflight);

		// Build per-rule pipelines.
		const rules = def.routingRules ?? [];
		for (const rule of rules) {
			if (rule.match.purpose !== undefined && rule.match.purpose !== 'request') continue;
			this.installPipelineForRule(rule);
		}
	}

	/**
	 * Compute facade — exposes the old `ComputeEngine` API surface
	 * (taskCount, activeTaskCount, suspendedTaskCount, cpuUtilization,
	 * mutable cpuSpeed/coreCount) so existing readers (`stats.ts`,
	 * tests) keep working unchanged through the retirement. Reads are
	 * live against walker state.
	 */
	get compute(): ComputeFacade {
		if (!this._computeFacade) {
			this._computeFacade = new ComputeFacade(this);
		}
		return this._computeFacade;
	}

	/**
	 * Build the per-rule walker entities + path. Topology mirrors what
	 * `process-graph.ts` derives for the renderer:
	 *
	 *   queue → link0 → trigger → link1 → db → link2 → ok
	 *
	 * Costs come from `COMPUTE_COSTS`. The `db` entity's cost is
	 * dynamic: when a real outbound edge exists for the rule (Moonberry
	 * Pi → SQLite), the work happens on the DatabaseNode and `db` is
	 * just a parking spot (cost = 0). Without a real edge the
	 * synchronous loopback path runs the store op here, so cost is
	 * `embeddedStoreOp`. Same logic for `ok`: external rules charge
	 * processDbResponse + buildResponse, loopback charges only
	 * buildResponse.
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

		const dbCostFn = (): number => {
			const target = RoutingEngine.resolveTarget(this.def.id, rule.action.targetIp, this.currentEdges);
			return target ? 0 : COMPUTE_COSTS.embeddedStoreOp;
		};

		// External-DB pipelines used to charge processDbResponse on the
		// `ok` node alongside buildResponse. We've moved that cycle cost
		// to the db node's RETURN phase (charged in `handleDbResponse`
		// via `walker.resumeInPlace`) so the visitor lingers at db long
		// enough for the visual return animation (bottom port → slot →
		// right port) to play. Total per-request work is unchanged:
		//   trigger:        parseRequest
		//   db (return):    processDbResponse  (was on ok)
		//   ok:             buildResponse      (was on ok plus the above)
		const okCostFn = (): number => COMPUTE_COSTS.buildResponse;

		const passive: SimEntity = { id: queueId,   capacity: { kind: 'passive' },                            costFor: () => 0 };
		const link0:   SimEntity = { id: link0Id,   capacity: { kind: 'link', linkSpeed: PIPELINE_LINK_SPEED }, costFor: () => PIPELINE_LINK_COST };
		const trigger: SimEntity = { id: triggerId, capacity: { kind: 'compute', vHz: 0 },                    costFor: () => COMPUTE_COSTS.parseRequest };
		const link1:   SimEntity = { id: link1Id,   capacity: { kind: 'link', linkSpeed: PIPELINE_LINK_SPEED }, costFor: () => PIPELINE_LINK_COST };
		const db:      SimEntity = { id: dbId,      capacity: { kind: 'compute', vHz: 0 },                    costFor: dbCostFn };
		const link2:   SimEntity = { id: link2Id,   capacity: { kind: 'link', linkSpeed: PIPELINE_LINK_SPEED }, costFor: () => PIPELINE_LINK_COST };
		const ok:      SimEntity = { id: okId,      capacity: { kind: 'compute', vHz: 0 },                    costFor: okCostFn };

		for (const e of [passive, link0, trigger, link1, db, link2, ok]) {
			this.walker.setEntity(e);
		}
		const path: readonly string[] = [queueId, link0Id, triggerId, link1Id, dbId, link2Id, okId];
		this.pathByRuleId.set(ruleId, path);
		this.dbEntityByRuleId.set(ruleId, dbId);
		this.okEntityByRuleId.set(ruleId, okId);
	}

	/** Servers don't use the base ProcessingQueue — bypassed entirely. */
	override getProcessingDelay(_packet: Packet): number {
		return 0;
	}

	/**
	 * Accept a packet for processing. Pre-matches the rule, enforces
	 * the per-rule thread cap and the server-wide queue cap, then
	 * admits to the walker. Returns false if dropped.
	 */
	acceptPacket(packet: Packet): boolean {
		if (packet.meta.purpose === 'query_response' || packet.meta.purpose === 'write_ack') {
			return this.handleDbResponse(packet);
		}

		const previewRule = this.router.match(packet.meta);
		if (!previewRule) {
			this.drop();
			return false;
		}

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

		const maxSlots = this.def.maxQueueSize ?? Infinity;
		if (this.walker.size >= maxSlots) {
			logEvent('server.compute_full', 'warn', {
				nodeId: this.def.id, ruleId: previewRule.id,
				maxSlots, taskCount: this.walker.size,
				requestId: packet.meta.userRequestId,
			});
			this.onComputeDropDetail?.({ nodeId: this.def.id, reason: 'compute_full', ruleId: previewRule.id });
			this.drop();
			return false;
		}

		const path = this.pathByRuleId.get(previewRule.id);
		if (!path) {
			this.drop();
			return false;
		}

		const admitted = this.walker.admit({ packet, path, ruleId: previewRule.id });
		if (admitted === null) {
			this.drop();
			return false;
		}

		this.activeByRuleId.set(previewRule.id, active + 1);
		return true;
	}

	/**
	 * Process one frame. Captures the edges array, ticks the walker,
	 * drains pending emits queued by walker callbacks, samples
	 * monitoring history.
	 */
	computeTick(dt: number, edges: EdgeDef[]): EmitResult[] {
		this.currentEdges = edges;
		this.pendingEmits = [];

		this.walker.tick(dt);

		this.reconcileActiveByRule();

		this.msSinceLastSample += dt;
		if (this.msSinceLastSample >= ServerNode.MONITORING_SAMPLE_INTERVAL_MS) {
			this.msSinceLastSample = 0;
			this.sampleMonitoring();
		}

		return this.pendingEmits.slice();
	}

	/**
	 * Walker hook fired when a packet enters an entity. Used to handle
	 * embedded-db dispatch:
	 *
	 * - Real outbound edge → emit query packet outward, track pool,
	 *   park (state='waiting' for async; cycles=Infinity for sync).
	 * - Loopback fallback → run the synchronous store op inline; the
	 *   packet keeps walking and finishes on the ok node.
	 */
	private onWalkerEntered(inflight: InFlightPacket, entityId: string): void {
		if (!entityId.endsWith('::db')) return;
		if (!inflight.ruleId) return;
		const rule = this.def.routingRules?.find((r) => r.id === inflight.ruleId);
		if (!rule) return;

		const target = RoutingEngine.resolveTarget(this.def.id, rule.action.targetIp, this.currentEdges);
		if (!target) {
			if (rule.action.targetIp === LOOPBACK_IP && this.store) {
				this.applyLoopbackStoreOp(rule, inflight);
			} else {
				this.walker.dropByRequestId(inflight.packet.meta.userRequestId);
				this.drop();
			}
			return;
		}

		// External DB: emit query packet outward, track pool, park.
		const queryMeta: PacketMeta = {
			...inflight.packet.meta,
			purpose: rule.action.purpose,
			color: rule.action.color,
		};
		this.pendingEmits.push({ edgeId: target.edgeId, direction: target.direction, meta: queryMeta });

		if (rule.action.purpose === 'query' || rule.action.purpose === 'write') {
			const edge = this.currentEdges.find((e) => e.id === target.edgeId);
			if (edge) {
				const targetNodeId = target.direction === 'forward' ? edge.to : edge.from;
				const pool = this.pools.get(targetNodeId);
				if (pool) pool.used++;
			}
		}

		if (this.connectionMode === 'pool-async') {
			// Async: state='waiting', no CPU consumed.
			inflight.state = 'waiting';
		} else {
			// Sync/direct: CPU is wasted while waiting. Stay 'compute'
			// with infinite cycles — the walker keeps charging this
			// visitor against the host pool but it never finishes,
			// exactly the "zombie" semantics ComputeEngine had.
			inflight.cyclesRemaining = Infinity;
			inflight.totalCostOnCurrent = Infinity;
		}
	}

	/**
	 * Walker hook fired when a packet runs off the end of its path.
	 * Find the response rule matching the in-flight packet's current
	 * meta (set by the walker on resume / by applyLoopbackStoreOp on
	 * loopback) and queue the outbound response packet.
	 */
	private onWalkerFinished(inflight: InFlightPacket): void {
		this.totalProcessed++;
		// Decrement the active counter immediately so a follow-up
		// acceptPacket on the same rule doesn't see this slot as taken.
		if (inflight.ruleId) {
			const cur = this.activeByRuleId.get(inflight.ruleId) ?? 0;
			if (cur > 0) this.activeByRuleId.set(inflight.ruleId, cur - 1);
		}
		const responseRule = this.router.match(inflight.packet.meta);
		if (!responseRule) {
			logEvent('server.no_response_rule', 'error', {
				nodeId: this.def.id, purpose: inflight.packet.meta.purpose,
				requestId: inflight.packet.meta.userRequestId,
			});
			this.drop();
			return;
		}
		const target = RoutingEngine.resolveTarget(this.def.id, responseRule.action.targetIp, this.currentEdges);
		if (!target) {
			this.drop();
			return;
		}
		const responseMeta: PacketMeta = {
			...inflight.packet.meta,
			purpose: responseRule.action.purpose,
			color: responseRule.action.color,
		};
		if (responseMeta.purpose === 'response' && responseMeta.httpStatus === undefined) {
			responseMeta.httpStatus = 200;
		}
		this.pendingEmits.push({ edgeId: target.edgeId, direction: target.direction, meta: responseMeta });
	}

	/**
	 * Synchronous embedded store op for the loopback fallback. Mutates
	 * the in-flight packet's meta so the response rule can match on
	 * `write_ack` / `query_response` when the walker reaches `ok`.
	 */
	private applyLoopbackStoreOp(rule: RoutingRule, inflight: InFlightPacket): void {
		if (!this.store) {
			this.walker.dropByRequestId(inflight.packet.meta.userRequestId);
			this.drop();
			return;
		}
		const meta = inflight.packet.meta;
		let synthPurpose: 'write_ack' | 'query_response';
		let httpStatus: HttpStatus | undefined;

		if (rule.action.purpose === 'write') {
			const key = meta.dataKey ?? `auto-${inflight.id}`;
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
			if (meta.dataKey && !this.store.read(meta.dataKey)) {
				httpStatus = 404;
				logEvent('server.loopback.query.miss', 'warn', {
					nodeId: this.def.id, key: meta.dataKey,
					storeUsed: this.store.usedBytes, storeEntries: this.store.entryCount,
					requestId: meta.userRequestId,
				});
			} else if (meta.dataKey) {
				logEvent('server.loopback.query.hit', 'debug', {
					nodeId: this.def.id, key: meta.dataKey,
					requestId: meta.userRequestId,
				});
			} else {
				logEvent('server.loopback.query.collection', 'debug', {
					nodeId: this.def.id, requestId: meta.userRequestId,
				});
			}
		} else {
			this.walker.dropByRequestId(meta.userRequestId);
			this.drop();
			return;
		}

		const newMeta: PacketMeta = { ...meta, purpose: synthPurpose };
		if (httpStatus !== undefined) newMeta.httpStatus = httpStatus;
		inflight.packet = { ...inflight.packet, meta: newMeta };
	}

	/**
	 * DB response handler — wakes the in-flight packet parked at db.
	 *
	 * Both connection modes (async waiting / sync zombie) converge on
	 * the same path: keep the visitor parked AT db for a brief
	 * `processDbResponse` cycle budget so the visual can animate the
	 * dot's return through the body (bottom port → slot → right port,
	 * then natural hop onto link2). The walker's tick loop burns the
	 * cycles at host-share rate and advances on its own.
	 */
	private handleDbResponse(packet: Packet): boolean {
		const inflight = this.walker.findByRequestId(packet.meta.userRequestId);
		if (!inflight) {
			// Request already gone (timeout, server reset, etc.).
			return false;
		}
		return this.walker.resumeInPlace(
			packet.meta.userRequestId,
			COMPUTE_COSTS.processDbResponse,
			packet.meta,
		);
	}

	private sampleMonitoring(): void {
		const rules = this.def.routingRules ?? [];

		// Active compute visitors → drives the cycle-share denominator.
		let activeTotal = 0;
		const activeByRule = new Map<string, number>();
		for (const inflight of this.walker.all) {
			if (inflight.state !== 'compute') continue;
			const e = this.walker.getEntity(inflight.currentEntityId);
			if (e?.capacity.kind !== 'compute') continue;
			activeTotal++;
			if (inflight.ruleId) {
				activeByRule.set(inflight.ruleId, (activeByRule.get(inflight.ruleId) ?? 0) + 1);
			}
		}
		const C = Math.max(1, this.def.coreCount ?? 1);
		const sharePerActive = activeTotal > 0 ? Math.min(1 / C, 1 / activeTotal) : 0;
		const utilization = Math.min(1, activeTotal * sharePerActive);
		this.cpuUtilizationHistory.push(utilization);
		if (this.cpuUtilizationHistory.length > ServerNode.MONITORING_HISTORY_LEN) {
			this.cpuUtilizationHistory.shift();
		}

		const slots = this.def.maxQueueSize ?? 1;
		const depth = Math.min(1, this.walker.size / Math.max(1, slots));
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

	getQueueState(): { depth: number; maxSlots: number } {
		return {
			depth: this.walker.size,
			maxSlots: this.def.maxQueueSize ?? 1,
		};
	}

	getMonitoringSnapshot(): {
		cpuUtilization: number;
		coreCount: number;
		cpuSpeed: number;
		historyLen: number;
		sampleIntervalMs: number;
		cpuUtilizationHistory: number[];
		queueDepthHistory: number[];
		queueDepth: number;
		queueMaxSlots: number;
		totalDropped: number;
		rules: Array<{
			id: string;
			label: string;
			method: string;
			endpoint: string;
			inFlight: number;
			history: number[];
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

		const slots = this.def.maxQueueSize ?? 1;
		return {
			cpuUtilization: this.compute.cpuUtilization,
			coreCount: this.def.coreCount ?? 1,
			cpuSpeed: this.def.cpuSpeed ?? 50,
			historyLen: ServerNode.MONITORING_HISTORY_LEN,
			sampleIntervalMs: ServerNode.MONITORING_SAMPLE_INTERVAL_MS,
			cpuUtilizationHistory: this.cpuUtilizationHistory.slice(),
			queueDepthHistory: this.queueDepthHistory.slice(),
			queueDepth: this.walker.size,
			queueMaxSlots: slots,
			totalDropped: this.totalDropped,
			rules: rulesOut,
		};
	}

	/** Rebuild activeByRuleId from the walker's current visitors. */
	private reconcileActiveByRule(): void {
		this.activeByRuleId.clear();
		for (const inflight of this.walker.all) {
			if (inflight.ruleId) {
				this.activeByRuleId.set(inflight.ruleId, (this.activeByRuleId.get(inflight.ruleId) ?? 0) + 1);
			}
		}
	}

	setRoutingRules(rules: RoutingRule[]): void {
		this.def.routingRules = rules;
		this.router.setRules(rules);
	}

	override get capacity(): Capacity {
		return {
			kind: 'compute',
			vHz: (this.def.cpuSpeed ?? 50) * (this.def.coreCount ?? 1),
			coreCount: this.def.coreCount ?? 1,
		};
	}

	setCpuSpeed(vHz: number): void {
		const clamped = Math.max(1, Math.floor(vHz));
		this.def.cpuSpeed = clamped;
	}

	setCoreCount(cores: number): void {
		const clamped = Math.max(1, Math.floor(cores));
		this.def.coreCount = clamped;
	}

	releasePoolSlot(targetNodeId: string): void {
		const pool = this.pools.get(targetNodeId);
		if (pool && pool.used > 0) pool.used--;
	}

	onPacketProcessed(_packet: Packet, _edges: EdgeDef[]): EmitResult[] {
		throw new Error('ServerNode uses the walker; onPacketProcessed should never be called');
	}
}

/**
 * Thin facade exposing the legacy `ComputeEngine` field surface
 * (`taskCount`, `activeTaskCount`, etc.) but reading from walker
 * state. Lets `stats.ts` and existing tests continue to read
 * `node.compute.*` after the engine retirement.
 */
class ComputeFacade {
	constructor(private readonly node: ServerNode) {}

	get cpuSpeed(): number { return this.node.def.cpuSpeed ?? 50; }
	set cpuSpeed(v: number) { this.node.def.cpuSpeed = v; }
	get coreCount(): number { return this.node.def.coreCount ?? 1; }
	set coreCount(v: number) { this.node.def.coreCount = v; }

	get taskCount(): number { return this.node.walker.size; }
	/**
	 * Active = anything in flight that isn't waiting on a DB reply.
	 * Includes packets on compute entities AND in-transit on links.
	 * (cpuUtilization narrower — only counts compute entity visitors.)
	 */
	get activeTaskCount(): number { return this.node.walker.size - this.node.walker.waitingCount; }
	get suspendedTaskCount(): number { return this.node.walker.waitingCount; }
	get cpuUtilization(): number {
		const M = this.node.walker.computeVisitorCount;
		const C = Math.max(1, this.node.def.coreCount ?? 1);
		return Math.min(1, M / C);
	}
	get maxSlots(): number { return this.node.def.maxQueueSize ?? Infinity; }
	get isFull(): boolean { return this.taskCount >= (this.node.def.maxQueueSize ?? Infinity); }
}
