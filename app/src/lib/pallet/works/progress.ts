import { foundations, validLayout, type Layout } from './construction';
import { modulePins } from './modules';
import type { Shift } from './catalog';

const key = 'moon-rocket-campaign-v1';
const training = 'moon-rocket-tutorial-v1';
type SaveSlot = boolean | 'lab';
function saveKey(slot: SaveSlot) {
	return slot === 'lab' ? 'moon-rocket-lab-v1' : slot ? training : key;
}
interface Progress {
	layouts: Map<string, Layout>;
	last: string;
	completed: string[];
	builds: Map<string, readonly number[]>;
}

function read(storage: Pick<Storage, 'getItem'>, slot: SaveSlot = false) {
	try {
		const data = JSON.parse(storage.getItem(saveKey(slot)) ?? 'null');
		if (
			typeof data?.last === 'string' &&
			Array.isArray(data.completed) &&
			data.builds &&
			typeof data.builds === 'object'
		) {
			return data as { last: string; completed: unknown[]; builds: Record<string, unknown>; layouts?: Record<string, unknown> };
		}
	} catch {
		// An unreadable browser save should never block the first board.
	}
}

export const hasCampaign = (storage: Pick<Storage, 'getItem'>) => !!read(storage)?.last;

export function resume(
	storage: Pick<Storage, 'getItem'>,
	boards: readonly Shift[],
	slot: SaveSlot = false,
): Progress {
	const data = read(storage, slot);
	const layouts = new Map<string, Layout>();
	const builds = new Map<string, readonly number[]>();
	const completed: string[] = [];
	const cleared = new Set(data?.completed);
	let last = boards[0].key;
	for (const board of boards) {
		if (board.key === data?.last) last = board.key;
		if (cleared.has(board.key)) completed.push(board.key);
		const saved = data?.builds[board.key];
		if (!Array.isArray(saved)) continue;
		const sockets = board.card.sockets;
		// Restore components previously fixed in place, including local leads.
		const pins = modulePins(sockets, saved);
		if (
			pins.length === sockets.length &&
			pins.every((pin, i) => Number.isInteger(pin) && pin >= 0 && pin < sockets[i].options.length)
		) {
			builds.set(board.key, pins);
			const layout = data?.layouts?.[board.key];
			if (validLayout(layout, board.card.pads.length)) layouts.set(board.key, layout);
			else if (board.card.previousPadCount && validLayout(layout, board.card.previousPadCount)) {
				layouts.set(board.key, foundations(board.card, pins, layout));
			}
		}
	}
	return { last, completed, builds, layouts };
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
) {
	const progress = resume(storage, boards, slot);
	// Opening a goal updates Continue without committing an inherited
	// installation. Save a real edit and its foundations as one checkpoint.
	if (pins) {
		progress.builds.set(board.key, pins);
		if (layout) progress.layouts.set(board.key, layout);
	}
	const wins = [...new Set([...progress.completed, ...completed])];
	storage.setItem(
		saveKey(slot),
		JSON.stringify({
			last: board.key,
			completed: wins,
			builds: Object.fromEntries(progress.builds),
			layouts: Object.fromEntries(progress.layouts),
		}),
	);
	return wins;
}
