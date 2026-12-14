import type { RecordedScorecard } from '../factory/scorecard';

// Display names only. Board keys, saved option values and metric IDs remain stable.
const labels: Readonly<Record<string, string>> = {
	'Post pages records examined per reply': 'Records per article',
	'Author pages records examined per reply': 'Records per author page',
	'Post pages correct and on time (%)': 'Correct articles within 200 ms (%)',
	'Author pages correct and on time (%)': 'Correct author pages within 200 ms (%)',
	'Renames acknowledged within 200 ms': 'Corrections confirmed within 200 ms',
	'Stale post pages': 'Articles with an outdated byline',
	'Storage binding': 'Database backend',
	'Asset policy': 'CDN cache policy',
	Dispatch: 'Scheduling policy',
	'Arrival order': 'FIFO',
	'FIFO per key': 'Per-order FIFO',
	'Inbound policy': 'Allowed HTTP routes',
	'Queue slots': 'Request capacity (running + waiting)',
	'Uplink speed (MB/s)': 'Uplink bandwidth (MB/s)',
	Takes: 'Accepted job types',
	'Checks first': 'Preferred queue',
	'Fresh author rereads': 'Merchants who saw their price updates',
	'Timely reads (%)': 'Product pages within 200 ms (%)',
	'Installed lease ($/hr)': 'Hourly cost ($/hr)',
	'Write acknowledgements delivered': 'Writes acknowledged',
	'Matching records read back': 'Matching notes read back',
	'Incorrect replies outside correction window': 'Wrong versions outside grace period',
	'Staff requests leaked': 'Unauthorized requests served for /staff/payouts',
	'Public paths returning the catalog (%)': 'Public entry points serving /catalog (%)',
	'Qualified fault cases (%)': 'Single-app outage tests passed (%)',
	'Worst-case timely reads (%)': 'On-time reads in worst case (%)',
	'Requests completed': 'Images calibrated by deadline',
	'Packets transmitted': 'Images transmitted',
	'Rejected at adapter': 'Dropped at uplink',
	'Rejected at server': 'Rejected by Node.js',
	'Peak adapter backlog': 'Peak uplink backlog',
	'Peak server backlog': 'Peak Node.js backlog',
	'Lease credits': 'Cost (credits)',
	'Farm lease ($/hr)': 'Hourly cost ($/hr)',
	'Finals ready for dailies': 'Finals ready by 20 s',
	'Preview p95 (s)': 'Preview latency p95 (s)',
};

export function tutorialLabel(label: string, workload?: string) {
	if (workload === 'redis-hot-key') {
		if (label === 'Timely reads (%)') return 'Articles within 200 ms (%)';
		if (label === 'Fresh author rereads') return 'Corrections the editor saw';
	}
	if (workload === 'oncall-alert' || workload === 'oncall-sale') {
		if (label === 'Timely reads (%)') return 'Schedule pages within 200 ms (%)';
		if (label === 'Fresh author rereads') return 'Instructors who saw their edits';
	}
	return labels[label] ?? label;
}

/** Translate an older attempt in memory, preserving the stored result and grading keys. */
export function tutorialScorecard(card: RecordedScorecard, workload?: string) {
	return {
		...card,
		rows: card.rows.map(row => ({ ...row, label: tutorialLabel(row.label, workload) })),
		summary: card.summary && {
			...card.summary,
			goals: card.summary.goals.map(goal => ({ ...goal, label: tutorialLabel(goal.label, workload) })),
		},
	};
}
