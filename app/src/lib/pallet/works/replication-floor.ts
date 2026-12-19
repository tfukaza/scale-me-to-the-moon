import { pixelDigits } from '../../factory/traffic-playback';
import { aperture, box, boxSeat, stamp } from '../cargo';
import { attachments, spring } from '../vault.json';
import type { VaultMounts } from '../vault-mounts';
import type { ReplayScale } from '../../game/pace';
import { fps } from '../../ui/animation-rate.json';
import type { StationView } from './playback';

// Reach the stop, overshoot by two rows, then settle with a single
// smaller rebound. The empty positions use the ordinary seated jaw.
const settle = [undefined, spring[0], spring[1], undefined, spring[2]];

// The press either follows the continuous lift or recoils against a
// spring stop. Reuse the registered spring frames even during a seek.
export function dispatchPose(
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
	return reaction ?? lift;
}

export function dispatchFrame(pose: ReturnType<typeof dispatchPose>) {
	return typeof pose === 'number' ? attachments[1 + Math.round(4 * pose)] : pose.frame;
}

/** The writer's dispatch jaw uses the same socket as the receiver.
 * Its lip hides the copy on commit and again as the fiber takes over. */
export function dispatchCopy(
	c: CanvasRenderingContext2D,
	art: HTMLImageElement,
	mounts: VaultMounts,
	load: StationView['outgoing'],
	screen: number,
	pace: ReplayScale,
	still: boolean,
) {
	const pose = dispatchPose(load, screen, pace, still);
	// Include the top of the red seal and a few rows below the lip.
	// Even two adjacent reservations expose the empty socket between them.
	const drop = typeof pose === 'number' ? Math.round(34 * (1 - pose)) : -pose.rise;
	stamp(c, art, mounts.pivot.x, mounts.pivot.y, dispatchFrame(pose));
	if (!load || drop === 34) return;
	const { x: u, y: v } = mounts.dispatch;
	aperture(c, u, v, 15);
	box(c, u, v + boxSeat + drop, load.item.key, load.item.version, false, load.item.kitPart);
	c.restore();
}

// A small inspection plate next to the physical record. Paint it only
// while paused, within this building's depth pass. Versions are neutral
// even when they differ. A public read may accept either one.
export function editionPlate(c: CanvasRenderingContext2D, mounts: VaultMounts, station: StationView, key: number) {
	const index = station.exposedRow(key);
	const seat = mounts.shelves[index];
	if (!seat) return;
	const version = station.exposedShelf[index].version;
	if (!Number.isSafeInteger(version) || version < 0) return;
	const value = String(version);
	const x = seat.x + 15, y = seat.y - 17;
	const w = 14 + value.length * 8;
	const ink = c.fillStyle;
	c.fillStyle = '#0d181f';
	c.fillRect(x - 5, y + 6, 6, 4);
	c.fillRect(x, y, w, 16);
	c.fillStyle = '#a4b9bb';
	c.fillRect(x - 4, y + 7, 5, 2);
	c.fillRect(x + 1, y + 1, w - 2, 1);
	c.fillRect(x + 1, y + 14, w - 2, 1);
	c.fillStyle = '#fbf1d5';
	c.fillRect(x + 3, y + 5, 2, 6);
	c.fillRect(x + 7, y + 5, 2, 6);
	c.fillRect(x + 5, y + 11, 2, 2);
	pixelDigits(c, value, x + 12, y + 3, 2);
	c.fillStyle = ink;
}
