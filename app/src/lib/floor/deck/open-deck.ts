import { exitFor, sharedLift, returnTile, tileOwners, type Grid, type Trace } from '../../game/resources/module-grid';
import { spillMotion } from './grid-motion';
import { gridLayout, gridPainter, ethernetShutterArt, moduleArt, packHatchArt, paintDeckEdge, paintDeckLoadWindow, paintGhostHousings, paintHousings, type DeckGhost, type DeckGlow } from './grid-floor';
import { serviceDeckRise } from '../camera/deck-grid';
import type { RiserLights } from './riser-light';
import { gridCargo } from './grid-cargo';
import { halfTile } from '$lib/floor/camera/workshop-camera';
import type { Machine } from '../../game/service/topology';
import { platformDeck } from '../../game/placeables/catalog';
const supportArt = '/machines/pallet-support.png';
import { deckTierShadow, paintSupports, tierSupports } from './tier-shadow';

type DeckProgram = NonNullable<Machine['program']>;

export interface OpenDeck extends DeckProgram {
	readonly host: string;
	/** Measured ticket ID. The selected fitting is a separate grid index. */
	readonly focus?: number;
	readonly selected?: number;
	readonly choose: (index: number) => void;
}

const deckFrames = new Map<string, { layout: ReturnType<typeof gridLayout>; center: { x: number; y: number } }>();
/** The one layout of a deck of this size: its cells come from `Platform.cellPosition` through the workshop camera,
 * centred in a frame with room for the modules that stand on the edge cells. */
function deckFrame(cols: number, rows: number) {
	const key = cols + 'x' + rows;
	let frame = deckFrames.get(key);
	if (!frame) {
		const w = (cols + rows) * 2 * halfTile.x + 64, h = (cols + rows) * 2 * halfTile.y + 80;
		const center = { x: w / 2, y: h / 2 };
		deckFrames.set(key, frame = { layout: gridLayout(cols, rows, { w, h, center }), center });
	}
	return frame;
}

/** Keep the workshop camera's origin on the installed machine's feet.
 * Both the depth pass and the map buttons use these same projected cells. */
export function deckMount(grid: Grid, width: number) {
	const owners = tileOwners(grid, width);
	if (!owners || !grid.length) return;
	const { center, layout } = deckFrame(width, grid.length / width);
	const labels = owners.map((owner, i) => {
		const block = grid[owner];
		if (!block) return 'Vacant';
		if (block.kind === 'ethernet') return 'Ethernet';
		if (block.kind === 'turn') return 'Conveyor';
		if (block.kind !== 'query') return block.kind;
		const hit = returnTile(owner, block.direction, exitFor(block, true), width);
		const port = i === owner ? 'Send' : sharedLift(block) ? i === hit ? 'Shared return' : 'Idle lift' : i === hit ? 'Hit return' : 'Miss return';
		return port + ' · ' + (block.source ?? 'Query');
	});
	return { owners, labels, center, layout, supports: tierSupports(layout, grid) };
}

/** Where a stopped tray burst on screen, for the floor to paint the burst and its callout over everything. */
export interface TraySpill { readonly id: number; readonly x: number; readonly y: number; /** When it burst, in simulated ms. */ readonly at: number }

/** A deck cell's centre relative to the platform's anchor, in the same layout the deck painter draws. */
export function deckCellOffset(cols: number, rows: number, index: number) {
	const { center, layout } = deckFrame(cols, rows);
	const cell = layout.centers[index];
	return cell && { x: cell.x - center.x, y: cell.y - center.y };
}

export type MountedDeck = { program: OpenDeck; mount: NonNullable<ReturnType<typeof deckMount>> };

export const deckAssets = [moduleArt, gridCargo, supportArt, ethernetShutterArt, packHatchArt] as const;
const storeyPitch = platformDeck.storey;
/** How far the top deck of a stack of `storeys` stands above the bottom one, in art pixels. */
export const storeyRise = (storeys = 1) => (storeys - 1) * storeyPitch;
type DeckArt = Parameters<typeof gridPainter>[1];

/** Cache one native raster per installed program. Hosts sharing a grid can
 * reuse the same idle pass. A live pass samples only the current host. */
function fittedDeck(art: DeckArt, grid: Grid, mount: Pick<MountedDeck['mount'], 'layout' | 'center' | 'supports'>) {
	const { layout, center } = mount;
	const raster = document.createElement('canvas');
	raster.width = layout.w;
	raster.height = layout.h;
	const tickets: Trace[] = [];
	const paint = gridPainter(raster, art, layout, grid, tickets, false);
	let shadowLayer: { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D; mask: HTMLCanvasElement } | undefined;
	let idle = false;
	let phase = -1;
	let shown: DeckGhost | undefined;
	let lit: readonly DeckGlow[] | undefined;
	let occupied = false;
	let rasterVersion = 0;
	let shadowVersion = -1;
	function draw(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, still: boolean,
		traces: readonly Trace[], selected?: number, focus?: number, belt = -1, shaded = false, ghost?: DeckGhost, glow?: readonly DeckGlow[]) {
		const resting = !traces.length && selected === undefined;
		if (!idle || !resting || belt !== phase || ghost !== shown || glow !== lit) {
			tickets.length = 0;
			let ticket: Trace | undefined;
			for (const trace of traces) {
				tickets.push(trace);
				if (trace.id === focus) ticket = trace;
			}
			const step = ticket && now <= ticket.end ? ticket.steps.findLast(s => s.start <= now) : undefined;
			occupied = paint(now, still, step?.index, !!ticket?.stop && now >= ticket.end, selected ?? -1, ticket, belt, ghost, glow);
			rasterVersion++;
			idle = resting;
			phase = belt;
			shown = ghost;
			lit = glow;
		}
		if (!shaded) {
			ctx.drawImage(raster, x - center.x, y - center.y);
			return occupied;
		}
		if (!shadowLayer) {
			const canvas = document.createElement('canvas');
			canvas.width = layout.w;
			canvas.height = layout.h;
			shadowLayer = { canvas, pen: canvas.getContext('2d')!,
				mask: deckTierShadow(layout.w, layout.h, { x: center.x, y: center.y - serviceDeckRise },
					layout.width, grid.length / layout.width, storeyPitch) };
		}
		const { canvas, pen, mask } = shadowLayer;
		if (shadowVersion !== rasterVersion) {
			pen.clearRect(0, 0, canvas.width, canvas.height);
			pen.drawImage(raster, 0, 0);
			pen.globalCompositeOperation = 'source-atop';
			pen.drawImage(mask, 0, 0);
			pen.globalCompositeOperation = 'source-over';
			shadowVersion = rasterVersion;
		}
		ctx.drawImage(canvas, x - center.x, y - center.y);
		return occupied;
	}
	return { layout, center, supports: mount.supports, draw };
}

/** The workshop painter clears its own raster. Composite in the machine's
 * normal depth slot, leaving cables and the other buildings on the floor. */
export function deckRenderer(image: (url: string) => HTMLImageElement | undefined) {
	let art: DeckArt | undefined;
	let unpowered: CanvasRenderingContext2D | undefined;
	// One raster per deck of a stack, so a deck at rest is not repainted while another one works.
	const fittings = new WeakMap<Grid, ReturnType<typeof fittedDeck>[]>();
	/** The trays on each deck of the stack being drawn. */
	const onStorey: Trace[][] = [];
	return (ctx: CanvasRenderingContext2D, x: number, y: number, now: number, still: boolean,
		program: DeckProgram, open?: MountedDeck, belt = -1, offline = false, spills?: TraySpill[], ghost?: DeckGhost, glow?: readonly DeckGlow[], lights?: RiserLights) => {
		if (!art) {
			const atlas = image(moduleArt), cargo = image(gridCargo), shutters = image(ethernetShutterArt), hatch = image(packHatchArt);
			if (!atlas || !cargo || !shutters || !hatch) return false;
			art = { atlas, cargo, shutters, images: { [moduleArt]: atlas, [gridCargo]: cargo, [ethernetShutterArt]: shutters, [packHatchArt]: hatch } };
		}
		const { grid, width, storeys = 1 } = program;
		let decks = fittings.get(grid);
		if (!decks || decks[0].layout.width !== width) {
			const mount = open?.mount ?? deckMount(grid, width);
			if (!mount) return false;
			fittings.set(grid, decks = [fittedDeck(art, grid, mount)]);
		}
		while (decks.length < storeys) decks.push(fittedDeck(art, grid, decks[0]));
		// Every deck of a stack is the same modules. Each shows the trays its own record names; a tray of a deck taken
		// away shows on none.
		for (let i = 0; i < storeys; i++) (onStorey[i] ??= []).length = 0;
		for (const trace of program.traces) {
			const storey = trace.storey ?? 0;
			if (storey < storeys) onStorey[storey].push(trace);
		}
		const support = storeys > 1 ? image(supportArt) : undefined;
		const { layout, center, supports } = decks[0];
		const left = x - center.x, bottom = y - center.y;
		// Dim the complete stack once. A rear cable must still disappear behind solid steel during an outage.
		let pen = ctx;
		const height = layout.h + storeyRise(storeys), upper = bottom - storeyRise(storeys);
		if (offline) {
			pen = unpowered ??= document.createElement('canvas').getContext('2d')!;
			if (pen.canvas.width < layout.w) pen.canvas.width = layout.w;
			if (pen.canvas.height < height) pen.canvas.height = height;
			pen.setTransform(1, 0, 0, 1, -left, -upper);
			pen.clearRect(left, upper, layout.w, height);
		}
		paintDeckEdge(pen, art, layout, 'skirt', left, bottom);
		for (let i = 0; i < storeys; i++) {
			const top = i === storeys - 1;
			const at = y - storeyRise(i + 1), dy = at - center.y;
			const shed = !top && support;
			if (shed) paintSupports(pen, shed, supports.rear, left, dy, lights, i, still);
			const occupied = decks[i].draw(pen, x, at, now, still, onStorey[i], top ? open?.program.selected : undefined,
				open?.program.focus, belt, !top, top ? ghost : undefined, top ? glow : undefined);
			paintDeckEdge(pen, art, layout, 'rim-light', left, dy);
			if (shed) paintSupports(pen, shed, supports.trusses, left, dy);
			// The near jacks project beyond the bracing. Their risers seat on the lids below the next deck.
			paintHousings(pen, art, layout, grid, true, left, dy);
			if (shed) paintSupports(pen, shed, supports.risers, left, dy, lights, i, still);
			if (top && ghost) paintGhostHousings(pen, art, layout, ghost, true, left, dy);
			paintDeckLoadWindow(pen, art, layout, occupied, left, dy);
		}
		if (offline) {
			pen.globalCompositeOperation = 'source-atop';
			pen.fillStyle = 'rgba(13,24,42,0.64)';
			pen.fillRect(left, upper, layout.w, height);
			pen.globalCompositeOperation = 'source-over';
			ctx.drawImage(pen.canvas, 0, 0, layout.w, height, left, upper, layout.w, height);
		}
		if (spills) {
			// A stopped tray bursts where it ended: past the edge it rode off, against the module it jammed on, or in place.
			// One on a deck taken away bursts where that deck was.
			for (const trace of program.traces ?? []) {
				const last = trace.steps.at(-1), storey = trace.storey ?? 0;
				if (!trace.stop || !last || now < trace.end) continue;
				const top = y - storeyRise(storey + 1);
				const tray = spillMotion(trace, trace.end, layout.stride, grid, width);
				const cell = layout.centers[tray?.index ?? last.index];
				if (!cell) continue;
				spills.push({ id: trace.id, at: trace.end, x: x - center.x + cell.x + (tray?.x ?? 0),
					y: top - center.y + cell.y + (tray?.y ?? 0) - 11 - (tray?.lift ?? 0) });
			}
		}
		return true;
	};
}
