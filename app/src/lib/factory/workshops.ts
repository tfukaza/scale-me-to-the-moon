import { sandboxEnabled } from '../release';
import { machines, type Board } from './topology';
import { playableOffers } from './scenario-menu';
import { readSave } from './sandbox-state';

export const factoryKey = 'moon-campaign-v3:factory';
/** Saves from before the Sandbox ran on the engine used `moon-endless-world-v1` and are not read. */
export const sandboxKey = 'moon-endless-world-v2';
const recentKey = 'moon-last-workshop';

export function factoryPasses(run?: { won?: string[]; previousWins?: string[]; newGradScoreVersion?: number }) {
	const legacyBlogPass = run?.newGradScoreVersion !== 1 && run?.won?.includes('blog');
	return {
		won: (run?.won ?? []).filter(id => id !== 'blog' || !legacyBlogPass),
		previousWins: legacyBlogPass ? [...new Set([...(run?.previousWins ?? []), 'blog'])] : run?.previousWins ?? [],
	};
}

function factoryRunKey(offer: string) {
	return factoryKey + ':' + offer;
}

export function readFactoryRun<T extends { board: Board; offer: string }>(storage: Pick<Storage, 'getItem'>, offer?: string): T | undefined {
	const keys = offer ? [factoryRunKey(offer), factoryKey, factoryKey + ':advanced'] : [factoryKey];
	for (const key of keys) {
		try {
			const data: T | null = JSON.parse(storage.getItem(key) ?? 'null');
			if (data && (!offer || data.offer === offer) && validBoard(data.board)) return data;
		} catch { /* Missing or unreadable checkpoints start fresh. */ }
	}
}

export function readPlayableFactoryRun<T extends { board: Board; offer: string }>(
	storage: Pick<Storage, 'getItem'>,
	recent = readFactoryRun<T>(storage),
): T | undefined {
	if (recent && playableOffers.some(offer => offer.id === recent.offer)) return recent;
	for (const offer of playableOffers) {
		const run = readFactoryRun<T>(storage, offer.id);
		if (run) return run;
	}
}

export function archiveFactoryRun(storage: Pick<Storage, 'setItem'>, run: { board: Board; offer: string }) {
	storage.setItem(factoryRunKey(run.offer), JSON.stringify(run));
}

export function rememberWorkshop(mode: 'factory' | 'sandbox') {
	try {
		localStorage.setItem(recentKey, mode);
	} catch {
		// A workshop also runs without browser storage.
	}
}

export function validBoard(board: Board | undefined): board is Board {
	return (
		!!board &&
		Array.isArray(board.nodes) &&
		Array.isArray(board.links) &&
		board.nodes.every(
			(n) =>
				n &&
				Object.hasOwn(machines, n.kind) &&
				typeof n.id === 'string' &&
				typeof n.label === 'string' &&
				Number.isFinite(n.level) &&
				n.level > 0 &&
				Number.isFinite(n.x) &&
				Number.isFinite(n.y),
		) &&
		board.nodes.some((n) => n.kind === 'client') &&
		board.links.every((pair) => Array.isArray(pair) && pair.length >= 2)
	);
}

export function continueWorkshop(storage: Pick<Storage, 'getItem'>) {
	const data = readPlayableFactoryRun(storage);
	const factory = data ? { mode: 'factory', name: (playableOffers.find(o => o.id === data.offer) ?? playableOffers[0]).name } : null;
	if (!sandboxEnabled) return factory;
	const world = readSave(storage.getItem(sandboxKey));
	const sandbox =
		world && validBoard(world.board) ? { mode: 'sandbox', name: world.product.name } : null;
	return storage.getItem(recentKey) === 'sandbox' ? (sandbox ?? factory) : (factory ?? sandbox);
}
