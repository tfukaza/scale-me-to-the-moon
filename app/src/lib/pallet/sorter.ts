export const sorterArt = '/machines/pallet-switch.png';

/** The workshop projects the spindle at (x,y-16). Only the double-throw
 * lever and port pistons move. Their shutters read A (back) and B (front). */
export function drawRouter(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	side: 0 | 1,
	progress: number,
) {
	const left = x - 42,
		top = y - 57;
	// Throw the lever, dwell on the contact, then let the spring return it.
	const t = Math.max(0, Math.min(1, progress * 2.4, (1 - progress) * 3.2));
	const stroke = Math.round(8 * t * t * (3 - 2 * t));
	if (!stroke) {
		c.drawImage(img, 0, 0, 104, 82, left, top, 104, 82);
		return;
	}
	const pose = side ? 7 + stroke : 8 - stroke;
	c.drawImage(img, 0, 0, 49, 82, left, top, 49, 82);
	c.drawImage(img, 49, 69, 55, 13, left + 49, top + 69, 55, 13);
	c.drawImage(img, 104 + pose * 55, 0, 55, 69, left + 49, top, 55, 69);
}
