import { missedDeadline } from '../../game/resources/deadline';
import type { Block, Grid, Trace } from '../../game/resources/module-grid';
import type { GridTrace } from '../../game/resources/packet-line';
import type { ProgramTrace } from './roof-program';

export interface ExitHold {
	readonly from: number;
	readonly to: number;
	readonly start: number;
	readonly end: number;
}

/** Longest finished instruction waiting for its next socket. Row streams
 * may travel between several belt positions during the same interval. */
export function exitHold({ steps }: Trace): ExitHold | undefined {
	let longest: ExitHold | undefined;
	for (let i = 0; i + 1 < steps.length; i++) {
		const { index, blockedAt: start, end, belt } = steps[i];
		if (start === undefined || start >= end || belt?.length) continue;
		if (!longest || end - start > longest.end - longest.start)
			longest = { from: index, to: steps[i + 1].index, start, end };
	}
	return longest;
}

export const socketName: Record<Block['kind'], string> = {
	in: 'Intake', read: 'Call', reply: 'Reply', turn: 'Turn', filter: 'Filter', pack: 'Pack', empty: 'No record',
	query: 'Query Builder', splitter: 'Splitter', merge: 'Merge',
};
const ms = (value: number) => (value < 0.01 ? '<0.01' : Math.round(value * 100) / 100) + ' ms';

/** Point to a busy exit only if this one observed wait covers the overrun. */
export function explainingHold(trace: ProgramTrace): ExitHold | undefined {
	const mark = trace.outcome;
	const late = mark?.slip?.lateByMs;
	if (!late || !mark.slip?.complete) return;
	const hold = exitHold(trace);
	if (!hold) return;
	const held = hold.end - hold.start;
	if (!missedDeadline(mark.at - held, mark.at - late)) return hold;
}

export function explainExitHold(trace: GridTrace, grid: Grid) {
	const mark = trace.outcome;
	if (!mark || mark.diagnosis) return;
	const hold = explainingHold(trace);
	const late = mark.slip?.lateByMs;
	if (!hold || !late) return;
	const target = grid[hold.to];
	if (!target) return;
	const task = trace.demand.put === undefined ? 'Read' : 'Save';
	mark.diagnosis = {
		pad: trace.pad,
		summary: `${task} ${trace.key} · ${socketName[target.kind]} busy ${ms(hold.end - hold.start)} · ${ms(late)} late`,
	};
}
