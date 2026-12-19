import type { JackFacing } from '../../factory/ethernet-jack';
import { socketRise } from '../../factory/floor-cable';
import type { Point } from '../../game/polyline';

export const receiverArt = '/machines/roof-receiver.png';
const pose = { right: 0, bottom: 1, left: 2, top: 3 };
const size = 40;

/** Pass the original deck endpoint so the receiver and raisedCable share
 * the optical centre. Rear plugs sit behind the wall, front plugs over it. */
export function drawReceiver(ctx: CanvasRenderingContext2D, atlasImage: HTMLImageElement, point: Point, side: JackFacing) {
	ctx.drawImage(atlasImage, size * pose[side], 0, size, size,
		Math.round(point.x) - size / 2, Math.round(point.y) - socketRise - size / 2, size, size);
}
