import { vaultRoofHeight } from '../vault-mounts';
import type { DiskBankTrace } from './disk-bank';
import { atOffset, groundOffset, halfTile, type WorkshopCamera, type WorldPoint } from '$lib/render/workshop-camera';

export const driveArt = '/machines/owner-drive.png';

// A four-seat tray occupies the flat equipment room of the vault. The
// disks sit clockwise at the ends of their arcs, starting on the right.
const seats = [[0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5]];
const layerRise = 24;
const pivotY = 36;

/** Leave the whole rear drive frame visible, including the queue flag. */
export function driveHeadroom(bank?: DiskBankTrace) {
	if (!bank?.disks.length) return 0;
	const rise = Math.floor((bank.disks.length - 1) / seats.length) * layerRise;
	return groundOffset + vaultRoofHeight + rise + (bank.disks.length > 1 ? 2 * halfTile.y : 0) + pivotY;
}

export function diskTray(camera: WorkshopCamera, base: WorldPoint, bank: DiskBankTrace) {
	return placeDrives(camera, bank, (id, count) => {
		const [u, v] = count === 1 ? [0, 0] : seats[id % seats.length];
		const height = vaultRoofHeight + Math.floor(id / seats.length) * layerRise;
		return atOffset(base, u, v, height);
	});
}

function placeDrives(camera: WorkshopCamera, bank: DiskBankTrace, mount: (id: number, count: number) => WorldPoint) {
	const positions = camera.sprites(bank.disks.map((state, id) => ({
		id, state, at: mount(id, bank.disks.length), footprint: { width: 1, depth: 1, height: 24 },
	})));
	const tier = bank.destination ? 2 : 0;
	return (ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, still: boolean) => {
		for (const { part: { state }, anchor } of positions) {
			// A stopped frame retains both the engaged head and the waiting
			// flag. Only a measured reservation can drive the spindle.
			const phase = still ? 2 : Math.min(3, Math.floor(state.progress * 4));
			const frame = state.activity === 'idle' ? 0 : (state.activity === 'read' ? 1 : 5) + phase;
			const row = tier + Number(state.queued);
			ctx.drawImage(sheet, frame * 36, row * 48, 36, 48, anchor.x - 18, anchor.y - pivotY, 36, 48);
		}
	};
}
