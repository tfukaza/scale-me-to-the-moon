export const stampReaderArt = '/machines/stamp-reader.png';

// Registered at the centre of the vault roof. The first strip contains
// the platen and reel. The second holds the press. The last three bands
// restore the 3D contact shadow and the teeth crossing the paper.
export function drawStampReader(
	ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number, col: number, row: number,
) {
	if (!col && !row) return;
	const left = x - 44, top = y - 48;
	ctx.drawImage(sheet, col * 88, 0, 88, 72, left, top, 88, 72);
	if (!row) return;
	ctx.drawImage(sheet, row * 88, 72, 88, 72, left, top, 88, 72);
	const sx = col * 88 + ((row - 1) % 3) * 24, sy = 144 + Math.floor((row - 1) / 3) * 32;
	ctx.drawImage(sheet, sx, sy, 24, 32, left + 42, top + 21, 24, 32);
}
