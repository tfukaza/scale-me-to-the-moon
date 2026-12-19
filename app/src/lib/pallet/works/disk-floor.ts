import { coresPerLevel } from '../../factory/connection-pool';
import type { DiskFrame, MountedDisks } from './mounted-disks';
import { groundOffset } from '$lib/render/workshop-camera';

export const diskArt = '/machines/mounted-disk.png';

export interface DiskMount {
	log: MountedDisks;
	sheet: HTMLImageElement;
	pad: number;
}

// The drive on a local blade and the one in a volume cradle share a
// read head. A network wait or a retry on an empty rack cannot spin it.
function stroke(log: MountedDisks, frame: DiskFrame, now: number, reduced: boolean, lane?: number) {
	const visit = log.active(now, frame.pad, lane);
	if (!visit || visit.pod !== frame.pod || visit.start === undefined || visit.end === undefined) return 0;
	return reduced ? 5 : 2 + Math.min(7, Math.floor(8 * (now - visit.start) / (visit.end - visit.start)));
}

function stamp(c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number, row: number, col: number) {
	c.drawImage(sheet, col * 104, row * 112, 104, 112, x - 52, y - groundOffset - 80, 104, 112);
}

export function paintVolume(c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	log: MountedDisks, now: number, reduced: boolean) {
	const state = log.at(now);
	if (!state?.volume) return stamp(c, sheet, x, y, 5, 0);
	stamp(c, sheet, x, y, Number(state.rows.length > 0),
		state.pad === undefined ? 1 : stroke(log, state, now, reduced));
}

export function paintWriter(c: CanvasRenderingContext2D, mount: DiskMount, x: number, y: number,
	group: string, pod: number, unit: number, now: number, reduced: boolean) {
	const frame = mount.log.at(now, group);
	if (!frame || frame.pod !== pod || frame.pad !== mount.pad) return;
	if (unit > 0) {
		// Only the first blade has a disk or volume coupling. Each extra
		// blade displays its two assigned CPU lanes, even on overlapping
		// reads. The eight service phases map to four piston positions.
		const first = unit * coresPerLevel;
		const pose = frame.phase !== 'ready' ? 25 :
			Math.floor(stroke(mount.log, frame, now, reduced, first) / 2) +
			5 * Math.floor(stroke(mount.log, frame, now, reduced, first + 1) / 2);
		return stamp(c, mount.sheet, x, y, 6 + Math.floor(pose / 10), pose % 10);
	}
	stamp(c, mount.sheet, x, y, frame.volume ? 4 : 2 + Number(frame.rows.length > 0),
		frame.phase === 'ready' ? stroke(mount.log, frame, now, reduced) : 1);
}
