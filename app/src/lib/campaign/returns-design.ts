import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, setting, type Installation, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial } from './runtime';
import { returnsActs } from './returns-acts';

export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [
		setting(
			'approvalWait',
			'While awaiting approval',
			['Hold slot', 'Release slot'],
			'Holding a worker keeps it busy until the manager responds.',
		),
		setting(
			'approvalScope',
			'Bind approval to',
			['Order', 'Proposal revision'],
			'The order survives an edit. Its proposal revision changes.',
		),
		setting(
			'receiptKey',
			'Tool receipt key',
			['Order ID', 'Attempt ID', 'Action ID'],
			'One order can have multiple actions. A redelivery starts another attempt.',
		),
		setting(
			'noteCount',
			'Policy notes per search',
			['1', '2'],
			'Pay 100 tokens for each note. The agent cites the newest revision it retrieves.',
		),
	],
};
export const profiles: Record<string, { tools: readonly Tool[]; fields: ProfileFields }> = {
	'returns-desk': {
		tools: ['fiber', 'app', 'queue', 'worker', 'db', 'cache'],
		fields: {
			app: [
				'approvalWait',
				'approvalScope',
				'receiptKey',
				'noteCount',
				{ key: 'workflow', label: 'Specialist dispatch', choices: ['Parallel', 'One at a time'] },
			],
			queue: ['ack', 'deliveries'],
			worker: ['$level'],
			db: ['dedup'],
			cache: ['ttl'],
		},
	},
};
export function starter(id: string) {
	const b = makeInstallation();
	const input = install(b, 'fiber', fiberMount.x, fiberMount.y, 'clients');
	const app = install(b, 'app', 296, 210),
		q = install(b, 'queue', 480, 210),
		worker = install(b, 'worker', 664, 210),
		db = install(b, 'db', 664, 390);
	attach(b, input, app);
	attach(b, app, q);
	attach(b, q, worker);
	attach(b, worker, db);
	app.settings.workflow = 'One at a time';
	const previous = returnsActs[returnsActs.findIndex((a) => a.id === id) - 1];
	if (previous) solve(previous.id, b);
	return b;
}
export function solve(id: string, b: Installation) {
	const stage = returnsActs.findIndex((a) => a.id === id);
	const get = (t: Tool) => b.nodes.find((n) => n.tool === t)!;
	const app = get('app');
	Object.assign(app.settings, { approvalScope: 'Proposal revision', approvalWait: 'Release slot' });
	if (stage >= 1) {
		get('queue').settings.ack = 'After commit';
		get('db').settings.dedup = 'Reuse receipt';
		app.settings.receiptKey = 'Action ID';
	}
	if (stage >= 2) {
		const cache = get('cache') ?? install(b, 'cache', 296, 390);
		attach(b, app, cache);
		cache.settings.ttl = '2';
		app.settings.noteCount = '2';
	}
	if (stage >= 3) {
		app.settings.workflow = 'Parallel';
		if (b.nodes.filter((n) => n.tool === 'worker').length === 1) {
			const worker = install(b, 'worker', 480, 390);
			attach(b, get('queue'), worker);
			attach(b, worker, get('db'));
		}
	}
}
