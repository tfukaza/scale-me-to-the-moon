import { foundations, validLayout, type Layout } from './construction';
import { modulePins } from './modules';
import type { Shift } from './catalog';

const key = 'moon-rocket-campaign-v1';
const training = 'moon-rocket-tutorial-v1';
interface Progress {
	layouts: Map<string, Layout>;
	last: string;
	completed: string[];
	builds: Map<string, readonly number[]>;
}

function read(storage: Pick<Storage, 'getItem'>, tutorial = false) {
	try {
		const data = JSON.parse(storage.getItem(tutorial ? training : key) ?? 'null');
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
	tutorial = false,
): Progress {
	const data = read(storage, tutorial);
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
	pins: readonly number[],
	completed: readonly string[],
	boards: readonly Shift[],
	tutorial = false,
	layout?: Layout,
) {
	const progress = resume(storage, boards, tutorial);
	progress.builds.set(board.key, pins);
	if (layout) progress.layouts.set(board.key, layout);
	const wins = [...new Set([...progress.completed, ...completed])];
	storage.setItem(
		tutorial ? training : key,
		JSON.stringify({
			last: board.key,
			completed: wins,
			builds: Object.fromEntries(progress.builds),
			layouts: Object.fromEntries(progress.layouts),
		}),
	);
	return wins;
}
