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
const trial: [Tool, string, string] = ['queue', 'lane', 'Non-routine'];

/** The workshop and the Campaign use the same requests and observer counts. */
export type PlatformLoad = Pick<Parameters<typeof runPlatform>[0], 'requests' | 'clients' | 'linkLoss'>;
type Request = Omit<PlatformLoad['requests'][number], 'start'>;
const support: Request[] = [{ kind: 'dispute' }, { kind: 'refund' }, { kind: 'refund' }];
const regular: Request[] = [{ kind: 'review' }, ...support];
const rush: Request[] = [{ kind: 'review' }, ...regular];
const interrupted: Request[] = [{ kind: 'review', interrupt: 3 }, { kind: 'review', interrupt: 4 }, ...support];
function waves(...batches: Request[][]): PlatformLoad['requests'] {
	return batches.flatMap((batch, wave) =>
		batch.map((order, i) => ({ ...order, start: wave * 5000 + i * 32 })),
	);
}
const normal = { tokens: 4800, support: 950, review: 1650, lease: 35 };
const busy = { tokens: 7200, support: 650, review: 2900, lease: 52, statusReads: 510, retries: 0 };
const release = 'Each wave brings two revisions, one urgent dispute and two routine refunds. Six dashboards follow each run. A review needs three checks, a tool call and publication. The provider allows three concurrent model calls.';
interface PlatformProfile {
	load: PlatformLoad;
	limits: typeof normal & { statusReads?: number; retries?: number; recovery?: number };
	example: { buffered?: boolean; urgentQueue?: boolean; checkpoints?: boolean };
	context?: string;
}
const profiles: Record<(typeof platformActs)[number][0], PlatformProfile> = {
	'platform-teams': {
		load: { requests: waves(regular, regular, regular), clients: 0 },
		limits: normal,
		example: {},
	},
	'platform-status': {
		load: { requests: waves(regular, regular, regular), clients: 3 },
		limits: { ...normal, statusReads: 150 },
		example: { buffered: true },
	},
	'platform-surge': {
		load: { requests: waves(rush, rush, rush), clients: 6 },
		limits: busy,
		example: { buffered: true, urgentQueue: true },
		context: release,
	},
	'platform-recovery': {
		load: { requests: waves(interrupted, rush, rush), clients: 6 },
		limits: { ...busy, tokens: 8100, review: 4200, recovery: 950 },
		example: { buffered: true, urgentQueue: true, checkpoints: true },
		context: release,
	},
};
export const platformGoals = platformActs.map(([id, title, story, question, summary, reference], stage) => {
	const { load, limits, context } = profiles[id];
	const total = load.requests.length;
	const targets: Target[] = [
		{ metric: 'Correct outcomes', threshold: total },
		max('Tokens', limits.tokens),
		max('Support max (ms)', limits.support),
		max('Review max (ms)', limits.review),
		...(limits.statusReads !== undefined
			? [
					max('POST max (ms)', 155),
					max('Status reads', limits.statusReads),
					max('Unknown IDs', 0),
					{ metric: 'Runs seen', threshold: total },
					max('Visibility max (ms)', 350),
				]
			: []),
		...(limits.retries === undefined ? [] : [max('Provider retries', limits.retries)]),
		...(limits.recovery === undefined ? [] : [max('Lost runs', 0), max('Repeated checks', 0), max('Recovery (ms)', limits.recovery)]),
		max('Lease ($/hr)', limits.lease),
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
		load,
		chapter: 'agent-platform',
		name: platformTitle,
		brief: platformBrief,
		context: context ?? platformActs[0][2],
		alternative: summary,
		stress: load.clients > 0,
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
	const { example } = profiles[platformActs[stage][0]];
	const node = (t: Tool) => b.nodes.find((n) => n.tool === t)!;
	const a = node('app'),
		q = node('queue'),
		w = node('worker');
	a.settings.workflow = 'Parallel';
	w.level = 2;
	q.settings.lane = 'Non-routine';
	attach(b, w, node('db'));
	attach(b, w, node('cache') ?? install(b, 'cache', 848, 210));
	if (example.buffered) {
		a.settings[recipeControl('buffer-admission', 'mode')] = 'Buffered';
		node('fiber').settings[recipeControl('upload-status', 'poll')] = '250';
	}
	if (example.urgentQueue) {
		a.level = 2;
		q.settings.lane = 'Background';
		const urgent = b.nodes.find((n) => n.tool === 'queue' && n !== q) ?? install(b, 'queue', 480, 370);
		urgent.settings.lane = 'Urgent';
		const specialist = b.nodes.find((n) => n.tool === 'worker' && n !== w) ?? install(b, 'worker', 664, 530);
		attach(b, a, urgent);
		attach(b, urgent, specialist);
		attach(b, specialist, node('db'));
	}
	if (example.checkpoints) {
		a.settings.tracking = 'PostgreSQL';
		q.settings.ack = 'After commit';
		q.settings.deliveries = '3';
	}
}
export function platformPlan(board: Installation, id: string, seed: number) {
	const { load } = platformGoals.find((g) => g.id === id)!;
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
				requests: load.requests,
				linkLoss: load.linkLoss,
				duration,
				clients: load.clients,
				quota: 3,
				interval: Number(fiber?.settings[recipeControl('upload-status', 'poll')] ?? 100),
				backoff: fiber?.settings[recipeControl('upload-status', 'backoff')] === 'Back off',
			},
			seed,
		),
	};
}
