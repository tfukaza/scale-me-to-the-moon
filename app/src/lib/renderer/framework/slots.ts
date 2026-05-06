/**
 * Slot resolver for declarative container interior layout.
 *
 * A container declares named "slots" — regions of its interior reserved
 * for specific content (header, pipelines, storage, adapter ports). The
 * resolver takes the container's outer size + the slot specs and returns
 * a Map<name, ResolvedSlot> with the absolute (interior-local) bounds of
 * each slot.
 *
 * Used by Phase 5.1's defineNode registry (and by the GameRenderer when
 * it builds container nodes). Replaces today's hardcoded interior layout
 * in `buildContainerNode`.
 *
 * Coordinate system: slot bounds are in container-interior-local
 * coordinates with (0, 0) at the top-left of the interior. The interior
 * is BELOW the container header — the header itself is its own slot
 * (region: 'top') if the container has one.
 */

export type SlotRegion = 'top' | 'bottom' | 'middle' | 'left-edge' | 'right-edge';
export type SlotLayout = 'single' | 'flow-rows';

export interface SlotSpec {
	region: SlotRegion;
	/** Required for top/bottom; ignored for middle (consumes remaining). */
	height?: number;
	/** Required for left-edge/right-edge; ignored for middle. */
	width?: number;
	/** Hint to consumers about how to lay out children. */
	layout?: SlotLayout;
	/** Vertically center this slot's bounds with another slot's center. */
	alignWith?: string;
}

export interface ResolvedSlot {
	name: string;
	bounds: { x: number; y: number; width: number; height: number };
}

/** Default header height when a slot specifies region='top' without explicit height. */
const DEFAULT_TOP_HEIGHT = 32;
/** Default reserved bottom strip height when not specified. */
const DEFAULT_BOTTOM_HEIGHT = 0;
/** Default left/right edge width — zero, since edges are anchor lines, not areas. */
const DEFAULT_EDGE_WIDTH = 0;

/**
 * Resolve a container's slots into absolute bounds. The interior origin is
 * (0, 0); positive Y is down, positive X is right.
 *
 * Resolution order:
 *  1. `top` slots consume height from the interior's top edge.
 *  2. `bottom` slots consume height from the bottom.
 *  3. `middle` consumes whatever remains vertically (full width).
 *  4. `left-edge` / `right-edge` are placed AFTER vertical regions because
 *     they may use `alignWith` to match a middle slot's center Y.
 *
 * For multiple slots in the same region, they stack in declaration order
 * (insertion order of the input record).
 */
export function resolveSlots(
	containerSize: { width: number; height: number },
	slots: Record<string, SlotSpec>,
): Map<string, ResolvedSlot> {
	const result = new Map<string, ResolvedSlot>();
	const W = containerSize.width;
	const H = containerSize.height;

	let topConsumed = 0;
	let bottomConsumed = 0;

	// Pass 1: top slots
	for (const [name, spec] of Object.entries(slots)) {
		if (spec.region !== 'top') continue;
		const h = spec.height ?? DEFAULT_TOP_HEIGHT;
		result.set(name, {
			name,
			bounds: { x: 0, y: topConsumed, width: W, height: h },
		});
		topConsumed += h;
	}

	// Pass 2: bottom slots (in declaration order from interior bottom upward)
	for (const [name, spec] of Object.entries(slots)) {
		if (spec.region !== 'bottom') continue;
		const h = spec.height ?? DEFAULT_BOTTOM_HEIGHT;
		bottomConsumed += h;
		result.set(name, {
			name,
			bounds: { x: 0, y: H - bottomConsumed, width: W, height: h },
		});
	}

	// Pass 3: middle (consumes remaining vertical space, full width)
	for (const [name, spec] of Object.entries(slots)) {
		if (spec.region !== 'middle') continue;
		result.set(name, {
			name,
			bounds: {
				x: 0,
				y: topConsumed,
				width: W,
				height: H - topConsumed - bottomConsumed,
			},
		});
	}

	// Pass 4: edge slots — placed after middle so alignWith can resolve.
	for (const [name, spec] of Object.entries(slots)) {
		if (spec.region !== 'left-edge' && spec.region !== 'right-edge') continue;
		const w = spec.width ?? DEFAULT_EDGE_WIDTH;
		const x = spec.region === 'left-edge' ? 0 : W;
		const slotH = spec.height ?? 0;
		let y = (H - slotH) / 2;
		if (spec.alignWith) {
			const target = result.get(spec.alignWith);
			if (target) {
				y = target.bounds.y + target.bounds.height / 2 - slotH / 2;
			}
		}
		result.set(name, {
			name,
			bounds: { x, y, width: w, height: slotH },
		});
	}

	return result;
}

/**
 * Convenience: get a slot's center Y. Useful for placing ports that need
 * to align with a region (e.g., the boundary adapter aligned with the
 * pipelines slot).
 */
export function slotCenterY(slot: ResolvedSlot): number {
	return slot.bounds.y + slot.bounds.height / 2;
}
