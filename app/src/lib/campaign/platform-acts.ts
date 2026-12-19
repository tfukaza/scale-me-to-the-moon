export const platformTitle = 'Build an AI agent platform';
export const platformBrief =
	'Orbit Supply runs customer support and code reviews on one platform. Keep Maya’s case moving while Jo’s review survives a release rush and a worker crash.';
export const platformActs = [
	[
		'platform-teams',
		'Two teams, one platform',
		'Each wave brings a revision, a dispute and two refunds. Node.js can handle routine refunds locally. Disputes need an urgent worker. A revision needs context, three file checks, a tool call and publication.',
		'How would you route Maya’s two refunds and one dispute while leaving enough tokens and worker time for Jo’s three checks?',
		'Two worker slots can overlap file checks. Sharing context reduces the tokens spent reading the same revision.',
		'Set one shared queue to Non-routine so Node.js handles refunds locally. Run checks in parallel on two worker slots connected to PostgreSQL and Redis.',
	],
	[
		'platform-status',
		'Where is my agent?',
		'Maya closes her tab. Three dashboards now follow each run. They check immediately, then wait between reads. They need a working ID quickly and must see completion soon after the result is saved. Each check competes with submissions.',
		'When can Maya safely close her tab? If the POST reply gets lost, how could she retry without launching a second run?',
		'Accepting work and completing it are different promises. Frequent status reads can crowd new submissions out of the API.',
		'Keep the worker design. Acknowledge after enqueue and try 250 ms polling.',
	],
	[
		'platform-surge',
		'The Monday backlog',
		'The release doubles review traffic and dashboard demand. A busy provider makes callers wait and retry. Keep support responsive without starving reviews.',
		'Jo’s two revisions need six checks between them. Which work can wait so Maya gets an answer within 650 ms on a three-call quota?',
		'More worker slots help until model calls hit the quota. Sharing spare slots lowers idle cost but can delay urgent work.',
		'Split urgent and background queues. Use one urgent slot and two review slots. Connect both workers to the database and review workers to Redis. Double API capacity.',
	],
	[
		'platform-recovery',
		'Resume from the crash',
		'During the first revision a worker disconnects midway through a file check. In the next revision a worker dies waiting for a tool. The broker can retry unconfirmed jobs after 500 ms. Recovery measures time to resume work. Only saved progress survives.',
		'Which checks should the replacement repeat? If a payment tool timed out after issuing a refund, how could the agent safely try again?',
		'Redelivery recovers the task. A durable checkpoint tells the replacement which steps have already finished. The interrupted attempt still costs time.',
		'Keep the separate queues. Confirm background jobs after commit, permit retries and save workflow progress in PostgreSQL.',
	],
] as const;
export const legacyPlatform: Readonly<Record<string, string>> = {
	'support-agent-launch': 'platform-teams',
	'support-agent-incident': 'platform-status',
	'agent-platform-launch': 'platform-teams',
	'agent-platform-incident': 'platform-recovery',
};
