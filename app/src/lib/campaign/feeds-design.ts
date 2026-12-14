import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, type Installation, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial } from './runtime';

const modes = ['Build on read', 'Prepare on publish'];
export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [
		{
			key: 'feedMode',
			label: 'Reading list',
			choices: modes,
			help: 'Build from writers at each visit or prepare lists in the background.',
		},
		{ key: 'deliveryMax', defaultWhenMissing: 'Always', label: 'Queue follower updates', choices: ['Never','8','32','512','Always'],
			choiceLabels: { '8':'Up to 8 followers','32':'Up to 32 followers','512':'Up to 512 followers' },
			help: 'Send one job per follower only for writers within this audience limit.' },
		{ key: 'readList', defaultWhenMissing: 'Enabled', label: 'Read prepared lists', choices: ['Disabled','Enabled'],
			help: 'Include IDs delivered to the reader’s list. Each visit costs one lookup.' },
		{ key: 'directAbove', defaultWhenMissing: 'None', label: 'Query followed writers directly', choices: ['All','8','32','512','None'],
			choiceLabels: { '8':'Above 8 followers','32':'Above 32 followers','512':'Above 512 followers' },
			help: 'Fetch recent IDs per matching writer. Merge by date and remove duplicates. Connected Redis caches these lookups.' },
	],
};
const tools = ['fiber', 'app', 'db', 'queue', 'worker'] as const;
export const profiles: Record<string, { tools: readonly Tool[]; fields: ProfileFields }> = {
	'reading-list': { tools, fields: { app: ['feedMode'] } },
	celebrity: {
		tools: [...tools, 'cache'],
		fields: {
			app: ['deliveryMax', 'readList', 'directAbove'],
			cache: ['ttl', { key: 'writes', choices: ['Leave copy (write-around)', 'Delete copy (invalidate)'] }],
		},
	},
};

export function restoreFeeds(chapter: string, board: Installation) {
	if (chapter !== 'celebrity') return board;
	for (const {settings: s} of board.nodes) {
		if (s.feedMode) {
			const limit = s.feedMode === 'Hybrid' ? s.feedLimit ?? '8' : undefined;
			const push = s.feedMode === 'Prepare on publish';
			s.deliveryMax = limit ?? (push ? 'Always' : 'Never');
			s.directAbove = limit ?? (push ? 'None' : 'All');
			s.readList = limit || push ? 'Enabled' : 'Disabled';
			delete s.feedMode;
			delete s.feedLimit;
		}
		delete s.feedSlots;
	}
	return board;
}
export function starter(id: string) {
	const board = makeInstallation();
	const input = install(board, 'fiber', fiberMount.x, fiberMount.y, 'clients');
	const app = install(board, 'app', 260, 220);
	const db = install(board, 'db', 530, 220);
	const broker = install(board, 'queue', 260, 430);
	const worker = install(board, 'worker', 530, 430);
	attach(board, input, app);
	attach(board, app, db);
	attach(board, app, broker);
	attach(board, broker, worker);
	attach(board, worker, db);
	if (id === 'delivery-backlog' || id === 'mixed-audience') {
		const push = id === 'delivery-backlog';
		Object.assign(app.settings, {deliveryMax: push ? 'Always':'Never', readList: push ? 'Enabled':'Disabled', directAbove: push ? 'None':'All'});
	} else app.settings.feedMode = id === 'assemble-list' ? modes[1] : modes[0];
	return board;
}
export function solve(id: string, board: Installation) {
	const app = board.nodes.find((n) => n.tool === 'app')!;
	if (id === 'mixed-audience' || id === 'delivery-backlog') {
		const mixed = id === 'mixed-audience';
		Object.assign(app.settings, {deliveryMax: mixed ? '32':'Never', readList: mixed ? 'Enabled':'Disabled', directAbove: mixed ? '32':'All'});
	} else app.settings.feedMode = id === 'prepare-list' ? modes[1] : modes[0];
}
