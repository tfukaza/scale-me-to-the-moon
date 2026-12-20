import { restoreRoof, roofInstallation, programFor } from './roof-program';
import { validRoof, type RoofSize } from '../../game/resources/node-program';
import { tileOwners } from '../../game/resources/module-grid';
import { passes } from './playback';
import { validLayout, type Layout } from './construction';
import type { Shift } from './catalog';
import type { Build } from './types';
import { layoutOf, validBuild } from './build-graph';
import { loadable as loadableYard, valid as validYard } from '../../shipyard/layout';
import { read, saveKey, type SaveSlot } from './save-slot';

interface Progress {
	layouts: Map<string, Layout>;
	roofs: Map<string, RoofSize>;
	last: string;
	completed: string[];
	builds: Map<string, readonly number[]>;
	/** Palette cards: the free-form construction beside its setting and roof pins. */
	graphs: Map<string, Build>;
}

/** Saved builds have no timestamps. If the last goal was retired, resume
 * only when one installation has a checkpoint and work left to do. */
function continuation(boards: readonly Shift[], builds: Progress['builds'], completed: readonly string[]) {
	const done = new Set(completed);
	let installed: string | undefined;
	let next: Shift | undefined;
	for (const board of boards) {
		// A checkpoint carries forward only within its own group of goals.
		if (installed !== board.card.id) installed = undefined;
		if (builds.has(board.key)) installed = board.card.id;
		if (!installed || done.has(board.key)) continue;
		if (next && next.card.id !== installed) return;
		next ??= board;
	}
	return next?.key;
}

export function resume(
	storage: Pick<Storage, 'getItem'>,
	boards: readonly Shift[],
	slot: SaveSlot = false,
): Progress {
	const data = read(storage, slot);
	const layouts = new Map<string, Layout>();
	const roofs = new Map<string, RoofSize>();
	const builds = new Map<string, readonly number[]>();
	const graphs = new Map<string, Build>();
	const completed: string[] = [];
	const cleared = new Set(data?.completed);
	let last = boards[0].key;
	for (const board of boards) {
		if (board.key === data?.last) last = board.key;
		const { roof, start } = board.card;
		if (!roof && cleared.has(board.key)) completed.push(board.key);
		const saved = data?.builds[board.key];
		if (!Array.isArray(saved)) continue;
		// A palette card keeps its construction separately. Without a valid
		// one, the pins belong to an older installation: drop the save.
		const graph = data?.graphs?.[board.key];
		const built = board.card.palette ? (validBuild(board.card, graph) ? graph : undefined) : undefined;
		if (board.card.palette && !built) continue;
		if (board.card.shipyard) {
			if (loadableYard(saved)) builds.set(board.key, saved);
			continue;
		}
		const shape = data?.roofs?.[board.key];
		const size = roof && shape && typeof shape === 'object' && 'width' in shape && 'height' in shape &&
			typeof shape.width === 'number' && typeof shape.height === 'number' &&
			validRoof({ width: shape.width, height: shape.height }) ? { width: shape.width, height: shape.height } : undefined;
		if (shape !== undefined && !size) continue;
		if (size && roof && saved.length !== roof.offset + size.width * size.height) continue;
		const installation = roofInstallation(board.card, size);
		const { sockets } = installation;
		// Explicit dimensions distinguish a resized installation from an
		// older save that used rectangular pins without saving its width.
		const pins = size ? saved : roof ? restoreRoof(roof, saved, start) : saved;
		if (!pins) continue;
		if (
			pins.length === sockets.length &&
			pins.every((pin, i) => Number.isInteger(pin) && pin >= 0 && pin < sockets[i].options.length)
		) {
			if (size && installation.roof) {
				const program = programFor(installation.roof, pins);
				if (!tileOwners(program.grid, size.width)) continue;
				roofs.set(board.key, size);
			}
			builds.set(board.key, pins);
			if (built) graphs.set(board.key, built);
			const measured = () => built && board.measureBuild ? board.measureBuild(built, pins) : board.measure(pins);
			if (roof && cleared.has(board.key) &&
				(size || saved.length === start.length || measured().checks.every(passes)))
				completed.push(board.key);
			const layout = built ? layoutOf(built) : data?.layouts?.[board.key];
			if (validLayout(layout, built ? built.buildings.length : board.card.pads.length)) layouts.set(board.key, layout);
		}
	}
	if (slot === 'scenarios' && data?.last && data.last !== last && builds.size)
		last = continuation(boards, builds, completed) ?? last;
	return { last, completed, builds, graphs, layouts, roofs };
}

// Keep only fitted parts and cleared keys. Playback, traffic and undo history
// are reconstructed or discarded. Merge wins from other open tabs on each save.
export function record(
	storage: Pick<Storage, 'getItem' | 'setItem'>,
	board: Shift,
	pins: readonly number[] | undefined,
	completed: readonly string[],
	boards: readonly Shift[],
	slot: SaveSlot = false,
	layout?: Layout,
	roofSize?: RoofSize,
	/** Required with `pins` on a palette card; its sites replace `layout`. */
	build?: Build,
) {
	const progress = resume(storage, boards, slot);
	// Opening a goal updates Continue without committing an inherited
	// installation. Save a real edit and its foundations as one checkpoint.
	if (pins && (!board.card.shipyard || validYard(pins)) && (!board.card.palette || validBuild(board.card, build))) {
		progress.builds.set(board.key, pins);
		if (build) progress.graphs.set(board.key, build);
		if (layout) progress.layouts.set(board.key, layout);
		if (roofSize) progress.roofs.set(board.key, roofSize);
		else progress.roofs.delete(board.key);
	}
	const wins = [...new Set([...progress.completed, ...completed])];
	storage.setItem(
		saveKey(slot),
		JSON.stringify({
			last: board.key,
			completed: wins,
			builds: Object.fromEntries(progress.builds),
			layouts: Object.fromEntries(progress.layouts),
			roofs: Object.fromEntries(progress.roofs),
			graphs: Object.fromEntries(progress.graphs),
		}),
	);
	return wins;
}
