import { Reservations } from './reservations';

export interface ModuleStage {
	readonly serviceMs: number;
}

export interface ModuleInterval {
	readonly start: number;
	readonly end: number;
}

/** Each stage owns one CPU. Fixed costs and a single upstream source keep
 * arrivals at every stage in FIFO order, so scheduling the full visit at
 * intake is equivalent to submitting each step when its predecessor ends. */
export class ModuleLine {
	private readonly cpus = new Reservations<number>();

	constructor(private readonly stages: readonly ModuleStage[]) {
		if (!stages.length || stages.some((s) => !Number.isFinite(s.serviceMs) || s.serviceMs <= 0))
			throw new RangeError('A module line needs at least one stage with positive service time.');
	}

	/** The input rack frees its place on admission to the first CPU.
	 * Waiting between modules never occupies that CPU or the input rack. */
	hasRoom(at: number, places: number, cpu = 0) {
		return this.cpus.free(cpu) <= at + places * this.stages[cpu].serviceMs;
	}

	/** Conditional paths submit only visited stops. Each CPU sees
	 * arrivals in order. Time off the deck occupies no local slot. */
	reserveStage(cpu: number, at: number): ModuleInterval {
		const stage = this.stages[cpu];
		if (!stage) throw new RangeError('A stop must use an installed CPU.');
		const start = this.cpus.reserve(cpu, at, stage.serviceMs);
		return { start, end: start + stage.serviceMs };
	}

	reserve(at: number) {
		const localWork: ModuleInterval[] = [];
		let end = at;
		let waitMs = 0;
		for (let i = 0; i < this.stages.length; i++) {
			const step = this.reserveStage(i, end);
			waitMs += step.start - end;
			end = step.end;
			localWork.push(step);
		}
		return { start: localWork[0].start, end, lane: 0, localWork, waitMs };
	}
}
