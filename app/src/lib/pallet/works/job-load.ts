import type { JobCargo } from './job-cargo';
import type { JobTrace, JobTrack } from './job-trace';
import type { WorkerTrace } from './worker-trace';
import type { Mark } from './types';

const parts: readonly JobCargo[] = ['cone', 'fin', 'nozzle', 'capsule', 'tank'];
export function partLoad(part?: number) {
	return part === undefined ? undefined : parts[part];
}

export function jobLoad(jobs?: JobTrace, mark?: Mark, payloads?: ReadonlyMap<Mark, number>) {
	if (!mark) return;
	const copy = partLoad(payloads?.get(mark));
	if (copy || !jobs) return copy;
	const part = partLoad(mark.kitPart);
	if (part) return part;
	const phase = jobs.workFor(mark)?.phase;
	if (phase === 'tool' || phase === 'publish') return phase;
	if (jobs.owner(mark)) return 'review';
}

/** The main press is a view of one real slot. A watched tray has
 * priority over other slots. A blocked call stays at the striped stop. */
export function onPress(worker: WorkerTrace, focus?: JobTrack, chosen?: Mark) {
	if (focus) {
		if (chosen && chosen.workerSlot !== undefined && worker.slots[chosen.workerSlot] === chosen &&
			focus.owns(chosen) && chosen.stage !== 'Blocked') return chosen;
		for (const active of worker.slots)
			if (active && active.stage !== 'Blocked' && focus.owns(active)) return active;
	}
	return worker.active;
}
