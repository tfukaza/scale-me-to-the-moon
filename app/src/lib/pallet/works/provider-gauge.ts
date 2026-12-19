import { groundOffset } from '$lib/render/workshop-camera';

export const providerArt = '/machines/provider-gauge.png';
const retrySteps = 12;

/** Place on the worker's deck anchor. Piston height shows current
 * reservations. The front flag follows the refusal interval independently. */
export function drawProvider(
	c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number,
	used: number, limit: number, retry?: number,
) {
	if (limit <= 0) return;
	const tubes = Math.min(3, limit);
	const raised = used < limit ? Math.max(0, Math.floor(used * tubes / limit)) : tubes;
	const left = x + 24, top = y - groundOffset - 44;
	c.drawImage(img, raised * 56, (tubes - 1) * 48, 56, 48, left, top, 56, 48);
	if (retry !== undefined) {
		const tick = Math.max(1, Math.min(retrySteps, Math.ceil(retry * retrySteps)));
		c.drawImage(img, (tick - 1) * 56, 144, 56, 48, left, top, 56, 48);
	}
}
