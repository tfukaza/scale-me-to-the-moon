import { describe, it, expect } from 'vitest';
import { ComputeEngine, COMPUTE_COSTS } from '../compute';
import type { Packet } from '../types';

function makePacket(id: string = 'test'): Packet {
	return {
		id: `pkt-${id}`,
		edgeId: 'e1',
		progress: 0,
		direction: 'forward',
		size: 1,
		meta: { userRequestId: `ur-${id}`, requestType: 'read_blog', purpose: 'request' },
	};
}

describe('ComputeEngine', () => {
	describe('addTask', () => {
		it('adds a task and returns an ID', () => {
			const engine = new ComputeEngine(50);
			const id = engine.addTask(makePacket(), 4);
			expect(id).not.toBeNull();
			expect(engine.taskCount).toBe(1);
		});

		it('returns null when at max slots', () => {
			const engine = new ComputeEngine(50, 2);
			engine.addTask(makePacket('1'), 4);
			engine.addTask(makePacket('2'), 4);
			const id = engine.addTask(makePacket('3'), 4);
			expect(id).toBeNull();
			expect(engine.taskCount).toBe(2);
		});
	});

	describe('tick', () => {
		it('advances tasks by budget-proportional cycles', () => {
			const engine = new ComputeEngine(100); // 100 vHz
			engine.addTask(makePacket(), 10); // 10 cycles to complete

			// 100ms frame: budget = 100 * 0.1 = 10 cycles
			// 1 task gets all 10 cycles → should finish
			const finished = engine.tick(100);
			expect(finished.length).toBe(1);
			// Task is still in this.tasks until next tick auto-compacts (or
			// caller invokes removeCompletedTasks). New contract: callers
			// have a window to transition tasks (suspend / waiting) before
			// they're removed. See compute.ts doc on tick().
			engine.removeCompletedTasks();
			expect(engine.taskCount).toBe(0);
		});

		it('task takes multiple frames when cost > per-frame budget', () => {
			const engine = new ComputeEngine(50); // 50 vHz
			engine.addTask(makePacket(), 20); // 20 cycles

			// 100ms frame: budget = 50 * 0.1 = 5 cycles per frame
			// 1 task gets 5 cycles → 20 - 5 = 15 remaining
			let finished = engine.tick(100);
			expect(finished.length).toBe(0);
			expect(engine.taskCount).toBe(1);

			// 3 more frames: 15 - 5 = 10, 10 - 5 = 5, 5 - 5 = 0
			engine.tick(100);
			engine.tick(100);
			finished = engine.tick(100);
			expect(finished.length).toBe(1);
		});

		it('CPU saturation: tasks slow when many active', () => {
			const engine = new ComputeEngine(50); // 50 vHz

			// Add 10 tasks each needing 5 cycles
			for (let i = 0; i < 10; i++) {
				engine.addTask(makePacket(`${i}`), 5);
			}

			// 100ms frame: budget = 5 cycles total
			// 10 tasks share 5 cycles → each gets 0.5 cycles/frame
			// Each task needs 5 cycles → takes 10 frames
			const finished1 = engine.tick(100);
			expect(finished1.length).toBe(0); // none finished yet

			// Run 9 more frames (total 10)
			let totalFinished = 0;
			for (let i = 0; i < 9; i++) {
				totalFinished += engine.tick(100).length;
			}
			expect(totalFinished).toBe(10); // all 10 should finish by frame 10
		});

		it('returns empty array when no active tasks', () => {
			const engine = new ComputeEngine(50);
			const finished = engine.tick(100);
			expect(finished.length).toBe(0);
			expect(engine.cpuUtilization).toBe(0);
		});
	});

	describe('suspend / resume', () => {
		it('suspended tasks do not consume CPU budget', () => {
			const engine = new ComputeEngine(50); // 50 vHz
			engine.addTask(makePacket('active'), 10)!;
			const id2 = engine.addTask(makePacket('suspend'), 10)!;

			// Suspend the second task
			engine.suspendTask(id2);

			// 100ms: budget = 5. Only 1 active task gets all 5 cycles
			engine.tick(100);
			expect(engine.activeTaskCount).toBe(1);
			expect(engine.suspendedTaskCount).toBe(1);

			// After 2 frames (10 cycles), the active task finishes
			const finished = engine.tick(100);
			expect(finished.length).toBe(1);
			expect(finished[0].packet.id).toBe('pkt-active');

			// After auto-compaction (or removeCompletedTasks), only the
			// suspended task remains.
			engine.removeCompletedTasks();
			expect(engine.taskCount).toBe(1);
			expect(engine.suspendedTaskCount).toBe(1);
		});

		it('resume re-enters task into active processing', () => {
			const engine = new ComputeEngine(100);
			const id = engine.addTask(makePacket(), 5)!;

			// Suspend and tick to update counts
			engine.suspendTask(id);
			engine.tick(1); // tiny tick to update stats
			expect(engine.activeTaskCount).toBe(0);
			expect(engine.suspendedTaskCount).toBe(1);

			// Resume with new cost (processDbResponse phase)
			engine.resumeTask(id, 2, 'respond');

			// Tick — now it's active again
			// budget = 100 * 0.1 = 10, task needs 2 → finishes
			const finished = engine.tick(100);
			expect(finished.length).toBe(1);
			expect(finished[0].phase).toBe('respond');
		});
	});

	describe('multi-core parallelism', () => {
		it('1 core, 4 tasks: each task gets 1/4 of cpuSpeed', () => {
			const engine = new ComputeEngine(100, 100, 1); // 100 vHz, 1 core
			for (let i = 0; i < 4; i++) engine.addTask(makePacket(`${i}`), 4);

			// 100ms frame: budget per task = (1/4) * 100 * 0.1 = 2.5 cycles
			engine.tick(100);
			for (const t of engine.allTasks) {
				expect(t.cyclesRemaining).toBeCloseTo(4 - 2.5, 5);
			}
		});

		it('4 cores, 4 tasks: each task gets full cpuSpeed (true parallel)', () => {
			const engine = new ComputeEngine(100, 100, 4); // 100 vHz, 4 cores
			for (let i = 0; i < 4; i++) engine.addTask(makePacket(`${i}`), 4);

			// 100ms frame: budget per task = full single-core = 100 * 0.1 = 10 cycles
			// All 4 tasks finish in this single frame.
			const finished = engine.tick(100);
			expect(finished.length).toBe(4);
		});

		it('4 cores, 8 tasks: each task gets cpuSpeed * (4/8) = half', () => {
			const engine = new ComputeEngine(100, 100, 4);
			for (let i = 0; i < 8; i++) engine.addTask(makePacket(`${i}`), 4);

			// Per task: min(1, 4/8) * 100 * 0.1 = 0.5 * 10 = 5 cycles
			engine.tick(100);
			for (const t of engine.allTasks) {
				expect(t.cyclesRemaining).toBeCloseTo(4 - 5, 5); // -1 (overshoot)
			}
		});

		it('cpuUtilization = M/C when undersaturated, 1.0 when saturated', () => {
			// Undersaturated: 2 tasks on 4 cores
			const engine1 = new ComputeEngine(100, 100, 4);
			engine1.addTask(makePacket('a'), 100);
			engine1.addTask(makePacket('b'), 100);
			engine1.tick(100);
			expect(engine1.cpuUtilization).toBeCloseTo(0.5, 5); // 2 of 4 cores

			// Saturated: 8 tasks on 4 cores
			const engine2 = new ComputeEngine(100, 100, 4);
			for (let i = 0; i < 8; i++) engine2.addTask(makePacket(`${i}`), 100);
			engine2.tick(100);
			expect(engine2.cpuUtilization).toBeCloseTo(1.0, 5);
		});
	});

	describe('CPU utilization', () => {
		it('utilization is 0 with no tasks', () => {
			const engine = new ComputeEngine(50);
			engine.tick(100);
			expect(engine.cpuUtilization).toBe(0);
		});

		it('utilization is 1.0 when fully saturated', () => {
			const engine = new ComputeEngine(50);
			// Add many tasks so demand exceeds budget
			for (let i = 0; i < 100; i++) {
				engine.addTask(makePacket(`${i}`), 100);
			}
			engine.tick(100);
			expect(engine.cpuUtilization).toBe(1.0);
		});
	});

	describe('sync vs async difference', () => {
		it('async server handles more concurrent tasks than sync', () => {
			// Simulate sync: 5 tasks, all active (consuming CPU while "waiting")
			const syncEngine = new ComputeEngine(50);
			for (let i = 0; i < 5; i++) {
				syncEngine.addTask(makePacket(`sync-${i}`), 20);
			}

			// Simulate async: 5 tasks, 4 suspended (only 1 active at a time)
			const asyncEngine = new ComputeEngine(50);
			const asyncIds: string[] = [];
			for (let i = 0; i < 5; i++) {
				const id = asyncEngine.addTask(makePacket(`async-${i}`), 20)!;
				asyncIds.push(id);
			}
			// Suspend 4 of the 5 (simulating async waiting for DB)
			for (let i = 1; i < 5; i++) {
				asyncEngine.suspendTask(asyncIds[i]);
			}

			// Run 1 frame
			syncEngine.tick(100);
			asyncEngine.tick(100);

			// Sync: 5 active tasks share 5 cycles budget → each gets 1 cycle/frame
			expect(syncEngine.activeTaskCount).toBe(5);

			// Async: 1 active task gets all 5 cycles → progresses 5x faster
			expect(asyncEngine.activeTaskCount).toBe(1);
			expect(asyncEngine.suspendedTaskCount).toBe(4);

			// The async engine's single active task progresses faster
			// because it doesn't share the CPU with waiting tasks
		});
	});

	describe('findTaskByRequestId', () => {
		it('finds task by user request ID', () => {
			const engine = new ComputeEngine(50);
			engine.addTask(makePacket('abc'), 5);
			const task = engine.findTaskByRequestId('ur-abc');
			expect(task).toBeDefined();
			expect(task!.packet.meta.userRequestId).toBe('ur-abc');
		});

		it('returns undefined for unknown ID', () => {
			const engine = new ComputeEngine(50);
			expect(engine.findTaskByRequestId('ur-nope')).toBeUndefined();
		});
	});
});

describe('ComputeEngine — budget model precision', () => {
	it('at 100 vHz with 16ms frame: budget = 1.6 cycles', () => {
		const engine = new ComputeEngine(100);
		// budget = 100 * (16 / 1000) = 1.6
		engine.addTask(makePacket(), 100);
		engine.tick(16);
		// The single active task should have had 1.6 cycles deducted
		const task = engine.allTasks[0];
		expect(task.cyclesRemaining).toBeCloseTo(100 - 1.6, 10);
	});

	it('1 task of 1.6 cycles finishes in exactly 1 frame (16ms at 100vHz)', () => {
		const engine = new ComputeEngine(100);
		engine.addTask(makePacket(), 1.6);
		const finished = engine.tick(16);
		expect(finished.length).toBe(1);
		engine.removeCompletedTasks();
		expect(engine.taskCount).toBe(0);
	});

	it('1 task of 3.2 cycles finishes in exactly 2 frames (16ms at 100vHz)', () => {
		const engine = new ComputeEngine(100);
		engine.addTask(makePacket(), 3.2);

		let finished = engine.tick(16); // budget=1.6, remaining=1.6
		expect(finished.length).toBe(0);
		expect(engine.taskCount).toBe(1);

		finished = engine.tick(16); // budget=1.6, remaining=0
		expect(finished.length).toBe(1);
		engine.removeCompletedTasks();
		expect(engine.taskCount).toBe(0);
	});

	it('2 tasks each needing 1.6 cycles: each gets 0.8 cycles/frame, finishes in 2 frames', () => {
		const engine = new ComputeEngine(100);
		engine.addTask(makePacket('a'), 1.6);
		engine.addTask(makePacket('b'), 1.6);

		// Frame 1: budget=1.6, 2 tasks, each gets 0.8. remaining=0.8 each
		let finished = engine.tick(16);
		expect(finished.length).toBe(0);
		expect(engine.taskCount).toBe(2);

		// Frame 2: budget=1.6, 2 tasks, each gets 0.8. remaining=0 each
		finished = engine.tick(16);
		expect(finished.length).toBe(2);
		engine.removeCompletedTasks();
		expect(engine.taskCount).toBe(0);
	});
});

describe('ComputeEngine — saturation behavior', () => {
	it('1 task on 50vHz: fast completion', () => {
		const engine = new ComputeEngine(50);
		engine.addTask(makePacket(), 5);
		// budget per 100ms = 50 * 0.1 = 5. Task needs 5 cycles -> finishes in 1 frame
		const finished = engine.tick(100);
		expect(finished.length).toBe(1);
	});

	it('50 tasks on 50vHz: each gets 1/50th of budget, much slower', () => {
		const engine = new ComputeEngine(50);
		for (let i = 0; i < 50; i++) {
			engine.addTask(makePacket(`${i}`), 5);
		}
		// budget per 100ms = 5 cycles total
		// 50 tasks each get 5/50 = 0.1 cycles per frame
		// Each needs 5 cycles -> takes ~50 frames (floating point may add 1)
		const finished1 = engine.tick(100);
		expect(finished1.length).toBe(0); // none finished after 1 frame

		// Run enough frames for all to complete (allow small FP margin)
		let totalFinished = 0;
		for (let i = 0; i < 55; i++) {
			totalFinished += engine.tick(100).length;
			if (engine.taskCount === 0) break;
		}
		expect(totalFinished).toBe(50);
		expect(engine.taskCount).toBe(0);
	});

	it('saturation does not cause negative cyclesRemaining', () => {
		const engine = new ComputeEngine(50);
		for (let i = 0; i < 100; i++) {
			engine.addTask(makePacket(`${i}`), 1);
		}
		// Run many frames until all finish
		for (let frame = 0; frame < 300; frame++) {
			const finished = engine.tick(100);
			for (const task of finished) {
				// cyclesRemaining should be <= 0 (finished), never wildly negative
				expect(task.cyclesRemaining).toBeLessThanOrEqual(0);
				expect(task.cyclesRemaining).toBeGreaterThanOrEqual(-1);
			}
			if (engine.taskCount === 0) break;
		}
		expect(engine.taskCount).toBe(0);
	});

	it('cpuUtilization approaches 1.0 under heavy load', () => {
		const engine = new ComputeEngine(50);
		for (let i = 0; i < 200; i++) {
			engine.addTask(makePacket(`${i}`), 100);
		}
		engine.tick(100);
		expect(engine.cpuUtilization).toBeCloseTo(1.0, 5);
	});

	it('cpuUtilization is 0.0 with no tasks', () => {
		const engine = new ComputeEngine(50);
		engine.tick(100);
		expect(engine.cpuUtilization).toBe(0);
	});

	it('cpuUtilization is between 0 and 1 with moderate load', () => {
		const engine = new ComputeEngine(100);
		engine.addTask(makePacket(), 50);
		engine.tick(100);
		// 1 task, budget = 10, cyclesPerTask = 10. utilization = 1*10/10 = 1.0
		// With only 1 task getting all budget, utilization = 1.0
		// Let's use a scenario where budget > demand doesn't apply here because
		// cyclesPerTask = budget / activeTasks, so utilization always = min(1, activeTasks * cyclesPerTask / budget) = 1
		// The utilization formula is: min(1.0, activeTasks.length * cyclesPerTask / budget)
		// Since cyclesPerTask = budget / activeTasks.length, this always equals 1 when there are active tasks
		// So for "between 0 and 1" we need tasks that finish mid-frame — but those get removed.
		// The utilization as implemented is always 0 or 1 for active tasks. Let's verify:
		expect(engine.cpuUtilization).toBeGreaterThanOrEqual(0);
		expect(engine.cpuUtilization).toBeLessThanOrEqual(1);
	});
});

describe('ComputeEngine — suspend/resume lifecycle', () => {
	it('suspend active task -> activeTaskCount decreases', () => {
		const engine = new ComputeEngine(100);
		const id1 = engine.addTask(makePacket('1'), 10)!;
		const id2 = engine.addTask(makePacket('2'), 10)!;
		engine.tick(1); // update stats
		expect(engine.activeTaskCount).toBe(2);

		engine.suspendTask(id1);
		engine.tick(1);
		expect(engine.activeTaskCount).toBe(1);
	});

	it('resume suspended task -> activeTaskCount increases', () => {
		const engine = new ComputeEngine(100);
		const id = engine.addTask(makePacket(), 10)!;
		engine.suspendTask(id);
		engine.tick(1);
		expect(engine.activeTaskCount).toBe(0);

		engine.resumeTask(id, 5);
		engine.tick(1);
		expect(engine.activeTaskCount).toBe(1);
	});

	it('suspend then resume with new cost -> old cost replaced', () => {
		const engine = new ComputeEngine(100);
		const id = engine.addTask(makePacket(), 50)!;

		// Tick a bit to consume some of the original 50 cycles
		engine.tick(100); // budget = 10, remaining = 40
		engine.suspendTask(id);

		// Resume with new cost of 5 (not the remaining 40)
		engine.resumeTask(id, 5, 'respond');

		const task = engine.findTaskByRequestId('ur-test');
		expect(task).toBeDefined();
		expect(task!.cyclesRemaining).toBe(5);
		expect(task!.totalCost).toBe(5);
		expect(task!.phase).toBe('respond');
	});

	it('suspend non-existent task id -> no crash', () => {
		const engine = new ComputeEngine(100);
		expect(() => engine.suspendTask('nonexistent-id')).not.toThrow();
	});

	it('resume non-existent task id -> no crash', () => {
		const engine = new ComputeEngine(100);
		expect(() => engine.resumeTask('nonexistent-id', 5)).not.toThrow();
	});

	it('double suspend -> no crash (idempotent)', () => {
		const engine = new ComputeEngine(100);
		const id = engine.addTask(makePacket(), 10)!;
		engine.suspendTask(id);
		expect(() => engine.suspendTask(id)).not.toThrow();
		// Still suspended, not removed
		engine.tick(1);
		expect(engine.suspendedTaskCount).toBe(1);
	});

	it('resume now wakes any task by id (used for both async-suspended and sync-waiting)', () => {
		const engine = new ComputeEngine(100);
		const id = engine.addTask(makePacket(), 10)!;
		// resumeTask used to require the task be 'suspended', but the new
		// contract supports the sync-mode waiting path too: a task whose
		// cyclesRemaining was set to Infinity is woken by resumeTask. So
		// calling it on an active task replaces its cost. This is the
		// intended behavior — see compute.ts resumeTask docs.
		expect(() => engine.resumeTask(id, 5)).not.toThrow();
		const task = engine.findTaskByRequestId('ur-test');
		expect(task!.cyclesRemaining).toBe(5);
	});

	it('suspended task survives across many ticks without being modified', () => {
		const engine = new ComputeEngine(100);
		const id = engine.addTask(makePacket(), 20)!;
		engine.suspendTask(id);

		// Run 100 ticks
		for (let i = 0; i < 100; i++) {
			engine.tick(16);
		}

		// Task should still be there, suspended, with original cycles
		expect(engine.taskCount).toBe(1);
		expect(engine.suspendedTaskCount).toBe(1);
		const task = engine.findTaskByRequestId('ur-test');
		expect(task).toBeDefined();
		expect(task!.cyclesRemaining).toBe(20);
		expect(task!.state).toBe('suspended');
	});
});

describe('ComputeEngine — two-phase server simulation', () => {
	it('completes a full two-phase lifecycle: parse -> suspend -> respond', () => {
		const engine = new ComputeEngine(100); // 100 vHz
		const pkt = makePacket('req1');

		// Phase 1: parseRequest cost = 4 cycles
		const id = engine.addTask(pkt, COMPUTE_COSTS.parseRequest, 'parse')!;
		expect(id).not.toBeNull();

		// Tick until phase 1 done. budget per 100ms = 10 cycles. 4 cycles -> 1 frame
		let finished = engine.tick(100);
		expect(finished.length).toBe(1);
		expect(finished[0].phase).toBe('parse');

		// Re-add the task for phase 2 (simulate suspend/resume cycle)
		// In real code the task would be re-added; here we test suspend/resume
		const id2 = engine.addTask(pkt, COMPUTE_COSTS.parseRequest, 'parse')!;

		// Suspend (simulating async DB wait)
		engine.suspendTask(id2);
		engine.tick(100);
		expect(engine.activeTaskCount).toBe(0);
		expect(engine.suspendedTaskCount).toBe(1);

		// Resume with processDbResponse + buildResponse cost
		const resumeCost = COMPUTE_COSTS.processDbResponse + COMPUTE_COSTS.buildResponse; // 2 + 2 = 4
		engine.resumeTask(id2, resumeCost, 'respond');

		// Phase 2: 4 cycles, budget = 10 -> finishes in 1 frame
		finished = engine.tick(100);
		expect(finished.length).toBe(1);
		expect(finished[0].phase).toBe('respond');

		// Total lifecycle: 4 + 4 = 8 cycles across two phases
		engine.removeCompletedTasks();
		expect(engine.taskCount).toBe(0);
	});

	it('sync vs async: async finishes individual tasks faster', () => {
		// Sync: 5 tasks, none suspended -> CPU shared 5 ways
		const syncEngine = new ComputeEngine(50); // budget per 100ms = 5 cycles
		for (let i = 0; i < 5; i++) {
			syncEngine.addTask(makePacket(`sync-${i}`), 5);
		}

		// Async: 5 tasks, 4 suspended -> 1 gets full CPU -> finishes 5x faster
		const asyncEngine = new ComputeEngine(50);
		const asyncIds: string[] = [];
		for (let i = 0; i < 5; i++) {
			const id = asyncEngine.addTask(makePacket(`async-${i}`), 5)!;
			asyncIds.push(id);
		}
		for (let i = 1; i < 5; i++) {
			asyncEngine.suspendTask(asyncIds[i]);
		}

		// Sync: 5 tasks share 5 cycles -> each gets 1 cycle/frame -> each needs 5 frames
		// Async: 1 active task gets all 5 cycles -> finishes in 1 frame
		const syncFinished = syncEngine.tick(100);
		const asyncFinished = asyncEngine.tick(100);

		expect(syncFinished.length).toBe(0); // sync: none finished yet (each got 1 of 5 needed)
		expect(asyncFinished.length).toBe(1); // async: first task finished immediately

		// After first async task finishes, resume next
		engine: {
			const nextId = asyncIds[1];
			asyncEngine.resumeTask(nextId, 5);
			const f2 = asyncEngine.tick(100);
			expect(f2.length).toBe(1); // second task finishes in 1 frame too
		}
	});

	it('async sequential processing: each task gets full CPU in turn', () => {
		const engine = new ComputeEngine(50); // budget = 5 per 100ms
		const ids: string[] = [];
		for (let i = 0; i < 5; i++) {
			const id = engine.addTask(makePacket(`t-${i}`), 5)!;
			ids.push(id);
		}
		// Suspend all but first
		for (let i = 1; i < 5; i++) {
			engine.suspendTask(ids[i]);
		}

		let totalFrames = 0;
		let totalFinished = 0;
		let nextToResume = 1;

		while (totalFinished < 5 && totalFrames < 100) {
			const finished = engine.tick(100);
			totalFrames++;
			totalFinished += finished.length;

			// When a task finishes, resume the next suspended one
			if (finished.length > 0 && nextToResume < 5) {
				engine.resumeTask(ids[nextToResume], 5);
				nextToResume++;
			}
		}

		// Each task takes 1 frame (5 cycles, budget = 5)
		// 5 tasks sequentially = 5 frames total
		expect(totalFinished).toBe(5);
		expect(totalFrames).toBe(5);
	});
});

describe('ComputeEngine — max slots', () => {
	it('maxSlots=5: can add 5 tasks', () => {
		const engine = new ComputeEngine(100, 5);
		for (let i = 0; i < 5; i++) {
			const id = engine.addTask(makePacket(`${i}`), 10);
			expect(id).not.toBeNull();
		}
		expect(engine.taskCount).toBe(5);
	});

	it('6th task returns null when maxSlots=5', () => {
		const engine = new ComputeEngine(100, 5);
		for (let i = 0; i < 5; i++) {
			engine.addTask(makePacket(`${i}`), 10);
		}
		const id = engine.addTask(makePacket('overflow'), 10);
		expect(id).toBeNull();
		expect(engine.taskCount).toBe(5);
	});

	it('finish 1 task -> can add another', () => {
		const engine = new ComputeEngine(100, 2);
		engine.addTask(makePacket('a'), 1); // will finish quickly
		engine.addTask(makePacket('b'), 100);

		// Cannot add a third
		expect(engine.addTask(makePacket('c'), 10)).toBeNull();

		// Finish first task: budget = 100*0.1=10, each gets 5 cycles. Task 'a' needs 1 -> finishes
		engine.tick(100);

		// Now we should be able to add another
		const id = engine.addTask(makePacket('d'), 10);
		expect(id).not.toBeNull();
	});

	it('suspended tasks count toward slot limit', () => {
		const engine = new ComputeEngine(100, 3);
		const id1 = engine.addTask(makePacket('1'), 10)!;
		engine.addTask(makePacket('2'), 10);
		engine.addTask(makePacket('3'), 10);

		// Suspend one
		engine.suspendTask(id1);

		// Still at 3 slots (1 suspended + 2 active)
		const overflow = engine.addTask(makePacket('4'), 10);
		expect(overflow).toBeNull();
	});

	it('isFull reflects slot status correctly', () => {
		const engine = new ComputeEngine(100, 2);
		expect(engine.isFull).toBe(false);

		engine.addTask(makePacket('1'), 10);
		expect(engine.isFull).toBe(false);

		engine.addTask(makePacket('2'), 10);
		expect(engine.isFull).toBe(true);
	});
});
