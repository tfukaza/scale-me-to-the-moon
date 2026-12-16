import { atOffset, halfTile, type Foundation, type WorkshopCamera } from './workshop-camera';
import type { Fitted, Socket } from './types';

// Breaker spans one tile along the rack's right wall and protrudes half
// a tile. Its front plate, the contact shadow and the target share a foot.
const width = 3 * halfTile.x + 1, height = 3 * halfTile.y + 22;
const clip = 'polygon(0 33%, 66% 0, 100% 16%, 100% 65%, 33% 100%, 0 82%)';

export function powerTap(camera: WorkshopCamera, base: Foundation, host: Fitted['host'], sockets: readonly Socket[]) {
	if (!host?.power || !sockets.some((s) => s.powerZones)) return;
	const { id, zone } = host.power;
	if (zone !== 'A' && zone !== 'B') return;
	const index = sockets.findIndex((s) => s.pad === base.pad && s.powerZones?.includes(zone));
	const zones = sockets[index]?.powerZones;
	const next = zones ? (zones.indexOf(zone) + 1) % zones.length : -1;
	const title = id + ' power · zone ' + zone + (zones ? ' · switch to zone ' + zones[next] : ' · fixed');
	const front = camera.project(atOffset(base, 2, 0, 0));
	return {
		index, next, title, zone, width, height, clip,
		x: Math.round(front.x) - 2 * halfTile.x, y: Math.round(front.y) - 2 * halfTile.y - 20,
	} as const;
}
export type PowerTap = NonNullable<ReturnType<typeof powerTap>>;

const cases: HTMLCanvasElement[] = [];
const letters = {
	A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
	B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
};

// Native art, cached for both lever positions and power states. Project
// the enamel letter and breaker along the metal face, including the slope.
function breaker(zone: 'A' | 'B', fixed: boolean, off: boolean) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const c = canvas.getContext('2d')!;
	const slope = (dx: number) => Math.round(dx * halfTile.y / halfTile.x);
	const dark = '#0c1520';
	const enamel = off ? '#343c48' : zone === 'A' ? '#286564' : '#604a80';
	const light = off ? '#a0a09b' : zone === 'A' ? '#80dfc8' : '#d1adf3';
	const letter = letters[zone];
	for (let x = 0; x < width; x++) {
		const y = x < 12 ? 14 + slope(x) : 14 - slope(x - 24);
		const top = slope(Math.abs(x - 24));
		function strip(at: number, length: number, ink: string) {
			c.fillStyle = ink;
			c.fillRect(x, at, 1, length);
		}
		strip(y + 18, 4, '#06101ac0');
		strip(top, y + 20 - top, dark);
		if (!x || x === width - 1) continue;
		strip(top + 1, y - top - 1, '#697b80');
		if (x >= 9 && x < 25) {
			const rib = 11 - slope(x - 9);
			strip(rib, 2, '#293747');
			strip(rib, 1, '#95aaa9');
			strip(rib + 4, 2, '#293747');
			strip(rib + 4, 1, '#95aaa9');
		}
		strip(y, 1, '#a9b7b0');
		strip(y + 17, 2, '#40505d');
		if (x < 12) {
			strip(y + 1, 15, '#334350');
			if (x >= 3 && x <= 9) for (let i = 4; i <= 12; i += 4) strip(y + i, 2, dark);
			continue;
		}
		strip(y + 2, 15, enamel);
		if (x >= 14 && x < 19) {
			strip(y + 3, 13, dark);
			// Fixed supply gets a riveted cap. Only a live choice has a lever.
			const cap = fixed ? 8 : zone === 'A' ? 4 : 11;
			strip(y + cap, 4, fixed ? '#677482' : '#a9b7b0');
			strip(y + cap, 1, fixed ? '#85929a' : '#ebe6d5');
		}
		if (x >= 22 && x < 32) {
			strip(y - 3, 2, off ? '#532f37' : light);
			for (let row = 0; row < letter.length; row++)
				if (letter[row][(x - 22) >> 1] === '1') strip(y + 2 + 2 * row, 2, off ? '#bbbdb8' : '#f1edd9');
		}
	}
	return canvas;
}

export function paintPowerTap(c: CanvasRenderingContext2D, tap: PowerTap, off: boolean) {
	const fixed = tap.index < 0;
	const key = Number(tap.zone === 'B') + Number(fixed) * 2 + Number(off) * 4;
	const art = cases[key] ??= breaker(tap.zone, fixed, off);
	const alpha = c.globalAlpha;
	c.globalAlpha = 1;
	c.drawImage(art, tap.x, tap.y);
	c.globalAlpha = alpha;
}
