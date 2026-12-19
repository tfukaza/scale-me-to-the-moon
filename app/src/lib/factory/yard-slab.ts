import type { Area } from '../game/infrastructure/plan';
import { deckVariant } from './deck-sprites';
import { cableJackFacing } from './ethernet-jack';
import { raisedCable } from './floor-cable';
import type { LinkMotion } from './link-motion';
import { portFaces, portY } from './yard-atlas';
import { curbRise } from './yard-paint';

// The origin is the far corner at ground level. Lay precast panels in
// diagonal courses, then cache the finished slab underneath the paint.
export function slab(
	ctx: CanvasRenderingContext2D, concrete: CanvasImageSource, h: Area, left: number, top: number, progress = 1,
) {
	const height = 28 + curbRise;
	const alpha = ctx.globalAlpha;
	for (let x = 0; x < h.width; x++) for (let y = 0; y < h.height; y++) {
		const t = Math.min(1, progress * 2 - (x + y) / Math.max(1, h.width + h.height - 2));
		if (t <= 0) continue;
		const edge = Number(x === h.width - 1) + 2 * Number(y === h.height - 1);
		const fall = Math.round(11 * (1 - t) ** 2);
		ctx.globalAlpha = alpha * Math.min(1, 2 * t);
		ctx.drawImage(concrete, deckVariant(h.x + x, h.y + y) * 48, edge * height, 48, height,
			left + (x - y) * 24 - 24, top + (x + y) * 14 - curbRise - fall, 48, height);
	}
	ctx.globalAlpha = alpha;
}

export function curbSockets(ctx: CanvasRenderingContext2D, sheet: CanvasImageSource, links: LinkMotion) {
	for (const { route, parts, count } of links.leads.values()) {
		if (!count || (!route.yardStart && !route.yardEnd)) continue;
		const mounts = raisedCable(route.pts).mounts;
		for (let i = 0; i < 2; i++) {
			if (i ? !route.yardEnd || count !== parts.length : !route.yardStart) continue;
			const face = route.walls?.[i] ?? cableJackFacing(mounts, !!i);
			const point = mounts[i ? mounts.length - 1 : 0];
			ctx.drawImage(sheet, portFaces.indexOf(face) * 48, portY, 48, 40, point.x - 24, point.y - 20, 48, 40);
		}
	}
}
