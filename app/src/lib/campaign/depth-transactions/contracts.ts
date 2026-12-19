import type { Installation } from '../equipment';
import { models } from '../models';
import type { Target } from '../runtime';
import { defaultSimulationSeed, missingPath, type SimulationPlan } from '../simulation-profile';
import { InstalledGraph } from '../workshop-design';
import { market } from './market';
import { recoverWrites } from './recovery';
import { jobTiming, webTiming } from '../../game/pace';

function minimum(metric: string, threshold: number): Target { return { metric, threshold }; }
function maximum(metric: string, threshold: number): Target { return { metric, threshold, maximum: true }; }
const publicAccess = [minimum('Public paths returning the catalog (%)', 100), maximum('Staff requests leaked', 0)];
const settled = [minimum('Settled valid changes', 6), maximum('Duplicate writes', 0)];
const winning = [minimum('Correct bid replies within 200 ms (%)', 95), maximum('Wrong bidder receipts', 0), maximum('Record errors', 0)];
const bidMetrics = ['Bid checks at storage', 'Bid reply p95 (ms)', 'Wrong replies', 'Record errors'];
const recoveryMetrics = ['Delivery attempts', 'Retries suppressed by receipt'];

interface Contract {
	title: string; objective: string; targets: Target[]; observations: string[];
	prepare(board: Installation, seed?: number): SimulationPlan;
}
function bids(board: Installation, phase: 'race' | 'rush' | 'closing', seed = defaultSimulationSeed): SimulationPlan {
	const paths = new InstalledGraph(board);
	const app = paths.receiver('app');
	const db = app && paths.downstream(app, 'db');
	const cache = app && paths.downstream(app, 'cache');
	const model = app && db ? models.field({
		scenario: 'auction-night', bidPhase: phase, workloadSeed: String(seed),
		observerKey: 'Luna', observerField: 'highBid', observerTTL: String(cache ? Number(cache.settings.ttl ?? 8) * 1000 : 0),
		observerWrites: cache?.settings.writes ?? '',
		wave: phase === 'race' ? '0' : '1', checkBudget: '23', check: db.settings.check ?? 'Server read',
		queue: phase === 'race' ? 'Independent servers' : app.settings.queue ?? 'Independent servers',
		closing: phase === 'closing' ? (db.settings.closing ?? 'Any time') : 'Any time' })
		: missingPath('The bidder received no reply. Connect the public application to the PostgreSQL bid book.');
	return { model, duration: phase === 'race' ? 5000 : phase === 'rush' ? 6000 : 7500, interval: 50 };
}
export const transactionContracts: Readonly<Partial<Record<string, Contract>>> = {
	'firewall-rules': {
		title: 'Opening day',
		objective: 'Copernicus Market’s online catalog shares an app with the finance team’s report of seller earnings. Every public connection must serve /catalog and refuse guest requests for /staff/payouts.',
		targets: publicAccess, observations: ['Public paths tested', 'Incorrect responses'],
		prepare: board => ({ model: market(board, false), interval: 500, duration: 1500, pace: webTiming.pace, speeds: webTiming.speeds }),
	},
	'market-day-policy': {
		title: 'A listing changes hands',
		objective: 'Ada asks to take the Moon mug off sale. Her edit reaches the database after Bo takes over the listing. Only Bo may edit it now. Guests must keep seeing the current version, and the staff page stays private.',
		targets: [...publicAccess, maximum('Former owner edits saved', 0), minimum('New owner edits saved (%)', 100), minimum('Correct listing reads (%)', 100)],
		observations: ['Incorrect responses'],
		prepare: board => ({ model: market(board, true), interval: 500, duration: 4500, pace: webTiming.pace, speeds: webTiming.speeds }),
	},
	'worker-ack': {
		title: 'Recover changes after a worker exits',
		objective: 'Six customers submitted account changes. One Celery process exits before writing and another exits after PostgreSQL commits. Give every customer one durable change and settle every message within 12 seconds, even when the retry lands on another process.',
		targets: settled, observations: recoveryMetrics,
		prepare: board => ({ model: recoverWrites(board, false), interval: 1000, duration: 13000, pace: jobTiming.pace }),
	},
	'dead-letters': {
		title: 'Recover a shard and isolate a bad job',
		objective: 'One customer’s part of the loyalty database returns at 6 seconds. Settle all six valid credits exactly once and quarantine only the unreadable job by 12 seconds.',
		targets: [...settled, maximum('Valid jobs quarantined', 0), minimum('Malformed job quarantined', 1)],
		observations: recoveryMetrics, prepare: board => ({ model: recoverWrites(board, true), interval: 1000, duration: 13000, pace: jobTiming.pace }),
	},
	'auction-night-check': {
		title: 'Two bidders, one winning record',
		objective: 'At Lunar Lots two bidders see the same price on Luna. Each receipt must agree with the winning bid at its storage decision. The final winner and amount must match, and at least 95% of bids need correct replies within 200 ms.',
		targets: winning, observations: bidMetrics, prepare: (board, seed) => bids(board, 'race', seed),
	},
	'auction-night-queue': {
		title: 'Protect the bid book during a rush',
		objective: 'Eighteen more lots open beside Luna. Higher and lower bids arrive together. Keep winners and receipts correct, answer 95% within 200 ms, and spend at most 23 storage checks on this rush.',
		targets: [...winning, maximum('Bid checks at storage', 23)], observations: bidMetrics, prepare: (board, seed) => bids(board, 'rush', seed),
	},
	'auction-night-closing': {
		title: 'Decide the last bid at the bell',
		objective: 'Serve current prices to spectators using at most 16 storage reads. Stay within 24 bid checks including the closing bids. Lunar Lots closes bidding at the PostgreSQL decision at 5,000 ms. Bo submits a high bid just before closing. Preserve the winning record and tell each bidder whether their bid was accepted, outbid, or closed. At least 95% need a correct reply within 200 ms.',
		targets: [...winning, maximum('Bid checks at storage', 24),maximum('Spectator storage reads',16),maximum('Outdated prices',0)], observations: bidMetrics, prepare: (board, seed) => bids(board, 'closing', seed),
	},
};
