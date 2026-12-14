import type { Pose } from './floor-motion';
import type { Exhaust } from './floor-exhaust';
import { nodeOffsets } from './lunar-atlas.json';

export const liftSheet = '/machines/lifts.png';

// Cell addresses shared by canvas and GPU. The ground bracket stays
// fixed across tiers while the moving carrier docks with the upper story.
export function liftBed(pose: Pose) {
	const { tier, lift } = pose.node.sprite;
	if (lift === 'nodejs') return 48 + tier - 1;
	return tier > 1 ? 52 + tier - 1 : -1;
}
export function liftHead(pose: Pose) {
	return (pose.node.sprite.lift === 'nodejs' ? 0 : 24) + pose.strokeFrame;
}
export function liftOffset(pose: Pose) {
	const sprite = pose.node.sprite;
	return sprite.lift === 'nodejs' ? nodeOffsets[sprite.tier - 1] : -sprite.rise;
}

function liftPart(ctx: CanvasRenderingContext2D, image: HTMLImageElement, cell: number, x: number, y: number) {
	ctx.drawImage(image, (cell % 6) * 136, Math.floor(cell / 6) * 132, 136, 132, x - 68, y - 100, 136, 132);
}
export function drawExhaust(ctx: CanvasRenderingContext2D, image: HTMLImageElement, exhaust: Exhaust, dx = 0, dy = 0) {
	for (const puff of exhaust.stamps) {
		if (puff.cell < 0) continue;
		ctx.drawImage(
			image,
			(puff.cell % 8) * 64,
			Math.floor(puff.cell / 8) * 96,
			64,
			96,
			puff.x - 32 + dx,
			puff.y - 87 + dy,
			64,
			96
		);
	}
}

// Both the review catalog and live machines keep the moving heads on
// the same tier mounts throughout a complete lift and return stroke.
export function paintMachine(
	ctx: CanvasRenderingContext2D,
	pose: Pose,
	x: number,
	y: number,
	sheet: HTMLImageElement,
	film?: HTMLImageElement
) {
	const n = pose.node;
	const w = sheet.width / 6,
		h = sheet.height / 3;
	const col = pose.frame % 6,
		row = Math.floor(pose.frame / 6);

	if (row === 1 && n.sprite.lift && film) {
		const bed = liftBed(pose);
		if (bed >= 0) liftPart(ctx, film, bed, x, y);
		liftPart(ctx, film, liftHead(pose), x, y + liftOffset(pose));
	} else ctx.drawImage(sheet, col * w, row * h, w, h, x - 68, y - 100 - n.sprite.rise, w, h);
}
