import { stamp } from '../cargo';
import { poses, steps } from './dns.json';

export const dnsArt = '/machines/pallet-dns.png';

export interface DnsPose {
	pulse: number;
	bearing: -1 | 0 | 1;
	blocked: boolean;
}

/** Approach the selected contact, hold briefly, then spring back to center. */
export function dnsFrame({ pulse, bearing, blocked }: Readonly<DnsPose>): readonly number[] {
	const row = blocked ? 3 : 1 + bearing;
	if (pulse <= 0 || pulse >= 1) return poses[blocked ? 3 : 1][0];
	const stroke = Math.min(1, pulse / 0.44, (1 - pulse) / 0.34);
	const sweep = stroke * stroke * (3 - 2 * stroke);
	return poses[row][1 + Math.round(steps * sweep)];
}

export function drawDns(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	pose: Readonly<DnsPose>,
) {
	stamp(c, img, x, y, dnsFrame(pose));
}
