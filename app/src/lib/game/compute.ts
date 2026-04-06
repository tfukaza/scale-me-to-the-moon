import type { Packet } from './types';

/**
 * Compute costs in vHz cycles per operation.
 * These define how much CPU each type of work consumes.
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
	readonly cpuSpeed: number; // vHz (cycles per second)
	readonly maxSlots: number; // max concurrent tasks

	private tasks: ComputeTask[] = [];
	private nextTaskId: number = 0;

	// Reusable arrays to avoid GC pressure in tick()
	private _activeTasks: ComputeTask[] = [];
	private _finished: ComputeTask[] = [];

	// Stats
	cpuUtilization: number = 0;
	activeTaskCount: number = 0;
	suspendedTaskCount: number = 0;

	constructor(cpuSpeed: number, maxSlots: number = Infinity) {
		this.cpuSpeed = cpuSpeed;
		this.maxSlots = maxSlots;
	}

	/**
	 * Add a new task. Returns the task ID, or null if no slot available.
	 */
	addTask(packet: Packet, computeCost: number, phase: ComputeTask['phase'] = 'parse'): string | null {
		let currentCount = 0;
		for (const t of this.tasks) {
			if (t.state !== 'waiting-for-slot') currentCount++;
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
	 * Resume a suspended task with new compute cost (e.g., processDbResponse phase).
	 */
	resumeTask(taskId: string, newCost: number, newPhase: ComputeTask['phase'] = 'respond'): void {
		const task = this.tasks.find((t) => t.id === taskId);
		if (task && task.state === 'suspended') {
			task.state = 'active';
			task.cyclesRemaining = newCost;
			task.totalCost = newCost;
			task.phase = newPhase;
		}
	}

	/**
	 * Find a task by its associated packet's userRequestId.
	 */
	findTaskByRequestId(userRequestId: string): ComputeTask | undefined {
		return this.tasks.find((t) => t.packet.meta.userRequestId === userRequestId);
	}

	/**
	 * Process one frame. Returns finished tasks (removed from the engine).
	 *
	 * CPU budget model:
	 * - budget = cpuSpeed * (dt / 1000)
	 * - Only active tasks consume budget
	 * - If totalDemand > budget → saturation, all tasks slow proportionally
	 */
	tick(dt: number): ComputeTask[] {
		const budget = this.cpuSpeed * (dt / 1000);

		// Reuse arrays to avoid GC pressure
		const activeTasks = this._activeTasks;
		const finished = this._finished;
		activeTasks.length = 0;
		finished.length = 0;

		let suspendedCount = 0;
		for (const task of this.tasks) {
			if (task.state === 'active') {
				activeTasks.push(task);
			} else if (task.state === 'suspended') {
				suspendedCount++;
			}
		}

		this.activeTaskCount = activeTasks.length;
		this.suspendedTaskCount = suspendedCount;

		if (activeTasks.length === 0) {
			this.cpuUtilization = 0;
			return finished; // empty
		}

		// Each active task gets an equal share of the CPU budget
		const cyclesPerTask = budget / activeTasks.length;

		for (const task of activeTasks) {
			task.cyclesRemaining -= cyclesPerTask;
			if (task.cyclesRemaining <= 0) {
				finished.push(task);
			}
		}

		// Compute utilization
		this.cpuUtilization = Math.min(1.0, activeTasks.length * cyclesPerTask / Math.max(budget, 0.001));

		// Remove finished tasks using in-place compaction
		if (finished.length > 0) {
			let writeIdx = 0;
			for (let i = 0; i < this.tasks.length; i++) {
				if (this.tasks[i].cyclesRemaining > 0 || this.tasks[i].state === 'suspended') {
					this.tasks[writeIdx++] = this.tasks[i];
				}
			}
			this.tasks.length = writeIdx;
		}

		return finished;
	}

	/** Number of tasks (all states) */
	get taskCount(): number {
		return this.tasks.length;
	}

	/** Is the engine at capacity? */
	get isFull(): boolean {
		let count = 0;
		for (const t of this.tasks) {
			if (t.state !== 'waiting-for-slot') count++;
		}
		return count >= this.maxSlots;
	}

	/** Get all tasks (readonly) */
	get allTasks(): readonly ComputeTask[] {
		return this.tasks;
	}
}
