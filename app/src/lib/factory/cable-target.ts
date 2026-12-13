import type { Point } from '$lib/game/polyline';
import { project, rimEdge } from './isometric';
import { footprintRadius, type Machine } from './topology';

const [across, down] = rimEdge(1, 'right');

/** Distance to the projected footprint, in native scene pixels. */
function footprintDistance(node: Machine, point: Point) {
	const center = project(node);
	const x = Math.abs(point.x - center.x), y = Math.abs(point.y - center.y);
	const radius = footprintRadius(node.kind, node.art);
	const width = across.x * radius, height = down.y * radius;
	if (x / width + y / height <= 1) return 0;
	const t = Math.max(0, Math.min(1, (width * (width - x) + height * y) / (width * width + height * height)));
	return Math.hypot(x - width * (1 - t), y - height * t);
}

/** Shared by the cable preview and release. Tolerance stays in CSS pixels at every zoom. */
export function cableDropTarget(
	nodes: readonly Machine[], point: Point, scale: number, source: string,
	options: { directId?: string; guidedTo?: string; pointerType?: string } = {},
): Machine | undefined {
	const eligible = (node: Machine) => node.id !== source && !node.fixed &&
		(!options.guidedTo || node.id === options.guidedTo);
	// A direct sprite/socket hit takes precedence over nearby footprints. A hit on something that cannot
	// take the cable, such as the source's own sprite leaning over its neighbor, does not hide the floor under it.
	const direct = options.directId && nodes.find(node => node.id === options.directId && eligible(node));
	if (direct) return direct;
	const projected = project(point);
	const tolerance = (options.pointerType === 'touch' ? 22 : 12) / scale;
	let target: Machine | undefined, distance = Infinity, centerDistance = Infinity;
	for (const node of nodes) {
		if (!eligible(node)) continue;
		const gap = footprintDistance(node, projected);
		if (gap > tolerance) continue;
		const center = project(node);
		const fromCenter = Math.hypot(projected.x - center.x, projected.y - center.y);
		if (gap < distance || (gap === distance && (fromCenter < centerDistance ||
			(fromCenter === centerDistance && node.id < (target?.id ?? ''))))) {
			target = node;
			distance = gap;
			centerDistance = fromCenter;
		}
	}
	return target;
}
