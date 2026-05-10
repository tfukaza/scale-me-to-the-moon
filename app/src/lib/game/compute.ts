import type { Packet } from './types';

/**
 * Compute costs in vHz cycles per operation.
 * These define how much CPU each type of work consumes.
 *
 * Currently used as hardcoded values by ServerNode for two-phase processing.
 * Future: when processes are defined as node graphs (Trigger → Extract → Query DB → Send OK),
 * costs will be derived from the process definition using the segment model.
 * Each process node type has a vHz cost; the system sums them per segment.
 * See docs/game/infrastructure.md "Process Segment Execution" for the full spec.
 */
export const COMPUTE_COSTS = {
	parseRequest: 4,
	buildResponse: 2,
	serializeQuery: 1,
	processDbResponse: 2,
	cacheLookup: 0.5,
	connectionSetup: 3,
	connectionTeardown: 1,
	coroutineSwitch: 0.05,
	poolMaintenance: 0.1, // per connection per second
	embeddedStoreOp: 1, // single embedded DataStore read or write (loopback, no wire)
};

export type TaskState = 'active' | 'suspended' | 'waiting-for-slot';

/**
 * A task being processed by the ComputeEngine.
 * Tasks have a compute cost (vHz cycles) and can be active or suspended.
 */
export interface ComputeTask {
	id: string;
	packet: Packet;
	/** Total compute cost in vHz cycles */
	totalCost: number;
	/** Cycles remaining to complete */
	cyclesRemaining: number;
	/** Current state */
	state: TaskState;
	/**
	 * Phase of processing:
	 * - 'parse': initial request parsing (before emitting to DB)
	 * - 'waiting': waiting for DB response (sync = active, async = suspended)
	 * - 'respond': processing DB response and building HTTP response
	 */
	phase: 'parse' | 'waiting' | 'respond';
	/**
	 * RoutingRule.id this task was admitted under, when known. Used for
	 * per-process (per-rule) thread accounting in ServerNode. May be
	 * undefined for standalone DB-response tasks that don't correspond to
	 * a request rule.
	 */
	ruleId?: string;
}

/**
 * ComputeEngine implements the vHz CPU budget model.
 *
 * Each frame, the engine has a budget of cycles = cpuSpeed * (dt / 1000).
 * Active tasks share this budget proportionally.
 * If total demand > budget, all tasks slow down (CPU saturation).
 * Suspended tasks (async waiting for DB) don't consume budget.
 */
export class ComputeEngine {
	/** vHz (cycles per second) per core. Mutable so the player can upgrade. */
	cpuSpeed: number;
	/** Number of CPU cores — tasks beyond this share. Mutable. */
	coreCount: number;
	readonly maxSlots: number; // max concurrent tasks

	private tasks: ComputeTask[] = [];
	private nextTaskId: number = 0;

	// Reusable arrays to avoid GC pressure in tick()
	private _activeTasks: ComputeTask[] = [];
	private _finished: ComputeTask[] = [];

	// Stats — cpuUtilization is set by tick(); the others are derived
	// on access so they stay accurate across mid-frame state transitions
	// (e.g., suspendTask called by the orchestrator after tick returns).
	cpuUtilization: number = 0;

	constructor(cpuSpeed: number, maxSlots: number = Infinity, coreCount: number = 1) {
		this.cpuSpeed = cpuSpeed;
		this.coreCount = Math.max(1, coreCount);
		this.maxSlots = maxSlots;
	}

	/**
	 * Add a new task. Returns the task ID, or null if no slot available.
	 */
	addTask(packet: Packet, computeCost: number, phase: ComputeTask['phase'] = 'parse', ruleId?: string): string | null {
		let currentCount = 0;
		for (const t of this.tasks) {
			if (t.state === 'waiting-for-slot') continue;
			// Don't count tasks that finished a previous tick and are merely
			// awaiting removeCompletedTasks() — their slot is conceptually free.
			if (t.cyclesRemaining <= 0 && t.state === 'active') continue;
			currentCount++;
		}
		if (currentCount >= this.maxSlots) {
			return null;
		}

		const id = `task-${this.nextTaskId++}`;
		this.tasks.push({
			id,
			packet,
			totalCost: computeCost,
			cyclesRemaining: computeCost,
			state: 'active',
			phase,
			ruleId,
		});
		return id;
	}

	/**
	 * Suspend a task (async mode: waiting for DB, frees CPU).
	 * The task stops consuming compute cycles until resumed.
	 */
	suspendTask(taskId: string): void {
		const task = this.tasks.find((t) => t.id === taskId);
		if (task && task.state === 'active') {
			task.state = 'suspended';
		}
	}

	/**
	 * Resume a hibernated task with new compute cost (e.g., processDbResponse
	 * phase). Works for both async ('suspended') and sync ('waiting' phase
	 * with cyclesRemaining=Infinity) hibernation modes — wakes whichever
	 * task carries the given id.
	 */
	resumeTask(taskId: string, newCost: number, newPhase: ComputeTask['phase'] = 'respond'): void {
		const task = this.tasks.find((t) => t.id === taskId);
		if (!task) return;
		task.state = 'active';
		task.cyclesRemaining = newCost;
		task.totalCost = newCost;
		task.phase = newPhase;
	}

	/**
	 * Find a task by its associated packet's userRequestId. Skips tasks that
	 * are already fully completed and awaiting removal — those should not be
	 * targets for response routing.
	 */
	findTaskByRequestId(userRequestId: string): ComputeTask | undefined {
		return this.tasks.find((t) =>
			t.packet.meta.userRequestId === userRequestId
			&& !(t.cyclesRemaining <= 0 && t.state === 'active'),
		);
	}

	/**
	 * Process one frame. Returns finished tasks (still present in the engine).
	 *
	 * IMPORTANT: tasks that finished are NOT removed from `this.tasks` here.
	 * The caller must call `removeCompletedTasks()` after it has had a chance
	 * to transition any of them via `suspendTask()` (async hibernation) or
	 * by mutating phase/cyclesRemaining (sync waiting). This ordering is
	 * what makes the docs/game/infrastructure.md §"What Consumes CPU vs What Doesn't"
	 * spec work end-to-end: a task that should hibernate after the parse
	 * phase needs to still be in the engine when the orchestrator decides
	 * to hibernate it.
	 *
	 * CPU budget model:
	 * - budget = cpuSpeed * (dt / 1000)
	 * - Only active tasks consume budget
	 * - If totalDemand > budget → saturation, all tasks slow proportionally
	 */
	tick(dt: number): ComputeTask[] {
		// Compact at the START of a frame: removes tasks that completed last
		// frame and were not transitioned (suspend/wait) by the orchestrator
		// between ticks. This makes the API forgiving — callers that don't
		// care about phase transitions just see clean compaction. Callers
		// that DO care (ServerNode) can still call removeCompletedTasks()
		// immediately after handling the finished list for prompt accounting.
		this.removeCompletedTasks();

		// Reuse arrays to avoid GC pressure
		const activeTasks = this._activeTasks;
		const finished = this._finished;
		activeTasks.length = 0;
		finished.length = 0;

		for (const task of this.tasks) {
			if (task.state === 'active') {
				activeTasks.push(task);
			}
		}

		if (activeTasks.length === 0) {
			this.cpuUtilization = 0;
			return finished; // empty
		}

		// Multi-core budget: each core can run one task at full single-core
		// speed. With M tasks and C cores:
		//   M ≤ C → each task runs at full cpuSpeed (true parallel).
		//   M > C → tasks share the C cores; each gets cpuSpeed * (C/M).
		// Equivalent: cyclesPerTask = min(1, C/M) * cpuSpeed * dt/1000.
		const M = activeTasks.length;
		const C = this.coreCount;
		const cyclesPerTask = Math.min(1, C / M) * this.cpuSpeed * (dt / 1000);

		for (const task of activeTasks) {
			task.cyclesRemaining -= cyclesPerTask;
			if (task.cyclesRemaining <= 0) {
				finished.push(task);
			}
		}

		// Utilization = fraction of cores being used. Saturated when M ≥ C.
		this.cpuUtilization = Math.min(1, M / C);

		return finished;
	}

	/**
	 * Compact out tasks that fully completed: state === 'active' and
	 * cyclesRemaining ≤ 0. Tasks that the orchestrator transitioned to
	 * 'suspended' (async hibernation) or that have cyclesRemaining > 0
	 * (sync waiting set its remaining to Infinity) are kept. Call this
	 * after handling the finished list returned by `tick()`.
	 */
	removeCompletedTasks(): void {
		let writeIdx = 0;
		for (let i = 0; i < this.tasks.length; i++) {
			const t = this.tasks[i];
			if (t.cyclesRemaining > 0 || t.state === 'suspended') {
				this.tasks[writeIdx++] = t;
			}
		}
		this.tasks.length = writeIdx;
	}

	/** Number of tasks (all states) */
	get taskCount(): number {
		return this.tasks.length;
	}

	/** Is the engine at capacity? */
	get isFull(): boolean {
		let count = 0;
		for (const t of this.tasks) {
			if (t.state === 'waiting-for-slot') continue;
			if (t.cyclesRemaining <= 0 && t.state === 'active') continue;
			count++;
		}
		return count >= this.maxSlots;
	}

	/** Get all tasks (readonly) */
	get allTasks(): readonly ComputeTask[] {
		return this.tasks;
	}

	/** Number of tasks currently consuming CPU (active and not awaiting compaction). */
	get activeTaskCount(): number {
		let n = 0;
		for (const t of this.tasks) {
			if (t.state === 'active' && t.cyclesRemaining > 0) n++;
		}
		return n;
	}

	/** Number of tasks suspended (async hibernation). */
	get suspendedTaskCount(): number {
		let n = 0;
		for (const t of this.tasks) {
			if (t.state === 'suspended') n++;
		}
		return n;
	}
}
