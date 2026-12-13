import type { FloorState } from '../factory/floor-state';
import type { Design, Drill } from '../redundancy/scenarios';
import { qualificationFaults, RedundancyTrial } from '../redundancy/trial';
import type { Installation } from './equipment';
import { webInterval } from './simulation-profile';

/**
 * The fault cases of an outage drill, each on a trial of its own with the same crowd, played side by side. The
 * floor shows the first case. Every case runs to the end, so the grade does not depend on which one was watched.
 */
export class OutageCases {
	readonly trials: readonly RedundancyTrial[];
	private eventIndex = 0;

	constructor(design: Design, drill: Drill, seed: number) {
		this.trials = qualificationFaults(design, drill).map(fault => new RedundancyTrial(design, drill, fault, seed));
	}

	/** The case the floor shows, when the design has anything that can fail. */
	get visible(): RedundancyTrial | undefined { return this.trials[0]; }
	get done() { return this.trials[0]?.done ?? true; }

	/** Plays every case through the interval that starts at `time`. */
	step(time: number) {
		for (const trial of this.trials) trial.advanceTo(time + webInterval);
	}

	/** What happened in the visible case since the last call. */
	events() {
		const journal = this.visible?.journal ?? [];
		const events = journal.slice(this.eventIndex);
		this.eventIndex = journal.length;
		return events;
	}

	/** The visible case on the installed floor. */
	floor(board: Installation): FloorState {
		const visible = this.visible!;
		return {
			board, flow: visible.flow, replyFlow: visible.replyFlow, traffic: visible.traffic,
			queue: node => visible.queueFeedback(node)?.waiting ?? visible.queue(node),
			condition: id => visible.condition(id),
		};
	}
}
