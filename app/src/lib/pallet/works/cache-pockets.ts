import type { Mark, StockItem } from '../../game/packet-mark';
import { live } from '../../game/resources/cache';
import type { EdgeRelease } from '../edge';

type Seats = readonly (StockItem | undefined)[];
const empty: Seats = [undefined, undefined];

/** Index the physical shelves once from the committed snapshots. The
 * replacement policy can move a pointer without moving either copy. */
export class CachePockets {
	readonly after: Seats;
	readonly during: Seats;
	readonly next: number;
	readonly previous: number;
	readonly slot: number;
	readonly removed?: EdgeRelease;
	readonly action: NonNullable<Mark['cacheChange']>['action'];

	constructor(m: Mark, prior?: CachePockets) {
		const { address, action, removed, capacity } = m.cacheChange!;
		this.action = action;
		const rows = m.shelf!;
		const before = prior?.after ?? empty;
		const pockets: (StockItem | undefined)[] = [undefined, undefined];
		const exposed = [before[0], before[1]];
		for (let i = 0; i < before.length; i++) {
			const item = before[i];
			if (!item) continue;
			const keep = rows.find(row => row.code === item.code);
			if (keep) pockets[i] = keep;
			else {
				exposed[i] = undefined;
				if (removed?.code === item.code) this.removed = { slot: i, item };
			}
		}
		for (const row of rows) {
			if (pockets.includes(row)) continue;
			pockets[pockets[0] ? 1 : 0] = row;
		}
		this.after = pockets;
		this.during = action === 'fill' || action === 'purge' ? exposed : pockets;
		this.slot = action === 'hit' || action === 'fill' ? pockets.findIndex(row => row?.code === address) : -1;
		this.next = rows.length === capacity ? pockets.indexOf(rows[0]) : -1;
		this.previous = prior?.next ?? -1;
	}

	/** The detent travels only when a hit changes the replacement order.
	 * At idle the tab retires if a passive expiry opens up space. */
	pointer(time: number, active: boolean, progress: number) {
		if (this.next < 0) return 0;
		if (active && (this.action === 'fill' || this.action === 'purge')) return 0;
		for (const row of this.after) if (row?.expires !== undefined && !live(row.expires, time)) return 0;
		if (!active || this.previous < 0 || this.next === this.previous) return 1 + 8 * this.next;
		return 1 + Math.round(8 * (this.next ? progress : 1 - progress));
	}
}
