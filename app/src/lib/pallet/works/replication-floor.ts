import { aperture, box, stamp } from '../cargo';
import { attachments, copy, spring } from '../vault.json';
import type { ReplayScale } from '../../game/pace';
import { fps } from '../../ui/animation-rate.json';
import type { StationView } from './playback';

// Reach the stop, overshoot by two rows, then settle with a single
// smaller rebound. The empty positions use the ordinary seated jaw.
const settle = [undefined, spring[0], spring[1], undefined, spring[2]];

/** The writer's dispatch jaw uses the same socket as the receiver.
 * Its lip hides the copy on commit and again as the fiber takes over. */
export function dispatchCopy(
	c: CanvasRenderingContext2D,
	art: HTMLImageElement,
	x: number,
	y: number,
	load: StationView['outgoing'],
	screen: number,
	pace: ReplayScale,
	still: boolean,
) {
	let lift = 0;
	let reaction: (typeof spring)[number] | undefined;
	if (load?.dispatchAt !== undefined) {
		const start = pace.screenAt(load.dispatchAt);
		const end = pace.screenAt(load.until);
		const travel = Math.min(300, (end - start) / 3);
		if (travel > 0) lift = still ? 1 : Math.max(0, Math.min(1, (screen - start) / travel, (end - screen) / travel));
		const hold = end - start - 2 * travel;
		if (!still && lift === 1 && hold * fps >= (settle.length + 1) * 1000) {
			const frame = Math.floor((screen - start - travel) * fps / 1000);
			reaction = settle[frame];
		}
	}
	// Include the top of the red seal and a few rows below the lip.
	// Even two adjacent reservations expose the empty socket between them.
	const drop = reaction ? -reaction.rise : Math.round(34 * (1 - lift));
	stamp(c, art, x, y, reaction?.frame ?? attachments[1 + Math.round(4 * lift)]);
	if (!load || drop === 34) return;
	const u = x + copy[0], v = y - 16 + copy[1];
	aperture(c, u, v, 15);
	box(c, u, v + 7 + drop, load.item.key, load.item.version);
	c.restore();
}
