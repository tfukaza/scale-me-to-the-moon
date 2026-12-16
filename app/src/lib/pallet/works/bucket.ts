import { box, stamp } from '../cargo';
import { groundOffset } from './workshop-camera';
import type { BucketTrace } from './bucket-trace';
import frames from './bucket.json';

export const bucketArt = '/machines/pallet-bucket.png';

/** Draw cargo inside the drum's two cutaways. The lower sill hides the
 * incoming edge and the spring jaws close in front of the seated object. */
export function bucketFloor(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, bucket: BucketTrace, reduced: boolean,
) {
	stamp(c, art, x, y, frames.body[0]);
	const base = y - groundOffset;
	for (let i = 0; i < 2; i++) {
		const m = bucket.showing[i];
		if (m) {
			const p = reduced ? 1 : bucket.progress[i];
			const center = x + (i ? 24 : -24);
			const lift = Math.min(1, p / 0.72);
			const settle = p < 0.72 ? 0 : Math.sin(Math.PI * (p - 0.72) / 0.28);
			const foot = 22 - Math.round(25 * lift * lift * (3 - 2 * lift) + settle);
			c.save();
			c.beginPath();
			for (let u = -12; u < 12; u++) {
				const lip = Math.round((u + 0.5) * (i ? -14 : 14) / 24);
				c.rect(center + u, base - 38, 1, 40 + lip);
			}
			c.clip();
			const previous = bucket.leaving[i];
			if (previous && lift < 1) {
				const exit = -3 - Math.round(36 * lift * lift * (3 - 2 * lift));
				box(c, center, base + exit, previous.stockKey ?? previous.key, previous.version ?? 1, previous.product === 'encoded');
			}
			box(c, center, base + foot, m.stockKey ?? m.key, m.version ?? 1, m.product === 'encoded');
			c.restore();
		}
	}
	stamp(c, art, x, y, frames.rim[0]);
	for (let i = 0; i < 2; i++) {
		const p = reduced ? 1 : bucket.progress[i];
		const grip = bucket.showing[i] ? 1 + Math.min(4, Math.floor(p * 5)) : 0;
		stamp(c, art, x, y, (i ? frames.right : frames.left)[grip]);
	}
}
