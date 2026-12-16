import { deckTiles } from './placement';
import { toolAt, type Platform } from './platform';
import type { Mark, Socket } from './types';

export interface AccessLayout {
	readonly filter: boolean;
	readonly clone: boolean;
	readonly checkHits: boolean;
	readonly chain?: 'filter' | 'clone';
}

/** The front inlet is served only by its adjoining tool. Separate bays
 * handle the saved and generated paths independently. */
export function accessLayout(host: Platform, pins: readonly number[]): AccessLayout {
	const [left, right, front] = deckTiles(host, pins).map((bay) =>
		bay ? toolAt(bay, pins[bay.index]) : 'empty',
	);
	const rear = left === 'empty' ? right : left;
	const chain = front !== 'empty' && (rear === 'filter' || rear === 'clone') ? rear : undefined;
	return {
		filter: left === 'filter' || right === 'filter' || front === 'filter',
		clone: left === 'clone' || right === 'clone' || front === 'clone',
		checkHits: chain === 'filter',
		chain,
	};
}

export function accessPath(layout: AccessLayout, saved: boolean, refused: boolean): Mark['accessPath'] {
	if (layout.chain === 'filter') return { first: 'filter', next: refused ? undefined : 'clone', refused };
	if (layout.chain === 'clone') return { first: 'clone', next: saved ? undefined : 'filter', refused };
	if (layout.filter && !saved) return { first: 'filter', refused };
	if (layout.clone) return { first: 'clone', refused };
}

/** Restore the two former policy controls as a physical layout. Leave
 * malformed and partial saves untouched for the normal validation path. */
export function restoreAccess(sockets: readonly Socket[], saved: readonly number[]) {
	const policy = sockets.findIndex((s) => s.accessPolicy);
	const left = sockets.findIndex((s) => s.module?.input === 'access-cpu');
	if (policy < 0 || left < 0 || ![0, 1, 2].includes(saved[policy]) || ![0, 1].includes(saved[left]))
		return saved;
	const pins = [...saved];
	const open = saved[policy] === 0;
	// An unfiltered route has no Filter. A newly placed one starts at Members.
	if (open) pins[policy] = 1;
	const coversHits = !open && saved[left] === 1;
	pins[left] = coversHits ? 1 : 0;
	pins.push(open ? 0 : coversHits ? 1 : 2, open ? 0 : 1);
	return pins;
}
