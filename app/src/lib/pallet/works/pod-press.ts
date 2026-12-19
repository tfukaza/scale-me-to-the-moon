import { elapsedFrames } from '../../ui/animation-frames';
import { stamp } from '../cargo';
import type { Cohort } from './calendar-replay';
import { closeIndex } from './fleet-trace';
import type { Playback } from './playback';
import { base, signals, motion } from './pod-press.json';

export const podPressArt = '/machines/pod-press.png';
export const pressFrame = base;
/** Use the same closed hour for the visible head and its hit mask. */
export function pressHour(play: Playback, pad: number, now: number) {
	if (play.fleet) return play.fleet.active.current;
	const rows = play.receipt.fitted?.[pad]?.pressHistory;
	return rows?.[closeIndex(rows, now)];
}
export const pressHead = (row: Cohort | undefined, screen: number, reduced: boolean) =>
	!row?.served ? motion[0] : motion[1 + (reduced ? 3 : elapsedFrames(screen) % (motion.length - 1))];

/** The paired heads represent the working pool. The interlock concerns
 * the next pair, so a red bar can coexist with ongoing deliveries. */
export function drawPodPress(c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number,
	row: Cohort | undefined, screen: number, reduced: boolean) {
	stamp(c, art, x, y, base);
	stamp(c, art, x, y, pressHead(row, screen, reduced));
	if (row) stamp(c, art, x, y, row.pending ? signals.pending : row.warming ? signals.warming : signals.ready);
}
