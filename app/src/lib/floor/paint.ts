// Paints a running floor. It reads the placeables floor for what stands where, the live service's board for which
// cables carry requests, and its traffic record for every packet at the playhead. It never advances or changes the
// service: the same state paints the same picture at any speed.
import { modem, modemArt, modemPose } from './buildings/modem';
import type { Floor } from '../game/placeables/floor';
import type { Zone } from '$lib/game/live/timeline';
import { Platform, type Building, type Cable } from '../game/placeables/entities';
import type { PlaneRecord } from '../game/placeables/defs';
import { buildingDef } from '../game/placeables/catalog';
import type { TrafficView } from '../game/traffic';
import type { Board } from '../game/service/topology';
import { machineSprite, sheetFoot, spriteFamilies } from './buildings/machine-sprites';
import type { ServiceArt } from '../game/placeables/service-art';
import { engineKindOf, moduleProgram } from '../game/live/floor-board';
import { deckCellOffset, deckAssets, deckRenderer, type TraySpill } from './deck/open-deck';
import { lossHoldMs, lossLabels, paintPacketBurst } from './effects/packet-burst';
import { tileOwners, type Block, type Grid } from '../game/resources/module-grid';
import { vault, vaultArt } from './buildings/vault';
import { registerVault } from './buildings/vault-mounts';
import { gridCargo } from './deck/grid-cargo';
import { groundOffset, halfTile } from '$lib/floor/camera/workshop-camera';
import { WorkshopCamera } from '$lib/floor/camera/workshop-camera';
import type { Point } from '../game/polyline';
import { cablePath, cableSeats, distanceTo, fiberFor, jackets, legCable, paintCable, type CableSeats, type CraneLead } from './cable/cable';
import { light } from './deck/flight-light';
import { conveyorPhase, gridCastings, registerMachine, type DeckGhost } from './deck/grid-floor';
import type { Trace as GridTrace } from '../game/resources/module-grid';
import { messageHopMs, type TrafficLeg } from '../game/traffic';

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
	/** The building the Buildings tool would place; a server platform being dragged out carries its size. */
	readonly ghost?: { readonly type: string; readonly at: PlaneRecord; readonly ok: boolean; readonly size?: { readonly tiles: number; readonly depth: number } };
	/** A cable being pulled out of a building: to a view point while it dangles, or onto the building it snapped to. */
	readonly lead?: { readonly from: string; readonly at: Point; readonly to?: string; readonly seats?: CableSeats };
	/** Real ms since the crane last sent a request out and last took a reply in; they light its glass cores. */
	readonly crane?: { readonly sent: number; readonly returned: number };
	/** When each loss was first shown, in real ms, so its burst and callout play out at screen pace. */
	readonly losses?: LossSignals;
	/** Sites on the deck, drawn under everything; a zone whose id is in `down` is dark. */
	readonly zones?: readonly Zone[];
	/** Module cells marked on the deck of platform `host`: where an armed module would go, or the module whose settings
	 * show. Cells are counted row by row, as the deck painter lays them out. */
	readonly cell?: {
		readonly host: string; readonly cols: number; readonly rows: number; readonly ok: boolean;
		readonly tiles: readonly number[];
		/** The deck as it would be with the armed module fitted on cell `index`; the module is drawn faintly from it. */
		readonly ghost?: { readonly grid: Grid; readonly index: number };
	};
}

/** The ghost of the module fitted on `tiles` of `grid`: its castings, one per cell it takes, as the deck painter fits
 * them. A module that does not fit there shows each cell on its own. The last ghost is kept, since it changes only as
 * the pointer moves to another cell. */
let ghostFit: DeckGhost | undefined;
function deckGhost(grid: Grid, width: number, tiles: readonly number[], fits: boolean): DeckGhost {
	const alpha = fits ? 0.6 : 0.35;
	if (ghostFit?.grid === grid && ghostFit.alpha === alpha) return ghostFit;
	const cells = tileOwners(grid, width) ? gridCastings(grid, width).cells : undefined;
	const castings = new Map<number, ReturnType<typeof registerMachine>>();
	for (const index of tiles) if (cells || grid[index]) castings.set(index, cells?.[index] ?? registerMachine(grid[index] ?? null, 0));
	return ghostFit = { grid, castings, alpha };
}

const ink = '#1b2332', reply = '#2f6fdf', lost = '#d64545', ok = '#2e9e5b', warn = '#e08a1e';
const known = spriteFamilies;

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

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
const reducedMotion = () => !!reduced?.matches;

/** The machine sprite a building type draws with at `tier`, or undefined when it has its own painter. */
export function spriteOf(type: string, level: number) {
	const def = buildingDef(type);
	const kind = engineKindOf({ def, role: def.roles[0] }) ?? 'app';
	const art = [def.badge, def.art].find(a => a && known.has(a));
	return machineSprite(kind, level, art as ServiceArt | undefined);
}

/** Draws one building, centred and scaled to fit a `size`-pixel square, for the Buildings picker. Returns false while art loads. */
export function paintThumb(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, size: number) {
	c.setTransform(1, 0, 0, 1, 0, 0);
	c.clearRect(0, 0, c.canvas.width, c.canvas.height);
	c.imageSmoothingEnabled = false;
	const def = buildingDef(type);
	const tiles = def.footprint.tiles, depth = def.footprint.depth ?? tiles;
	const p = liveCamera.anchor({ u: 0, v: 0, z: 0 });
	// A building's art spans about its footprint across and stands up to 130 px tall.
	const span = Math.max((tiles + depth) * halfTile.x + 24, 150);
	const scale = size / span;
	c.setTransform(scale, 0, 0, scale, size / 2 - p.x * scale, size * 0.62 - p.y * scale);
	if (def.art === 'modem') {
		const art = sheets.get(modemArt);
		if (!art) return false;
		modem(art, liveCamera, { u: 0, v: 0, z: 0 }).paint(c, 0, true, Infinity, Infinity);
		return true;
	}
	return body(c, sheets, type, { u: 0, v: 0 }, 1, 0, 0, true, { id: 'thumb:' + type, cols: Math.round(tiles), rows: Math.round(depth) });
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

// Server platforms draw as their module deck, PostgreSQL as the vault and the launch dock as the crane. These three
// never fall back to a machine sheet: until their art has loaded they draw nothing but their plate.
const deckPainters = new WeakMap<SpriteSheets, ReturnType<typeof deckRenderer>>();
const programs = new Map<string, { key: string; program: { grid: readonly (Block | null)[]; width: number; traces: [] } }>();
const nothing = () => {};

/** A platform's module program, kept while its size and modules stay the same so the deck is fitted once. */
function programOf(id: string, cols: number, rows: number, platform?: Platform) {
	const key = cols + 'x' + rows + (platform ? ':' + platform.modules.map(m => m.cell.col + ',' + m.cell.row + m.type + m.direction).join(';') : '');
	const have = programs.get(id);
	if (have?.key === key) return have.program;
	const program = platform ? { ...moduleProgram(platform), traces: [] as [] } : { grid: Array<Block | null>(cols * rows).fill(null), width: cols, traces: [] as [] };
	programs.set(id, { key, program });
	return program;
}

/** Draws a building's body at `at`. Returns false while its art is still loading. */
function body(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, at: PlaneRecord, level: number, state: 0 | 1 | 2,
	realMs: number, still: boolean, platform?: { id: string; cols: number; rows: number; entity?: Platform },
	walks?: { readonly now: number; readonly traces: readonly GridTrace[]; readonly spills?: TraySpill[] }, readOnly = false, ghost?: DeckGhost) {
	const def = buildingDef(type);
	const p = liveCamera.anchor({ u: at.u, v: at.v, z: 0 });
	if (def.deck && platform) {
		for (const url of deckAssets) sheets.get(url);
		let draw = deckPainters.get(sheets);
		if (!draw) deckPainters.set(sheets, draw = deckRenderer(url => sheets.get(url)));
		const program = programOf(platform.id, platform.cols, platform.rows, platform.entity);
		// Trays move on the service's clock; the belts keep turning on the screen's.
		if (walks?.traces.length)
			return draw(c, p.x, p.y - groundOffset, walks.now, still, { ...program, traces: walks.traces }, undefined, conveyorPhase(realMs, still), state === 2, walks.spills, ghost);
		return draw(c, p.x, p.y - groundOffset, realMs, still, program, undefined, undefined, state === 2, undefined, ghost);
	}
	if (def.art === 'postgresql') {
		const art = sheets.get(vaultArt), cargo = sheets.get(gridCargo);
		if (!art || !cargo) return false;
		const mount = registerVault(liveCamera, { u: at.u, v: at.v, z: 0 });
		// A read-only database carries the vault's receiving coupling: it takes rows a trigger copies to it.
		vault(c, art, mount.pivot.x, mount.pivot.y, readOnly, [], undefined, realMs, still, -1, false,
			state === 2, nothing, false, 'idle', false, true, undefined, cargo);
		return true;
	}
	machine(c, sheets, type, at, level, state, realMs);
	return true;
}

function machine(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, at: PlaneRecord, level: number, state: 0 | 1 | 2, realMs: number) {
	const sprite = spriteOf(type, level);
	if (!sprite) return;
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
		c.fillStyle = dark ? 'rgba(201, 52, 52, 0.18)' : 'rgba(232, 236, 242, 0.05)';
		c.fill();
		c.setLineDash([6, 4]);
		c.strokeStyle = dark ? lost : 'rgba(232, 236, 242, 0.45)';
		c.lineWidth = 1;
		c.stroke();
		c.setLineDash([]);
		c.font = "bold 12px 'Space Mono', monospace";
		c.fillStyle = dark ? lost : '#e8ecf2';
		c.fillText(zone.label + (dark ? ' · no power' : ''), Math.round(corners[0].x) + 6, Math.round(corners[0].y) + 4);
	}

	// Trays on each platform's modules near the playhead.
	const spills: TraySpill[] = [];
	const walksOf = new Map<string, GridTrace[]>();
	for (const w of traffic.walks ?? []) {
		if (w.trace.at > now || w.trace.end < now - 40) continue;
		const list = walksOf.get(w.node);
		if (list) list.push(w.trace);
		else walksOf.set(w.node, [w.trace]);
	}

	// Which machines are working or have packets waiting at the playhead.
	const working = new Set<string>(), waiting = new Map<string, number>();
	for (const s of traffic.stays) {
		if (s.arrive > now || s.end <= now) continue;
		if (s.start <= now) working.add(s.node);
		else waiting.set(s.waitsAt ?? s.node, (waiting.get(s.waitsAt ?? s.node) ?? 0) + 1);
	}

	// The launch dock is the lunar crane: its fiber hangs from the jib down past the deck, so the drop goes first.
	const craneArt = sheets.get(modemArt);
	const still = reducedMotion();
	const pose = modemPose(view.realMs, still);
	const cranes = new Map<string, ReturnType<typeof modem>>();
	if (craneArt) for (const b of buildings) if (b.def.art === 'modem') {
		const crane = modem(craneArt, liveCamera, { u: b.at.u, v: b.at.v, z: 0 });
		crane.drop(c, 0, 0, pose);
		cranes.set(b.id, crane);
	}

	for (const b of buildings) {
		if (cranes.has(b.id)) continue;
		const { tiles, depth } = b.footprint();
		const chosen = b.id === view.selected || b.id === view.pending;
		plate(c, b.at, tiles, depth, down.has(b.id) ? '#f3d7d7' : '#e4e6ea', chosen ? reply : b.id === view.hover ? '#6b7280' : '#b7bcc4');
	}
	// The building the Buildings tool would place: its plate lies with the others, and it stands in their depth order.
	const placing = view.ghost && (() => {
		const { type, at, ok: fits, size } = view.ghost!;
		const def = buildingDef(type);
		const tiles = size?.tiles ?? def.footprint.tiles, depth = size?.depth ?? def.footprint.depth ?? tiles;
		plate(c, at, tiles, depth, fits ? 'rgba(46,158,91,0.25)' : 'rgba(214,69,69,0.25)', fits ? ok : lost);
		return { type, at, tiles, depth, drawn: false };
	})();
	const drawPlacing = () => {
		if (!placing || placing.drawn) return;
		placing.drawn = true;
		c.globalAlpha = 0.6;
		body(c, sheets, placing.type, placing.at, 1, 0, view.realMs, still, { id: 'ghost', cols: Math.round(placing.tiles), rows: Math.round(placing.depth) });
		c.globalAlpha = 1;
	};
	// The module an armed tool would fit, or a carried one would be put down as: its deck draws it among its modules.
	const marks = view.cell, moduleGhost = marks?.ghost && deckGhost(marks.ghost.grid, marks.cols, marks.tiles, marks.ok);

	// Fibers run wall to wall along the tile axes; one that carries no requests wears a grey jacket. A fiber on the
	// launch dock joins the crane's hanging lead, so light that crosses it climbs on up the crane.
	const fibers = new Map<string, { line: ReturnType<typeof fiberFor>; jacket: string; dockEnd?: boolean }>();
	const cableBetween = new Map<string, Cable>();
	for (const cable of floor.cables()) {
		cableBetween.set(cable.from.id + '>' + cable.to.id, cable);
		const jacket = carried.has(cable.id) ? jackets.carried : jackets.idle;
		const path = cablePath(cable.from, cable.to, cableSeats(cable));
		const dock = cranes.get(cable.from.id) ? cable.from : cranes.get(cable.to.id) ? cable.to : undefined;
		const crane = dock && cranes.get(dock.id)!;
		const line = fiberFor(c, sheets, path, jacket, crane && { lead: craneLead(dock!.id, crane), first: dock === cable.from });
		if (!line) {
			stroke(c, path, carried.has(cable.id) ? '#4b5563' : '#a3a8b0', 2);
			continue;
		}
		if (crane) line.setPose(pose);
		line.install(c, jacket);
		fibers.set(cable.id, { line, jacket, dockEnd: dock ? dock !== cable.from : undefined });
	}
	// A pulse fades on for a few ms after it lands, so legs that ended just now still show.
	const flying = traffic.legs.filter(leg => leg.t0 <= now && leg.t1 + afterglowMs > now);

	for (const b of buildings) {
		if (placing && placing.at.u + placing.at.v < b.at.u + b.at.v) drawPlacing();
		const level = b.setting('level', 1);
		const state = down.has(b.id) ? 2 : working.has(b.id) ? 1 : 0;
		if (down.has(b.id)) c.globalAlpha = 0.45;
		const crane = cranes.get(b.id);
		if (crane) {
			crane.paint(c, view.realMs, still, view.crane?.sent ?? Infinity, view.crane?.returned ?? Infinity);
			// The crane stands over its fibers' plugs: draw them again in front so the connector shows at its foot.
			for (const cable of floor.cables()) if (cable.from.id === b.id || cable.to.id === b.id) {
				const f = fibers.get(cable.id);
				if (f && f.dockEnd !== undefined) f.line!.frontPlug(c, f.dockEnd);
			}
			// Light already on a dock fiber goes on up the hanging lead, drawn over the crane.
			for (const leg of flying) {
				const hit = legCable(cableBetween, leg), f = hit && fibers.get(hit.cable.id);
				if (f?.dockEnd !== undefined && (hit!.cable.from.id === b.id || hit!.cable.to.id === b.id)) pulse(c, f.line!, leg, now, hit!.backward, true);
			}
		}
		else {
			const { tiles, depth } = b.footprint();
			body(c, sheets, b.type, b.at, level, state, view.realMs, still,
				b instanceof Platform ? { id: b.id, cols: b.grid.cols, rows: b.grid.rows, entity: b } : { id: b.id, cols: Math.round(tiles), rows: Math.round(depth) },
				b instanceof Platform ? { now, traces: walksOf.get(b.id) ?? [], spills } : undefined, !!b.setting('readOnly'),
				marks?.host === b.id ? moduleGhost : undefined);
			if (marks?.host === b.id) cellMarks(c, b.at, marks);
		}
		c.globalAlpha = 1;
		const queued = waiting.get(b.id) ?? 0;
		if (queued) queue(c, groundOf(b.at), queued);
		if (b instanceof Platform) verbTags(c, b);
		if (b.id === view.selected || b.id === view.hover || down.has(b.id)) label(c, b, down.has(b.id));
	}
	drawPlacing();

	// Packets are light in the fiber they cross, in the flight palette: a request warm white, a reply blue, a loss red.
	const byId = new Map(buildings.map(b => [b.id, b]));
	for (const leg of flying) {
		const hit = legCable(cableBetween, leg), f = hit && fibers.get(hit.cable.id);
		if (f) pulse(c, f.line!, leg, now, hit!.backward, false);
	}

	if (view.lead) {
		const from = byId.get(view.lead.from), to = view.lead.to ? byId.get(view.lead.to) : undefined;
		if (from) {
			// A loose lead ends in the plug in hand; a snapped one shows the fiber as it will be laid.
			const path = cablePath(from, to ?? liveCamera.onPlane(view.lead.at, 0), view.lead.seats);
			if (!paintCable(c, sheets, path, to ? jackets.snapped : jackets.pulled, to ? 0.85 : 1)) stroke(c, path, to ? ok : reply, 3);
		}
	}

	// Every loss bursts over everything with the same chips and "LOST" callout: a tray that stopped on a deck, a
	// packet a building turned away, a request that never came out of a fiber.
	if (view.losses) {
		const labels = labelPen(c);
		const burst = (x: number, y: number, count: number, age: number) => {
			paintPacketBurst(c, x, y, age, still);
			labels.draw(x, y, count, age, still);
		};
		for (const s of spills) burst(s.x, s.y, 1, view.losses.age(s.id, view.realMs));
		for (const place of view.losses.places()) {
			const age = view.realMs - place.since;
			const b = place.node ? byId.get(place.node) : undefined;
			const cable = place.cable ? cableBetween.get(place.cable) ?? cableBetween.get(place.cable.split('>').reverse().join('>')) : undefined;
			if (b) {
				const p = groundOf(b.at);
				burst(p.x, p.y - lossRise, place.count, age);
			} else if (cable) {
				const p = midway(cablePath(cable.from, cable.to, cableSeats(cable)));
				if (p) burst(p.x, p.y, place.count, age);
			}
		}
		labels.reset();
	}
}

/** Marks module cells on the deck of the platform at `at`, from the deck painter's own layout so each sits exactly on
 * the cell drawn there: green where a module fits, red where it does not. */
function cellMarks(c: CanvasRenderingContext2D, at: PlaneRecord, { cols, rows, ok: fits, tiles }: NonNullable<LiveView['cell']>) {
	const anchor = liveCamera.anchor({ u: at.u, v: at.v, z: 0 });
	const o0 = deckCellOffset(cols, rows, 0), ou = deckCellOffset(cols, rows, 1), ov = deckCellOffset(cols, rows, cols);
	if (!o0 || !ou || !ov) return;
	const u = { x: (ou.x - o0.x) / 2, y: (ou.y - o0.y) / 2 }, v = { x: (ov.x - o0.x) / 2, y: (ov.y - o0.y) / 2 };
	for (const tile of tiles) {
		const o = deckCellOffset(cols, rows, tile);
		if (!o) continue;
		const p = { x: anchor.x + o.x, y: anchor.y - groundOffset + o.y };
		c.beginPath();
		c.moveTo(p.x - u.x - v.x, p.y - u.y - v.y);
		c.lineTo(p.x + u.x - v.x, p.y + u.y - v.y);
		c.lineTo(p.x + u.x + v.x, p.y + u.y + v.y);
		c.lineTo(p.x - u.x + v.x, p.y - u.y + v.y);
		c.closePath();
		c.fillStyle = fits ? 'rgba(46,158,91,0.3)' : 'rgba(214,69,69,0.3)';
		c.fill();
		c.strokeStyle = fits ? ok : lost;
		c.lineWidth = 1;
		c.stroke();
	}
}

/** A place a packet was lost, other than on a deck: over a building, or on the fiber between two. */
export interface LossPlace { readonly node?: string; readonly cable?: string; readonly count: number; readonly since: number }

/**
 * When each packet was lost, in real ms, so its burst and callout play out at screen pace: a tray that stopped on a
 * deck, a packet a building turned away or dropped, and a request lost on a fiber. The record says what was lost and
 * where; this only remembers when the floor first showed it, and never changes the service. Losses at one building or
 * on one fiber within a callout's hold share one callout, which counts them.
 */
export class LossSignals {
	private readonly trays = new Map<number, number>();
	private readonly counted = new Set<string>();
	private readonly spots = new Map<string, { node?: string; cable?: string; count: number; since: number }>();
	private last = -Infinity;
	/** Notes what was lost between the last frame and `now`; returns how many, for one sound per frame. */
	update(traffic: TrafficView, now: number, realMs: number) {
		if (now < this.last) {
			this.trays.clear();
			this.counted.clear();
			this.spots.clear();
		}
		let fresh = 0;
		// A request a platform turned away because its tray stopped is shown where the tray stopped.
		let stopped: Map<string, GridTrace[]> | undefined;
		for (const w of traffic.walks ?? []) {
			const t = w.trace;
			if (!t.stop || !t.steps.length) continue;
			const at = w.node + '/' + t.key;
			const list = (stopped ??= new Map()).get(at);
			if (list) list.push(t);
			else stopped.set(at, [t]);
			if (t.end > now || t.end <= this.last || this.trays.has(t.id)) continue;
			this.trays.set(t.id, realMs);
			fresh++;
		}
		const lose = (key: string, place: string, node?: string, cable?: string) => {
			if (this.counted.has(key)) return;
			this.counted.add(key);
			const spot = this.spots.get(place);
			if (spot && realMs - spot.since < lossHoldMs) spot.count++;
			else this.spots.set(place, { node, cable, count: 1, since: realMs });
			fresh++;
		};
		for (const s of traffic.stays) {
			if (!s.lost || s.end > now || s.end <= this.last) continue;
			if (stopped?.get(s.node + '/' + s.key)?.some(t => t.steps[0].arrive <= s.end + 1 && t.end >= s.arrive - 1)) continue;
			lose(s.id + '@' + s.node + '@' + s.arrive, s.node, s.node);
		}
		// A failure on its way home is a reply; only a request that never arrived was lost on the fiber.
		for (const leg of traffic.legs) {
			if (!leg.lost || leg.reply || leg.t1 > now || leg.t1 <= this.last) continue;
			lose(leg.id + '@' + leg.cable + '@' + leg.t0, leg.cable, undefined, leg.cable);
		}
		this.last = now;
		if (this.trays.size > 400) for (const [id, at] of this.trays) if (realMs - at > lossHoldMs) this.trays.delete(id);
		if (this.counted.size > 2000) this.counted.clear();
		for (const [place, spot] of this.spots) if (realMs - spot.since > lossHoldMs) this.spots.delete(place);
		return fresh;
	}
	/** Real ms since the tray burst; a burst seen only now (a seek, a first frame) starts fresh. */
	age(id: number, realMs: number) {
		const at = this.trays.get(id);
		if (at === undefined) { this.trays.set(id, realMs); return 0; }
		return realMs - at;
	}
	/** The buildings and fibers with a loss still showing. */
	places(): Iterable<LossPlace> { return this.spots.values(); }
}

const labelPens = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof lossLabels>>();
/** The callout pen for one canvas. The floor pans and zooms, so its callouts have no edges to stay inside. */
function labelPen(c: CanvasRenderingContext2D) {
	let pen = labelPens.get(c);
	if (!pen) labelPens.set(c, pen = lossLabels(c));
	return pen;
}

/**
 * When the launch dock's crane last sent a request out and last took a reply in, in real ms, for its glass cores.
 * The record says when each leg crossed; this only remembers the latest crossing at the dock, as the factory
 * floor's `contact` does, and never changes the service.
 */
export class CraneSignals {
	private sentAt = -Infinity;
	private returnedAt = -Infinity;
	private seen = -Infinity;
	/** Looks at legs that set out from or came back to a dock between the last frame drawn and `now`. */
	update(traffic: TrafficView, docks: ReadonlySet<string>, now: number, realMs: number) {
		if (now < this.seen) this.seen = -Infinity;
		for (const leg of traffic.legs) {
			if (!docks.has(leg.from)) continue;
			const at = leg.reply ? leg.t1 : leg.t0;
			if (at <= this.seen || at > now || (leg.reply && leg.lost)) continue;
			// A core stays lit for its whole flash before the next one restarts it.
			if (leg.reply) { if (realMs - this.returnedAt >= 540) this.returnedAt = realMs; }
			else if (realMs - this.sentAt >= 540) this.sentAt = realMs;
		}
		this.seen = now;
		return { sent: realMs - this.sentAt, returned: realMs - this.returnedAt };
	}
}

/** The light of one leg in its fiber. Legs last one hop, the length of the fiber's own pulse. */
function pulse(c: CanvasRenderingContext2D, line: NonNullable<ReturnType<typeof fiberFor>>, leg: TrafficLeg, now: number, backward: boolean, raised: boolean) {
	const elapsed = (now - leg.t0) * messageHopMs / Math.max(1e-6, leg.t1 - leg.t0);
	line.pulse(c, elapsed, backward, leg.lost ? light.fault : leg.reply ? light.reply : light.request, 0, undefined, false, raised);
}
const afterglowMs = 6 * messageHopMs / 4;
/** How far above a building's foot its loss bursts, about the top of a standard machine. */
const lossRise = 40;

/** The point half way along a path. */
function midway(path: readonly Point[]): Point | undefined {
	let total = 0;
	for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
	let left = total / 2;
	for (let i = 1; i < path.length; i++) {
		const span = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
		if (span >= left && span > 0) {
			const t = left / span;
			return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t };
		}
		left -= span;
	}
	return path[0];
}

/** The crane's strand for the fiber painter, keyed so a cached fiber follows the crane if it moves. */
function craneLead(id: string, crane: ReturnType<typeof modem>): CraneLead {
	return { key: id, strand: (plug, pose, incoming) => crane.strand(plug, pose, incoming) };
}

/** A plain line, while a fiber's art is still loading. */
function stroke(c: CanvasRenderingContext2D, path: readonly Point[], color: string, width: number) {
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

/** What a Query asks, as the request it answers reads it: GET a row, POST a new one, PUT one copied from elsewhere. */
const verbTag = { select: 'GET', insert: 'POST', apply: 'PUT', delete: 'DEL' } as const;

/** A tag over each set Query of a platform, naming its verb, at the cell the deck painter draws it on. */
function verbTags(c: CanvasRenderingContext2D, platform: Platform) {
	const { cols, rows } = platform.grid;
	const anchor = liveCamera.anchor({ u: platform.at.u, v: platform.at.v, z: 0 });
	c.font = '9px "Space Mono", monospace';
	for (const m of platform.modules) {
		const verb = m.type === 'query' ? m.config?.statement?.verb : undefined;
		const o = verb && deckCellOffset(cols, rows, m.cell.row * cols + m.cell.col);
		if (!verb || !o) continue;
		const text = verbTag[verb], w = Math.ceil(c.measureText(text).width) + 6;
		const x = Math.round(anchor.x + o.x - w / 2), y = Math.round(anchor.y - groundOffset + o.y - 30);
		c.fillStyle = ink;
		c.fillRect(x, y, w, 11);
		c.fillStyle = '#fff';
		c.fillText(text, x + 3, y + 8);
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
/** The building under a screen point (in view pixels): the one whose visible top is there. A server platform is found
 * by its raised deck surface, the rest by their ground footprint, widened by `margin` tiles. */
export function buildingAt(floor: Floor, p: Point, margin = 0, accepts: (b: Building) => boolean = () => true) {
	const ground = liveCamera.onPlane(p, 0);
	let raised: PlaneRecord | undefined;
	let hit: Building | undefined;
	for (const b of floor.buildings()) {
		if (!accepts(b)) continue;
		const { tiles, depth } = b.footprint();
		const rise = b.def.deck?.rise;
		const at = rise ? (raised ??= liveCamera.onPlane(p, rise)) : ground;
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
		const d = distanceTo(cablePath(cable.from, cable.to, cableSeats(cable)), { x: p.x, y: p.y + 4 });
		if (d <= reach && (!best || d < best.d)) best = { id: cable.id, d };
	}
	return best?.id;
}
