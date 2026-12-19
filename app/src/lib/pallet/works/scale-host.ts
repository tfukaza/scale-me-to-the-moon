import reader from './host-memory.json';
export const windowArt = '/machines/host-memory.png';
export type MemoryPose = 'cold' | 'fetching' | 'blue' | 'orange' | 'loaded' | 'expired' | 'open' | 'sharing';
const windows = new Map(reader.labels.map((label, i) => [label, i]));

// One physical socket, one installed workload. Every fleet view loads the
// same sheet and uses scaleHostFrame below for the chosen state and lease.
export const hostArt = {
	api: '/machines/api-host.png',
	render: '/machines/renderer-host.png',
} as const;

// The mesh already includes the tile and both retaining pins. The only
// anchor is WorkshopCamera.pixel(groundCenter), even on a full rack.
const offsets = {
	disabled: 0,
	empty: 1,
	warm: 2,
	ready: 3,
	offline: 4,
	unavailable: 5,
	starting: 6,
	warming: 12,
	busy: 18,
	overload: 30,
} as const;
export type ScaleHostPhase = keyof typeof offsets;

const frames = Array.from(
	{ length: 84 },
	(_, i) => [(i % 14) * 48, Math.floor(i / 14) * 48, 48, 48, -24, -32] as const,
);

function pose(phase: ScaleHostPhase, progress: number, reduced: boolean) {
	const framesInPhase =
		phase === 'busy' || phase === 'overload' ? 12 : phase === 'starting' || phase === 'warming' ? 6 : 1;
	const t = reduced ? 0.5 : Math.max(0, Math.min(1, progress));
	const step = Math.min(framesInPhase - 1, Math.floor(t * framesInPhase));
	return offsets[phase] + step;
}

export function scaleHostFrame(phase: ScaleHostPhase, reserved: boolean, progress: number, reduced: boolean) {
	return frames[(reserved ? 42 : 0) + pose(phase, progress, reduced)];
}

export function scaleHost(
	c: CanvasRenderingContext2D,
	img: CanvasImageSource,
	x: number,
	y: number,
	phase: ScaleHostPhase,
	reserved: boolean,
	progress: number,
	reduced: boolean,
	role?: keyof typeof hostArt,
	glass?: CanvasImageSource,
	memory?: MemoryPose,
) {
	const index = pose(phase, progress, reduced);
	const [sx, sy, width, height, dx, dy] = frames[(reserved ? 42 : 0) + index];
	c.drawImage(img, sx, sy, width, height, x + dx, y + dy, width, height);

	if (!role || !glass || !memory || (index !== offsets.ready && index < offsets.busy)) return;
	// The live head shadows this fitting. Select its registered crop
	// from the exact assembled CPU pose, including the reservation pins.
	const cell =
		(role === 'render' ? 50 : 0) +
		(reserved ? 25 : 0) +
		(index === offsets.ready ? 0 : 1 + index - offsets.busy);
	const patch = reader.frames[cell * reader.labels.length + windows.get(memory)!];
	c.drawImage(glass, patch * 20, 0, 20, 24, x - 10, y + (role === 'render' ? -13 : -19), 20, 24);
}
