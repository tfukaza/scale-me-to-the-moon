import type { NodeDef, EdgeDef } from './types';

const GRID_SPACING = 20;
const NODE_WIDTH = 160;
const NODE_HEIGHT = 120;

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
	node: { x: number; y: number },
	side: PortSide,
): { fixed: 'x' | 'y'; fixedValue: number; varying: 'x' | 'y'; min: number; max: number } {
	const hw = NODE_WIDTH / 2;  // 80
	const hh = NODE_HEIGHT / 2; // 60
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
 * Compute world-space port positions and sides for all edges.
 * Returns a map keyed by "${edgeId}-from" and "${edgeId}-to".
 */
export function computePortPositions(
	nodes: NodeDef[],
	edges: EdgeDef[],
): Map<string, PortInfo> {
	const nodeMap = new Map(nodes.map((n) => [n.id, n]));
	const result = new Map<string, PortInfo>();

	// Step 1: Assign sides and collect port assignments grouped by (nodeId, side)
	const groups = new Map<string, PortAssignment[]>();

	for (const edge of edges) {
		const fromNode = nodeMap.get(edge.from);
		const toNode = nodeMap.get(edge.to);
		if (!fromNode || !toNode) continue;

		const { fromSide, toSide } = assignPortSide(fromNode, toNode);

		const fromKey = `${edge.from}:${fromSide}`;
		const toKey = `${edge.to}:${toSide}`;

		if (!groups.has(fromKey)) groups.set(fromKey, []);
		groups.get(fromKey)!.push({
			edgeId: edge.id,
			end: 'from',
			side: fromSide,
			// Sort by the peer's position along the varying axis
			peerSortValue: fromSide === 'right' || fromSide === 'left' ? toNode.y : toNode.x,
		});

		if (!groups.has(toKey)) groups.set(toKey, []);
		groups.get(toKey)!.push({
			edgeId: edge.id,
			end: 'to',
			side: toSide,
			peerSortValue: toSide === 'right' || toSide === 'left' ? fromNode.y : fromNode.x,
		});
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
