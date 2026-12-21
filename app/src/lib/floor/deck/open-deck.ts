import { exitFor, sharedLift, returnTile, tileOwners, type Grid, type Trace } from '../../game/resources/module-grid';
import { spillMotion } from './grid-motion';
import { conveyorPhase, gridLayout, gridPainter, ethernetShutterArt, moduleArt, packHatchArt, paintDeckEdge, paintDeckLoadWindow, paintGhostHousings, paintHousings, type DeckGhost } from './grid-floor';
import { serviceDeckRise } from '../camera/deck-grid';
import { gridCargo } from './grid-cargo';
import { halfTile } from '$lib/floor/camera/workshop-camera';
import type { Machine } from '../../game/service/topology';
const supportArt = '/machines/pallet-support.png';
import { deckTierShadow, tierRise, tierSupport } from './tier-shadow';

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
	return { owners, labels, center, layout };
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
const storeyPitch = Math.round(tierRise / 3);
export const storeyRise = (storeys = 1) => (storeys - 1) * storeyPitch;
type DeckArt = Parameters<typeof gridPainter>[1];

/** Cache one native raster per installed program. Hosts sharing a grid can
 * reuse the same idle pass. A live pass samples only the current host. */
function fittedDeck(art: DeckArt, grid: Grid, mount: MountedDeck['mount']) {
	const { layout, center } = mount;
	const raster = document.createElement('canvas');
	raster.width = layout.w;
	raster.height = layout.h;
	const tickets: Trace[] = [];
	const rack = grid.some(block => block?.kind === 'pack');
	const renderer = () => gridPainter(raster, art, layout, grid, tickets, true, false, undefined, false, false);
	let paint = renderer();
	let shadowLayer: { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D; mask: HTMLCanvasElement } | undefined;
	let idle = false;
	let phase = -1;
	let shown: DeckGhost | undefined;
	let occupied = false;
	let rasterVersion = 0;
	let shadowVersion = -1;
	function draw(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, still: boolean,
		traces: readonly Trace[], selected?: number, focus?: number, belt = -1, shaded = false, ghost?: DeckGhost) {
		const resting = !traces.length && selected === undefined;
		if (!idle || !resting || belt !== phase || ghost !== shown) {
			tickets.length = 0;
			let ticket: Trace | undefined;
			for (const trace of traces) {
				tickets.push(trace);
				if (trace.id === focus) ticket = trace;
			}
			// The workshop's Pack rack indexes the recorded sheet changes at
			// fit time. The other tools read the live list on each draw.
			if (rack && (!idle || !resting)) paint = renderer();
			const step = ticket && now <= ticket.end ? ticket.steps.findLast(s => s.arrive <= now) : undefined;
			occupied = paint(now, still, step?.index, !!ticket?.stop && now >= ticket.end,
				selected ?? -1, ticket, undefined, undefined, undefined, belt, ghost);
			rasterVersion++;
			idle = resting;
			phase = belt;
			shown = ghost;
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
	return { layout, center, span: { width: layout.width, height: grid.length / layout.width }, draw };
}

/** The workshop painter clears its own raster. Composite in the machine's
 * normal depth slot, leaving cables and the other buildings on the floor. */
export function deckRenderer(image: (url: string) => HTMLImageElement | undefined) {
	let art: DeckArt | undefined;
	const fittings = new WeakMap<Grid, ReturnType<typeof fittedDeck>>();
	return (ctx: CanvasRenderingContext2D, x: number, y: number, now: number, still: boolean,
		program: DeckProgram, open?: MountedDeck, belt = conveyorPhase(now, still), offline = false, spills?: TraySpill[], ghost?: DeckGhost) => {
		if (!art) {
			const atlas = image(moduleArt), cargo = image(gridCargo), shutters = image(ethernetShutterArt), hatch = image(packHatchArt);
			if (!atlas || !cargo || !shutters || !hatch) return false;
			art = { atlas, cargo, shutters, images: { [moduleArt]: atlas, [gridCargo]: cargo, [ethernetShutterArt]: shutters, [packHatchArt]: hatch } };
		}
		const { grid, width, storeys = 1 } = program;
		let fitted = fittings.get(grid);
		if (!fitted || fitted.layout.width !== width) {
			const mount = open?.mount ?? deckMount(grid, width);
			if (!mount) return false;
			fitted = fittedDeck(art, grid, mount);
			fittings.set(grid, fitted);
		}
		const support = storeys > 1 ? image(supportArt) : undefined;
		paintDeckEdge(ctx, art, fitted.layout, 'skirt', x - fitted.center.x, y - fitted.center.y);
		for (let i = 0; i < storeys; i++) {
			const top = i === storeys - 1;
			const floor = program.floorStates?.[i];
			const at = y - storeyRise(i + 1);
			const shed = !top && support;
			if (shed) tierSupport(ctx, shed, x, at - serviceDeckRise, offline, false, fitted.span);
			const occupied = fitted.draw(ctx, x, at, now, still, floor?.traces ?? program.traces, top ? open?.program.selected : undefined,
				open?.program.focus, floor?.ready === false ? -1 : belt, !top, top ? ghost : undefined);
			paintDeckEdge(ctx, art, fitted.layout, 'rim-light', x - fitted.center.x, at - fitted.center.y);
			// The connectors on the near walls stand in front of the rim's light as well.
			paintHousings(ctx, art, fitted.layout, grid, true, x - fitted.center.x, at - fitted.center.y);
			if (top && ghost) paintGhostHousings(ctx, art, fitted.layout, ghost, true, x - fitted.center.x, at - fitted.center.y);
			if (shed) tierSupport(ctx, shed, x, at - serviceDeckRise, offline, true, fitted.span);
			paintDeckLoadWindow(ctx, art, fitted.layout, occupied, x - fitted.center.x, at - fitted.center.y);
		}
		if (spills) {
			// A stopped tray bursts where it ended: past the edge it rode off, against the module it jammed on, or in place.
			const { layout, center } = fitted;
			const top = y - storeyRise(storeys);
			for (const trace of program.traces ?? []) {
				const last = trace.steps.at(-1);
				if (!trace.stop || !last || now < trace.end) continue;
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
