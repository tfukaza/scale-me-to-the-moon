import type { NodeDef, EdgeDef, PortSpec, PortSideRef } from './types';

const GRID_SPACING = 20;
const DEFAULT_NODE_WIDTH = 160;
const DEFAULT_NODE_HEIGHT = 120;

/** Effective rendered width × height — honors NodeDef.containerSize. */
export function getNodeDims(node: NodeDef): { width: number; height: number } {
	return node.containerSize ?? { width: DEFAULT_NODE_WIDTH, height: DEFAULT_NODE_HEIGHT };
}

export type PortSide = 'left' | 'right' | 'top' | 'bottom';

export function snapToGrid(value: number, gridSize: number = GRID_SPACING): number {
	return Math.round(value / gridSize) * gridSize;
}

/**
 * Determine which side of each node a port should be on,
 * based on the relative position of the connected node.
 * If mostly horizontal → left/right, if mostly vertical → top/bottom.
 */
export function assignPortSide(
	fromNode: { x: number; y: number },
	toNode: { x: number; y: number },
): { fromSide: PortSide; toSide: PortSide } {
	const dx = toNode.x - fromNode.x;
	const dy = toNode.y - fromNode.y;

	if (Math.abs(dx) > Math.abs(dy)) {
		// Mostly horizontal
		return dx > 0
			? { fromSide: 'right', toSide: 'left' }
			: { fromSide: 'left', toSide: 'right' };
	} else {
		// Mostly vertical (or equal)
		return dy > 0
			? { fromSide: 'bottom', toSide: 'top' }
			: { fromSide: 'top', toSide: 'bottom' };
	}
}

/** Get the fixed coordinate and range of grid-aligned slots for a port side. */
function sideSlots(
	node: NodeDef,
	side: PortSide,
): { fixed: 'x' | 'y'; fixedValue: number; varying: 'x' | 'y'; min: number; max: number } {
	const dims = getNodeDims(node);
	const hw = dims.width / 2;
	const hh = dims.height / 2;
	switch (side) {
		case 'right':
			return { fixed: 'x', fixedValue: node.x + hw, varying: 'y', min: node.y - hh, max: node.y + hh };
		case 'left':
			return { fixed: 'x', fixedValue: node.x - hw, varying: 'y', min: node.y - hh, max: node.y + hh };
		case 'bottom':
			return { fixed: 'y', fixedValue: node.y + hh, varying: 'x', min: node.x - hw, max: node.x + hw };
		case 'top':
			return { fixed: 'y', fixedValue: node.y - hh, varying: 'x', min: node.x - hw, max: node.x + hw };
	}
}

interface PortAssignment {
	edgeId: string;
	end: 'from' | 'to';
	side: PortSide;
	/** The coordinate of the peer node used to sort ports so wires don't cross */
	peerSortValue: number;
}

export interface PortInfo {
	x: number;
	y: number;
	side: PortSide;
}

/**
 * Resolve a declarative PortSpec to a world-space PortInfo on a given node.
 * Used to pre-place ports declared in `node.ports` before default
 * distribution runs over the remaining edges.
 */
export function resolvePortSpec(node: NodeDef, spec: PortSpec): PortInfo {
	const dims = getNodeDims(node);
	const hw = dims.width / 2;
	const hh = dims.height / 2;
	if (spec.kind === 'inside') {
		return { x: node.x + spec.x, y: node.y + spec.y, side: spec.side };
	}
	if (spec.kind === 'corner') {
		switch (spec.corner) {
			case 'tl': return { x: node.x - hw, y: node.y - hh, side: 'top' };
			case 'tr': return { x: node.x + hw, y: node.y - hh, side: 'top' };
			case 'bl': return { x: node.x - hw, y: node.y + hh, side: 'bottom' };
			case 'br': return { x: node.x + hw, y: node.y + hh, side: 'bottom' };
		}
	}
	if (spec.kind === 'proxy') {
		// Proxy resolution happens at edge build time, not here. The Phase 5.1
		// kind is defined; the resolver is wired up in Phase 5.2. For now,
		// fall through to the node's center (visually broken but type-safe).
		return { x: node.x, y: node.y, side: 'right' };
	}
	// kind === 'side'
	const align = spec.align ?? 0;
	switch (spec.side) {
		case 'left':   return { x: node.x - hw, y: node.y + align, side: 'left' };
		case 'right':  return { x: node.x + hw, y: node.y + align, side: 'right' };
		case 'top':    return { x: node.x + align, y: node.y - hh, side: 'top' };
		case 'bottom': return { x: node.x + align, y: node.y + hh, side: 'bottom' };
	}
}

/**
 * Compute world-space port positions and sides for all edges.
 * Returns a map keyed by "${edgeId}-from" and "${edgeId}-to".
 *
 * Edges that reference a declared port via `fromPortId` / `toPortId` are
 * resolved against `node.ports[portId]` and skip default distribution.
 * Remaining edges are distributed evenly along their assigned side.
 */
export function computePortPositions(
	nodes: NodeDef[],
	edges: EdgeDef[],
): Map<string, PortInfo> {
	const nodeMap = new Map(nodes.map((n) => [n.id, n]));
	const result = new Map<string, PortInfo>();

	// Step 0: Resolve declared ports first. Remember which (edgeId, end)
	// pairs are resolved so default distribution skips them.
	const resolved = new Set<string>();
	const sideOverride = new Map<string, PortSideRef>();
	for (const edge of edges) {
		const fromNode = nodeMap.get(edge.from);
		const toNode = nodeMap.get(edge.to);
		if (!fromNode || !toNode) continue;
		if (edge.fromPortId && fromNode.ports?.[edge.fromPortId]) {
			const info = resolvePortSpec(fromNode, fromNode.ports[edge.fromPortId]);
			result.set(`${edge.id}-from`, info);
			resolved.add(`${edge.id}-from`);
			sideOverride.set(`${edge.id}-from`, info.side);
		}
		if (edge.toPortId && toNode.ports?.[edge.toPortId]) {
			const info = resolvePortSpec(toNode, toNode.ports[edge.toPortId]);
			result.set(`${edge.id}-to`, info);
			resolved.add(`${edge.id}-to`);
			sideOverride.set(`${edge.id}-to`, info.side);
		}
	}

	// Step 1: Assign sides and collect port assignments grouped by (nodeId, side)
	const groups = new Map<string, PortAssignment[]>();

	for (const edge of edges) {
		const fromNode = nodeMap.get(edge.from);
		const toNode = nodeMap.get(edge.to);
		if (!fromNode || !toNode) continue;

		const { fromSide, toSide } = assignPortSide(fromNode, toNode);

		const fromKey = `${edge.from}:${fromSide}`;
		const toKey = `${edge.to}:${toSide}`;

		if (!resolved.has(`${edge.id}-from`)) {
			if (!groups.has(fromKey)) groups.set(fromKey, []);
			groups.get(fromKey)!.push({
				edgeId: edge.id,
				end: 'from',
				side: fromSide,
				// Sort by the peer's position along the varying axis
				peerSortValue: fromSide === 'right' || fromSide === 'left' ? toNode.y : toNode.x,
			});
		}

		if (!resolved.has(`${edge.id}-to`)) {
			if (!groups.has(toKey)) groups.set(toKey, []);
			groups.get(toKey)!.push({
				edgeId: edge.id,
				end: 'to',
				side: toSide,
				peerSortValue: toSide === 'right' || toSide === 'left' ? fromNode.y : fromNode.x,
			});
		}
	}

	// Step 2: For each group, distribute ports evenly along the side
	for (const [key, assignments] of groups) {
		const nodeId = key.split(':')[0];
		const side = key.split(':')[1] as PortSide;
		const node = nodeMap.get(nodeId);
		if (!node) continue;

		// Sort by peer position so wires don't cross
		assignments.sort((a, b) => a.peerSortValue - b.peerSortValue);

		const slots = sideSlots(node, side);
		const n = assignments.length;

		// Generate evenly spaced grid-snapped positions along the varying axis
		const center = (slots.min + slots.max) / 2;

		let positions: number[];
		if (n === 1) {
			// Single port at center (snap to grid)
			positions = [snapToGrid(center)];
		} else {
			// Distribute evenly within the available range, snapped to grid
			const availableGridPoints: number[] = [];
			for (let v = slots.min; v <= slots.max; v += GRID_SPACING) {
				availableGridPoints.push(v);
			}

			if (n <= availableGridPoints.length) {
				// Pick n evenly spaced points from available grid points
				const totalSlots = availableGridPoints.length;
				const startIdx = Math.floor((totalSlots - n) / 2);
				positions = [];
				for (let i = 0; i < n; i++) {
					positions.push(availableGridPoints[startIdx + i]);
				}
			} else {
				// More ports than grid slots — spread evenly (may not be grid-aligned)
				const step = (slots.max - slots.min) / (n - 1);
				positions = [];
				for (let i = 0; i < n; i++) {
					positions.push(snapToGrid(slots.min + step * i));
				}
			}
		}

		// Step 3: Assign positions
		for (let i = 0; i < assignments.length; i++) {
			const a = assignments[i];
			const pos = positions[i];
			const info: PortInfo =
				slots.fixed === 'x'
					? { x: slots.fixedValue, y: pos, side }
					: { x: pos, y: slots.fixedValue, side };
			result.set(`${a.edgeId}-${a.end}`, info);
		}
	}

	return result;
}
