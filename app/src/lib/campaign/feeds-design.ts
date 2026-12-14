import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, type Installation, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial } from './runtime';

const modes = ['Build on read', 'Prepare on publish', 'Hybrid'];
export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [
		{
			key: 'feedMode',
			label: 'Reading list',
			choices: modes,
			help: 'Build from writers at each visit, prepare lists in the background or split by audience.',
		},
		{
			key: 'feedLimit',
			label: 'Prepare up to this many followers',
			choices: ['8', '32', '512'],
			help: 'In Hybrid, look up writers above this audience size when a reader visits.',
		},
	],
	worker: [
		{
			key: 'feedSlots',
			label: 'Delivery slots',
			choices: ['1', '2'],
			help: 'Each slot can prepare one list entry at a time.',
		},
	],
};
const tools = ['fiber', 'app', 'db', 'queue', 'worker'] as const;
export const profiles: Record<string, { tools: readonly Tool[]; fields: ProfileFields }> = {
	'reading-list': { tools, fields: { app: [{ key: 'feedMode', choices: modes.slice(0, 2) }] } },
	celebrity: {
		tools,
		fields: {
			app: ['feedMode', { key: 'feedLimit', available: (n) => n.settings.feedMode === 'Hybrid' }],
			worker: ['feedSlots'],
		},
	},
};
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
	app.settings.feedMode = id === 'assemble-list' || id === 'delivery-backlog' ? modes[1] : modes[0];
	return board;
}
export function solve(id: string, board: Installation) {
	const app = board.nodes.find((n) => n.tool === 'app')!;
	app.settings.feedMode = id === 'prepare-list' ? modes[1] : id === 'mixed-audience' ? modes[2] : modes[0];
	if (id === 'mixed-audience') {
		app.settings.feedLimit = '32';
		board.nodes.find(n => n.tool === 'worker')!.settings.feedSlots = '2';
	}
}
