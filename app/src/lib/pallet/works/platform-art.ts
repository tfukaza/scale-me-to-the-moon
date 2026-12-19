// The service press and local hardware mounts share these fittings.
export const platformArt = '/machines/pallet-platform.png';
export const supportArt = '/machines/pallet-support.png';
export const fittingArt = '/machines/pallet-fittings.png';

// The two service wells and the jaws share the same roller-plane pivot.
// The last row of the fittings sheet holds both world-axis views.
export function paintHoist(c: CanvasRenderingContext2D, sheet: HTMLImageElement,
	x: number, y: number, axisZ: boolean, pose: number) {
	c.drawImage(sheet, (Number(axisZ) * 16 + pose) * 36, 224, 36, 36, x - 18, y - 18, 36, 36);
}
