import { position, type Ownership } from '../../game/resources/ownership';
import type { MigrationAction, MigrationEdit, MigrationRead, RowTransfer } from '../../game/resources/migration';
import type { LinkMigration } from '../../campaign/migration-profile';
import type { Mark } from './types';

// The first two journal keys identify demand and the distribution report.
// Reserve a distinct shelf position for the blueprint followed on the map.
export const probeStock = 2;

interface Reading {
	at: number;
	copied: number;
	pending: number;
	source?: number;
	destination?: number;
	checked: boolean;
	switched: boolean;
}

interface Attempt {
	at: number;
	action: MigrationAction;
	accepted: boolean;
	/** An unchecked switch really routes requests even though it failed the safety check. */
	applied: boolean;
	note: string;
	mark: Mark;
}

export type OwnerEdit = MigrationEdit;
export interface OwnerVisit extends MigrationRead {
	customer?: { id: string; name: string };
	due: number;
	mark: Mark;
}
export interface OwnershipReplay {
	keys: readonly string[];
	samples?: { key: string; from: number; to: number; position: number; start: number; end: number; mark: Mark }[];
	/** Clockwise fractions of the original arcs, starting at zero. */
	stops: readonly number[];
	fractions: readonly number[];
	loads: number[];
	moved: number;
	spread: number;
	assigned: number[];
	probe?: { key: string; stockKey: number; from: number; at: number };
	live?: {
		surge: number;
		readings: Reading[];
		attempts: Attempt[];
		transfers: (RowTransfer & { stamp: number })[];
		edits: OwnerEdit[];
		visits: OwnerVisit[];
	};
}

export function ownerMap(
	map: Ownership, layout: ReturnType<Ownership['distribution']>, stops: readonly number[], fractions: readonly number[],
	keys: readonly string[],
): OwnershipReplay {
	const assigned = new Array<number>(map.count).fill(0);
	for (const key of layout.moves) assigned[map.owner(key, false)]++;
	const key = layout.moves[0];
	return {
		keys, stops, fractions, loads: layout.loads, moved: layout.moves.length, spread: layout.spread, assigned,
		probe: key === undefined ? undefined : { key, stockKey: probeStock, from: map.owner(key, false), at: position(key) },
	};
}

/** Retain only changes to the map or the tracked revision. Individual
 * transfers are journaled at the instant the destination applies them. */
export function trackOwners(board: OwnershipReplay, run: LinkMigration) {
	const live: NonNullable<OwnershipReplay['live']> = board.live = {
		surge: run.input.surge, readings: [], attempts: [], transfers: [], edits: [], visits: [],
	};
	const probe = board.probe;
	function record() {
		const { time, copied, pending, checked, switched } = run.status();
		const source = probe && run.stores[probe.from].get(probe.key);
		const destination = probe && run.stores[run.input.sources.length].get(probe.key);
		live.readings.push({ at: time, copied, pending, source, destination, checked, switched });
	}
	record();
	run.onTransfer = (row) => {
		live.transfers.push({ ...row, stamp: position(row.key) });
		record();
	};
	run.onEdit = (_, __, edit) => {
		live.edits.push(edit);
		record();
	};
	run.onCommit = record;
	return (action: MigrationAction, applied: boolean, mark: Mark) => {
		const state = run.status();
		const safe = state.checked && !state.metrics['Lost updates'] && run.now <= live.surge;
		const note = action === 'switch' && applied
			? safe ? 'Verified owners are serving.'
				: !state.checked ? 'Unchecked switch. ' + state.metrics['Lost updates'] + ' stale or missing.'
				: 'Rush started at ' + live.surge / 1000 + ' s.'
			: !applied && state.switched ? 'Already serving the new map.'
			: !applied && state.copied < state.total ? state.copied + '/' + state.total + ' copied.'
			: !applied ? state.pending + ' edits pending. ' + state.phase + '.'
			: action === 'verify' ? 'Every version matched.'
			: action === 'catch' ? 'Catching up, then mirroring edits.'
			: 'Copying the snapshot.';
		live.attempts.push({ at: run.now, action, applied, accepted: applied && (action !== 'switch' || safe), note, mark });
		record();
	};
}
