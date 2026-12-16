import { stamp } from '../cargo';
import { elapsedFrames } from '../../ui/animation-frames';
import type { Mark } from './types';
import { racks, work, read, receipt, idle, breathe, jam, pitch } from './processor.json';

export const processorArt = '/machines/pallet-processor.png';

// Outages dim the assembled machine without revealing the steel cap or
// cables behind the housing. One reusable native buffer fits
// the widest rack (82 px) and the highest crank (123 px above the anchor).
let layer: CanvasRenderingContext2D | undefined;
function outageLayer() {
	if (!layer) {
		const canvas = document.createElement('canvas');
		canvas.width = 84;
		canvas.height = 128;
		layer = canvas.getContext('2d')!;
		layer.imageSmoothingEnabled = false;
		layer.fillStyle = '#101d2a';
	}
	layer.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
	return layer;
}

/** The crank follows one actual service stroke. A rejected input trips the
 * relief flap only when the current stroke is clear. All heights share a head. */
export function processor(
	target: CanvasRenderingContext2D,
	atlas: HTMLImageElement,
	x: number,
	y: number,
	tier: number,
	screenMs: number,
	progress: number | undefined,
	failed: boolean,
	reduced: boolean,
	mark: Pick<Mark, 'op' | 'stage'> | undefined,
) {
	const stack = Math.min(racks.length, Math.max(1, tier)) - 1;
	const c = failed && target.globalAlpha < 1 ? outageLayer() : target;
	const u = c === target ? x : c.canvas.width / 2;
	const v = c === target ? y : c.canvas.height;
	stamp(c, atlas, u, v, racks[stack]);
	const top = v - stack * pitch;
	if (progress === undefined) {
		// Brief pressure release near the end of the idle cycle.
		const rest = failed ? jam : !reduced && elapsedFrames(screenMs) % 230 >= 212 ? breathe : idle;
		stamp(c, atlas, u, top, rest);
	} else {
		const phase = reduced ? 12 : Math.min(work.length - 1, Math.floor(progress * work.length));
		stamp(c, atlas, u, top, work[phase]);
		const patch = mark?.stage === 'Save receipt' ? receipt[phase] : mark?.op === 'read' ? read[phase] : null;
		if (patch) stamp(c, atlas, u, top, patch);
	}
	if (c === target) return;
	const light = target.globalAlpha;
	c.globalCompositeOperation = 'source-atop';
	c.globalAlpha = 1 - light;
	c.fillRect(0, 0, c.canvas.width, c.canvas.height);
	c.globalAlpha = 1;
	c.globalCompositeOperation = 'source-over';
	target.globalAlpha = 1;
	target.drawImage(c.canvas, x - u, y - v);
	target.globalAlpha = light;
}
