import type { RoofSize } from '../game/resources/node-program';
import { exitFor, sharedLift, returnTile, tileOwners, type Grid } from '../game/resources/module-grid';
import { spillMotion } from '../pallet/works/grid-motion';
import { conveyorPhase, gridLayout, gridPainter, intakeShutterArt, moduleArt, packHatchArt, paintDeckEdge, paintDeckLoadWindow } from '../pallet/works/grid-floor';
import { serviceDeckRise } from './deck-grid';
import { gridCargo } from '../pallet/works/grid-cargo';
import { halfTile } from '$lib/render/workshop-camera';
import type { Machine } from './topology';
import type { ProgramTrace } from '../pallet/works/roof-program';
import { supportArt } from '../pallet/works/platform-art';
import { roofTierShadow, tierSupport } from '../pallet/works/tier-shadow';
import { tierRise } from '../pallet/works/host-layout';

type RoofProgram = NonNullable<Machine['program']>;

export interface OpenRoof extends RoofProgram {
	readonly host: string;
	readonly resize?: {
		readonly size: RoofSize;
		readonly begin: () => void;
		readonly preview: (size: RoofSize) => string;
		readonly commit: (size: RoofSize) => void;
	};
	/** Measured ticket ID. The selected fitting is a separate grid index. */
	readonly focus?: number;
	readonly selected?: number;
	readonly choose: (index: number) => void;
}

/** Keep the workshop camera's origin on the installed machine's feet.
 * Both the depth pass and the map buttons use these same projected cells. */
export function roofMount(grid: Grid, width: number) {
	const owners = tileOwners(grid, width);
	if (!owners || !grid.length) return;
	const rows = grid.length / width;
	const w = (width + rows) * 2 * halfTile.x + 64;
	const h = (width + rows) * 2 * halfTile.y + 80;
	const center = { x: w / 2, y: h / 2 };
	const labels = owners.map((owner, i) => {
		const block = grid[owner];
		if (!block) return 'Vacant';
		if (block.kind === 'in') return 'Intake';
		if (block.kind === 'turn') return 'Conveyor';
		if (block.split) return 'Split';
		if (block.kind !== 'read') return block.kind;
		const hit = returnTile(owner, block.direction, exitFor(block, true), width);
		const port = i === owner ? 'Send' : sharedLift(block) ? i === hit ? 'Shared return' : 'Idle lift' : i === hit ? 'Hit return' : 'Miss return';
		return port + ' · ' + (block.source ?? 'Call');
	});
	return { owners, labels, center, layout: gridLayout(width, rows, { w, h, center }) };
}

/** Where a stopped tray burst on screen, for the floor to paint the burst and its callout over everything. */
export interface TraySpill { readonly id: number; readonly x: number; readonly y: number }

const deckLayouts = new Map<string, { layout: ReturnType<typeof gridLayout>; center: { x: number; y: number } }>();
/** A deck cell's centre relative to the platform's anchor, in the same layout the deck painter draws. */
export function deckCellOffset(cols: number, rows: number, index: number) {
	const key = cols + 'x' + rows;
	let mount = deckLayouts.get(key);
	if (!mount) {
		const w = (cols + rows) * 2 * halfTile.x + 64, h = (cols + rows) * 2 * halfTile.y + 80;
		const center = { x: w / 2, y: h / 2 };
		deckLayouts.set(key, mount = { layout: gridLayout(cols, rows, { w, h, center }), center });
	}
	const cell = mount.layout.centers[index];
	return cell && { x: cell.x - mount.center.x, y: cell.y - mount.center.y };
}

export type MountedRoof = { program: OpenRoof; mount: NonNullable<ReturnType<typeof roofMount>> };

export const roofAssets = [moduleArt, gridCargo, supportArt, intakeShutterArt, packHatchArt] as const;
const roofPitch = Math.round(tierRise / 3);
export const roofRise = (storeys = 1) => (storeys - 1) * roofPitch;
type RoofArt = Parameters<typeof gridPainter>[1];

/** Cache one native raster per installed program. Hosts sharing a grid can
 * reuse the same idle pass. A live pass samples only the current host. */
function fittedRoof(art: RoofArt, grid: Grid, mount: MountedRoof['mount']) {
	const { layout, center } = mount;
	const raster = document.createElement('canvas');
	raster.width = layout.w;
	raster.height = layout.h;
	const tickets: ProgramTrace[] = [];
	const rack = grid.some(block => block?.kind === 'pack');
	const renderer = () => gridPainter(raster, art, layout, grid, tickets, true, false,
		undefined, undefined, undefined, false, false);
	let paint = renderer();
	let shadowLayer: { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D; mask: HTMLCanvasElement } | undefined;
	let idle = false;
	let phase = -1;
	let occupied = false;
	let rasterVersion = 0;
	let shadowVersion = -1;
	function draw(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, still: boolean,
		traces: readonly ProgramTrace[], selected?: number, focus?: number, belt = -1, shaded = false) {
		const resting = !traces.length && selected === undefined;
		if (!idle || !resting || belt !== phase) {
			tickets.length = 0;
			let ticket: ProgramTrace | undefined;
			for (const trace of traces) {
				tickets.push(trace);
				if (trace.id === focus) ticket = trace;
			}
			// The workshop's Pack rack indexes the recorded sheet changes at
			// fit time. The other tools read the live list on each draw.
			if (rack && (!idle || !resting)) paint = renderer();
			const step = ticket && now <= ticket.end ? ticket.steps.findLast(s => s.arrive <= now) : undefined;
			occupied = paint(now, still, step?.index, !!ticket?.stop && now >= ticket.end,
				selected ?? -1, ticket, undefined, undefined, undefined, belt);
			rasterVersion++;
			idle = resting;
			phase = belt;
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
				mask: roofTierShadow(layout.w, layout.h, { x: center.x, y: center.y - serviceDeckRise },
					layout.width, grid.length / layout.width, roofPitch) };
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
export function roofRenderer(image: (url: string) => HTMLImageElement | undefined) {
	let art: RoofArt | undefined;
	const fittings = new WeakMap<Grid, ReturnType<typeof fittedRoof>>();
	return (ctx: CanvasRenderingContext2D, x: number, y: number, now: number, still: boolean,
		program: RoofProgram, open?: MountedRoof, belt = conveyorPhase(now, still), offline = false, spills?: TraySpill[]) => {
		if (!art) {
			const atlas = image(moduleArt), cargo = image(gridCargo), shutters = image(intakeShutterArt), hatch = image(packHatchArt);
			if (!atlas || !cargo || !shutters || !hatch) return false;
			art = { atlas, cargo, shutters, images: { [moduleArt]: atlas, [gridCargo]: cargo, [intakeShutterArt]: shutters, [packHatchArt]: hatch } };
		}
		const { grid, width, storeys = 1 } = program;
		let fitted = fittings.get(grid);
		if (!fitted || fitted.layout.width !== width) {
			const mount = open?.mount ?? roofMount(grid, width);
			if (!mount) return false;
			fitted = fittedRoof(art, grid, mount);
			fittings.set(grid, fitted);
		}
		const support = storeys > 1 ? image(supportArt) : undefined;
		paintDeckEdge(ctx, art, fitted.layout, 'skirt', x - fitted.center.x, y - fitted.center.y);
		for (let i = 0; i < storeys; i++) {
			const top = i === storeys - 1;
			const floor = program.floorStates?.[i];
			const at = y - roofRise(i + 1);
			const shed = !top && support;
			if (shed) tierSupport(ctx, shed, x, at - serviceDeckRise, offline, false, fitted.span);
			const occupied = fitted.draw(ctx, x, at, now, still, floor?.traces ?? program.traces, top ? open?.program.selected : undefined,
				open?.program.focus, floor?.ready === false ? -1 : belt, !top);
			paintDeckEdge(ctx, art, fitted.layout, 'rim-light', x - fitted.center.x, at - fitted.center.y);
			if (shed) tierSupport(ctx, shed, x, at - serviceDeckRise, offline, true, fitted.span);
			paintDeckLoadWindow(ctx, art, fitted.layout, occupied, x - fitted.center.x, at - fitted.center.y);
		}
		if (spills) {
			// A stopped tray bursts where it ended: past the edge it rode off, against the module it jammed on, or in place.
			const { layout, center } = fitted;
			const top = y - roofRise(storeys);
			for (const trace of program.traces ?? []) {
				const last = trace.steps.at(-1);
				if (!trace.stop || !last || now < trace.end) continue;
				const tray = spillMotion(trace, trace.end, layout.stride, grid, width);
				const cell = layout.centers[tray?.index ?? last.index];
				if (!cell) continue;
				spills.push({ id: trace.id, x: x - center.x + cell.x + (tray?.x ?? 0),
					y: top - center.y + cell.y + (tray?.y ?? 0) - 11 - (tray?.lift ?? 0) });
			}
		}
		return true;
	};
}
