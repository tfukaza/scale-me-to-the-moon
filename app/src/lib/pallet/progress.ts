import { type TrafficStay } from '../game/traffic';
// A short view of the real admissions. The same message can never be in both
// the waiting rack and the spindle. Keep simultaneous refusals separately.
export const spillDuration = 32;
export interface IntakeStay extends TrafficStay {
	/** A full intake rejects the arriving load. A later fault returns a report. */
	readonly refusedAtIntake?: boolean;
	readonly version?: number;
}
export class Intake {
	serving?: IntakeStay;
	readonly waiting: IntakeStay[] = [];
	readonly refused: IntakeStay[] = [];
	read(stays: readonly IntakeStay[], now: number) {
		this.serving = undefined;
		this.waiting.length = this.refused.length = 0;
		for (const stay of stays) {
			if (stay.node !== 'api' || stay.arrive > now) continue;
			if (stay.rejected) {
				if (now - stay.arrive < spillDuration) this.refused.push(stay);
			} else if (stay.start > now) this.waiting.push(stay);
			else if (stay.end > now) this.serving = stay;
		}
	}
}

// Compute only while inspecting the drawer. A status read in flight hasn't reached the client.
