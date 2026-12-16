import type { Pose } from './floor-motion';
import type { DotStyle, TrafficPlayback } from './traffic-playback';
import { mountRise } from './floor-exhaust';
import { crateStamp } from './lunar-crates';
import { elapsedFrames } from '../ui/animation-frames';
import { liftFrames } from './machine-cycle';

export const handoffSheet = '/machines/handoff.png';
const strips = new WeakMap<HTMLImageElement, Map<DotStyle, HTMLCanvasElement>>();
export function handoffStamp(image: HTMLImageElement, style: DotStyle) {
	let palette = strips.get(image);
	if (!palette) {
		palette = new Map();
		strips.set(image, palette);
	}
	let strip = palette.get(style);
	if (!strip) {
		strip = crateStamp(image, style, 24 * 40, 40);
		palette.set(style, strip);
	}
	return strip;
}

type Occupancy = ReturnType<TrafficPlayback['occupancy']>;

/** One travelling pallet per machine. The catch at frame 9 holds a waiting
 * load at deck height. A cleared wait can descend without a press stroke. */
export class Handoff {
	x = 0;
	y = 0;
	frame = 0;
	style: DotStyle = 'request';
	private firstFrame = -Infinity;
	private waiting = false;
	private last = -Infinity;

	update(clock: number, still: boolean, load: Occupancy, demo = false) {
		const processing = demo || !!(load?.serving || load?.passed || load?.rejected);
		const waiting = !!load?.waiting && !processing;
		const style = load?.rejected
			? 'rejected'
			: waiting
				? 'waiting'
				: (load?.service ? load.service.kind === 'read' : load?.reply)
					? 'reply'
					: load?.service?.kind === 'background'
						? 'background'
						: 'request';
		if (clock < this.last || still) {
			this.firstFrame = -Infinity;
			this.waiting = false;
		}
		this.last = clock;
		if (still) {
			this.frame = waiting ? 9 : processing ? 13 : 0;
			this.style = style;
			return;
		}
		const tick = elapsedFrames(clock);
		let frame = tick - this.firstFrame;
		if (this.waiting && frame >= 9) {
			frame = waiting ? 9 : processing ? 10 : 18;
			this.waiting = waiting;
			this.firstFrame = tick - frame;
		}
		if (frame >= liftFrames) {
			frame = 0;
			this.firstFrame = processing || waiting ? tick : -Infinity;
			this.style = style;
			this.waiting = waiting;
		} else if (this.waiting && processing) {
			// A quick service can finish while the pallet is still rising.
			this.waiting = false;
		}
		this.frame = frame;
	}
}

export function updateHandoff(pose: Pose, playback: TrafficPlayback, clock: number, still: boolean, demo = false) {
	const n = pose.node;
	const { model, lift, art } = n.sprite;
	// Keep purpose-built conveyors and elevators in charge of their cargo.
	if (lift || model === 'rabbitmq' || art === 'client' || art === 'node-mount' || n.cluster?.kind === 'socket') return;
	const h = (pose.handoff ??= new Handoff());
	const rails = model.startsWith('postgresql');
	h.x = Math.round(n.x) - 52 - (rails ? 20 : 0);
	h.y = Math.round(n.y) - mountRise - 12 - (rails ? 12 : 0);
	h.update(clock, still, playback.occupancy(n.id), demo);
	return h;
}

export function paintHandoff(ctx: CanvasRenderingContext2D, image: HTMLImageElement, h: Handoff) {
	ctx.drawImage(handoffStamp(image, h.style), h.frame * 40, 0, 40, 40, h.x, h.y, 40, 40);
}
