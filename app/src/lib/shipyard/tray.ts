export const trayArt = '/machines/shipyard.png';
export const queueRefusalMs = 100;

export function tray(c: CanvasRenderingContext2D, img: CanvasImageSource, n: number, x: number, y: number) {
	c.drawImage(img, (n % 8) * 56, Math.floor(n / 8) * 64, 56, 64, x - 28, y - 42, 56, 64);
}

// The three gauges show waiting, not requests already in service.
// Only an actual rejection trips the red spring.
export function magazine(
	c: CanvasRenderingContext2D,
	img: CanvasImageSource,
	x: number,
	y: number,
	queue: number,
	sinceRefusal: number,
	reduced: boolean,
) {
	const stack = queue > 6 ? 3 : queue > 2 ? 2 : Number(queue > 0);
	const pose = sinceRefusal >= queueRefusalMs ? 0 : reduced ? 1 : 1 + Math.floor(Math.max(0, sinceRefusal - 40) / 15);
	if (stack || pose) tray(c, img, 36 + stack + 4 * pose, x, y - 10);
}
