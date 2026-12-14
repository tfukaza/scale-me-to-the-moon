import { platformGoals, platformReference, platformPlan } from './platform-design';
import { stories } from './ai-stories';
import { attach, install, lease, type Installation, type Tool } from './equipment';
import { AIWorkload, type Work } from './ai-workload';
import type { Target } from './runtime';
import { jobTiming } from '../game/pace';

interface Design {
	kind: Work;
	layout: Tool[][];
	trial: [Tool, string, string];
	budget: number;
	constraints: Target[];
	challenge: Target[];
	assumptions: string;
	reference: [string, string];
}
const max = (metric: string, threshold: number) => ({ metric, threshold, maximum: true });
const latency = (ms: number) => max('Latency p95 (ms)', ms);
const designs: Design[] = [
	{
		kind: 'search',
		layout: [
			['fiber', 'app', 'db'],
			['app', 'cache'],
		],
		trial: ['cache', 'ttl', '4'],
		budget: 38,
		constraints: [latency(600), max('Tokens', 2800)],
		challenge: [max('Private passages', 0), max('Stale citations', 0)],
		assumptions:
			'Four questions repeat in each wave. Inspecting the source text takes 900 ms. Generating an answer costs 400 tokens. A cached answer costs no tokens.',
		reference: [
			'Connect Node.js to Elasticsearch. Keep Redis entries for eight seconds.',
			'Also connect Node.js to Kafka and Kafka to that same index. Resume at the committed offset. Invalidate edited answers, require membership and authorize before cache lookup.',
		],
	},
	{
		kind: 'inference',
		layout: [['fiber', 'app', 'queue', 'worker']],
		trial: ['worker', '$level', '3'],
		budget: 28,
		constraints: [max('First token p95 (ms)', 800)],
		challenge: [],
		assumptions:
			'Urgent chats produce 24 tokens after 80 ms of prompt processing. Routine jobs start with 300 ms. Routine summaries grow from 100 to 180 during the incident. A single slot takes 12 ms per token. Two or more healthy slots on one worker can batch at 7 ms per token with a 100 ms wait.',
		reference: [
			'Give the shared Celery worker two slots.',
			'Wire separate urgent and routine queues to Node.js. Give urgent work one dedicated slot and routine work a three-slot worker. The largest worker loses a slot.',
		],
	},
];
const prompts: Record<Work, [string, string]> = {
	search: [
		'Estimate the storage for ten million passages with 768 float32 values each. What would you measure before adding another retrieval stage?',
		'Source checks trade latency for freshness. Versioned indexes can reduce reads when permissions change rarely, provided revocations still take effect on time.',
	],
	inference: [
		'At 100 chats per second, how many output tokens per second must the fleet sustain? Which measurements are missing for a capacity plan?',
		'Shared slots handle uneven traffic well. Reservations protect a class of requests when long jobs could occupy every slot.',
	],
};
export const aiGoals = [
	...platformGoals,
	...stories.flatMap(([chapter, name, brief, a, x, b, y, question, summary], i) =>
		[false, true].map((stress) => {
			const design = designs[i];
			const targets: Target[] = [
				{ metric: 'Correct outcomes', threshold: 12 },
				...design.constraints,
				...(design.kind === 'inference'
					? [
							{ metric: 'Chats', threshold: stress ? 7 : 9 },
							{ metric: 'Summaries', threshold: stress ? 5 : 3 },
							latency(stress ? 3400 : 1400),
						]
					: []),
				...(stress ? design.challenge : []),
				max('Lease ($/hr)', design.kind === 'inference' && !stress ? 18 : design.budget),
			];
			const objective = targets
				.map((t) => t.metric + ' ' + (t.maximum ? '≤' : '≥') + ' ' + t.threshold)
				.join(' · ');
			return {
				chapter,
				name,
				brief,
				id: chapter + (stress ? '-incident' : '-launch'),
				title: stress ? b : a,
				story: stress ? y : x,
				context: x,
				question: stress ? question : prompts[design.kind][0],
				alternative: prompts[design.kind][1],
				summary,
				stress,
				design,
				targets,
				objective,
				reference: design.reference[Number(stress)],
			};
		}),
	),
];
export const aiById = new Map(aiGoals.map((g) => [g.id, g]));
export type Goal = (typeof aiGoals)[number];

export function reference(board: Installation, g: Goal) {
	const node = (tool: Tool) => board.nodes.find((n) => n.tool === tool)!;
	const app = node('app'),
		q = node('queue'),
		w = node('worker');
	switch (g.design.kind) {
		case 'platform':
			return platformReference(board, platformGoals.find((x) => x.id === g.id)!.stage);
		case 'search': {
			node('cache').settings.ttl = '8';
			const index = node('index') ?? install(board, 'index', 480, 370);
			attach(board, app, index);
			if (g.stress) {
				const log = node('log') ?? install(board, 'log', 296, 370);
				attach(board, app, log);
				attach(board, log, index);
				index.settings.resume = 'Committed offset';
				app.settings.read = 'Members';
				app.settings.cacheOrder = 'Before cache lookup';
				node('cache').settings.writes = 'Delete copy (invalidate)';
			}
			break;
		}
		case 'inference':
			w.level = g.stress ? 3 : 2;
			if (g.stress) {
				q.settings.lane = 'Routine';
				const urgent = install(board, 'queue', 480, 370);
				urgent.settings.lane = 'Urgent';
				attach(board, app, urgent);
				attach(board, urgent, install(board, 'worker', 664, 370));
			}
	}
}
export function aiPlan(board: Installation, g: Goal, seed: number) {
	if (g.design.kind === 'platform') return platformPlan(board, g.id, seed);
	const next = (id: string | undefined, tool: Tool) =>
		board.nodes.filter((n) => n.tool === tool && board.links.some(([a, b]) => a === id && b === n.id));
	const fiber = board.nodes.find((n) => n.tool === 'fiber'),
		app = next(fiber?.id, 'app')[0];
	const db = next(app?.id, 'db')[0],
		index = next(app?.id, 'index')[0];
	const queues = next(app?.id, 'queue');
	const { kind } = g.design;
	const target = kind === 'search' ? db : queues[0];
	const route = fiber && app && target ? [fiber.id, app.id, target.id] : [];
	const workers = board.nodes.filter(
		(n) => n.tool === 'worker' && queues.some((q) => next(q.id, 'worker').includes(n)),
	);
	const slots = workers.flatMap((w) => Array<string>(w.level).fill(w.id));
	const sources = queues.map((q) => ({
		id: q.id,
		lane: q.settings.lane ?? 'All jobs',
		workers: next(q.id, 'worker').map((w) => w.id),
	}));
	const cache = next(app?.id, 'cache')[0];
	const log = next(app?.id, 'log').find((l) => next(l.id, 'index').includes(index));
	const duration = 12000;
	const documents = ['Policy ID', 'Draft', 'Allowance', 'Near match'];
	const requests = Array.from({ length: 12 }, (_, i) => {
		const archive = g.stress ? i < 3 || i === 4 || i === 8 : i % 4 === 0;
		const key = i % documents.length;
		return {
			at: 100 + Math.floor(i / 4) * 3000 + (i % 4) * 100,
			archive,
			output: archive ? (g.stress ? 180 : 100) : 24,
			key,
			label: documents[key],
		};
	});
	const run = new AIWorkload(
		{
			kind,
			loseSlot: kind === 'inference' && g.stress,
			change: kind === 'search' && g.stress ? { at: 2000, revoked: 1, edited: 2, lag: 400 } : undefined,
			route,
			slots,
			sources,
			checkHits: app?.settings.cacheOrder !== 'On cache miss',
			read: app?.settings.read === 'Nobody' ? 'deny' : app?.settings.read === 'Members' ? 'member' : 'open',
			index: index?.id,
			log: log?.id,
			resume: index?.settings.resume === 'Committed offset',
			cache: cache?.id,
			ttl: Number(cache?.settings.ttl ?? 8) * 1000,
			invalidate: cache?.settings.writes === 'Delete copy (invalidate)',
			duration,
			requests,
			jitter: 30,
			lease: lease(board),
		},
		seed,
	);
	return {
		...jobTiming,
		duration,
		model: {
			advanceTo: (ms: number) => run.advanceTo(ms),
			metrics: () => run.metrics(),
			liveMetrics: () => run.liveMetrics(),
			evidence: () => run.evidence(),
			floor: () => run.floor(board),
		},
	};
}
