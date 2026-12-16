// Native 7:12 projection. tools/art/lunar/bake-platform.mjs registers the
// upper deck, two independently driven tools, and the shared reply socket.
export const platformArt = '/machines/pallet-platform.png';
const rows = { filter: 0, assemble: 1, store: 2, clone: 3, echo: 4, router: 5 };
const routes = { a: 0, b: 1, both: 2 };
export type PlatformRoute = keyof typeof routes | 'unwired';
export type PlatformModule = keyof typeof rows | 'empty';

// Each tool has two native views and two depth passes. Insert the measured
// load between the back wall and the near cheek of the housing.
export const couplingArt = '/machines/pallet-coupling.png';
export const supportArt = '/machines/pallet-support.png';
export const fittingArt = '/machines/pallet-fittings.png';
export const chamberArt = '/machines/pallet-cutaway.png';
export const chambers = { filter: 0, assemble: 1, clone: 2, router: 3, store: 7 } as const;
export function paintChamber(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	axisZ: boolean,
	tool: keyof typeof chambers,
	phase: number,
	route: PlatformRoute,
	front: boolean,
) {
	const row = chambers[tool] + (tool !== 'router' ? 0 : route === 'unwired' ? 3 : routes[route]);
	c.drawImage(
		img,
		104 * (phase + (front ? 7 : 0)),
		112 * (row + (axisZ ? 8 : 0)),
		104,
		112,
		x - 52,
		y - 80,
		104,
		112,
	);
}

function paintTool(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	module: PlatformModule,
	phase: number,
	offline: boolean,
	route: PlatformRoute,
	copyPhase: number,
) {
	if (module === 'empty') return;
	const row = rows[module];
	if (offline) {
		c.drawImage(img, 256 + (row % 3) * 72, 640 + Math.floor(row / 3) * 80, 72, 80, x - 36, y - 63, 72, 80);
	} else if (module === 'clone' && copyPhase) {
		c.drawImage(img, 80 * (copyPhase - 1), 1408, 80, 96, x - 40, y - 72, 80, 96);
	} else if (module === 'router') {
		// A mounted switch without a lead has both contacts parked.
		if (route === 'unwired') c.drawImage(img, 400, 48, 80, 96, x - 40, y - 72, 80, 96);
		else c.drawImage(img, 80 * phase, 800 + 96 * routes[route], 80, 96, x - 40, y - 72, 80, 96);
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
	leftRoute: PlatformRoute = 'both',
	rightRoute: PlatformRoute = 'both',
	copyPhase = 0,
) {
	c.drawImage(img, 0, offline ? 640 : 0, 256, 160, x - 128, y - 101, 256, 160);
	paintTool(c, img, x - 48, y - 25, left, leftPhase, offline, leftRoute, 0);
	paintTool(c, img, x + 48, y - 25, right, rightPhase, offline, rightRoute, copyPhase);
	if (offline) c.drawImage(img, 304, 96, 48, 48, x - 24, y - 103, 48, 48);
	// The inner receiver lies 24 pixels inboard of each bay center.
	c.drawImage(img, 256, 96, 20, 20, x - 34, y - 27, 20, 20);
	c.drawImage(img, 276, 96, 20, 20, x + 14, y - 27, 20, 20);
	const reply = offline ? 0 : 1 + replyPhase;
	c.drawImage(img, 256 + (reply % 4) * 48, Math.floor(reply / 4) * 48, 48, 48, x - 24, y - 7, 48, 48);
}
