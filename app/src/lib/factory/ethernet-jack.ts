import type { Point } from '$lib/game/polyline';

export const ethernetArt = [
	'/ethernet-jack.png', '/ethernet-selected.png',
	'/ethernet-jack-rear.png', '/ethernet-selected-rear.png',
] as const;

// Sprite pixels at the center of the near and far cable openings.
export const ethernetOrigins = [{ x: 11, y: 10 }, { x: 5, y: 7 }] as const;

export const jackFacing = {
	right: { mirrored: false, rear: false },
	bottom: { mirrored: true, rear: false },
	left: { mirrored: false, rear: true },
	top: { mirrored: true, rear: true },
} as const;
export type JackFacing = (typeof jackFacing)[keyof typeof jackFacing];

export function cableJackFacing(points: readonly Point[], end: boolean): JackFacing {
	const anchor = points[end ? points.length - 1 : 0];
	for (let i = 1; i < points.length; i++) {
		const next = points[end ? points.length - 1 - i : i];
		const dx = next.x - anchor.x;
		const dy = next.y - anchor.y;
		if (!dx && !dy) continue;
		if (dy < 0) return dx > 0 ? jackFacing.top : jackFacing.left;
		return dx < 0 ? jackFacing.bottom : jackFacing.right;
	}
	return jackFacing.right;
}
