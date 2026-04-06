import type { Packet, PacketMeta, NodeDef, EdgeDef } from '../types';
import { RoutingEngine } from '../routing';
import { ConnectionPool } from '../pool';
import { DataStore } from '../store';
import { ComputeEngine, COMPUTE_COSTS, type ComputeTask } from '../compute';
import { GameNode, type EmitResult } from './base';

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
	 */
	private waitingTasks: Map<string, string> = new Map(); // userRequestId → taskId

	constructor(def: NodeDef) {
		super(def);

		this.router = new RoutingEngine(def.routingRules ?? []);
		this.connectionMode = def.connectionMode ?? 'direct';

		// ComputeEngine replaces ProcessingQueue for servers
		this.compute = new ComputeEngine(
			def.cpuSpeed ?? 50,
			def.maxQueueSize, // max concurrent tasks = queue size
		);

		// Connection pools
		if (def.connectionPools) {
			for (const [targetId, size] of Object.entries(def.connectionPools)) {
				this.pools.set(targetId, new ConnectionPool(targetId, size));
			}
		}

		// Embedded data store
		this.store = def.maxStoreBytes ? new DataStore(def.maxStoreBytes, 'fifo') : null;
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

		// Phase 1: new request — add to compute engine with parse cost
		let computeCost = COMPUTE_COSTS.parseRequest;

		// Direct connection mode adds setup overhead
		if (this.connectionMode === 'direct') {
			computeCost += COMPUTE_COSTS.connectionSetup;
		}

		const taskId = this.compute.addTask(packet, computeCost, 'parse');
		if (taskId === null) {
			this.drop();
			return false;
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

		return allEmits;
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
