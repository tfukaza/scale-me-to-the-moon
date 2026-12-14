import { stamp } from '../cargo';
import type { Mark } from './types';
import drawer from './case.json';
import { frames, ghosts } from './parts.json';
import { coupled, tags } from './joints.json';

export const caseArt = '/machines/pallet-case.png';

/** A centered cutaway of the actual delivery. With no delivery, the unlit
 * drawer displays a complete reference kit. The shared stamp subtracts 16
 * art pixels from its mount, so compensate once for all registered layers. */
export function openCase(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	joints: HTMLImageElement,
	x: number,
	y: number,
	mark: Mark | undefined,
	assembly: boolean,
	phase: number,
	saved = false,
) {
	const center = Math.round(x);
	const datum = Math.round(y) + drawer.offset + 16;
	const step = Math.max(0, Math.min(5, Math.floor(phase)));
	stamp(c, sheet, center, datum, drawer.case);
	if (!assembly) {
		const contents = (saved && mark?.stored) || mark;
		const slip = contents?.slip;
		for (let i = 0; i < drawer.sockets.length; i++) {
			const [dx, dy] = drawer.sockets[i];
			const via = slip?.bays[i]?.via ?? 'missing';
			if (!slip) {
				stamp(c, parts, center + dx, datum + dy, frames[i][5]);
			} else if (via === 'missing') {
				const old = contents?.stale?.includes(i);
				if (old || !saved) stamp(c, sheet, center + dx, datum, old ? drawer.reject : drawer.empty);
				stamp(c, parts, center + dx, datum + dy, old ? frames[i][step] : ghosts[i]);
			} else {
				stamp(c, sheet, center + dx, datum, drawer[via]);
				stamp(c, parts, center + dx, datum + dy, frames[i][step]);
			}
		}
		return;
	}

	// Each mount has its own group of three nests. The center takes the
	// assembled unit. Incompatible parts remain separate on either side,
	// even if the join ALSO produced a valid unit for this mount.
	const pairs = mark?.assemblies;
	for (let key = 0; key < 2; key++) {
		const middle = 1 + key * 3;
		const [dx, dy] = drawer.sockets[middle];
		let connected = false;
		if (pairs)
			for (const pair of pairs) {
				if (pair.left !== key) continue;
				if (pair.right === key) {
					connected = true;
					continue;
				}
				for (let side = 0; side < 2; side++) {
					const [u, v] = drawer.sockets[middle + side * 2 - 1];
					stamp(c, sheet, center + u, datum, drawer.reject);
					stamp(c, parts, center + u, datum + v, frames[side ? 2 : 4][step]);
					stamp(c, joints, center + u, datum + v, tags[side ? pair.right : pair.left]);
				}
			}
		if (connected) {
			stamp(c, sheet, center + dx, datum, drawer.good);
			stamp(c, joints, center + dx, datum + dy, coupled[key][step]);
		} else {
			if (pairs) stamp(c, sheet, center + dx, datum, drawer.empty);
			stamp(c, parts, center + dx, datum + dy - 27, ghosts[4]);
			stamp(c, joints, center + dx, datum + dy - 14, tags[key]);
			stamp(c, parts, center + dx, datum + dy, ghosts[2]);
		}
	}
}
