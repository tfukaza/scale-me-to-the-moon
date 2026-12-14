import { platformActs, platformTitle, platformBrief } from './platform-acts';
import { attach, install, lease, type Installation, type Tool } from './equipment';
import { dispatchPolicy } from './job-network';
import { jobTiming } from '../game/pace';
import { runPlatform } from './run-platform';
import type { Target } from './runtime';
import { recipeControl } from './recipe-control';

const max = (metric: string, threshold: number) => ({ metric, threshold, maximum: true });
const layout: Tool[][] = [
	['fiber', 'app', 'queue', 'worker'],
	['app', 'db'],
];
const trial: [Tool, string, string] = ['worker', '$level', '2'];
export const platformGoals = platformActs.map(([id, title, story, question, summary, reference], stage) => {
	const surge = stage >= 2,
		total = surge ? 15 : 12;
	const targets: Target[] = [
		{ metric: 'Correct outcomes', threshold: total },
		max('Tokens', stage === 3 ? 8100 : surge ? 7200 : 4800),
		max('Support max (ms)', surge ? 650 : 950),
		max('Review max (ms)', stage === 3 ? 4200 : surge ? 2900 : 1650),
		...(stage
			? [
					max('POST max (ms)', 155),
					max('Status reads', surge ? 510 : 150),
					max('Unknown IDs', 0),
					{ metric: 'Runs seen', threshold: total },
					max('Visibility max (ms)', 350),
				]
			: []),
		...(surge ? [max('Provider retries', 0)] : []),
		...(stage === 3 ? [max('Lost runs', 0), max('Repeated checks', 0), max('Recovery (ms)', 950)] : []),
		max('Lease ($/hr)', surge ? 52 : 35),
	];
	const objective = targets.map((t) => t.metric + ' ' + (t.maximum ? '≤' : '≥') + ' ' + t.threshold).join(' · ');
	return {
		id,
		title,
		story,
		question,
		summary,
		reference,
		stage,
		chapter: 'agent-platform',
		name: platformTitle,
		brief: platformBrief,
		context: surge
			? 'Each wave brings two revisions, one urgent dispute and two routine refunds. Six dashboards follow each run. A review needs three checks, a tool call and publication. The provider allows three concurrent model calls.'
			: platformActs[0][2],
		alternative: summary,
		stress: stage > 0,
		targets,
		objective,
		design: {
			kind: 'platform' as const,
			layout,
			trial,
			assumptions:
				'Three waves start five seconds apart. Finish by 18 s. A local refund costs 200 tokens. A specialist call costs 600. Each file check takes 400 ms and costs 400 tokens, or 200 with shared context.',
		},
	};
});
export function platformReference(b: Installation, stage: number) {
	const node = (t: Tool) => b.nodes.find((n) => n.tool === t)!;
	const a = node('app'),
		q = node('queue'),
		w = node('worker');
	a.settings.workflow = 'Parallel';
	w.level = 2;
	q.settings.lane = 'Non-routine';
	attach(b, w, node('db'));
	attach(b, w, node('cache') ?? install(b, 'cache', 848, 210));
	if (stage >= 1) {
		a.settings[recipeControl('buffer-admission', 'mode')] = 'Buffered';
		node('fiber').settings[recipeControl('upload-status', 'poll')] = '250';
	}
	if (stage >= 2) {
		a.level = 2;
		q.settings.lane = 'Background';
		const urgent = b.nodes.find((n) => n.tool === 'queue' && n !== q) ?? install(b, 'queue', 480, 370);
		urgent.settings.lane = 'Urgent';
		const specialist = b.nodes.find((n) => n.tool === 'worker' && n !== w) ?? install(b, 'worker', 664, 530);
		attach(b, a, urgent);
		attach(b, urgent, specialist);
		attach(b, specialist, node('db'));
	}
	if (stage >= 3) {
		a.settings.tracking = 'PostgreSQL';
		q.settings.ack = 'After commit';
		q.settings.deliveries = '3';
	}
}
export function platformPlan(board: Installation, id: string, seed: number) {
	const stage = platformGoals.find((g) => g.id === id)!.stage;
	const of = (t: Tool) => board.nodes.filter((n) => n.tool === t);
	const next = (from: string | undefined, t: Tool) =>
		of(t).filter((n) => board.links.some(([a, b]) => a === from && b === n.id));
	const fiber = of('fiber')[0],
		gateway = next(fiber?.id, 'gateway')[0];
	const apis = next(gateway?.id ?? fiber?.id, 'app').map((node) => ({
		node,
		db: next(node.id, 'db')[0],
		queues: next(node.id, 'queue').map((q) => q.id),
		mode: node.settings[recipeControl('buffer-admission', 'mode')] ?? 'Inline',
		parallel: node.settings.workflow !== 'One at a time',
		durable: node.settings.tracking === 'PostgreSQL',
	}));
	const queues = of('queue').map((q) => {
		const lane = q.settings.lane ?? 'All jobs';
		return {
			id: q.id,
			lanes:
				lane === 'All jobs'
					? ['Urgent', 'Routine', 'Background']
					: lane === 'Non-routine'
						? ['Urgent', 'Background']
						: [lane],
			rules: {
				capacity: Infinity,
				policy: dispatchPolicy(q.settings),
				ack: q.settings.ack === 'After commit' ? ('commit' as const) : ('handoff' as const),
				deliveries: Number(q.settings.deliveries ?? 3),
			},
		};
	});
	const workers = of('worker').map((w) => ({
		id: w.id,
		slots: w.level,
		sources: queues.filter((q) => next(q.id, 'worker').includes(w)).map((q) => q.id),
		stores: next(w.id, 'db').map((d) => d.id),
		cache: next(w.id, 'cache')[0]?.id,
	}));
	const requests = [0, 5000, 10000].flatMap((start) =>
		(stage >= 2
			? (['review', 'review', 'dispute', 'refund', 'refund'] as const)
			: (['review', 'dispute', 'refund', 'refund'] as const)
		).map((kind, i) => ({
			start: start + i * 32,
			kind,
			interrupt: stage === 3 && start === 0 ? [3, 4][i] : undefined,
		})),
	);
	const duration = 18000;
	return {
		...jobTiming,
		duration,
		model: runPlatform(
			{
				board,
				lease: lease(board),
				fiber: fiber?.id,
				gateway: gateway?.id,
				apis,
				queues,
				workers,
				requests,
				duration,
				clients: stage >= 2 ? 6 : stage ? 3 : 0,
				quota: 3,
				interval: Number(fiber?.settings[recipeControl('upload-status', 'poll')] ?? 100),
				backoff: fiber?.settings[recipeControl('upload-status', 'backoff')] === 'Back off',
			},
			seed,
		),
	};
}
