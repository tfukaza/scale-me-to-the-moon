import type { Mission, Target } from './runtime';
import type { Installation } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';
import { publicationTrial, type PublicationLoad } from '../factory/publication-trial';
import { endpoints, linked } from './replicas-design';

const publicReads = { metric: 'Public reads within 200 ms (%)', threshold: 95 };
const safe = { metric: 'Confirmed on two servers', threshold: 2 };
const declined = { metric: 'Declined before commit', threshold: 1 };
const goal = (id: string, title: string, objective: string, targets: Target[], observations: string[]) =>
	({ id, title, objective, targets, observations, stack: ['Node.js', 'PostgreSQL', 'PostgreSQL replica'] });
const reading = ['Replica reads', 'Stale public reads', 'Late reads', 'Missing reads'];
const writing = ['Longest confirmation (ms)', 'Unconfirmed commits', 'Replication lag (ms)'];
export const goals: readonly Omit<Mission, 'tier' | 'start' | 'dials'>[] = [
	goal('morning-rush', 'The morning rush', 'Serve at least 95% of readers within 200 ms.', [publicReads], reading),
	goal('old-headline', 'Yesterday’s headline', 'Keep 95% of readers within 200 ms and show Rae the correction within 200 ms of her check.',
		[publicReads, { metric: 'Fresh editor checks', threshold: 1 }], [...reading, 'Replication lag (ms)']),
	goal('missing-correction', 'The missing correction', 'Have both edits on two servers when Rae sees Saved.', [safe], writing),
	goal('broken-connection', 'The broken connection', 'Protect two healthy saves. Decline the isolated edit before it commits.', [safe, declined], writing),
	goal('newsroom-outage', 'The newsroom outage', 'Keep the same save guarantees and recover a writer within one second without losing a confirmed edit.',
		[safe, declined, { metric: 'Writer recovered', threshold: 1 }, { metric: 'Recovery time (ms)', threshold: 1000, maximum: true },
			{ metric: 'Confirmed edits lost', threshold: 0, maximum: true }], writing),
];

const rush = (at: number): PublicationLoad => ({ at, label: 'Reader rush', action: 'rush', readers: 480 });
const correction: PublicationLoad = { at: 1800, action: 'edit', label: 'Rae saves' };
const healthy: PublicationLoad[] = [
	{ at: 500, action: 'edit', label: 'First correction' },
	{ at: 3400, action: 'edit', label: 'Final correction' },
];
const outage: PublicationLoad[] = [
	healthy[0], { at: 1300, action: 'disconnect', label: 'Replication cut' }, correction,
	{ at: 2700, action: 'restore', label: 'Link restored' }, healthy[1],
];
const loads: Record<string, PublicationLoad[]> = {
	'morning-rush': [rush(500), rush(2000), rush(3600)],
	'old-headline': [rush(500), correction, { at: 1900, action: 'verify', label: 'Rae checks' }, rush(2000), rush(3600)],
	'missing-correction': healthy,
	'broken-connection': outage,
	'newsroom-outage': [...outage, { at: 4000, action: 'fail', label: 'Primary offline' }, { at: 4600, action: 'recover', label: 'Recovery check' }],
};
export function plan(id: string, board: Installation, seed: number): SimulationPlan {
	const { fiber, app, db, replica } = endpoints(board);
	const route = app?.settings.readTraffic;
	const model = fiber && app && db ? publicationTrial({
		board, client: fiber, app, db, copy: linked(board, db, replica) ? replica : undefined,
		queryCopy: linked(board, app, replica),
		route: route === 'All reads' ? 'all' : route === 'Public reads' ? 'public' : 'primary',
		synchronous: db.settings.commit === 'Wait for replica',
		pause: app.settings.disconnected === 'Pause edits',
		promote: replica?.settings.promotion === 'Promote replica',
	}, loads[id], seed) : missingPath('Connect public fiber to Node.js and Node.js to the primary PostgreSQL server.');
	return { model, duration: 5200, interval: 20, pace: 0.5, speeds: [1, 2, 4] };
}
