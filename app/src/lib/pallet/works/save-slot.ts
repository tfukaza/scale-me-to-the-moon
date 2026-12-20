/** Where each kind of campaign save lives in browser storage, and how to read one.
 * This file imports nothing, so the title page can check for a save without loading the game. */

const key = 'moon-rocket-campaign-v1';
const training = 'moon-rocket-tutorial-v1';
export type SaveSlot = boolean | 'lab' | 'scenarios';
export function saveKey(slot: SaveSlot) {
	if (slot === 'scenarios') return 'moon-rocket-campaign-v2';
	return slot === 'lab' ? 'moon-rocket-lab-v1' : slot ? training : key;
}

export function read(storage: Pick<Storage, 'getItem'>, slot: SaveSlot = false) {
	try {
		const data = JSON.parse(storage.getItem(saveKey(slot)) ?? 'null');
		if (
			typeof data?.last === 'string' &&
			Array.isArray(data.completed) &&
			data.builds &&
			typeof data.builds === 'object'
		) {
			return data as { last: string; completed: unknown[]; builds: Record<string, unknown>; layouts?: Record<string, unknown>; roofs?: Record<string, unknown>; graphs?: Record<string, unknown> };
		}
	} catch {
		// An unreadable browser save should never block the first board.
	}
}

export const hasCampaign = (storage: Pick<Storage, 'getItem'>, slot: SaveSlot = false) => !!read(storage, slot)?.last;
