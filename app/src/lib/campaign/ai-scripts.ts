import { aiGoals } from './ai-design';
import { campaign } from './campaign-brief';
import { equipment } from './equipment';
export const aiScripts = Object.fromEntries(
	aiGoals.map((g) => {
		const platform = g.design.kind === 'platform';
		const [tool, field, value] = g.design.trial;
		const instruction =
			field === '$level'
				? 'Set capacity to ' + value + '×'
				: field === 'ttl'
					? 'Set cache lifetime to ' + value + ' seconds'
					: 'Accept only routine jobs';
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
							title: g.stress ? 'Walk through the API' : 'Where does the result live?',
							paragraphs: [
								'PostgreSQL is the source of truth. Node.js and each specialist must save results in the same database. A queue only hands off the work. The payment service already makes refund retries safe.',
								'Node.js handles unmatched refunds locally. Refunds are routine, disputes urgent and reviews background jobs. Redis holds prepared project summaries.',
							],
							...(g.stress
								? {
										code: {
											caption: 'Example exchanges',
											text: 'POST /runs  {"type":"review"}\n202 Accepted\nLocation: /runs/1\nRetry-After: 1\n\nGET /runs/1\n200 OK\n{"state":"running","completedSteps":2}',
											takeaway:
												'Explain the contract aloud. What can a client infer from queued, running, completed or failed? Compare the first two runs in the API trace. Runs seen counts runs that every dashboard saw finish. Visibility measures the last dashboard’s delay after completion.',
										},
									}
								: {}),
							action: 'Next',
						}
					: {
							title: 'Before you build',
							paragraphs: [
								'Trace one request on the starter floor. What does the caller send and which service owns the result? Predict the first missed target. The model outputs are simulated.',
							],
							action: 'Next',
						},
				promise: g.objective,
				compare: g.stress
					? [g.question]
					: [
							'Change a single setting. Compare the same request in both traces. Who waited longer and what did the extra work cost?',
						],
				question: g.question,
				success: g.stress ? g.summary : g.alternative,
				finding: ({ metrics }) => {
					const missed = g.targets.find((t) =>
						t.maximum ? metrics[t.metric] > t.threshold : metrics[t.metric] < t.threshold,
					);
					if (platform) {
						if (metrics['Lost runs'])
							return 'Compare the two interruptions in Worker failures. Did the broker still own each delivery when the worker disappeared?';
						if (metrics['Repeated checks'])
							return 'Both runs came back. Compare finished and saved checks at each interruption. What did the next worker know?';
						if (metrics['Unknown IDs'])
							return 'Compare the first GET with the moment the run record was created. What did the caller already have?';
						if (metrics['Provider retries'])
							return 'The model provider was already serving three calls. Which jobs continued occupying worker slots during backoff?';
						if (missed?.metric === 'Correct outcomes')
							return 'Check the Result column of the run trace. Can the service finishing each job write to the same PostgreSQL database that Node.js reads?';
						if (missed?.metric === 'Status reads')
							return 'Every dashboard sends its own requests. Compare the number of GETs with the delay between completion and the last dashboard update.';
					}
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
