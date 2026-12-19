import { crew as pilots } from '../pilots';
import { ProgressRun, pollIntervals, progressPlan } from '$lib/pallet/progress';
import type { ClientIssue, ClientView } from '$lib/game/resources/client';

export const end = progressPlan.duration;
export const intervals = pollIntervals;
function file(i: 0 | 1) {
	const { id, patience } = pilots[i];
	return { ...progressPlan.files[i], clientId: id, profile: { maxGapMs: patience, maxDiscoveryMs: patience } };
}
const plan = { ...progressPlan, files: [file(0), file(1)] as const, maxReplyMs: 100 };
const reasons: Record<ClientIssue, string> = {
	receipt: 'My ticket came too late.',
	silence: 'Too long without news.',
	slow: 'A check took over 100 ms.',
	refused: 'A check was turned away.',
	incorrect: 'They couldn’t find my ticket.',
	late: 'I needed it by 3,500 ms.',
	discovery: 'I heard too late.',
	missing: 'I never got the result.',
	disconnected: 'I disconnected during my upload.',
	rejected: 'My upload was turned away.',
	unconfirmed: 'I never got a queue ticket.',
	unavailable: 'I got a ticket, but my copy is unavailable.',
};

export interface Person extends ClientView {
	patience: number;
	start: number;
	ack?: number;
	ready?: number;
	published?: number;
	seen?: number;
	lag?: number;
	polls: number;
	last?: string;
	checks: readonly { sent: number; at: number; state: string }[];
	reason?: string;
}

// Seek by replaying the same finite batch. Never look ahead to a future reply.
export function observe(interval: number, linked: boolean, at: number): { now: number; people: Person[] } {
	const run = new ProgressRun(plan, { ticket: 'queued', linked, interval });
	run.advanceTo(at);
	const people = run.jobs.map((job, i): Person => {
		const visit = job.clients[0];
		const view = visit?.snapshot(run.now);
		const reason = view?.issue && reasons[view.issue];
		const { id, name, patience } = pilots[i];
		const feedback = job.observed !== undefined ? 'I saw Done.' : visit?.last
			? 'Last I heard, it was ' + visit.last + '.' : job.ack !== undefined ? 'I have a ticket.' : 'Waiting for my ticket.';
		return {
			id, name, patience, expectation: 'Keep me updated every ' + patience.toLocaleString('en-US') + ' ms. I need the preview by 3,500 ms.',
			feedback: reason ? feedback + ' ' + reason : feedback,
			start: job.start, ack: job.ack, ready: job.ready, published: job.done,
			lag: visit?.discoveryMs,
			seen: job.observed, polls: visit?.polls ?? 0, last: visit?.last,
			checks: job.pollLog.map(p => ({ sent: p.at, at: p.reply, state: p.state })),
			mood: view?.mood ?? 'idle', reason,
		};
	});
	return { now: run.now, people };
}
