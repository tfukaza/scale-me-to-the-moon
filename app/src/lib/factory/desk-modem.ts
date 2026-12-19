import { modem, modemPose, modemViews } from '../pallet/works/modem';
import { halfTile, WorkshopCamera } from '../pallet/works/workshop-camera';
import type { Direction } from '../game/resources/module-grid';

export { modemArt, modemClearance } from '../pallet/works/modem';

// These floors already project their mounts. Let the service-floor camera
// place the bearing and the two strands relative to a local origin.
const camera = new WorkshopCamera({ w: 0, h: 0 });
// A single-jack desk reserves one tile. Seat the middle of the
// two-tile adapter's inside face on that existing socket.
export const adapterInset = halfTile;
const insets = [halfTile, { x: -halfTile.x, y: halfTile.y }, { x: -halfTile.x, y: -halfTile.y }, { x: halfTile.x, y: -halfTile.y }];
export const adapterInsetAt = (turn: Direction) => insets[turn];
export const modemBounds = modemViews.map(({ frames }) => ({
	left: Math.min(...frames.map(f => f[4])),
	top: Math.min(...frames.map(f => f[5])),
	right: Math.max(...frames.map(f => f[4] + f[2])),
	bottom: Math.max(...frames.map(f => f[5] + f[3])),
}));
const origin = { u: 0, v: 0, z: 0 };

export function deskModem(image: HTMLImageElement) {
	const turns: readonly Direction[] = [0, 1, 2, 3];
	const rigs = turns.map(turn => modem(image, camera, origin, turn));
	return {
		drop(c: CanvasRenderingContext2D, x: number, y: number, screen: number, still: boolean, turn: Direction = 0) {
			rigs[turn].drop(c, x, y, modemPose(screen, still));
		},
		paint(c: CanvasRenderingContext2D, x: number, y: number, screen: number, still: boolean, turn: Direction = 0,
			sent = Infinity, returned = Infinity) {
			c.save();
			c.translate(x, y);
			rigs[turn].paint(c, screen, still, sent, returned);
			c.restore();
		},
	};
}
