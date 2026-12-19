import type { StackArt } from '../../technologies';
import type { Mark } from './types';
import type { DispatchBuild, DispatchPhase } from './dispatch-evidence';

/** A transfer jack patches an existing equipment pin. Zero is the
 * direct handler. The other detents route through an installed service. */
export interface DispatchJack {
	name: string;
	art: StackArt;
}

export interface DispatchStop {
	at: number;
	phase: DispatchPhase;
	until?: number;
	pad?: number;
	mark?: Mark;
	heldBy?: number;
	contact: 'send' | 'direct' | 'branch' | 'receiver' | 'output' | 'reply';
	text: string;
	failed?: boolean;
}

export interface DispatchTicket {
	id: number;
	marks: readonly Mark[];
	build?: DispatchBuild;
	label: string;
	stops: readonly DispatchStop[];
}

export interface DispatchLane {
	name: string;
	cargo: number;
	slot: number;
	direct: DispatchJack;
	branch: DispatchJack;
	receiver?: DispatchJack & { slot: number };
	output?: DispatchJack;
	help: string;
	/** A miss at the alternate contact still needs the direct service. */
	fallback?: boolean;
	demand?: string;
	tickets: readonly DispatchTicket[];
	batches?: import('../../game/resources/batch-journal').BatchJournal;
}

export interface DispatchReplay {
	initial: number;
	cuts?: readonly { start: number; end: number; site: string; slots: readonly number[] }[];
	lanes: readonly DispatchLane[];
	capacity: readonly (DispatchJack & { slot: number; optional?: boolean })[];
}

/** Only expose visits that have begun. Seek, rewind and live playback
 * all use the same recorded instants, including work after a reply. */
export function dispatchAt(lane: DispatchLane, now: number, picked?: number) {
	const last = lane.tickets.findLastIndex(t => t.stops[0].at <= now);
	// Rewinding a pinned order must not substitute the previous crew.
	const index = picked === undefined ? last : picked <= last ? picked : -1;
	const ticket = lane.tickets[index];
	const count = ticket ? ticket.stops.findLastIndex(stop => stop.at <= now) + 1 : 0;
	return { index, last, ticket, count, stop: ticket?.stops[count - 1] };
}
