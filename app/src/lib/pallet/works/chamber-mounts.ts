import type { Point } from '../../game/polyline';
import { atOffset, halfTile, WorkshopCamera, type WorldPoint } from './workshop-camera';

// The sockets sit on the four-tile host. The two side positions advance
// along opposite deck axes to reach the same forward socket.
const seats = [[-1, 1], [1, -1], [1, 1]] as const;
const pitch = halfTile.x * 2;
export const crossHeight = 4;
export const toolCenter = 18;
export const tierRise = 88;
const stage = 9;
const roller = 15;

function snap(camera: WorkshopCamera, at: WorldPoint): Point {
	const { x, y } = camera.project(at);
	// Inverting a saved position can be a fraction of an ulp below a tie.
	return { x: Math.round(x + 1e-8), y: Math.round(y + 1e-8) };
}

export function registerChambers(camera: WorkshopCamera, base: WorldPoint) {
	return seats.map(([u, v]) => {
		const pivot = atOffset(base, u, v, stage);
		const position = snap(camera, pivot);
		const cross = snap(camera, atOffset(pivot, 0, 0, crossHeight));
		// Each step advances one projected column along a deck axis.
		// The outgoing half of a side tool and the incoming half of the
		// front tool overlap. Sample them from their common world line.
		const point = (axisZ: boolean, step: number) =>
			snap(camera, atOffset(pivot, axisZ ? 0 : step / pitch, axisZ ? step / pitch : 0, roller));
		const path = (axisZ: boolean) => Array.from({ length: 73 }, (_, i) => point(axisZ, i - pitch));
		return { pivot, position, cross, point, path };
	});
}

export type ChamberSeats = ReturnType<typeof registerChambers>;
const local = new WorkshopCamera({ w: 0, h: 0 });
export const seatsAt = (anchor: Point) => registerChambers(local, local.feet(anchor));
export const mounts = seatsAt({ x: 0, y: 0 }).map(s => s.position);

// The stand-alone press and the Echo shortcut use the same contact plane.
export function chamberPoint(x: number, y: number, axisZ: boolean, step: number) {
	return { x: x + (axisZ ? -step : step), y: y - roller + Math.round(halfTile.y * step / halfTile.x) };
}
