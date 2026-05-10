import type { Graphics } from 'pixi.js';
import type { NodeType } from '../../game/types';

/**
 * Per-NodeType glyph drawing functions. Each renders a small (~20×20)
 * stylized icon at the Graphics's local origin. Used by the GameRenderer
 * to fill in the header icon spot on simple/container nodes.
 *
 * Lifted from renderer.ts's `drawIcon` switch (Phase 4.2 cleanup) and
 * relocated into a typed registry so:
 *  1. renderer.ts shrinks by ~85 lines
 *  2. adding a new node type = adding one entry to ICONS, not editing the switch
 *
 * Style note: the current icons are hand-drawn Graphics paths in the
 * monochrome palette. The visual consistency rules in
 * docs/game/rendering-framework.md call out emoji-as-Text as the long-
 * term simplification — but the visible refactor is deferred to a
 * future pass. This module is the "single source of truth" for icons
 * regardless of which form they take.
 */

type IconDrawer = (g: Graphics, color: number, strokeWidth: number) => void;

const ICONS: Record<NodeType, IconDrawer> = {
	internet: (g, c, sw) => {
		const r = 10;
		g.circle(0, 0, r); g.stroke({ color: c, width: sw });
		g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke({ color: c, width: sw });
		g.ellipse(0, 0, r * 0.4, r); g.stroke({ color: c, width: sw });
		g.ellipse(0, -r * 0.45, r * 0.82, r * 0.15); g.stroke({ color: c, width: sw });
		g.ellipse(0, r * 0.45, r * 0.82, r * 0.15); g.stroke({ color: c, width: sw });
	},
	gateway: (g, c, sw) => {
		g.moveTo(0, -10); g.lineTo(9, -5); g.lineTo(9, 3);
		g.quadraticCurveTo(0, 12, 0, 12);
		g.quadraticCurveTo(0, 12, -9, 3);
		g.lineTo(-9, -5); g.closePath();
		g.stroke({ color: c, width: sw });
	},
	server: (g, c, sw) => {
		g.roundRect(-10, -10, 20, 6, 1); g.stroke({ color: c, width: sw });
		g.roundRect(-10, -2, 20, 6, 1); g.stroke({ color: c, width: sw });
		g.roundRect(-10, 6, 20, 6, 1); g.stroke({ color: c, width: sw });
		g.circle(6, -7, 1); g.fill(c);
		g.circle(6, 1, 1); g.fill(c);
		g.circle(6, 9, 1); g.fill(c);
	},
	database: (g, c, sw) => {
		g.ellipse(0, -7, 10, 4); g.stroke({ color: c, width: sw });
		g.moveTo(-10, -7); g.lineTo(-10, 7); g.stroke({ color: c, width: sw });
		g.moveTo(10, -7); g.lineTo(10, 7); g.stroke({ color: c, width: sw });
		g.ellipse(0, 7, 10, 4); g.stroke({ color: c, width: sw });
	},
	firewall: (g, c, sw) => {
		g.moveTo(0, -10); g.lineTo(9, -5); g.lineTo(9, 3);
		g.quadraticCurveTo(0, 12, 0, 12);
		g.quadraticCurveTo(0, 12, -9, 3);
		g.lineTo(-9, -5); g.closePath();
		g.stroke({ color: c, width: sw });
		g.moveTo(-3, 1); g.lineTo(-1, 4); g.lineTo(4, -3);
		g.stroke({ color: c, width: sw });
	},
	loadbalancer: (g, c, sw) => {
		g.moveTo(-8, 0); g.lineTo(0, 0); g.stroke({ color: c, width: sw });
		g.moveTo(0, 0); g.lineTo(8, -7); g.stroke({ color: c, width: sw });
		g.moveTo(0, 0); g.lineTo(8, 0); g.stroke({ color: c, width: sw });
		g.moveTo(0, 0); g.lineTo(8, 7); g.stroke({ color: c, width: sw });
		g.circle(0, 0, 2); g.fill(c);
	},
	cache: (g, c, sw) => {
		g.moveTo(2, -10); g.lineTo(-4, 1); g.lineTo(1, 1);
		g.lineTo(-2, 10); g.lineTo(4, -1); g.lineTo(-1, -1);
		g.closePath();
		g.stroke({ color: c, width: sw });
	},
	queue: (g, c, sw) => {
		g.moveTo(-8, -6); g.lineTo(8, -6); g.stroke({ color: c, width: sw });
		g.moveTo(-8, -2); g.lineTo(8, -2); g.stroke({ color: c, width: sw });
		g.moveTo(-8, 2); g.lineTo(8, 2); g.stroke({ color: c, width: sw });
		g.moveTo(-8, 6); g.lineTo(8, 6); g.stroke({ color: c, width: sw });
	},
	worker: (g, c, sw) => {
		g.circle(0, 0, 5); g.stroke({ color: c, width: sw });
		for (let i = 0; i < 6; i++) {
			const a = (i / 6) * Math.PI * 2;
			g.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
			g.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
			g.stroke({ color: c, width: sw });
		}
	},
	cdn: (g, c, sw) => {
		g.circle(0, 0, 8); g.stroke({ color: c, width: sw });
		g.moveTo(-8, 0); g.lineTo(8, 0); g.stroke({ color: c, width: sw });
		g.moveTo(4, -6); g.lineTo(8, -3); g.lineTo(4, 0); g.stroke({ color: c, width: sw });
	},
};

/**
 * Render the icon for `type` into `graphics` (centered at local origin).
 * No-op for unknown types. Caller controls color + stroke; defaults are
 * sensible for the monochrome palette.
 */
export function drawNodeIcon(
	graphics: Graphics,
	type: NodeType,
	color: number,
	strokeWidth: number = 1.5,
): void {
	const drawer = ICONS[type];
	if (!drawer) return;
	drawer(graphics, color, strokeWidth);
}

/** True when an icon drawer is registered for this NodeType. */
export function hasNodeIcon(type: NodeType): boolean {
	return type in ICONS;
}
