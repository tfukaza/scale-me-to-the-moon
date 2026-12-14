import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, type Installation, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial } from './runtime';

export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [
		{
			key: 'diskPlan',
			label: 'Storage speed',
			choices: ['Standard', 'Expanded'],
			help: 'Expanded provides more disk throughput for $8/hr extra.',
		},
		{ key:'buckets', label:'Creator buckets', choices:['1','4'], help:'Spread a studio list across disks and merge it when read.' },
		{
			key: 'linkStore',
			label: 'Link storage',
			choices: ['PostgreSQL', 'DynamoDB'],
			help: 'Route to the selected preloaded store.',
		},
		{
			key: 'linkCache',
			label: 'Redirect lookup',
			choices: ['Database', 'Redis first'],
			help: 'Check Redis for a saved destination before asking the store.',
		},
	],
};
export const profiles: Record<string, { tools: readonly Tool[]; fields: ProfileFields }> = {
	'short-links': {
		tools: ['fiber', 'app', 'db', 'dynamo'],
		fields: { app: ['linkStore'] },
	},
	sharding: {
		tools: ['fiber', 'app', 'db'],
		fields: {},
	},
	'viral-link': {
		tools: ['fiber', 'app', 'db', 'cache'],
		fields: { app: ['linkCache','buckets','diskPlan'], cache: ['ttl'] },
	},
};
export const advanced = (id: string) => id === 'big-publisher' || id === 'hot-link';
export function starter(id: string) {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', fiberMount.x, fiberMount.y);
	const app = install(board, 'app', 256, fiberMount.y);
	const db = install(board, 'db', 512, fiberMount.y);
	attach(board, fiber, app);
	attach(board, app, db);
	if (id === 'split-links') {
		db.settings = {};
	} else if (!advanced(id)) {
		const dynamo = install(board, 'dynamo', 512, 416);
		attach(board, app, dynamo);
		app.settings.linkStore = id === 'creator-links' ? 'DynamoDB' : 'PostgreSQL';
	} else {
		expand(board);
		app.settings = { buckets: id === 'hot-link' ? '4' : '1', diskPlan: 'Standard' };
		attach(board, app, install(board, 'cache', 256, 0));
		app.settings.linkCache = 'Database';
	}
	return board;
}
export function solve(id: string, board: Installation) {
	const app = board.nodes.find(n => n.tool === 'app')!;
	if (id === 'split-links') expand(board);
	else if (!advanced(id)) app.settings.linkStore = id === 'follow-link' ? 'DynamoDB' : 'PostgreSQL';
	else {
		app.settings.buckets = '4'; app.settings.diskPlan = 'Standard';
		app.settings.linkCache = id === 'hot-link' ? 'Redis first' : 'Database';
		if (id === 'hot-link') board.nodes.find(n => n.tool === 'cache')!.settings.ttl = '0.5';
	}
}

export function expand(board: Installation) {
	const app = board.nodes.find(n => n.tool === 'app')!;
	for(let i=board.nodes.filter(n=>n.tool==='db').length;i<4;i++)
		attach(board,app,install(board,'db',512, [0,64,384,544][i]));
}
export function restoreLinks(chapter:string, board:Installation) {
	if(chapter!=='viral-link' && chapter!=='sharding') return board;
	const db=board.nodes.find(n=>n.tool==='db'), app=board.nodes.find(n=>n.tool==='app');
	if(!db || !app) return board;
	if(db.settings.linkShards==='4'||db.settings.buckets) expand(board);
	if(db.settings.buckets) Object.assign(app.settings,{buckets:db.settings.buckets,diskPlan:db.settings.diskPlan});
	delete db.settings.linkShards; delete db.settings.buckets; delete db.settings.diskPlan;
	return board;
}
