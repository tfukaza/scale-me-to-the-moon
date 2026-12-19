import { animationFrameMs, elapsedFrames } from '../../ui/animation-frames';
import type { ReplayScale } from '../../game/pace';
import { stamp } from '../cargo';
import type { Fitted } from './types';
import { chart } from './task-machine.json';

// A roll can receive hundreds of writes between display frames. Keep the
// cam turning through successive impressions instead of jumping to the
// record count modulo eight. An isolated impression gets one revolution.
// The controller and score still see every individual recorded reply.
export const paperTurn = 16 * animationFrameMs;
const turn = paperTurn;
export class PaperRoll {
	private readonly strokes: { start: number; end: number }[] = [];
	private cursor = -1;

	constructor(private readonly pace?: ReplayScale) {}

	add(at: number) {
		const start = this.pace?.screenAt(at) ?? at;
		const prior = this.strokes.at(-1);
		if (prior && start <= prior.end) {
			// Once the pawl has passed the last tooth, a new impression
			// engages the next revolution before this one stops.
			if (start >= prior.end - 2 * animationFrameMs) prior.end += turn;
			return;
		}
		this.strokes.push({ start, end: start + turn });
	}

	pose(now: number, still: boolean) {
		const screen = this.pace?.screenAt(now) ?? now;
		while (this.cursor >= 0 && this.strokes[this.cursor].start > screen) this.cursor--;
		while (this.cursor + 1 < this.strokes.length && this.strokes[this.cursor + 1].start <= screen) this.cursor++;
		const stroke = this.strokes[this.cursor];
		if (!stroke || screen >= stroke.end) return 0;
		return still ? 5 : 1 + Math.floor(elapsedFrames(screen - stroke.start) / 2) % 8;
	}
}

// Bind to the actual owner. A sidecar moves with the serving Pod, while
// the host agent keeps a separate spool through a rack reshuffle.
export function logRolls(host: NonNullable<Fitted['host']>, pace?: ReplayScale) {
	const rolls = new Map<number, PaperRoll>();
	for (const [at, slot] of host.prints ?? []) {
		let roll = rolls.get(slot);
		if (!roll) rolls.set(slot, roll = new PaperRoll(pace));
		roll.add(at);
	}
	return rolls;
}

const lens = [0, 0, 1, 2, 3, 3, 4, 5, 5];
export function drawCollector(c: CanvasRenderingContext2D, plinth: CanvasImageSource, scope: HTMLImageElement,
	x: number, y: number, installed: boolean, interrupted: boolean, pose: number) {
	const recording = installed && !interrupted && pose > 0;
	const plate = !installed ? 0 : interrupted ? chart.length - 1 : 1 + pose;
	stamp(c, plinth, x, y, chart[plate]);
	const w = scope.width / 6, h = scope.height / 3;
	c.drawImage(scope, recording ? lens[pose] * w : 0, recording ? h : 0, w, h, x - w / 2, y - h, w, h);
}
