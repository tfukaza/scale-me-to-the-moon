import motion from './chamber-motion.json';
import type { ChamberTarget } from './chamber-targets';
import type { Bay } from './module-trace';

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

// A motor stroke includes the return to the home stop. A consecutive job
// can therefore start without jumping across the housing. Cell zero is
// the common housing and the remaining cells are native tool poses.
export function motorPose(tool: keyof typeof motion, start: number, end: number, screen: number) {
	const t = end > start ? Math.max(0, Math.min(1, (screen - start) / (end - start))) : 0;
	// Clone reads first and stamps second, so reversing its descent
	// would repeat the copy. Its baked sequence already returns home.
	const position = tool === 'clone' ? t : 1 - Math.abs(2 * t - 1);
	return Math.round((motion[tool].front[0].length - 2) * position);
}

function layer(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, cell: number[]) {
	const [sx, sy, w, h, dx, dy] = cell;
	c.drawImage(img, sx, sy, w, h, x + dx, y + dy, w, h);
}

export function paintChamber(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	axisZ: boolean,
	tool: keyof typeof chambers,
	phase: number,
	route: PlatformRoute | 'solo' | 'soloB',
	front: boolean,
	screen: number,
	motor?: Bay['motor'],
	target?: ChamberTarget,
) {
	const surface = front ? target?.front : target?.rear;
	const key = tool === 'router' ? route : tool;
	// A fibre pulse can outlast the switch stroke. Park the selected
	// arm without retracting the other receiver on a two-output switch.
	const selected = key === 'a' || key === 'b' || key === 'soloB';
	if (key !== 'unwired' && phase < 6 && (selected || (motor && phase > 0))) {
		const cells = motion[key][front ? 'front' : 'back'][Number(axisZ)];
		const sweep = motor ? motorPose(key, motor.start, motor.end, screen) : phase ? motorPose(key, 0, 2, 1) : 0;
		if (surface) {
			for (let i = 0; i < 2; i++) {
				const cell = cells[i ? 1 + sweep : 0];
				if (cell) surface[i].at(img, cell[0], cell[1], cell[2], cell[3], cell[4], cell[5]);
				else surface[i].clear();
			}
		}
		layer(c, img, x, y, cells[0]);
		if (cells.length > 1) layer(c, img, x, y, cells[1 + sweep]);
		return;
	}
	const row = chambers[tool] + (tool !== 'router' ? 0 : route === 'unwired' ? 3
		: route === 'solo' ? 0 : route === 'soloB' ? 1 : routes[route]);
	const sx = 104 * (phase + (front ? 7 : 0)), sy = 112 * (row + (axisZ ? 8 : 0));
	if (surface) {
		surface[0].at(img, sx, sy, 104, 112, -52, -80);
		surface[1].clear();
	}
	c.drawImage(
		img,
		sx,
		sy,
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
) {
	if (module === 'empty') return;
	const row = rows[module];
	if (offline) {
		c.drawImage(img, 256 + (row % 3) * 72, 640 + Math.floor(row / 3) * 80, 72, 80, x - 36, y - 63, 72, 80);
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
) {
	c.drawImage(img, 0, offline ? 640 : 0, 256, 160, x - 128, y - 101, 256, 160);
	paintTool(c, img, x - 48, y - 25, left, leftPhase, offline, leftRoute);
	paintTool(c, img, x + 48, y - 25, right, rightPhase, offline, rightRoute);
	if (offline) c.drawImage(img, 304, 96, 48, 48, x - 24, y - 103, 48, 48);
	const reply = offline ? 0 : 1 + replyPhase;
	c.drawImage(img, 256 + (reply % 4) * 48, Math.floor(reply / 4) * 48, 48, 48, x - 24, y - 7, 48, 48);
}
