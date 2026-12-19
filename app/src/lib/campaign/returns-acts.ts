export const returnsTitle = 'The returns desk';
export const returnsBrief =
	'Finch Outfitters lets a support agent issue refunds. Keep a manager in control while orders change, tool replies disappear and two specialists investigate each return.';
export const returnsActs = [
	{
		id: 'returns-approval',
		title: 'A manager’s old tab',
		lease: 25,
		metric: 'Receipt max (ms)',
		field: 'approvalWait',
		story:
			'Lin opens a $40 coat refund. At 500 ms the customer keeps the belt and the proposal falls to $30. Lin clicks the old tab at 2 s and approves the new version at 4.2 s. Only the new approval may pay.',
		compare:
			'One worker can wait for Lin or set the proposal aside until she clicks. Compare the shoe receipt time and the number of payments from stale approvals.',
		question: 'What should an approval identify, and who should wait while Lin decides?',
		summary:
			'Releasing the slot lets other customers progress. Binding a click to a proposal revision prevents an old approval from moving money.',
	},
	{
		id: 'returns-receipt',
		title: 'The missing receipt',
		lease: 25,
		metric: 'Receipts',
		field: 'receiptKey',
		story:
			'The shoe refund commits but its reply disappears. RabbitMQ can redeliver an unconfirmed call after 60 ms. PostgreSQL can return a stored receipt for a repeated key. Postage still needs a separate payment.',
		compare:
			'An attempt ID changes on every try. An order ID covers both shoes and postage. An action ID follows one refund through its retries. Compare the keys and effects in the tool trace.',
		question:
			'Which calls should reuse a receipt? How will the customer get one if the first reply disappears?',
		summary:
			'The broker can recover a missing reply. A stable key per intended effect lets the tool return its original receipt without swallowing the next legitimate refund.',
	},
	{
		id: 'returns-memory',
		title: 'What the agent remembers',
		lease: 30,
		metric: 'Stale citations',
		field: 'noteCount',
		story:
			'Each payment now needs the current policy. Search ranks a draft first and the current policy second. The agent takes the newest retrieved revision. At 3 s the policy changes from v2 to v3.',
		compare:
			'Each retrieved note costs 100 tokens. Redis connected to Node.js remembers the selected revision for its cache lifetime. Hits cost no tokens. Compare the three citations on a 400-token budget.',
		question: 'Which refunds can share a remembered policy? When should the agent search again?',
		summary:
			'Retrieval depth determines which evidence the agent can see. Memory saves work only while that evidence remains current. A fixed lifetime here relies on the known edit schedule.',
	},
	{
		id: 'returns-specialists',
		title: 'Two specialists, one payment',
		lease: 35,
		metric: 'Receipt max (ms)',
		field: 'workflow',
		story:
			'Warehouse and billing agents now check every approved return. Each needs one Celery slot for 400 ms. Both results must arrive before the payment call. A retry reuses their findings.',
		compare:
			'One slot can serve either specialist. A second slot costs $5/hr. Compare their start and finish times with the first tool attempt. Keep the policy and receipt guarantees.',
		question: 'Which checks can overlap? Where must the coordinator wait, even with spare slots?',
		summary:
			'Dispatching independent agents together shortens the critical path when slots are available. The coordinator waits for both results and retries only the payment call.',
	},
] as const;
