import type { LightSample } from '../../factory/cable-pulse';
import type { Point } from '../../game/polyline';
import { feeder } from './modem.json';

/** From the actual plug to the winding drum and down the public fiber.
 * Only expose the fiber on the beam and jib, between the two housings.
 * Keep those covered samples in the measured trip, including on a cut. */
export function modemLead(plug: Point, pivot: Point, path: readonly number[]) {
	const points: LightSample[] = [{ x: plug.x, y: plug.y, hidden: true }];
	function segment(x: number, y: number, hidden = false, raised = true) {
		const prev = points[points.length - 1];
		const dx = x - prev.x, dy = y - prev.y;
		const distance = Math.round(Math.hypot(dx, dy));
		for (let i = 1; i <= distance; i++) {
			points.push({
				x: prev.x + Math.round(dx * i / distance),
				y: prev.y + Math.round(dy * i / distance),
				hidden, raised, thin: true,
			});
		}
	}
	for (let i = 0; i < feeder.length; i++)
		segment(pivot.x + feeder[i][0], pivot.y + feeder[i][1], i === 0);
	for (let i = 0; i < path.length; i += 2)
		segment(pivot.x + path[i], pivot.y + path[i + 1], i === 0);
	return points;
}
