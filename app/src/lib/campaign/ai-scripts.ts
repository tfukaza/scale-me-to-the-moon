import { aiGoals } from './ai-design';
import { campaign } from './campaign-brief';
import { equipment } from './equipment';
const comparisons: Record<string, string> = {
	'platform-teams':
		'Compare refunds with disputes in the Run trace. What changes when only the specialist jobs use the queue? Check both Correct outcomes and Tokens.',
	'platform-status':
		'An early ID can point to a missing run. Waiting for completion ties up the caller. Compare POST time with the first GET, then check how long the last dashboard waits.',
	'platform-surge':
		'A shared pool can lend idle slots to either team. Separate queues can protect support. Compare dispute waits and provider retries before leasing another slot.',
	'platform-recovery':
		'Suppose two checks finished and only one was saved. What can a replacement trust? Compare Finished and Saved in Worker failures, then check whether the broker offered another delivery.',
	'knowledge-assistant-launch':
		'Follow Allowance through all three waves. With a four-second lifetime, which rows say Cache? Compare the cost of generating again with the time spent looking up the source.',
	'knowledge-assistant-incident':
		'A short lifetime forces more generation. Removing just an edited answer leaves other copies alive. Which decision must still be made on every draft request?',
	'llm-serving-launch':
		'Compare First + in the Chat rows with total time in the ms column. What did the extra slots buy Bo, and how much did the lease rise?',
	'llm-serving-incident':
		'A shared queue can fill every slot with summaries. Reserving capacity for chats may leave it idle between waves. Compare chat first tokens with the slowest summary.',
};
export const aiScripts = Object.fromEntries(
	aiGoals.map((g) => {
		const platform = g.design.kind === 'platform';
		const [tool, field, value] = g.design.trial;
		const instruction =
			field === '$level'
				? 'Set capacity to ' + value + '×'
				: field === 'ttl'
					? 'Set cache lifetime to ' + value + ' seconds'
					: 'Set the job lane to ' + value;
		return [
			g.id,
			campaign({
				title: g.title,
				scene: g.brief,
				path: g.context,
				context: {
					title: g.stress ? 'What changed?' : 'Estimate the load',
					paragraphs: [
						...(g.stress ? [g.story] : []),
						(platform
							? ''
							: 'Three waves of four requests start near 0, 3 and 6 seconds. Finish within 12 seconds. ') +
							g.design.assumptions,
					],
				},
				dataExample: platform
					? {
							title: g.stress ? 'Follow one run' : 'Where does the result live?',
							paragraphs: [
								'PostgreSQL is the source of truth. Node.js and each specialist must save results in the same database. A queue only hands off the work. The payment service already makes refund retries safe.',
								'Node.js handles unmatched refunds locally. Refunds are routine, disputes urgent and reviews background jobs. Redis holds prepared project summaries.',
								...(g.stress
									? [
											'A run counts as seen once every dashboard has seen it finish. Visibility measures the delay from completion to the last dashboard update.',
										]
									: []),
							],
							...(g.id === 'platform-status'
								? {
										code: {
											caption: 'Example exchanges',
											text: 'POST /runs  {"type":"review"}\n202 Accepted\nLocation: /runs/1\n\nGET /runs/1\n200 OK\n{"state":"running","completedSteps":2}',
											takeaway:
												'Explain the contract aloud. What can a client infer from queued, running, completed or failed? Compare the first two runs in the API trace.',
										},
									}
								: {}),
							action: 'Next',
						}
					: {
							title: g.design.kind === 'search' ? 'Rae asks again' : 'Bo joins the queue',
							paragraphs: [
								g.design.kind === 'search'
									? g.stress
										? 'The public allowance changes from v1 to v2. Rae asks again after the indexer reconnects. A cache hit can hide a missed edit. A miss can still fetch v1. Compare Draft and Allowance in the Request trace.'
										: 'Rae asks about the allowance near 0, 3 and 6 seconds. A scan takes 900 ms and an index lookup takes 320 ms. Both spend 400 tokens on generation. Which requests could reuse the first answer?'
									: g.stress
										? 'Three summaries reach the queue before Bo. A job already running keeps its slot. Trace the first Chat row and the last Archive to finish. Which one pays for your scheduling decision?'
										: 'Bo arrives about 100 ms after a summary starts queuing. One slot spends 300 ms on its prompt and 100 × 12 ms on output. How long must Bo wait before his own prompt can start?',
							],
							action: 'Next',
						},
				promise: g.objective,
				compare: [comparisons[g.id]],
				question: g.question,
				success: g.stress ? g.summary : g.alternative,
				finding: ({ metrics }) => {
					const missed = g.targets.find((t) =>
						t.maximum ? metrics[t.metric] > t.threshold : metrics[t.metric] < t.threshold,
					);
					if (platform) {
						if (metrics['Lost runs'])
							return `The broker lost ${metrics['Lost runs']} of the two interrupted runs. Check Delivery in Worker failures. Was the job already confirmed, or did it run out of attempts?`;
						if (metrics['Repeated checks'])
							return `Workers repeated ${metrics['Repeated checks']} completed checks. Compare Finished and Saved in Worker failures. What did the replacement know?`;
						if (metrics['Unknown IDs'])
							return `The API returned 404 on ${metrics['Unknown IDs']} status reads. Did the first GET arrive before the record existed, or did it reach a different store?`;
						if (metrics['Provider retries'])
							return `The three-call limit triggered ${metrics['Provider retries']} retries. Which jobs could wait without delaying Maya?`;
						if (missed?.metric === 'Correct outcomes')
							return 'Check the Result column of the run trace. Can the service finishing each job write to the same PostgreSQL database that Node.js reads?';
						if (missed?.metric === 'POST max (ms)')
							return `The slowest POST took ${metrics[missed.metric]} ms. In the API trace, did the caller wait for the entire job or just the handoff?`;
						if (missed?.metric === 'Support max (ms)' || missed?.metric === 'Review max (ms)')
							return `${missed.metric} reached ${metrics[missed.metric]}. Compare Queue wait with Total for disputes and reviews. Who held the slots?`;
						if (missed?.metric === 'Tokens')
							return `You spent ${metrics.Tokens} tokens. Compare the cost of six refunds with the cost of reading the same revision for every check.`;
						if (
							missed?.metric === 'Status reads' ||
							missed?.metric === 'Visibility max (ms)' ||
							missed?.metric === 'Runs seen'
						)
							return `Dashboards made ${metrics['Status reads']} reads and all saw ${metrics['Runs seen']} runs finish. Compare the polling interval with the 350 ms visibility limit.`;
					}
					if (g.design.kind === 'search') {
						if (metrics['Private passages'])
							return `Rae saw the private draft ${metrics['Private passages']} times after losing access. Follow Draft after 2 s. Does a cached answer still pass through an access check?`;
						if (metrics['Stale citations'])
							return `Rae received ${metrics['Stale citations']} outdated citations. Check the second and third Allowance rows for v1. Did Redis reuse it or did the index miss the update?`;
						if (missed?.metric === 'Correct outcomes')
							return 'Look for missing rows or Denied in the Request trace. Rae still needs the public policy even when the draft is private.';
						if (missed?.metric === 'Tokens' || missed?.metric === 'Latency p95 (ms)')
							return `Generation cost ${metrics.Tokens} tokens and p95 was ${metrics['Latency p95 (ms)']} ms. Compare Scan, Index and Cache across the three waves. Which answers cost tokens again?`;
					}
					if (g.design.kind === 'inference' && missed?.metric !== 'Lease ($/hr)') {
						if (missed?.metric === 'Correct outcomes')
							return `Finished ${metrics.Chats} chats and ${metrics.Summaries} summaries. Trace each class from its first matching queue to a working slot. Did any jobs miss the 12 s deadline?`;
						return `Chat first token p95 was ${metrics['First token p95 (ms)']} ms. Compare First + with total time for Chat and Archive. Which jobs waited to start?`;
					}
					if (missed?.metric === 'Lease ($/hr)')
						return `The lease costs $${metrics[missed.metric]}/hr against a $${missed.threshold}/hr budget. Which capacity could you release and still meet the timing targets?`;
					return missed
						? missed.metric +
								' measured ' +
								metrics[missed.metric] +
								'. Compare the affected request with another in its wave.'
						: g.question;
				},
				trial: g.stress
					? undefined
					: {
							tool,
							field,
							value,
							instruction:
								instruction + ' on ' + equipment[tool].name + '. Predict what changes in the next wave.',
						},
			}),
		];
	}),
);
