/** Seven columns, two independent sequences in one native-size film. */
export function lifeUrl(model: string, size?: number) {
	return '/machines/life/' + model + (size ? '-' + size : '') + '.png';
}
export function lifeAlpha(frame: number) {
	return frame < 2 ? (frame + 1) / 3 : frame > 16 ? (21 - frame) / 5 : 1;
}
export function paintLife(
	ctx: CanvasRenderingContext2D,
	image: HTMLImageElement,
	frame: number,
	x: number,
	y: number,
) {
	const w = image.width / 7,
		h = image.height / 3;
	const alpha = ctx.globalAlpha;
	ctx.globalAlpha *= lifeAlpha(frame);
	ctx.drawImage(image, (frame % 7) * w, Math.floor(frame / 7) * h, w, h, Math.round(x), Math.round(y), w, h);
	ctx.globalAlpha = alpha;
}
