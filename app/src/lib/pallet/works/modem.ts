import { cranePose, opticalSignal } from '../../factory/lunar-crane';
import { stamp } from '../cargo';
import type { Point } from '../../game/polyline';
import rigs from './modem.json';
import { atOffset, groundOffset, type WorldPoint, type WorkshopCamera } from './workshop-camera';

export const modemArt = '/machines/pallet-modem.png';

// The same capstan carries fewer whole truss bays near a camera edge.
// The selected span never depends on the destination or its service time.
export function rigFor({ x, y }: Point) {
	for (let i = rigs.length - 1; i > 0; i--) {
		const rig = rigs[i];
		if (rig.reach + 1 <= x && rig.clearance + 2 <= y) return rig;
	}
	return rigs[0];
}

export function turntable(camera: WorkshopCamera, base: WorldPoint) {
	const anchor = camera.anchor(base);
	const rig = rigFor(anchor);
	const [u, v] = rig.bearing;
	const bearing = camera.anchor(atOffset(base, u, v, 0));
	return { rig, bearing };
}

export function modemPose(screen: number, still: boolean) {
	return Math.round(cranePose(screen, still) / 2);
}

export function modem(art: HTMLImageElement, camera: WorkshopCamera, base: WorldPoint) {
	const { rig, bearing: { x, y } } = turntable(camera, base);
	const origin = y - groundOffset;
	return {
		// The two drop cables must clear the tiles at the landing.
		west: x + rig.drop[4] + rig.drop[2] + 5,
		// Lay the continuing pair behind the deck. The last rows of all
		// nine slewing poses settle on this same pair in model space.
		drop(c: CanvasRenderingContext2D, side: number, skirt: number, limit: number) {
			const [left, top, w, h, u, v] = rig.drop;
			const begin = origin + v + skirt;
			const end = Math.min(c.canvas.height, begin + 185, limit + skirt);
			const fade = Math.min(88, end - begin);
			// Both jackets disappear into shadow below the overhang.
			for (let py = begin; py < end; py++) {
				c.globalAlpha = Math.min(1, (end - py) / fade);
				c.drawImage(art, left, top + ((py - begin) % h), w, 1, x + u + side, py, w, 1);
			}
			c.globalAlpha = 1;
		},
		paint(c: CanvasRenderingContext2D, screen: number, still: boolean, sent: number, returned: number) {
			const pose = modemPose(screen, still);
			stamp(c, art, x, y, rig.frames[pose]);
			if (still) return;
			const [outbound, inbound] = rig.paths[pose];
			// Measured ingress and delivery light separate glass cores. The
			// pulse is a transient on the modem, never another network hop.
			opticalSignal(c, inbound, x, origin, y, sent / 540, false);
			opticalSignal(c, outbound, x, origin, y, 1 - returned / 540, true);
		},
	};
}
