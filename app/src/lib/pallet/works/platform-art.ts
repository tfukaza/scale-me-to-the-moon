// Native 7:12 projection. tools/art/lunar/bake-platform.mjs registers the
// upper deck, two independently driven tools, and the shared reply socket.
export const platformArt = '/machines/pallet-platform.png';
const rows = { filter: 0, assemble: 1, store: 2, clone: 3, echo: 4 };
export type PlatformModule = keyof typeof rows | 'empty';

function tool(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	module: PlatformModule,
	phase: number,
	offline: boolean,
) {
	if (module === 'empty') return;
	const row = rows[module];
	if (offline) {
		c.drawImage(img, 256 + (row % 3) * 72, 640 + Math.floor(row / 3) * 80, 72, 80, x - 36, y - 63, 72, 80);
	} else c.drawImage(img, 80 * phase, 160 + 96 * row, 80, 96, x - 40, y - 72, 80, 96);
}

export function paintPlatform(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	left: PlatformModule,
	right: PlatformModule,
	leftPhase: number,
	rightPhase: number,
	replyPhase: number,
	offline: boolean,
) {
	c.drawImage(img, 0, offline ? 640 : 0, 256, 160, x - 128, y - 101, 256, 160);
	tool(c, img, x - 48, y - 25, left, leftPhase, offline);
	tool(c, img, x + 48, y - 25, right, rightPhase, offline);
	if (offline) c.drawImage(img, 304, 96, 48, 48, x - 24, y - 103, 48, 48);
	// The inner receiver lies 24 pixels inboard of each bay center.
	c.drawImage(img, 256, 96, 20, 20, x - 34, y - 27, 20, 20);
	c.drawImage(img, 276, 96, 20, 20, x + 14, y - 27, 20, 20);
	const reply = offline ? 0 : 1 + replyPhase;
	c.drawImage(img, 256 + (reply % 4) * 48, Math.floor(reply / 4) * 48, 48, 48, x - 24, y - 7, 48, 48);
}
