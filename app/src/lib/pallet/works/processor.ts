import { gridLoad, renditionFrame } from './grid-cargo';
import { stamp, tray, packet, box } from '../cargo';
import { elapsedFrames } from '../../ui/animation-frames';
import type { Mark } from './types';
import { claim } from '../status-art';
import housing, { racks, seats, die, pitch } from './processor.json';

export const processorArt = '/machines/pallet-processor.png';
// Outages dim the assembled machine without revealing the steel cap or
// cables behind the housing. One reusable native buffer fits
// the widest rack (82 px) and the highest crank (128 px above the anchor).
let layer: CanvasRenderingContext2D | undefined;
function outageLayer() {
	if (!layer) {
		const canvas = document.createElement('canvas');
		canvas.width = 84;
		canvas.height = 132;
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
	mark: Pick<Mark, 'op' | 'stage' | 'key' | 'stockKey' | 'version' | 'kitPart' | 'request' | 'inFlight'> | undefined,
	paper: HTMLImageElement,
	cargo: HTMLImageElement,
) {
	const { idle, breathe, jam, work } = housing;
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
		if (mark && phase > 0 && phase < work.length - 1) {
			const [dx, dy] = seats[phase];
			const key = mark.stockKey ?? mark.key;
			const foot = top - 16 + dy;
			// Registered front and right faces of the open hexagonal well.
			// Lower the complete item behind the lip without resizing it.
			c.save();
			c.beginPath();
			c.moveTo(u - 6, top - 88);
			c.lineTo(u + 28, top - 88);
			c.lineTo(u + 28, top - 50);
			c.lineTo(u + 18, top - 39);
			c.lineTo(u - 6, top - 39);
			c.clip();
			const load = renditionFrame(mark.inFlight);
			if (load !== undefined) gridLoad(c, cargo, load, u + dx, foot);
			else if (mark.kitPart !== undefined) box(c, u + dx, foot + 7, key, mark.version ?? 1, false, mark.kitPart);
			else if (mark.stage === 'Save receipt') claim(c, paper, u + dx, foot, Math.abs(key) % 2);
			else if (mark.op === 'read') tray(c, u + dx, foot + 7, key, mark.version ?? 1, false, false);
			else if (mark.op === 'write' || mark.op === 'copy' || mark.op === 'reply')
				box(c, u + dx, foot + 7, key, mark.version ?? 1);
			else packet(c, u + dx, foot + 5, key, !!mark.request && mark.request.operation !== 'Read');
			c.restore();
		}
		stamp(c, atlas, u, top, die[phase]);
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
