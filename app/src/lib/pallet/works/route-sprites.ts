import { exitFor, opposite, type Block, type Direction } from '../../game/resources/module-grid';
import { dispatchFrame, gridLoad } from './grid-cargo';
import { paintCasting, registerMachine, type gridArt } from './grid-floor';
import { halfTile } from '$lib/render/workshop-camera';

const directions = [0, 1, 2, 3] as const;
const offsets = directions.map(dir => ({
	x: (dir === 0 || dir === 3 ? 1 : -1) * halfTile.x,
	y: (dir < 2 ? 1 : -1) * halfTile.y,
}));
export const arrowWidth = 2 * halfTile.x + 4;
export const arrowHeight = 2 * halfTile.y + 6;
// The arrow runs from four steps out to two. Let its tail tuck
// slightly under the pallet so the shorter tray also meets the shaft.
const palletSteps = 4.8;
export const inletX = Math.round(palletSteps * halfTile.x);
export const inletY = Math.round(palletSteps * halfTile.y);
export const diagramWidth = 2 * (inletX + 14);
export const diagramHeight = 2 * (inletY + 15);
let sheet: HTMLCanvasElement | undefined;

// Stamp each face on the deck's half-tile lattice. The two rows are
// dark installed routes and light, outlined previews. No rotated bitmaps.
function arrowSheet() {
	const atlas = document.createElement('canvas');
	atlas.width = directions.length * arrowWidth;
	atlas.height = 2 * arrowHeight;
	const pen = atlas.getContext('2d')!;
	for (const dir of directions) {
		const step = offsets[dir];
		function inside(x: number, y: number) {
			const along = (x / step.x + y / step.y) / 2;
			const across = Math.abs(x / step.x - y / step.y) / 2;
			return (along >= -1 && along < 0.15 && across <= 0.2)
				|| (along >= 0 && along <= 1 && across <= (1 - along) * 0.8);
		}
		for (let y = -halfTile.y; y <= halfTile.y; y++) {
			for (let x = -halfTile.x; x <= halfTile.x; x++) {
				if (!inside(x, y)) continue;
				const px = dir * arrowWidth + arrowWidth / 2 + x;
				const py = arrowHeight / 2 + y - 1;
				const top = !inside(x, y - 1);
				const edge = top || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y + 1);
				for (const preview of [false, true]) {
					const row = preview ? arrowHeight : 0;
					pen.fillStyle = '#191919';
					pen.fillRect(px, row + py, 1, 3);
					pen.fillStyle = preview ? (edge ? '#343434' : '#fff') : top ? '#717171' : '#383838';
					pen.fillRect(px, row + py, 1, 1);
				}
			}
		}
	}
	return atlas;
}

export function drawArrow(ctx: CanvasRenderingContext2D, dir: Direction, x: number, y: number, preview = false) {
	sheet ??= arrowSheet();
	ctx.drawImage(sheet, dir * arrowWidth, preview ? arrowHeight : 0, arrowWidth, arrowHeight,
		x - arrowWidth / 2, y - arrowHeight / 2, arrowWidth, arrowHeight);
}

/** Keep the inlet, exits and the installed casting in one native raster. */
export function drawFilterDiagram(canvas: HTMLCanvasElement, art: Awaited<ReturnType<typeof gridArt>>,
	filter: Block, loaded: boolean, preview?: Direction) {
	const ctx = canvas.getContext('2d')!;
	const x = canvas.width / 2, y = canvas.height / 2;
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingEnabled = false;
	const inlet = opposite[filter.direction];
	const selected = exitFor(filter, loaded);
	for (const dir of directions) {
		const step = offsets[dir];
		if (dir === inlet || dir === selected || dir === preview) {
			drawArrow(ctx, dir === inlet ? filter.direction : dir, x + 3 * step.x, y + 3 * step.y,
				dir !== inlet && dir !== selected);
			if (dir === inlet && filter.match === undefined) {
				// Align the center of the visible sprite with the shaft.
				// gridLoad takes the foot, below the center in both frames.
				const foot = loaded ? 7 : 5;
				gridLoad(ctx, art.cargo, dispatchFrame(undefined, loaded),
					x + Math.sign(step.x) * inletX, y + Math.sign(step.y) * inletY + foot);
			}
		} else {
			ctx.fillStyle = '#acacac';
			for (let i = 4; i <= 8; i++) {
				ctx.fillRect(x + Math.round(i * step.x / 2) - 1, y + Math.round(i * step.y / 2) - 1, 2, 2);
			}
		}
	}
	paintCasting(ctx, art, registerMachine(filter, 0), x, y + 4);
}
