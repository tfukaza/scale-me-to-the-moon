// Paints a running floor. It reads the placeables floor for what stands where, the live service's board for which
// cables carry requests, and its traffic record for every packet at the playhead. It never advances or changes the
// service: the same state paints the same picture at any speed.
import { modem, modemArt, modemPose } from './buildings/modem';
import type { Floor } from '../game/placeables/floor';
import type { Zone } from '$lib/game/live/timeline';
import { Platform, type Building, type Cable } from '../game/placeables/entities';
import type { PlaneRecord } from '../game/placeables/defs';
import { buildingDef } from '../game/placeables/catalog';
import type { TrafficStay, TrafficView } from '../game/traffic';
import type { Board } from '../game/service/topology';
import { machineSprite, sheetFoot, spriteFamilies } from './buildings/machine-sprites';
import type { ServiceArt } from '../game/placeables/service-art';
import { engineKindOf, moduleProgram } from '../game/live/floor-board';
import { deckCellOffset, deckAssets, deckRenderer, storeyRise, type TraySpill } from './deck/open-deck';
import { lossHoldMs, lossLabels, paintPacketBurst } from './effects/packet-burst';
import { lossesAt } from './effects/losses';
import { craneFlashMs } from './buildings/lunar-crane';
import { stageOf } from '../game/pace';
import { tileOwners, type Block, type Grid } from '../game/resources/module-grid';
import { onVault, vault, vaultArt, vaultCargo, vaultHeight } from './buildings/vault';
import { gridCargo } from './deck/grid-cargo';
import { groundOffset, halfTile } from '$lib/floor/camera/workshop-camera';
import { WorkshopCamera } from '$lib/floor/camera/workshop-camera';
import type { Point } from '../game/polyline';
import { cablePath, cableSeats, callerOf, distanceTo, fiberFor, jackets, legCable, paintCable, type CableSeats, type CraneLead } from './cable/cable';
import { flightLight } from './deck/flight-light';
import { RiserLights } from './deck/riser-light';
import { gridCastings, registerMachine, type DeckGhost, type DeckGlow } from './deck/grid-floor';
import { moduleTiles, onTopDeck } from './deck/platform-modules';
import { glower } from './effects/glow';
import type { Highlight, Tone } from './target';
import { beltPhase } from './deck/grid-motion';
import { loopPose, machineLoop } from './animation/clip';
import type { Trace as GridTrace } from '../game/resources/module-grid';
import { waitingAt, messageHopMs, type TrafficLeg } from '../game/traffic';

/** The camera's world origin sits at the canvas origin; the view translates and scales around it. */
export const liveCamera = new WorkshopCamera({ w: 0, h: 0 });

export interface LiveView {
	readonly floor: Floor;
	readonly board: Board;
	readonly traffic: TrafficView;
	/** The simulated time to draw: the one clock every picture on the floor is read from. */
	readonly now: number;
	/** Simulated ms played per ms of screen time at 1×. A loop or a burst is timed in stage ms: `now` over this. */
	readonly pace: number;
	/** Machines out of service at `now`. */
	readonly down: ReadonlySet<string>;
	/**
	 * What glows: the target under the pointer, what is selected, what a click would remove. A module, a building and
	 * a cable glow the same way, by tone. When two name the same thing, the later one shows.
	 */
	readonly highlights?: readonly Highlight[];
	/** The building the Buildings tool would place; a server platform being dragged out carries its size. */
	readonly ghost?: { readonly type: string; readonly at: PlaneRecord; readonly ok: boolean; readonly size?: { readonly tiles: number; readonly depth: number } };
	/** A cable being pulled out of a building: to a view point while it dangles, or onto the building it snapped to. */
	readonly lead?: { readonly from: string; readonly at: Point; readonly to?: string; readonly seats?: CableSeats };
	/** Sites on the deck, drawn under everything; a zone whose id is in `down` is dark. */
	readonly zones?: readonly Zone[];
	/** Module cells marked on platform decks: where an armed or carried module would go. */
	readonly marks?: readonly CellMark[];
}

/** Module cells marked on the deck of platform `host`: where a module would be fitted. Cells are counted row by row, as
 * the deck painter lays them out. */
export interface CellMark {
	readonly host: string; readonly cols: number; readonly rows: number;
	readonly tiles: readonly number[];
	/** Whether the module fits there. */
	readonly ok: boolean;
	/** The deck as it would be with the armed module fitted on cell `index`; the module is drawn faintly from it. */
	readonly ghost?: { readonly grid: Grid; readonly index: number };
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
export function paintThumb(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, size: number, level = 1, replica = false) {
	c.setTransform(1, 0, 0, 1, 0, 0);
	c.clearRect(0, 0, c.canvas.width, c.canvas.height);
	c.imageSmoothingEnabled = false;
	const def = buildingDef(type);
	const tiles = def.footprint.tiles, depth = def.footprint.depth ?? tiles;
	const p = liveCamera.anchor({ u: 0, v: 0, z: 0 });
	// A building's art spans about its footprint across and stands up to 130 px tall.
	const height = def.art === 'postgresql' ? vaultHeight(level) : 0;
	const span = Math.max((tiles + depth) * halfTile.x + 24, 150, height + 56);
	const scale = size / span;
	const center = height ? (size + (height - 42) * scale) / 2 + groundOffset * scale : size * 0.62;
	c.setTransform(scale, 0, 0, scale, size / 2 - p.x * scale, center - p.y * scale);
	if (def.art === 'modem') {
		const art = sheets.get(modemArt);
		if (!art) return false;
		modem(art, liveCamera, { u: 0, v: 0, z: 0 }).paint(c, 0, true, [], []);
		return true;
	}
	return body(c, sheets, type, { u: 0, v: 0 }, level, 0, 0, true, { id: 'thumb:' + type, cols: Math.round(tiles), rows: Math.round(depth) }, undefined, replica);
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

// One glow for every highlighted target. A building's body and a cable are each painted once more for theirs.
const bodyGlow = glower(), cableGlow = glower();
const buildingTones = new Map<string, Tone>(), cableTones = new Map<string, Tone>();
/** Art pixels of room round a cable's path for its jacket and jacks. */
const glowMargin = 24;
/** The box a building's body is painted in for its glow: round the corners of its footprint, with room beside it for
 * connector housings, above it for a tall machine and below it for the deck's skirt. */
function glowBox(b: Building) {
	const { tiles, depth } = b.footprint();
	let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
	for (let corner = 0; corner < 4; corner++) {
		const p = liveCamera.anchor({ u: b.at.u + (corner & 1 ? tiles : -tiles) / 2, v: b.at.v + (corner & 2 ? depth : -depth) / 2, z: 0 });
		left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
	}
	const x = Math.floor(left) - 64, y = Math.floor(top) - 280;
	return { x, y, w: Math.ceil(right) + 64 - x, h: Math.ceil(bottom) + 72 - y };
}
/** The highlighted modules of each platform as its deck painter takes them, kept for as long as the list is the same
 * one, so a deck repaints only when its highlights change. */
const deckGlows = new WeakMap<readonly Highlight[], Map<string, DeckGlow[]>>();
function deckGlowsOf(highlights: readonly Highlight[]) {
	let by = deckGlows.get(highlights);
	if (by) return by;
	by = new Map();
	for (const { target, tone } of highlights) {
		if (target.kind !== 'module') continue;
		const glows = by.get(target.platform.id);
		const glow = { cells: moduleTiles(target.module), tone };
		if (glows) glows.push(glow);
		else by.set(target.platform.id, [glow]);
	}
	deckGlows.set(highlights, by);
	return by;
}

// Server platforms draw as their module deck, PostgreSQL as the vault and the launch dock as the crane. These three
// never fall back to a machine sheet: until their art has loaded they draw nothing but their plate.
const riserLights = new RiserLights();
const deckPainters = new WeakMap<SpriteSheets, ReturnType<typeof deckRenderer>>();
interface DeckProgram { readonly grid: readonly (Block | null)[]; readonly width: number; readonly traces: []; readonly storeys?: number }
const programs = new Map<string, { key: string; program: DeckProgram }>();

/** A platform's module program and how many decks of it are stacked, kept while its size, modules and stack stay the
 * same so the deck is fitted once. */
function programOf(id: string, cols: number, rows: number, platform?: Platform) {
	const storeys = platform?.storeys ?? 1;
	const key = cols + 'x' + rows + 'x' + storeys + (platform ? ':' + platform.modules.map(m => m.cell.col + ',' + m.cell.row + m.type + m.direction).join(';') : '');
	const have = programs.get(id);
	if (have?.key === key) return have.program;
	const program: DeckProgram = platform ? { ...moduleProgram(platform), traces: [], storeys }
		: { grid: Array<Block | null>(cols * rows).fill(null), width: cols, traces: [] };
	programs.set(id, { key, program });
	return program;
}

/** Draws a building's body at `at`, at stage time `stage`. A machine with a work loop shows it `loop` stage ms in.
 * Returns false while its art is still loading. */
function body(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, at: PlaneRecord, level: number, state: 0 | 1 | 2,
	stage: number, still: boolean, platform?: { id: string; cols: number; rows: number; entity?: Platform },
	walks?: { readonly now: number; readonly traces: readonly GridTrace[]; readonly flying: readonly TrafficLeg[]; readonly spills?: TraySpill[] }, readOnly = false, ghost?: DeckGhost,
	loop = stage, glow?: readonly DeckGlow[], store?: VaultFrame) {
	const def = buildingDef(type);
	const p = liveCamera.anchor({ u: at.u, v: at.v, z: 0 });
	if (def.deck && platform) {
		for (const url of deckAssets) sheets.get(url);
		let draw = deckPainters.get(sheets);
		if (!draw) deckPainters.set(sheets, draw = deckRenderer(url => sheets.get(url)));
		const program = programOf(platform.id, platform.cols, platform.rows, platform.entity);
		const storeys = platform.entity?.storeys ?? 1;
		const lights = walks && storeys > 1 && state !== 2
			? riserLights.sample(platform.id, program.grid, storeys, walks.traces, walks.flying, walks.now) : undefined;
		// The belts run with the service at the platform's CPU speed, and stand still while it has no power.
		return draw(c, p.x, p.y - groundOffset, walks?.now ?? 0, still, walks?.traces.length ? { ...program, traces: walks.traces } : program,
			undefined, walks && state !== 2 ? beltPhase(walks.now, level, still) : -1, state === 2, walks?.spills, ghost, glow, lights);
	}
	if (def.art === 'postgresql') {
		const art = sheets.get(vaultArt), cargo = sheets.get(gridCargo);
		if (!art || !cargo) return false;
		const load = store?.stroke?.store?.load ?? store?.stroke?.store?.result;
		const cartons = load && !load.part ? sheets.get(vaultCargo) : undefined;
		vault(c, { vault: art, parts: cargo, cartons }, p.x, p.y, readOnly, store?.stroke,
			store?.now ?? 0, stage, still, store?.active ?? 0, state === 2, level);
		return true;
	}
	machine(c, sheets, type, at, level, state, loop);
	return true;
}

/** By machine: when its run of work began, and the latest moment it was serving, up to the playhead. */
const runFrom = new Map<string, number>(), runLast = new Map<string, number>();
const waiting = new Map<string, number>();
// One count per physical Query jack. Reuse the slots across frames.
const queryLines: { host: string; cell: number; storey: number; count: number }[] = [];
let lines = 0;
function queueAtQuery(host: string, cell: number, storey: number) {
	for (let i = 0; i < lines; i++) {
		const line = queryLines[i];
		if (line.host === host && line.cell === cell && line.storey === storey) {
			line.count++;
			return;
		}
	}
	const line = queryLines[lines++] ??= { host, cell, storey, count: 0 };
	line.host = host;
	line.cell = cell;
	line.storey = storey;
	line.count = 1;
}

/** When a mechanism that began at `from` and was last serving at `last` finishes the stroke it is in. */
function strokesEnd(from: number, last: number, stroke: number) {
	return from + Math.max(1, Math.ceil((last - from) / stroke - 1e-9)) * stroke;
}

function machine(c: CanvasRenderingContext2D, sheets: SpriteSheets, type: string, at: PlaneRecord, level: number, state: 0 | 1 | 2, stage: number) {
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
	// One row for each state: at rest, at work and overloaded. The two loops show a pose each frame of the stage clock.
	const w = sheet.width / machineLoop.poses, h = sheet.height / 3;
	const col = state ? loopPose(stage, machineLoop) : 0;
	c.drawImage(sheet, col * w, state * h, w, h, g.x - sheetFoot.x, g.y - (h - sheetFoot.fromBottom), w, h);
}

interface VaultFrame {
	now: number;
	active: number;
	stroke?: TrafficStay;
}

/** Paints one frame of the floor into a context already translated and scaled to the view. */
export function paintLive(c: CanvasRenderingContext2D, view: LiveView, sheets: SpriteSheets) {
	const { floor, board, traffic, now, down } = view;
	const stage = stageOf(now, view.pace);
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

	// Which machines are working or have packets waiting at the playhead. A machine's mechanism runs whole strokes:
	// it starts with the first packet it serves, keeps on while packets follow, and finishes the stroke it is in.
	const strokeMs = machineLoop.ms * view.pace;
	waiting.clear();
	lines = 0;
	runFrom.clear();
	runLast.clear();
	const stores = new Map<string, VaultFrame>();
	for (const s of traffic.stays) {
		if (s.arrive > now) continue;
		const onDisk = s.store && s.start <= now && s.end > now;
		if (onDisk || (s.sql?.cpu !== undefined && s.sql.cpu <= now && now < s.sql.processed! && now < s.end)) {
			let frame = stores.get(s.node);
			if (!frame) stores.set(s.node, frame = { now, active: 0 });
			frame.active++;
			if (onDisk) frame.stroke = s;
		}
		if (s.start <= now) {
			const from = runFrom.get(s.node), last = Math.min(s.end, now);
			if (from === undefined || s.start > strokesEnd(from, runLast.get(s.node)!, strokeMs)) {
				runFrom.set(s.node, s.start);
				runLast.set(s.node, last);
			} else {
				// Service recorded out of order belongs to the run it touches, which began with whichever came first.
				if (s.start < from) runFrom.set(s.node, s.start);
				if (last > runLast.get(s.node)!) runLast.set(s.node, last);
			}
		} else {
			const node = waitingAt(s, now);
			if (node && s.query) queueAtQuery(node, s.query.cell, s.query.storey);
			else if (node) waiting.set(node, (waiting.get(node) ?? 0) + 1);
		}
	}

	// The launch dock is the lunar crane: its fiber hangs from the jib down past the deck, so the drop goes first.
	const craneArt = sheets.get(modemArt);
	const still = reducedMotion();
	const pose = modemPose(stage, still);
	const cranes = new Map<string, ReturnType<typeof modem>>();
	if (craneArt) for (const b of buildings) if (b.def.art === 'modem') {
		const crane = modem(craneArt, liveCamera, { u: b.at.u, v: b.at.v, z: 0 });
		crane.drop(c, 0, 0, pose);
		cranes.set(b.id, crane);
	}

	for (const b of buildings) {
		if (cranes.has(b.id)) continue;
		const { tiles, depth } = b.footprint();
		plate(c, b.at, tiles, depth, down.has(b.id) ? '#f3d7d7' : '#e4e6ea', '#b7bcc4');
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
		body(c, sheets, placing.type, placing.at, 1, 0, stage, still, { id: 'ghost', cols: Math.round(placing.tiles), rows: Math.round(placing.depth) });
		c.globalAlpha = 1;
	};
	// The module an armed tool would fit, or a carried one would be put down as: its deck draws it among its modules.
	// What glows this frame, by what it is. A highlighted module glows in its deck's own raster.
	buildingTones.clear();
	cableTones.clear();
	for (const { target, tone } of view.highlights ?? []) {
		if (target.kind === 'building') buildingTones.set(target.building.id, tone);
		else if (target.kind === 'cable') cableTones.set(target.cable.id, tone);
	}
	const moduleGlows = view.highlights && deckGlowsOf(view.highlights);
	const fitting = view.marks?.find(mark => mark.ghost), moduleGhost = fitting?.ghost && deckGhost(fitting.ghost.grid, fitting.cols, fitting.tiles, fitting.ok);

	// Fibers run wall to wall along the tile axes; one that carries no requests wears a grey jacket. A fiber on the
	// launch dock joins the crane's hanging lead, so light that crosses it climbs on up the crane.
	const fibers = new Map<string, { line: ReturnType<typeof fiberFor>; jacket: string; dockEnd?: boolean }>();
	const cableBetween = new Map<string, Cable[]>();
	const byId = new Map(buildings.map(b => [b.id, b]));
	// Where two Queries of a platform reach the same building, a request lights the cable of the Query it left by.
	const caller = (leg: TrafficLeg) => {
		const platform = byId.get(leg.from);
		return platform instanceof Platform ? callerOf(platform, walksOf.get(leg.from) ?? [], leg) : undefined;
	};
	for (const cable of floor.cables()) {
		const pair = cable.from.id + '>' + cable.to.id, between = cableBetween.get(pair);
		if (between) between.push(cable);
		else cableBetween.set(pair, [cable]);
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
		const tone = cableTones.get(cable.id);
		if (tone) {
			let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
			for (const p of path) {
				left = Math.min(left, p.x); right = Math.max(right, p.x);
				top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
			}
			const x = Math.floor(left) - glowMargin, y = Math.floor(top) - glowMargin;
			cableGlow(c, tone, x, y, Math.ceil(right) + glowMargin - x, Math.ceil(bottom) + glowMargin - y, pen => line.install(pen, jacket));
		} else line.install(c, jacket);
		fibers.set(cable.id, { line, jacket, dockEnd: dock ? dock !== cable.from : undefined });
	}
	// A pulse fades on for a few ms after it lands, so legs that ended just now still show.
	const flying = traffic.legs.filter(leg => leg.t0 <= now && leg.t1 + afterglowMs > now);
	// Floor glass and its light share a depth. Only the raised sections run in front of the machinery.
	for (const leg of flying) {
		const hit = legCable(cableBetween, leg, caller), f = hit && fibers.get(hit.cable.id);
		if (f) pulse(c, f.line!, leg, now, hit!.backward, false);
	}

	for (const b of buildings) {
		if (placing && placing.at.u + placing.at.v < b.at.u + b.at.v) drawPlacing();
		const level = displayLevel(b, board);
		const began = runFrom.get(b.id);
		const busy = began !== undefined && now < strokesEnd(began, runLast.get(b.id)!, strokeMs);
		const state = down.has(b.id) ? 2 : busy ? 1 : 0;
		if (state === 2 && b.def.art !== 'postgresql' && !b.def.deck) c.globalAlpha = 0.45;
		const crane = cranes.get(b.id);
		if (crane) {
			// Each request the dock sent and each reply it took in lights a glass core for one flash, by its own recorded time.
			const sent: number[] = [], returned: number[] = [];
			for (const leg of traffic.legs) {
				if (leg.from !== b.id || (leg.reply && leg.lost)) continue;
				const age = stageOf(now - (leg.reply ? leg.t1 : leg.t0), view.pace), list = leg.reply ? returned : sent;
				if (age >= 0 && age < craneFlashMs && list.length < 8) list.push(age);
			}
			const tone = buildingTones.get(b.id);
			if (tone) {
				const box = glowBox(b);
				bodyGlow(c, tone, box.x, box.y, box.w, box.h, pen => crane.paint(pen, stage, still, sent, returned));
			} else crane.paint(c, stage, still, sent, returned);
			// The crane stands over its fibers' plugs: draw them again in front so the connector shows at its foot.
			for (const cable of floor.cables()) if (cable.from.id === b.id || cable.to.id === b.id) {
				const f = fibers.get(cable.id);
				if (f && f.dockEnd !== undefined) f.line!.frontPlug(c, f.dockEnd);
			}
			// Light already on a dock fiber goes on up the hanging lead, drawn over the crane.
			for (const leg of flying) {
				const hit = legCable(cableBetween, leg, caller), f = hit && fibers.get(hit.cable.id);
				if (f?.dockEnd !== undefined && (hit!.cable.from.id === b.id || hit!.cable.to.id === b.id)) pulse(c, f.line!, leg, now, hit!.backward, true);
			}
		}
		else {
			const { tiles, depth } = b.footprint();
			const paint = (pen: CanvasRenderingContext2D) => body(pen, sheets, b.type, b.at, level, state, stage, still,
				b instanceof Platform ? { id: b.id, cols: b.grid.cols, rows: b.grid.rows, entity: b } : { id: b.id, cols: Math.round(tiles), rows: Math.round(depth) },
				b instanceof Platform ? { now, traces: walksOf.get(b.id) ?? [], flying, spills } : undefined, !!b.setting('readOnly'),
				fitting?.host === b.id ? moduleGhost : undefined, state === 1 ? stageOf(now - began!, view.pace) : stage,
				moduleGlows?.get(b.id), stores.get(b.id));
			const tone = buildingTones.get(b.id);
			if (tone) {
				const box = glowBox(b);
				bodyGlow(c, tone, box.x, box.y, box.w, box.h, paint);
			} else paint(c);
			for (const mark of view.marks ?? []) if (mark.host === b.id) cellMarks(c, b.at, mark, b instanceof Platform ? storeyRise(b.storeys) : 0);
		}
		c.globalAlpha = 1;
		const queued = waiting.get(b.id) ?? 0;
		if (queued && !down.has(b.id)) {
			const p = groundOf(b.at);
			if (b.def.postgres) packages(c, p.x - 48, p.y + 12, queued);
			else queue(c, p, queued);
		}
		if (b instanceof Platform) verbTags(c, b);
		if (buildingTones.has(b.id) || down.has(b.id)) label(c, b, down.has(b.id), level);
	}
	drawPlacing();

	if (view.lead) {
		const from = byId.get(view.lead.from), to = view.lead.to ? byId.get(view.lead.to) : undefined;
		if (from) {
			// A loose lead ends in the plug in hand; a snapped one shows the fiber as it will be laid.
			const path = cablePath(from, to ?? liveCamera.onPlane(view.lead.at, 0), view.lead.seats);
			if (!paintCable(c, sheets, path, to ? jackets.snapped : jackets.pulled, to ? 0.85 : 1)) stroke(c, path, to ? ok : reply, 3);
		}
	}

	// Every loss bursts over everything with the same chips and "LOST" callout: a tray that stopped on a deck, a
	// packet a building turned away, a request that never came out of a fiber. Each plays from the time it was lost.
	const labels = labelPen(c);
	const burst = (x: number, y: number, count: number, at: number) => {
		const age = stageOf(now - at, view.pace);
		paintPacketBurst(c, x, y, age, still);
		labels.draw(x, y, count, age, still);
	};
	for (const s of spills) burst(s.x, s.y, 1, s.at);
	for (const place of lossesAt(traffic, now, lossHoldMs * view.pace).places.values()) {
		const b = place.node ? byId.get(place.node) : undefined;
		const cable = place.cable ? (cableBetween.get(place.cable) ?? cableBetween.get(place.cable.split('>').reverse().join('>')))?.[0] : undefined;
		if (b) {
			const p = groundOf(b.at);
			burst(p.x, p.y - lossRise, place.count, place.at);
		} else if (cable) {
			const p = midway(cablePath(cable.from, cable.to, cableSeats(cable)));
			if (p) burst(p.x, p.y, place.count, place.at);
		}
	}
	labels.reset();
}

/** Marks module cells on the deck of the platform at `at`, from the deck painter's own layout so each sits exactly on
 * the cell drawn there: green where a module fits, red where it does not. */
function cellMarks(c: CanvasRenderingContext2D, at: PlaneRecord, { cols, rows, ok: fits, tiles }: CellMark, rise = 0) {
	const anchor = liveCamera.anchor({ u: at.u, v: at.v, z: 0 });
	const o0 = deckCellOffset(cols, rows, 0), ou = deckCellOffset(cols, rows, 1), ov = deckCellOffset(cols, rows, cols);
	if (!o0 || !ou || !ov) return;
	const u = { x: (ou.x - o0.x) / 2, y: (ou.y - o0.y) / 2 }, v = { x: (ov.x - o0.x) / 2, y: (ov.y - o0.y) / 2 };
	for (const tile of tiles) {
		const o = deckCellOffset(cols, rows, tile);
		if (!o) continue;
		const p = { x: anchor.x + o.x, y: anchor.y - groundOffset + o.y - rise };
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

const labelPens = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof lossLabels>>();
/** The callout pen for one canvas. The floor pans and zooms, so its callouts have no edges to stay inside. */
function labelPen(c: CanvasRenderingContext2D) {
	let pen = labelPens.get(c);
	if (!pen) labelPens.set(c, pen = lossLabels(c));
	return pen;
}

/** The light of one leg in its fiber. Legs last one hop, the length of the fiber's own pulse. */
function pulse(c: CanvasRenderingContext2D, line: NonNullable<ReturnType<typeof fiberFor>>, leg: TrafficLeg, now: number, backward: boolean, raised: boolean) {
	const elapsed = (now - leg.t0) * messageHopMs / Math.max(1e-6, leg.t1 - leg.t0);
	line.pulse(c, elapsed, backward, flightLight(leg), 0, undefined, false, raised);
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

function packages(c: CanvasRenderingContext2D, left: number, top: number, count: number) {
	const x = Math.round(left), y = Math.round(top), shown = Math.min(count, 3);
	const more = count > shown ? '+' + (count - shown) : '';
	c.font = '9px "Space Mono", monospace';
	c.fillStyle = ink;
	c.fillRect(x, y, shown * 8 + 3 + (more ? Math.ceil(c.measureText(more).width) + 2 : 0), 11);
	for (let i = 0; i < shown; i++) {
		const u = x + 2 + i * 8;
		c.fillStyle = '#b76d46';
		c.fillRect(u, y + 3, 7, 6);
		c.fillStyle = '#e6a977';
		c.fillRect(u, y + 2, 7, 2);
		c.fillRect(u, y + 4, 5, 4);
		c.fillStyle = '#ffedd7';
		c.fillRect(u + 2, y + 2, 2, 4);
	}
	c.fillStyle = '#fff';
	if (more) c.fillText(more, x + shown * 8 + 2, y + 8);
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
		const x = Math.round(anchor.x + o.x - w / 2), y = Math.round(anchor.y - groundOffset + o.y - 30 - storeyRise(platform.storeys));
		c.fillStyle = ink;
		c.fillRect(x, y, w, 11);
		c.fillStyle = '#fff';
		c.fillText(text, x + 3, y + 8);
	}
	for (let i = 0; i < lines; i++) {
		const line = queryLines[i];
		if (line.host !== platform.id) continue;
		const o = deckCellOffset(cols, rows, line.cell);
		if (o) packages(c, anchor.x + o.x + 12, anchor.y - groundOffset + o.y - 17 - storeyRise(line.storey + 1), line.count);
	}
}

function label(c: CanvasRenderingContext2D, b: Building, down: boolean, level: number) {
	const p = groundOf(b.at);
	const decks = b instanceof Platform ? b.storeys : 1;
	const text = b.def.name + (level > 1 ? ' · performance ' + level : '') + (decks > 1 ? ' · ' + decks + ' decks' : '') + (down ? ' · offline' : '');
	c.font = '10px "Space Mono", monospace';
	const w = Math.ceil(c.measureText(text).width) + 8;
	const x = Math.round(p.x - w / 2), y = Math.round(p.y + 14);
	c.fillStyle = down ? lost : ink;
	c.fillRect(x, y, w, 14);
	c.fillStyle = '#fff';
	c.fillText(text, x + 4, y + 10);
}

/** Use an autoscaled vault's installed height even between requests. */
function displayLevel(b: Building, board?: Board) {
	const level = b.setting('level', 1);
	if (board && b.def.art === 'postgresql' && b.setting('autoscale', 0) > level)
		for (const n of board.nodes) if (n.id === b.id) return n.level;
	return level;
}

/** The building under a screen point (in view pixels): the one whose visible top is there. A server platform is found
 * by its raised deck surface, on any deck of its stack, a vault by its stack and other machines by their footprints. */
export function buildingAt(floor: Floor, p: Point, margin = 0, accepts: (b: Building) => boolean = () => true, board?: Board) {
	const ground = liveCamera.onPlane(p, 0);
	let raised: PlaneRecord | undefined;
	let hit: Building | undefined;
	for (const b of floor.buildings()) {
		if (!accepts(b)) continue;
		const { tiles, depth } = b.footprint();
		const rise = b.def.deck?.rise;
		const at = rise ? (raised ??= liveCamera.onPlane(p, rise)) : ground;
		let inside = Math.abs(b.at.u - at.u) <= tiles / 2 + margin && Math.abs(b.at.v - at.v) <= depth / 2 + margin;
		if (!inside && b instanceof Platform && b.storeys > 1) {
			// The decks above the first are the same surface, seen higher on screen: the top one, then the fronts of the others.
			const top = onTopDeck(b, at), du = top.u - at.u, dv = top.v - at.v;
			for (let storey = 1; storey < b.storeys && !inside; storey++) {
				const share = storey / (b.storeys - 1), u = at.u + du * share, v = at.v + dv * share;
				inside = Math.abs(b.at.u - u) <= tiles / 2 + margin && Math.abs(b.at.v - v) <= depth / 2 + margin;
			}
		}
		if (!inside && b.def.art === 'postgresql') {
			const origin = groundOf(b.at);
			inside = onVault(displayLevel(b, board), p.x - origin.x, p.y - origin.y);
		}
		if (inside && (!hit || b.at.u + b.at.v > hit.at.u + hit.at.v)) hit = b;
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
