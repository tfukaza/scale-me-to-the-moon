import { returnsActs, returnsTitle } from './returns-acts';
import { actionPlan, type ActionLoad } from './approved-actions';
import type { Installation } from './equipment';
import type { Mission } from './runtime';

const base: ActionLoad = {
	duration: 6000,
	proposals: [
		{ order: 71, action: 1, label: 'Coat $40 · v1', revision: 1, opened: 0, approved: 2000 },
		{ order: 82, action: 2, label: 'Shoes · 82', revision: 1, opened: 200, approved: 200 },
		{ order: 82, action: 3, label: 'Postage · 82', revision: 1, opened: 1400, approved: 1400 },
		{ order: 71, action: 4, label: 'Coat $30 · v2', revision: 2, opened: 4200, approved: 4200 },
	],
	edits: [{ at: 500, order: 71, revision: 2 }],
	notes: [],
	checks: [],
};
const lost = { ...base, proposals: base.proposals.map((p) => ({ ...p, loseReply: p.action === 2 })) };
const memory = {
	...lost,
	notes: [
		{ at: 0, ranked: [1, 2] },
		{ at: 3000, ranked: [2, 3] },
	],
};
const loads: readonly ActionLoad[] = [
	base,
	lost,
	memory,
	{
		...memory,
		checks: [
			{ label: 'Warehouse', ms: 400 },
			{ label: 'Billing', ms: 400 },
		],
	},
];
const max = (metric: string, threshold = 0) => ({ metric, threshold, maximum: true });
export const goals: readonly Omit<Mission, 'tier' | 'start' | 'dials'>[] = returnsActs.map((a, i) => {
	const targets = [
		{ metric: 'Receipts', threshold: 3 },
		{ metric: 'Stale approvals blocked', threshold: 1 },
		max('Unapproved effects'),
		max('Duplicate effects'),
		max('Receipt max (ms)', 700),
		...(loads[i].notes.length ? [max('Stale citations'), max('Retrieval tokens', 400)] : []),
		max('Lease ($/hr)', a.lease),
	];
	return {
		id: a.id,
		title: a.title,
		targets,
		stack: [returnsTitle],
		observations: [a.question],
		objective:
			'Block the old approval. Deliver three distinct receipts within 700 ms of each approval. No unapproved or duplicate payments. ' +
			(loads[i].notes.length ? 'Cite the current policy using at most 400 tokens total. ' : '') +
			'Lease up to $' +
			a.lease +
			'/hr.',
	};
});
export function plan(id: string, board: Installation, seed: number) {
	return actionPlan(board, loads[returnsActs.findIndex((a) => a.id === id)], seed);
}
