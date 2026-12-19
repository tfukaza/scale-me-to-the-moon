import { box, boxSeat, stamp } from '../cargo';
import { groundOffset } from '$lib/render/workshop-camera';
import type { BucketTrace } from './bucket-trace';
import { gridLoad, renditionFrame } from './grid-cargo';
import type { Mark } from './types';
import frames from './bucket.json';

export const bucketArt = '/machines/pallet-bucket.png';

const shelf = -3;
const intake = 22;
const lastJaw = frames.left.length - 1;

function stroke(t: number, first: number, last: number) {
	const p = Math.max(0, Math.min(1, (t - first) / (last - first)));
	return p * p * (3 - 2 * p);
}

function hoistFoot(p: number, replacing: boolean) {
	// Clear the upper sill before reusing the same shaft from below.
	if (replacing && p < 0.34) return shelf - Math.round(44 * stroke(p, 0.13, 0.34));
	return intake - Math.round((intake - shelf) * stroke(p, replacing ? 0.34 : 0, 0.78)
		+ stroke(p, 0.72, 0.81) - stroke(p, 0.81, 0.94));
}

function driveShoe(c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, lane: number, foot: number) {
	const dog = frames.dogs[lane], shift = foot - shelf;
	const base = y - groundOffset;
	const top = dog[5] + shift, bottom = top + dog[3];
	c.save();
	c.beginPath();
	for (const [u, from, height] of frames.slots[lane]) {
		const first = Math.max(top, from);
		const last = Math.min(bottom, from + height);
		if (first < last) c.rect(x + u, base + first, 1, last - first);
	}
	c.clip();
	stamp(c, art, x, y + shift, dog);
	c.restore();
}

/** Draw cargo inside the drum's two cutaways. The lower sill hides the
 * incoming edge and the spring jaws close in front of the seated object. */
function stored(c: CanvasRenderingContext2D, cargo: HTMLImageElement, m: Mark, x: number, y: number) {
	const reel = renditionFrame(m.request, m.op === 'write' || m.product !== undefined);
	if (reel !== undefined) gridLoad(c, cargo, reel, x, y - boxSeat);
	else box(c, x, y, m.stockKey ?? m.key, m.version ?? 1, m.product === 'encoded');
}

export function bucketFloor(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number,
	bucket: Pick<BucketTrace, 'stored' | 'showing' | 'leaving' | 'progress'>, reduced: boolean,
	cargo: HTMLImageElement,
) {
	stamp(c, art, x, y, frames.body[0]);
	const base = y - groundOffset;
	for (let i = 0; i < 2; i++) {
		const m = reduced ? bucket.stored[i] : bucket.showing[i];
		if (m) {
			const p = reduced ? 1 : bucket.progress[i];
			const center = x + (i ? 24 : -24);
			const previous = p < 1 ? bucket.leaving[i] : undefined;
			const archiving = previous && p < 0.34;
			const foot = hoistFoot(p, !!previous);
			c.save();
			c.beginPath();
			for (let u = -12; u < 12; u++) {
				const slope = Math.round((u + 0.5) * (i ? -14 : 14) / 24);
				// Top and bottom sills follow the same projected axis.
				c.rect(center + u, base - 37 + slope, 1, 39);
			}
			c.clip();
			stamp(c, art, center, y + foot - boxSeat, frames.hoists[i]);
			stored(c, cargo, archiving ? previous : m, center, base + foot);
			c.restore();
		}
	}
	stamp(c, art, x, y, frames.rim[0]);
	for (let i = 0; i < 2; i++) {
		const m = reduced ? bucket.stored[i] : bucket.showing[i];
		const p = reduced ? 1 : bucket.progress[i];
		const release = p < 1 && bucket.leaving[i] ? 1 - stroke(p, 0, 0.13) : 0;
		const grip = m ? Math.round(lastJaw * (release + stroke(p, 0.58, 0.91))) : 0;
		stamp(c, art, x, y, (i ? frames.right : frames.left)[grip]);
		const signal = m ? m === bucket.stored[i] && p >= 0.85 ? 2 : 1 : 0;
		stamp(c, art, x, y, frames.latches[3 * i + signal]);
		if (m) driveShoe(c, art, x, y, i, hoistFoot(p, !!bucket.leaving[i] && p < 1));
	}
}
