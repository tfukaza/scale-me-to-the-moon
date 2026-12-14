import {
	apiWaitLimit,
	spillDuration,
	ProgressRun,
	progressPlan,
	type ProgressPlan,
	type ProgressJob,
	type ProgressDesign,
} from './progress';

export const shop = {
	title: 'The claim ticket',
	intro:
		'Give ◆ and ● a working ID within 500 ms of upload. Finish by 3,500 ms. Show Done within 600 ms of printing. No refused requests.',
	hint: 'Clients poll Node.js with their ID. Node.js files a card in PostgreSQL. Celery can update that card while it prints. A blank square means queued, a half fill means running, a check means done. Each poll competes with uploads.',
	lesson:
		'The API issued a usable ID. Celery updated the same record and each customer got a fresh copy without overloading Node.js.',
};
export const office = {
	title: 'The late shift',
	intro:
		'Keep Queued, Running and Done receipts for both reports. Five polls total, no refusals. IDs within 500 ms of upload, prints by 3,500 ms, updates within 600 ms of printing.',
	hint: 'Return a working ID within 500 ms of upload. Finish by 3,500 ms. Clients must see Done within 600 ms of printing. No refusals. The timing changed. Tap PostgreSQL to choose what it keeps.',
	lesson:
		'Five polls, six receipts. Each client saw the latest status. PostgreSQL kept every change, including ones the clients missed.',
};
export const positions = { early: 'At start', queued: 'On enqueue', done: 'At finish' } as const;
export const marks = ['◆', '●'];
const ms = (time: number) => Math.ceil(time) + ' ms';
const display = (state?: string) => (state === 'Completed' ? 'Done' : (state ?? '—'));
export function readout(sample: ReturnType<ProgressRun['snapshot']>, i: number) {
	const j = sample.jobs[i];
	const worker =
		j.ready !== undefined
			? 'Done'
			: j.startWork !== undefined
				? 'Printing'
				: j.enqueued !== undefined
					? 'Waiting'
					: j.rejected
						? 'Rejected'
						: '—';
	const reply = j.latest;
	return (
		marks[j.id - 1] +
		'  Celery ' +
		worker +
		' · PostgreSQL ' +
		display(j.status) +
		' · Client ' +
		display(reply?.state) +
		(reply ? ' at ' + ms(reply.reply) : '')
	);
}
// Match replies in delivery order. An older successful check can arrive
// immediately after a 503 because it was already on its way back.
export function pollEvidence(sample: ReturnType<ProgressRun['snapshot']>, i: number) {
	const job = sample.jobs[i],
		latest = job.latest;
	if (!latest || sample.now - latest.reply >= spillDuration) return '';
	const client = marks[i] + ' Client ' + display(latest.state) + ' · ';
	if (latest.refusedBy === 'api')
		return (
			client +
			'Node.js refused the poll sent at ' +
			ms(latest.at) +
			'. The wait would exceed ' +
			ms(apiWaitLimit) +
			'.'
		);
	if (latest.refusedBy === 'db') return client + 'PostgreSQL refused the status lookup.';
	const previous = job.pollLog.at(-2);
	if (previous?.refusedBy && previous.at > latest.at) {
		return client + 'Poll sent at ' + ms(latest.at) + ', before the refused poll at ' + ms(previous.at) + '.';
	}
	return '';
}
export function reason(run: ProgressRun, j: ProgressJob) {
	if (j.unknown) return '404 · The client checked before PostgreSQL had a card.';
	if (j.rejected) return '503 · Status checks crowded out this upload.';
	if (j.failures) return j.failures + ' refused checks · Node.js was busy.';
	if (j.ready !== undefined && run.design.ticket !== 'done' && j.status !== 'Completed' && !run.design.linked)
		return 'Printed, but the database still says ' + display(j.status) + '. Where is Celery sending updates?';
	if (j.ack !== undefined && j.final !== undefined && j.ack - j.final > run.plan.ackMs)
		return 'The ID took ' + ms(j.ack - j.final) + ' after upload. Limit ' + ms(run.plan.ackMs) + '.';
	if (j.observed !== undefined && j.ready !== undefined) {
		const lag = j.observed - j.ready;
		if (lag > run.plan.delayMs)
			return (
				'Printed at ' +
				ms(j.ready) +
				'. The client saw Done ' +
				ms(lag) +
				' later. Limit ' +
				ms(run.plan.delayMs) +
				'.'
			);
	}
	return run.issue(j);
}
export function resultText(run: ProgressRun, i: number) {
	const job = run.jobs[i],
		mark = marks[i] + ' ';
	const problem = reason(run, job);
	if (problem) return mark + problem;
	if (run.plan.pollBudget !== undefined && run.snapshot().polls > run.plan.pollBudget) return run.snapshot().why;
	if (job.ready !== undefined && job.observed !== undefined)
		return (
			mark +
			'Done reached the client ' +
			ms(job.observed - job.ready) +
			' after printing. Limit ' +
			ms(run.plan.delayMs) +
			'.'
		);
	return run.snapshot().why;
}

export type Stop = 'first' | 'printed' | 'reply' | 'refusal';
// Resolve a review point against the real run, then replay its prefix.
// Never manufacture a poll simply because a player clicked the button.
export function review(run: ProgressRun, i: number, stop: Stop) {
	const now = run.now;
	const job = run.jobs[i];
	run.advanceTo(run.duration);
	let at: number | undefined;
	if (stop === 'first') at = job.pollLog[0]?.reply;
	if (stop === 'printed') at = job.done ?? job.ready;
	if (stop === 'refusal') at = job.pollLog.find((p) => p.state === '503')?.reply ?? job.final;
	if (stop === 'reply') at = job.pollLog.find((p) => p.reply > now)?.reply;
	// advanceTo stops before an event at exactly its argument.
	return {
		at: at === undefined ? now : Math.min(run.duration, Math.floor(at) + 1),
		missing: at === undefined,
	};
}
export function runAt(design: ProgressDesign, at: number, plan: ProgressPlan = progressPlan) {
	const run = new ProgressRun(plan, design);
	if (at) run.advanceTo(at);
	return run;
}
