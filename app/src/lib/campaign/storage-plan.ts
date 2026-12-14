import {
	Relationships,
	historyRead,
	productRead,
	supplierUpdate,
	checkout,
} from './storage-operations';
import { storageSchedule } from './request-schedule';
import { StorageRun, type Access } from '../game/resources/storage-run';
import { specs, profiles } from './storage-design';
import { equipment, type Tool, type Installation } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';
const timely = 'Correct within 200 ms (%)',
	largest = 'Largest partition (events)',
	cost = 'Active storage ($/hr)';
const limit = (metric: string, threshold: number) => ({ metric, threshold, maximum: true });
export const goals = Object.entries(specs).map(([id, [chapter, title]]) => ({
	id,
	...(id === 'market-storage' ? {gradingVersion: 3, measurementVersion: 3} : {}),
	title,
	stack: profiles[chapter].tools.slice(1).map((t) => equipment[t].name),
	objective:
		'Return at least 95% correct within 200 ms.' +
		(id === 'archive-events'
			? ' Keep each partition at 30 events or fewer.'
			: id === 'market-storage'
				? ' Spend at most $34/hr on active storage.'
				: ''),
	targets: [
		{ metric: timely, threshold: 95 },
		...(id === 'archive-events' ? [limit(largest, 30)] : id === 'market-storage' ? [limit(cost, 34)] : []),
	],
	observations: [
		'Largest request (ms)',
		'Slowest completed reply (ms)',
		...(chapter === 'history-store' || id === 'market-storage' ? ['Events examined', 'Partitions visited'] : []),
	],
}));
export function plan(id: string, b: Installation, seed: number): SimulationPlan {
	const timing = { duration: 5000, interval: 100, pace: 1 };
	const [chapter] = specs[id],
		market = chapter === 'marketplace';
	const input = b.nodes.find((n) => n.tool === 'fiber');
	const next = (from: string | undefined, t: Tool) =>
		b.nodes.find((n) => n.tool === t && b.links.some(([a, z]) => a === from && z === n.id));
	const app = next(input?.id, 'app');
	const invalid = (why: string) => ({ ...timing, model: missingPath(why) });
	if (!input || !app) return invalid('Connect Public fiber to Node.js.');
	const s = app.settings,
		requests: Access[] = [],
		active = new Set<Tool>();
	let rows = 0,
		visits = 0,
		maxSize = 0;
	function add(tool: Tool, request: string, result: string, work: number, valid = true, write = false) {
		active.add(tool);
		requests.push({ request, result, work, valid, write, store: next(app?.id, tool)?.id ?? '' });
	}
	if (market || chapter === 'product-catalog') {
		const layout = market ? (s.productStore === 'MongoDB' ? 'MongoDB document' : next(app.id, 'db')?.settings.product) : s.product;
		const tool = layout === 'MongoDB document' ? 'mongo' : 'db',
			ref = s.supplier === 'Reference';
		for (const kind of market ? ['laptop'] : ['book', 'shirt', 'laptop']) {
			const p = productRead(layout ?? 'Book columns', kind, ref);
			add(
				tool,
				kind,
				p.valid ? p.rows + ' records, ' + p.fields + ' attribute slots' : 'Missing attributes',
				p.rows * 24 + p.fields * 4,
				p.valid,
			);
		}
		if (id === 'supplier-edit') {
			const writes = supplierUpdate(100, ref);
			add(tool, 'Rename', writes + ' records changed', writes * 3, true, true);
		}
	}
	if (market || chapter === 'history-store') {
		const tool = market
			? s.events === 'Cassandra'
				? 'cassandra'
				: s.events === 'DynamoDB'
					? 'dynamo'
					: 'db'
			: 'cassandra';
		const config = next(app.id, tool)?.settings;
		const group = tool === 'db' ? (config?.eventIndex === 'Enabled' ? 'User' : 'Event') : (config?.historyKey ?? 'Event');
		const size = id === 'archive-events' ? 365 : id === 'find-events' ? 16 : 90;
		const h = historyRead(group, tool === 'db' || config?.historyOrder === 'Newest first', size);
		rows = h.rows;
		visits = h.visits;
		maxSize = h.largest;
		add(
			tool,
			'Latest ten',
			rows + ' rows, ' + visits + ' partitions',
			rows + 4 * visits,
			h.found.every((n, i) => n === size - i - 1) && h.found.length === 10,
		);
	}
	if (market || chapter === 'people') {
		const graph = new Relationships();
		for (const person of ['Bo', 'Cy']) {
			graph.connect('Jo', person);
			graph.connect(person, 'Rae');
		}
		for (let i = 0; i < 140; i++) graph.connect(id === 'popular-friends' || market ? 'Bo' : 'Other', 'Fan ' + i);
		const network = !market ? s.network : s.contacts === 'Neo4j' ? 'Neo4j'
			: next(app.id, 'db')?.settings.friendIndex === 'Enabled' ? 'SQL index' : 'SQL scan';
		const capped = market ? s.neighborLimit === '8' : s.depth?.includes('cap');
		const r = graph.query('Jo', Number(s.depth?.[0] ?? 1), network, capped ? 8 : Infinity);
		const direct = id === 'direct-friends';
		add(
			network === 'Neo4j' ? 'neo' : 'db',
			direct ? 'Jo’s contacts' : 'Top suggestion',
			r.result.slice(0, direct ? 2 : 1).join(', ') + ' · ' + r.work + ' steps',
			r.work * 2,
			direct ? r.result.join() === 'Bo,Cy' : r.result[0] === 'Rae' && r.mutual === 2,
		);
	}
	if (market) {
		const order = checkout(s.orders === 'Transaction', true);
		add(
			'db',
			'Interrupted order',
			order.placed ? 'Order without stock' : 'Rolled back',
			order.steps * 16,
			order.placed === order.reserved,
			true,
		);
	}
	for (const t of active) if (!next(app.id, t)) return invalid('Connect Node.js to ' + equipment[t].name + '.');
	const rent = [...active].reduce((n, t) => n + equipment[t].price, 0);
	const run = new StorageRun(requests, input.id, app.id, storageSchedule(timing, id === 'product-page' ? 34 : market ? 22 : 60), seed);
	return {
		...timing,
		model: {
			planned: run.planned,
			advanceTo: (ms) => run.engine.advanceTo(ms),
			floor: () => ({
				board: b,
				traffic: run.engine.traffic,
				flow: run.engine.traffic.flow,
				replyFlow: run.engine.traffic.replyFlow,
				condition: () => '',
				queue: (n) => run.depth(n.id),
			}),
			metrics: () => ({
				[timely]: (100 * run.good) / Math.max(1, run.offered),
				[cost]: rent,
				[largest]: maxSize,
				'Events examined': rows,
				'Partitions visited': visits,
				'Largest request (ms)': Math.max(...requests.map((r) => r.work)),
				'Slowest completed reply (ms)': run.longest,
			}),
			evidence: () => [
				{
					title: 'Storage work per request',
					columns: ['Request', 'Result', 'Service', 'Correct'],
					rows: requests.map((r) => [r.request, r.result, r.work + ' ms', r.valid ? 'Yes' : 'No']),
				},
			],
		},
	};
}
