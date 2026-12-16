import type { LogTrace } from './log-trace';
import { machineColumn } from '../../factory/machine-cycle';
import type { ReplayPace } from './replay-pace';
import { elapsedFrames } from '../../ui/animation-frames';
import { stamp } from '../cargo';
import logPaper from './log-paper.json';

export const logArt = '/machines/pallet-log.png';

// The 96×64 holder occupies the lower center of the 136×132 reel cell.
function frame(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, index: number) {
	c.drawImage(img, (index % 6) * 96, Math.floor(index / 6) * 64, 96, 64, x - 48, y - 64, 96, 64);
}

/** The two physical pockets track append identities, not the current
 * reader offset. Taking a copy lifts the original and seats it again.
 * Only expiry retracts it behind the lip. */
export function logFloor(
	c: CanvasRenderingContext2D,
	reel: HTMLImageElement,
	file: HTMLImageElement,
	x: number,
	y: number,
	log: LogTrace,
	screen: number,
	pace: ReplayPace,
	reduced: boolean,
) {
	const elapsed = log.events.length ? screen - pace.screenAt(log.events[0].at) : Infinity;
	const active = elapsed >= 0 && elapsed < 600 && screen < pace.length;
	let motor = false;
	let green = 0;
	let red = log.skipped;
	if (active) {
		for (const event of log.events) {
			if (event.entry < 1 || event.entry > 2) continue;
			const bit = 1 << (event.entry - 1);
			if (event.action === 'skip' || event.action === 'expire') red |= bit;
			else motor = true;
			if (event.action === 'pickup') green |= bit;
		}
	}
	// Feed the edit once, then stop the capstan until the reader returns.
	// A resumed reader pulls a copy. Skipping leaves the sheet in the file.
	const hold = log.waiting;
	const heldFor = hold ? Math.max(0, screen - pace.screenAt(hold.at)) : 0;
	let pose = reduced ? (motor ? 3 : 0) : machineColumn(motor ? elapsed : screen, motor);
	let stop = 0;
	if (hold) {
		// End on the same closed shoe at which the subsequent pickup starts.
		motor = true;
		pose = reduced ? 3 : machineColumn(Math.min(300, heldFor), true);
		stop = reduced ? 6 : Math.min(6, 1 + elapsedFrames(heldFor));
	} else if (log.skipped) stop = 7;
	else if (green && !reduced) {
		for (let i = 0; i < Math.min(2, log.entries.length); i++) {
			const entry = log.entries[i];
			if (entry.op === 'wait' && entry.until === log.events[0].at) {
				motor = elapsed < 300;
				pose = motor ? machineColumn(300 + elapsed, true) : machineColumn(screen, false);
				stop = Math.max(0, 4 - elapsedFrames(elapsed));
			}
		}
	}
	c.drawImage(reel, pose * 136, motor ? 132 : 0, 136, 132, x - 68, y - 132, 136, 132);
	frame(c, file, x, y - 28, 22 + stop);
	frame(c, file, x, y, 0);
	for (let i = 0; i < Math.min(2, log.entries.length); i++) {
		const mark = log.entries[i];
		const slot = mark.log!.entry - 1;
		if (slot < 0 || slot > 1) continue;
		const age = screen - pace.screenAt(mark.at);
		let height = 4;
		if (!reduced && screen < pace.length) {
			height = Math.min(4, Math.floor(Math.max(0, age) / 70));
			if (green & (1 << slot)) height += Math.round(3 * Math.sin((Math.PI * elapsed) / 600));
		}
		stamp(c, file, x, y, logPaper[slot][height]);
	}
	if (active && !reduced && elapsed < 360) {
		for (const event of log.events) {
			if (event.action !== 'expire' || event.entry < 1 || event.entry > 2) continue;
			stamp(c, file, x, y, logPaper[event.entry - 1][4 - Math.floor(elapsed / 72)]);
		}
	}
	frame(c, file, x, y, 1);
	for (let slot = 0; slot < 2; slot++) {
		if (red & (1 << slot)) frame(c, file, x, y, 20 + slot);
		else if (green & (1 << slot)) frame(c, file, x, y, 18 + slot);
	}
}
