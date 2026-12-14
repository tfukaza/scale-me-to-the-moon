import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, type Installation, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial } from './runtime';

export const controls: Partial<Record<Tool, Dial[]>> = {
	db: [
		{ key: 'linkShards', label: 'Database shards', choices: ['1', '4'], help: 'Split ownership across independent servers. Each extra shard costs $1/hr.' },
		{ key: 'diskPlan', label: 'Storage speed', choices: ['Standard', 'Expanded'], help: 'Expanded provides more disk throughput for $8/hr extra.' },
	],
	app: [{ key: 'linkCache', label: 'Redirect lookup', choices: ['Database', 'Redis first'], help: 'Check Redis for a saved destination before asking the store.' }],
};
export const profiles: Record<string, { tools: readonly Tool[], fields: ProfileFields }> = {
	'short-links': { tools: ['fiber', 'app', 'db'], fields: { db: ['linkGroup', 'linkShards', 'secondary'] } },
	'viral-link': { tools: ['fiber', 'app', 'db', 'cache'], fields: { db: ['buckets', 'diskPlan'], app: ['linkCache'], cache: ['ttl'] } },
};
export const advanced = (id: string) => id === 'big-publisher' || id === 'hot-link';
export function starter(id: string) {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', fiberMount.x, fiberMount.y);
	const app = install(board, 'app', 256, fiberMount.y);
	const db = install(board, 'db', 512, fiberMount.y);
	attach(board, fiber, app);
	attach(board, app, db);
	db.settings = advanced(id) ? { buckets: id === 'hot-link' ? '4' : '1', diskPlan: 'Standard' } : {
		linkGroup: id === 'follow-link' ? 'Creator' : 'Short code',
		linkShards: id === 'follow-link' || id === 'split-links' ? '1' : '4',
		secondary: 'Disabled',
	};
	if (advanced(id)) {
		attach(board, app, install(board, 'cache', 256, 0));
		app.settings.linkCache = 'Database';
	}
	return board;
}
export function solve(id: string, board: Installation) {
	const db = board.nodes.find(n => n.tool === 'db')!;
	db.settings = advanced(id) ? { buckets: '4', diskPlan: 'Standard' } : {
		linkGroup: 'Short code', linkShards: id === 'follow-link' ? '1' : '4',
		secondary: id === 'creator-links' ? 'Enabled' : 'Disabled',
	};
	if (id === 'hot-link') board.nodes.find(n => n.tool === 'cache')!.settings.ttl = '0.5';
	if (advanced(id)) board.nodes.find(n => n.tool === 'app')!.settings.linkCache = id === 'hot-link' ? 'Redis first' : 'Database';
}
