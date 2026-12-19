import type { Point } from '$lib/game/polyline';
import { project, rimEdge, unproject } from './isometric';
import { cableDirection, cableMismatch, footprintRadius, type Connection, type Machine } from './topology';

export interface CablePolicy {
	issue?: (from: string, to: string, replace?: Connection) => string;
	/** Free-build floors let players install a mismatched cable and see it fail. */
	allowMismatch?: boolean;
	reject?: (reason: string) => void;
}

/** Use the same ordered endpoints for the direction hint, snap and installation. */
export function cableProposal(
	anchor: Machine | undefined, target: Machine | undefined, installed: ReadonlyMap<string, unknown>,
	edit?: { end: 'source' | 'destination'; link: Connection } | null,
	policy?: CablePolicy, guidedTo?: string,
) {
	if (!anchor || !target || anchor.id === target.id || target.fixed || (guidedTo && target.id !== guidedTo)) return;
	const [from, to] = edit?.end === 'source' ? cableDirection(target, anchor) : cableDirection(anchor, target);
	const id = from.id + '>' + to.id;
	const replacing = edit?.link[0] === from.id && edit.link[1] === to.id;
	const duplicate = installed.has(id) && !replacing;
	const issue = duplicate ? 'These machines are already connected.'
		: policy?.issue?.(from.id, to.id, edit?.link) ?? cableMismatch(from, to);
	return { from, to, id, issue, allowed: !duplicate && (!issue || !!policy?.allowMismatch) };
}

const [across, down] = rimEdge(1, 'right');

/** Distance to the projected footprint, in native scene pixels. */
function footprintDistance(node: Machine, point: Point) {
	const center = project(node);
	if (node.span) {
		const p = unproject(point);
		const halfX = node.span.width / 2, halfY = node.span.height / 2;
		if (Math.abs(p.x - node.x) <= halfX && Math.abs(p.y - node.y) <= halfY) return 0;
		let nearest = Infinity;
		for (const side of ['right', 'bottom', 'left', 'top'] as const) {
			const [from, to] = rimEdge(halfX, side, halfY);
			const x = point.x - center.x - from.x, y = point.y - center.y - from.y;
			const dx = to.x - from.x, dy = to.y - from.y;
			const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy)));
			nearest = Math.min(nearest, Math.hypot(x - t * dx, y - t * dy));
		}
		return nearest;
	}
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
