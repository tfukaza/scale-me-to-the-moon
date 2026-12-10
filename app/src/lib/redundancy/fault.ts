/** Identity and simulated interval shared by practice, qualification and open-world drills. */
export interface TargetFault {
	target: string;
	label: string;
	start: number;
	end: number;
}
export function targetFault(target: string, label: string, start: number, duration = 12): TargetFault {
	return { target, label, start, end: start + duration };
}

/** Arrivals and replies for requests admitted during the fault. */
export interface FaultReading extends TargetFault {
	arrivals: number;
	replies: number;
}

export interface FaultWindow extends FaultReading {
	afterRequest?: number;
	lateReplies?: number;
}
export function beginWindow(fault: TargetFault, afterRequest?: number): FaultWindow {
	return { ...fault, arrivals: 0, replies: 0, ...(afterRequest === undefined ? {} : { afterRequest }) };
}
