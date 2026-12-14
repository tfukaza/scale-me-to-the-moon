import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, type Installation, type Installed, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial } from './runtime';

export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [
		{ key: 'readTraffic', label: 'Send to replica', choices: ['No reads', 'All reads', 'Public reads'],
			help: 'Public reads keeps the editor’s verification on the primary. Writes always go to the primary.' },
		{ key: 'disconnected', label: 'Known replication outage', choices: ['Accept edits', 'Pause edits'],
			help: 'Pause edits declines new saves before they reach the database while monitoring reports the break.' },
	],
};
const tools = ['fiber', 'app', 'db', 'replica'] as const;
export const profiles: Record<string, { tools: readonly Tool[]; fields: ProfileFields }> = {
	'morning-edition': { tools, fields: { app: ['readTraffic'] } },
	'breaking-news': { tools, fields: { app: ['disconnected'], db: ['commit'], replica: ['promotion'] } },
};

export const linked = (board: Installation, from?: Installed, to?: Installed) =>
	board.links.some(([a, b]) => a === from?.id && b === to?.id);
export function endpoints(board: Installation) {
	const node = (tool: Tool, from?: Installed) => board.nodes.find(n => n.tool === tool && (!from || linked(board, from, n)));
	const fiber = node('fiber');
	const app = node('app', fiber);
	const db = node('db', app);
	const replica = board.nodes.find(n => n.tool === 'replica' && linked(board, db, n) && linked(board, app, n))
		?? node('replica', db) ?? node('replica');
	return { fiber, app, db, replica };
}

export function starter(id: string): Installation {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', fiberMount.x, fiberMount.y, 'clients');
	const app = install(board, 'app', 290, 180);
	const db = install(board, 'db', 560, 64);
	attach(board, fiber, app);
	attach(board, app, db);
	if (id !== 'morning-rush') {
		const replica = install(board, 'replica', 560, 304);
		attach(board, db, replica);
		attach(board, app, replica);
	}
	if (id === 'old-headline') app.settings.readTraffic = 'All reads';
	if (id === 'broken-connection' || id === 'newsroom-outage') db.settings.commit = 'Wait for replica';
	if (id === 'newsroom-outage') app.settings.disconnected = 'Pause edits';
	return board;
}

export function solve(id: string, board: Installation) {
	const { app, db, replica } = endpoints(board);
	if (!app || !db) return;
	const copy = replica ?? install(board, 'replica', 560, 304);
	attach(board, db, copy);
	attach(board, app, copy);
	if (id === 'morning-rush' || id === 'old-headline') app.settings.readTraffic = id === 'morning-rush' ? 'All reads' : 'Public reads';
	else {
		db.settings.commit = 'Wait for replica';
		if (id !== 'missing-correction') app.settings.disconnected = 'Pause edits';
		if (id === 'newsroom-outage') copy.settings.promotion = 'Promote replica';
	}
}
