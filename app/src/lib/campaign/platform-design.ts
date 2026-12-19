import { platformActs, platformTitle, platformBrief } from './platform-acts';
import { type Tool } from './equipment';
import { runPlatform } from './run-platform';
import type { Target } from './runtime';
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
