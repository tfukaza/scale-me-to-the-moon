import { paintPostgres, settledQueueShutter } from '../pallet/vault';
import { stamp } from '../pallet/cargo';
import { magazine } from '../pallet/vault.json';
import { machineSprites } from './machine-sprites';
import { deskFrames as vaultFrames, serviceSteps as steps } from './desk-stroke';
export { vaultFrames };
export { vaultArt, vaultCell } from '../pallet/vault';
export type DeskVault = NonNullable<(typeof machineSprites)[number]['vault']>;

// Placement and retirement reference the registry's old image and film
// keys. Resolve those aliases here without ever displaying another body.
export const vaultPreviews = new Map<string, DeskVault>();
export const vaultModels = new Map<string, DeskVault>();
for (const sprite of machineSprites) {
	if (!sprite.vault) continue;
	vaultPreviews.set(sprite.url, sprite.vault);
	vaultModels.set(sprite.model, sprite.vault);
}

export function drawDeskVault(c: CanvasRenderingContext2D, sheet: CanvasImageSource,
	vault: DeskVault, x: number, y: number, stroke = 0, alarm = false, waiting: number | null = 0) {
	const writing = stroke > steps + 1;
	const progress = stroke ? ((stroke - 1) % (steps + 1)) / steps : 0;
	paintPostgres(c, sheet, x, y, vault.replica, !!stroke, writing, progress, false, alarm, undefined,
		waiting === null ? null : settledQueueShutter(waiting));
	// Upgrades add sockets without elevating the carriage above its port.
	// The replica's side is reserved for the replication coupling.
	if (!vault.replica) for (let i = 0; i < vault.tier - 1; i++) {
		const top = y + magazine.offsets[i];
		stamp(c, sheet, x, top, magazine.casing);
		stamp(c, sheet, x, top, magazine.parked);
	}
}
