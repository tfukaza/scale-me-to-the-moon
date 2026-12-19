import { campaign } from './campaign-brief';
import { returnsActs, returnsBrief } from './returns-acts';
import { goals } from './returns-plan';
export const returnsScripts = Object.fromEntries(
	returnsActs.map((a, i) => [
		a.id,
		campaign({
			title: a.title,
			scene: returnsBrief,
			path: 'Node.js receives approvals. RabbitMQ sends tasks to Celery. Workers record payments in PostgreSQL. In six seconds you’ll see two coat proposals and two separate refunds on order 82 for shoes and postage.',
			context: { title: 'What changed?', paragraphs: [a.story] },
			dataExample: {
				title: 'Follow the receipts',
				paragraphs: [
					'Shoes are approved at 200 ms, postage at 1,400 ms. Each tool attempt takes 60 ms plus delivery time. Measure from the manager’s click to the receipt.',
					...(i > 0 ? ['Reject the old $40 coat approval at 2 s. Pay the revised $30 coat at 4.2 s.'] : []),
					...(i > 1
						? ['The first shoe payment still loses its reply. The queue can retry after 60 ms.']
						: []),
					...(i > 2
						? [
								'The most relevant note is one version behind. The second is current. Each costs 100 tokens. Redis may still hold the old policy after the edit at 3 s.',
							]
						: []),
				],
				action: 'Next',
			},
			promise: goals[i].objective,
			compare: [a.compare],
			question: a.question,
			success: a.summary,
			trial: i
				? undefined
				: {
						tool: 'app',
						field: 'approvalWait',
						value: 'Release slot',
						instruction:
							'On Node.js, set While awaiting approval to Release slot. Predict which customer gets a receipt sooner.',
					},
			finding: ({ metrics: m }) => {
				if (!Number.isFinite(m.Receipts))
					return 'Check the service path from public fiber through Node.js and RabbitMQ to Celery.';
				if (m['Unapproved effects'])
					return 'Lin approved the $40 proposal after the edit. Compare the revision in her tab with the one on file.';
				if (m['Duplicate effects'])
					return 'The shoe payment happened twice. Compare the two keys and the repeated write policy in PostgreSQL.';
				if (m.Receipts < 3)
					return (
						'Only ' +
						m.Receipts +
						' receipts arrived. Check the tool trace for a missing store, a lost delivery or a key shared with another refund.'
					);
				if (m['Stale citations'])
					return 'Look for an older revision in Approval and memory. Did it come from search or from a remembered answer?';
				if (m['Retrieval tokens'] > 400)
					return (
						'Search spent ' +
						m['Retrieval tokens'] +
						' tokens. Which two approvals happened before the edit and could reuse a policy?'
					);
				if (m['Receipt max (ms)'] > 700)
					return (
						'The slowest receipt took ' +
						m['Receipt max (ms)'] +
						' ms. ' +
						(i === 3
							? 'Compare the two specialist start times. Were both slots free?'
							: 'Who was holding a slot when shoes were approved?')
					);
				return (
					'The lease costs $' +
					m['Lease ($/hr)'] +
					'/hr. Which worker or store can you spare without breaking the other promises?'
				);
			},
		}),
	]),
);
