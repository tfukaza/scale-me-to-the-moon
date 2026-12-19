export const memoryArt = '/machines/pod-memory.png';

// The cam shows the installed lifetime in milliseconds. An empty socket
// leaves the original registration mark on the program plate visible.
export function drawMemory(
	c: CanvasRenderingContext2D,
	img: CanvasImageSource,
	x: number,
	y: number,
	ageMs: number,
	clip = false,
	held = false,
) {
	const cam = ageMs === 1000 ? 0 : ageMs === 5000 ? 1 : ageMs === 30000 ? 2 : -1;
	const stop = clip ? 4 + cam + (held ? 4 : 0) : cam;
	if (stop >= 0) c.drawImage(img, stop * 78, 0, 78, 65, x - 39, y - 43, 78, 65);
}
