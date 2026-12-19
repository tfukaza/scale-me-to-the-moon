import { platformGoals } from './platform-design';
import { stories } from './ai-stories';
import { type Tool } from './equipment';
import { type Work } from './ai-workload';
import type { Target } from './runtime';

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
			'Urgent chats produce 24 tokens after 80 ms of prompt processing. Routine jobs start with 300 ms. Summaries produce 100 tokens normally and 180 during the incident. A single slot takes 12 ms per token. Two or more healthy slots on one worker can batch at 7 ms per token with a 100 ms wait.',
		reference: [
			'Give the shared Celery worker two slots.',
			'Wire separate urgent and routine queues to Node.js. Give urgent work one dedicated slot and routine work a three-slot worker. The largest worker loses a slot.',
		],
	},
];
const prompts: Record<Work, [string, string]> = {
	search: [
		'How can Rae get all twelve answers within 600 ms each when the budget buys only seven generations?',
		'A faster lookup cuts the wait on a miss. Reusing an answer saves 400 tokens. What happens if Rae loses access while the answer is still cached?',
	],
	inference: [
		'How much capacity can you lease for $18 an hour while keeping chat first tokens within 800 ms at p95?',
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
