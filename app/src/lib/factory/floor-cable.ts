import { polylineLength, type Point } from '../game/polyline';
import { cableCurve } from './ethernet-jack';
import { mountRise } from './floor-exhaust';

// Routing and editing live on the floor. Both plugs meet the centerline of
// the pedestal wall. Only the light travels down the sagging optical core.
export const socketRise = mountRise / 2;
interface Fiber {
	mounts: Point[];
	pts: Point[];
	length: number;
}
const installed = new WeakMap<readonly Point[], Fiber>();
export function raisedCable(points: readonly Point[]) {
	const cached = installed.get(points);
	if (cached) return cached;
	const mounts = points.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) - socketRise }));
	const pts = cableCurve(mounts);
	const fiber = { mounts, pts, length: polylineLength(pts) };
	installed.set(points, fiber);
	return fiber;
}
