import { piece, type Piece } from '../../game/resources/order';

// The job ID stays on the paper while the worker updates the stamp.
// A client asking for progress knows the ID but cannot send a future state.
// Keep one physical record in its well even when the returned state
// differs from the requested one. Revision denotes the stamp on that ID.
const stamps = { ID: 1, Queued: 2, Running: 3, Completed: 4, Failed: 5 } satisfies Record<
	NonNullable<Piece['stamp']>,
	number
>;
export type JobState = Exclude<keyof typeof stamps, 'ID'>;
export function jobStamp(key: number, stamp: JobState | 'ID' = 'ID'): Piece {
	return { ...piece(5, key, stamps[stamp]), stamp };
}
