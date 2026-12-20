// Paints a running floor. It reads the placeables floor for what stands where, the live service's board for which
// cables carry requests, and its traffic record for every packet at the playhead. It never advances or changes the
// service: the same state paints the same picture at any speed.
import type { Floor } from '../../game/placeables/floor';
import type { Zone } from '$lib/game/live/timeline';
import type { Building } from '../../game/placeables/entities';
import type { PlaneRecord } from '../../game/placeables/defs';
import { buildingDef } from '../../game/placeables/catalog';
import type { TrafficView } from '../../game/traffic';
import type { Board } from '../../factory/topology';
import { machineSprite, machineSprites, sheetFoot } from '../../factory/machine-sprites';
import type { ServiceArt } from '../../factory/service-art';
import { engineKindOf } from '../../game/live/floor-board';
import { WorkshopCamera } from '$lib/render/workshop-camera';
import type { Point } from '../../game/polyline';
import { along, cablePath, distanceTo, jackets, paintCable } from './live-cable';

/** The camera's world origin sits at the canvas origin; the view translates and scales around it. */
export const liveCamera = new WorkshopCamera({ w: 0, h: 0 });

export interface LiveView {
	readonly floor: Floor;
	readonly board: Board;
	readonly traffic: TrafficView;
	/** The simulated time to draw, and the time drawn last frame. */
	readonly now: number;
	/** Machines out of service at `now`. */
	readonly down: ReadonlySet<string>;
	/** Real ms, for idle motion that does not depend on the service. */
	readonly realMs: number;
	readonly selected?: string;
	readonly hover?: string;
	/** The first end of a cable being laid. */
	readonly pending?: string;
	readonly ghost?: { readonly type: string; readonly at: PlaneRecord; readonly ok: boolean };
	/** A cable being pulled out of a building: to a view point while it dangles, or onto the building it snapped to. */
	readonly lead?: { readonly from: string; readonly at: Point; readonly to?: string };
	/** Sites on the deck, drawn under everything; a zone whose id is in `down` is dark. */
	readonly zones?: readonly Zone[];
}

const ink = '#1b2332', reply = '#2f6fdf', lost = '#d64545', ok = '#2e9e5b', warn = '#e08a1e';
const known = new Set<string>(machineSprites.map(s => s.art));

/** Loads machine sheets once and hands them out when ready. */
export class SpriteSheets {
	private readonly images = new Map<string, HTMLImageElement | null>();
	constructor(private readonly loaded: () => void) {}
	get(url: string) {
		const have = this.images.get(url);
		if (have !== undefined) return have ?? undefined;
		this.images.set(url, null);
		const image = new Image();
		image.onload = () => { this.images.set(url, image); this.loaded(); };
		image.src = url;
		return undefined;
	}
}

/** The machine sprite a building type draws with at `tier`. */
export function spriteOf(type: string, level: number) {
	const def = buildingDef(type);
	const kind = engineKindOf({ def, role: def.roles[0] }) ?? 'app';
	const art = [def.badge, def.art].find(a => a && known.has(a));
	return machineSprite(kind, level, art as ServiceArt | undefined);
}

/** The deck point under a building's center. */
export function groundOf(at: PlaneRecord): Point {
	return liveCamera.project({ u: at.u, v: at.v, z: 0 });
}

function plate(c: CanvasRenderingContext2D, at: PlaneRecord, tiles: number, depth: number, fill: string, stroke: string) {
	const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([du, dv]) =>
		liveCamera.project({ u: at.u + du * tiles / 2, v: at.v + dv * depth / 2, z: 0 }));
	c.beginPath();
	corners.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
	c.closePath();
	c.fillStyle = fill;
	c.fill();
	c.strokeStyle = stroke;
	c.lineWidth = 1;
	c.stroke();
}

function machine(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, at: PlaneRecord, level: number, state: 0 | 1 | 2, realMs: number) {
	const sprite = spriteOf(type, level);
	const sheet = sheets.get(sprite.motionUrl);
	// The sheet's base stands on the deck point under the building's center, so it fills the footprint plate.
	const g = liveCamera.pixel({ u: at.u, v: at.v, z: 0 });
	if (!sheet) {
		c.fillStyle = '#c9ccd1';
		c.fillRect(g.x - 16, g.y - 40, 32, 40);
		return;
	}
	const w = sheet.width / 6, h = sheet.height / 3;
	const col = state ? Math.floor(realMs / 90) % 6 : 0;
	c.drawImage(sheet, col * w, state * h, w, h, g.x - sheetFoot.x, g.y - (h - sheetFoot.fromBottom), w, h);
}

/** Paints one frame of the floor into a context already translated and scaled to the view. */
export function paintLive(c: CanvasRenderingContext2D, view: LiveView, sheets: SpriteSheets) {
	const { floor, board, traffic, now, down } = view;
	const buildings = [...floor.buildings()].sort((a, b) => a.at.u + a.at.v - (b.at.u + b.at.v));
	const carried = new Set(board.links.map(([, , id]) => id));

	for (const zone of view.zones ?? []) {
		const dark = down.has(zone.id);
		const corners = [[zone.from.u, zone.from.v], [zone.to.u, zone.from.v], [zone.to.u, zone.to.v], [zone.from.u, zone.to.v]]
			.map(([u, v], i) => liveCamera.project({ u: u + (i === 1 || i === 2 ? 0.5 : -0.5), v: v + (i >= 2 ? 0.5 : -0.5), z: 0 }));
		c.beginPath();
		corners.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
		c.closePath();
		c.fillStyle = dark ? 'rgba(201, 52, 52, 0.12)' : 'rgba(27, 35, 50, 0.04)';
		c.fill();
		c.setLineDash([6, 4]);
		c.strokeStyle = dark ? lost : 'rgba(27, 35, 50, 0.45)';
		c.lineWidth = 1;
		c.stroke();
		c.setLineDash([]);
		c.font = "bold 12px 'Space Mono', monospace";
		c.fillStyle = dark ? lost : ink;
		c.fillText(zone.label + (dark ? ' · no power' : ''), Math.round(corners[0].x) + 6, Math.round(corners[0].y) + 4);
	}

	// Which machines are working or have packets waiting at the playhead.
	const working = new Set<string>(), waiting = new Map<string, number>();
	for (const s of traffic.stays) {
		if (s.arrive > now || s.end <= now) continue;
		if (s.start <= now) working.add(s.node);
		else waiting.set(s.waitsAt ?? s.node, (waiting.get(s.waitsAt ?? s.node) ?? 0) + 1);
	}

	for (const b of buildings) {
		const { tiles, depth } = b.footprint();
		const chosen = b.id === view.selected || b.id === view.pending;
		plate(c, b.at, tiles, depth, down.has(b.id) ? '#f3d7d7' : '#e4e6ea', chosen ? reply : b.id === view.hover ? '#6b7280' : '#b7bcc4');
	}

	// Fibers run wall to wall along the tile axes. One that carries no requests wears a grey jacket.
	for (const cable of floor.cables()) {
		const path = cablePath(cable.from, cable.to);
		if (paintCable(c, sheets, path, carried.has(cable.id) ? jackets.carried : jackets.idle)) continue;
		line(c, path, carried.has(cable.id) ? '#4b5563' : '#a3a8b0', 2);
	}

	for (const b of buildings) {
		const level = b.setting('level', 1);
		const state = down.has(b.id) ? 2 : working.has(b.id) ? 1 : 0;
		if (down.has(b.id)) c.globalAlpha = 0.45;
		machine(c, sheets, b.type, b.at, level, state, view.realMs);
		c.globalAlpha = 1;
		const queued = waiting.get(b.id) ?? 0;
		if (queued) queue(c, groundOf(b.at), queued);
		if (b.id === view.selected || b.id === view.hover || down.has(b.id)) label(c, b, down.has(b.id));
	}

	// Packets on cables at the playhead: requests dark, replies blue, lost red.
	const byId = new Map(buildings.map(b => [b.id, b]));
	for (const leg of traffic.legs) {
		if (leg.t0 > now || leg.t1 <= now) continue;
		const from = byId.get(leg.from), to = byId.get(leg.to);
		if (!from || !to) continue;
		const t = leg.t1 > leg.t0 ? (now - leg.t0) / (leg.t1 - leg.t0) : 1;
		const { x, y } = along(cablePath(from, to), t);
		c.fillStyle = '#fff';
		c.fillRect(Math.round(x) - 4, Math.round(y) - 4, 8, 8);
		c.fillStyle = leg.lost ? lost : leg.reply ? reply : ink;
		c.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6);
	}

	if (view.lead) {
		const from = byId.get(view.lead.from), to = view.lead.to ? byId.get(view.lead.to) : undefined;
		if (from) {
			// A loose lead ends in the plug in hand; a snapped one shows the fiber as it will be laid.
			const path = cablePath(from, to ?? liveCamera.onPlane(view.lead.at, 0));
			if (!paintCable(c, sheets, path, to ? jackets.snapped : jackets.pulled, to ? 0.85 : 1)) line(c, path, to ? ok : reply, 3);
		}
	}

	if (view.ghost) {
		const { type, at, ok: fits } = view.ghost;
		const def = buildingDef(type);
		plate(c, at, def.footprint.tiles, def.footprint.depth ?? def.footprint.tiles, fits ? 'rgba(46,158,91,0.25)' : 'rgba(214,69,69,0.25)', fits ? ok : lost);
		c.globalAlpha = 0.6;
		machine(c, sheets, type, at, 1, 0, view.realMs);
		c.globalAlpha = 1;
	}
}

function line(c: CanvasRenderingContext2D, path: readonly Point[], color: string, width: number) {
	c.beginPath();
	path.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
	c.strokeStyle = color;
	c.lineWidth = width;
	c.stroke();
}

function queue(c: CanvasRenderingContext2D, p: Point, count: number) {
	const shown = Math.min(count, 12);
	c.fillStyle = warn;
	for (let i = 0; i < shown; i++) c.fillRect(Math.round(p.x + 30 + (i % 4) * 5), Math.round(p.y - 8 - Math.floor(i / 4) * 5), 4, 4);
	if (count > shown) {
		c.font = '9px "Space Mono", monospace';
		c.fillText('+' + (count - shown), Math.round(p.x + 52), Math.round(p.y - 4));
	}
}

function label(c: CanvasRenderingContext2D, b: Building, down: boolean) {
	const p = groundOf(b.at);
	const level = b.setting('level', 1);
	const text = b.def.name + (level > 1 ? ' · tier ' + level : '') + (down ? ' · offline' : '');
	c.font = '10px "Space Mono", monospace';
	const w = Math.ceil(c.measureText(text).width) + 8;
	const x = Math.round(p.x - w / 2), y = Math.round(p.y + 14);
	c.fillStyle = down ? lost : ink;
	c.fillRect(x, y, w, 14);
	c.fillStyle = '#fff';
	c.fillText(text, x + 4, y + 10);
}

/** The building whose plate, grown by `margin` tiles, contains a deck point, front-most first. */
export function buildingAt(floor: Floor, at: PlaneRecord, margin = 0, accepts: (b: Building) => boolean = () => true) {
	let hit: Building | undefined;
	for (const b of floor.buildings()) {
		const { tiles, depth } = b.footprint();
		if (!accepts(b)) continue;
		if (Math.abs(b.at.u - at.u) <= tiles / 2 + margin && Math.abs(b.at.v - at.v) <= depth / 2 + margin)
			if (!hit || b.at.u + b.at.v > hit.at.u + hit.at.v) hit = b;
	}
	return hit;
}

/** The cable nearest a screen point (in view pixels), within `reach` pixels. */
export function cableAt(floor: Floor, p: Point, reach = 6) {
	let best: { id: string; d: number } | undefined;
	for (const cable of floor.cables()) {
		// The sprite stands a few pixels above the deck line it follows.
		const d = distanceTo(cablePath(cable.from, cable.to), { x: p.x, y: p.y + 4 });
		if (d <= reach && (!best || d < best.d)) best = { id: cable.id, d };
	}
	return best?.id;
}
