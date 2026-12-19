import { position } from '../../game/resources/ownership';
import type { Row, Value } from '../../game/resources/rows';
import type { Transit } from './network';

/** Two independent vaults serve one table. The new vault receives a prefix
 * of the old owner's hash arc. The rest of the address space stays put. */
export interface TableRange {
	readonly source: string;
	readonly target: string;
	readonly fraction: number;
	readonly rowsPerSecond: number;
}

export type RangeAction = 'copy' | 'hold' | 'release' | 'switch' | 'force';
export interface RangeCommand { readonly at: number; readonly action: RangeAction }

export interface RangeChange { readonly row: Row; readonly revision: number }
export interface RangeTransfer {
	readonly change: RangeChange;
	readonly snapshot: boolean;
}
export interface RangeMove {
	readonly snapshot: readonly Row[];
	readonly journal: Record<string, RangeChange>;
	copied: number;
	replayed: number;
	revision: number;
	held: boolean;
	scheduled: boolean;
	nextSend: number;
	switchedAt?: number;
	incomplete?: number;
}

export type RangeEvent =
	| { kind: 'range-offer' }
	| { kind: 'range-transit'; transfer: RangeTransfer; wire: Transit[]; packet?: number }
	| { kind: 'range-slot'; transfer: RangeTransfer; packet?: number; stopped?: boolean }
	| { kind: 'range-disk'; transfer: RangeTransfer; node: string; side: 'read' | 'apply'; packet?: number; stopped?: boolean };

export function rangeOwner(config: TableRange, key: Value, moved: boolean) {
	if (!moved) return config.source;
	const stamp = position(String(key));
	return stamp > 0 && stamp <= config.fraction ? config.target : config.source;
}

export function startRangeMove(config: TableRange, rows: readonly Row[], primary: string, at: number): RangeMove {
	return {
		snapshot: rows.filter(row => rangeOwner(config, row[primary], true) === config.target),
		journal: {}, copied: 0, replayed: 0, revision: 0, held: false, scheduled: false, nextSend: at,
	};
}

export function nextRangeRow(move: RangeMove): RangeTransfer | undefined {
	const row = move.snapshot[move.copied];
	if (row) return { snapshot: true, change: { row, revision: 0 } };
	const change = Object.values(move.journal)[0];
	if (change) return { snapshot: false, change };
}

/** Only durable writes are journaled. A write that finishes while its older
 * revision is crossing the wire must still be sent after that apply. */
export function recordRangeWrite(move: RangeMove, row: Row, primary: string) {
	move.journal[JSON.stringify(row[primary])] = { row, revision: ++move.revision };
}

export function completeRangeRow(move: RangeMove, transfer: RangeTransfer, primary: string) {
	if (transfer.snapshot) {
		move.copied++;
	} else {
		const key = JSON.stringify(transfer.change.row[primary]);
		if (move.journal[key]?.revision === transfer.change.revision) delete move.journal[key];
		move.replayed++;
	}
}
