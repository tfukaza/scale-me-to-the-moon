import { boxSeat, traySeat } from './cargo';
import type { Point } from '../game/polyline';
import { groundOffset, type WorldPoint, type WorkshopCamera } from './works/workshop-camera';
import atlas from './vault.json';

// The atlas stores native offsets from the machine's feet. Contact points
// for loose cargo are bottom centre. Keep all offsets relative to one pivot.

function offset([x, y]: readonly number[], seat = 0): Point {
	return { x, y: y - groundOffset + seat };
}

export const waitingDock = offset(atlas.apron.center, traySeat);
export const shelfSeats = atlas.pockets.map(pocket => offset(pocket, boxSeat));
export const copyPort = offset(atlas.copy);
const receiver = offset(atlas.positions[0].table);

// Register once on a move or resize. Drawer windows, their masks and the
// carried boxes move together. The second and third lanes share a press
// design but each one has its own cargo and a different elevation.
export function vaultMounts(pivot: Point) {
	const place = (point: Point) => ({ x: pivot.x + point.x, y: pivot.y + point.y });
	return {
		pivot,
		receiver: place(receiver),
		apron: place(waitingDock),
		dispatch: place(copyPort),
		shelves: shelfSeats.map(place),
		drawers: atlas.magazine.offsets.map(dy => {
			const x = pivot.x, y = pivot.y + dy;
			return {
				x, y,
				slots: atlas.magazine.pockets.map(({ center, runs }) => ({
					x: x + center[0], y: y - groundOffset + center[1] + boxSeat, runs,
				})),
			};
		}),
	};
}

export function registerVault(camera: WorkshopCamera, base: WorldPoint) {
	return vaultMounts(camera.anchor(base));
}

export type VaultMounts = ReturnType<typeof vaultMounts>;

export function postgresPads(pads: readonly { name: string; kind: string }[]) {
	const hasPostgres = pads.some((pad) => pad.name === 'PostgreSQL');
	return pads.map(
		(pad) => /^PostgreSQL\b/.test(pad.name) || (hasPostgres && pad.kind === 'replica' && pad.name === 'Replica'),
	);
}
