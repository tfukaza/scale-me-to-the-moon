import { missedDeadline } from '../../game/resources/deadline';
import { countMetric, histogramMetrics, recordTiming, type Scorecard, type TimingHistogram } from '../scorecard';
import { servesPosts, type CollectionRequest, type Operation, type Request } from './operations';

export const trafficGroups = {
	read: 'Publishing', publish: 'Publishing', replica: 'Publishing',
	checkout: 'Marketplace', 'price-edit': 'Merchant access',
	shorten: 'Links', redirect: 'Links',
	message: 'Feed and chat', feed: 'Feed and chat', subscribe: 'Feed and chat',
	briefing: 'Launch briefing',
	'linked-read': 'Schematic library', 'linked-write': 'Schematic library',
	search: 'Search and location', location: 'Search and location', nearby: 'Search and location', crawl: 'Search and location',
	play: 'Video', upload: 'Video', 'member-preview': 'Member access', 'private-report': 'Private reporting',
} satisfies Record<Operation, string>;

function service() {
	return { offered: 0, replied: 0, timely: 0, seconds: 0, available: 0,
		pending: {} as Record<number, { remaining: number; replied: boolean }> };
}

export function newCityScore(start = 0, design = '') {
	return {
		start, design, changes: [] as { at: number; action: string }[],
		services: {} as Record<string, ReturnType<typeof service>>,
		operations: {} as Partial<Record<Operation, { offered: number; timely: number }>>,
		collections: {} as Partial<Record<CollectionRequest['sections'], { offered: number; timely: number }>>,
		elapsed: 0, offered: 0, replied: 0, succeeded: 0, timely: 0, missing: 0, committedWithoutReply: 0,
		evaluated: 0, correct: 0, checkedFreshness: 0, fresh: 0, staleFeeds: 0, violations: 0,
		cost: 0, peak: 0, response: {} as TimingHistogram, transport: {} as TimingHistogram,
	};
}
export type CityScore = ReturnType<typeof newCityScore>;

export function scoreOffer(score: CityScore, r: Request) {
	if (r.manual || r.start < score.start * 1000) return;
	const group = score.services[trafficGroups[r.operation]] ??= service();
	const second = Math.floor(r.start / 1000);
	const pending = group.pending[second] ??= { remaining: 0, replied: false };
	if (pending.remaining === 0) group.seconds++;
	pending.remaining++;
	group.offered++;
	const operation = (score.operations ??= {})[r.operation] ??= { offered: 0, timely: 0 };
	operation.offered++;
	if (r.collection) {
		const collection = (score.collections ??= {})[r.collection.sections] ??= { offered: 0, timely: 0 };
		collection.offered++;
	}
	score.offered++;
}

export const cityPromiseMs = 200;

export function replyQuality(duration: number, succeeded: boolean, correct?: boolean, fresh?: boolean, start = 0,
	promise = cityPromiseMs) {
	if (!succeeded) return 'Failed';
	if (correct === false) return 'Incorrect';
	if (fresh === false) return 'Stale';
	return missedDeadline(start + duration, start + promise) ? 'Late' : 'On time';
}

export function scoreReply(score: CityScore, r: Request, duration: number, replied: boolean, correct?: boolean, fresh?: boolean, succeeded = replied) {
	if (r.manual || r.start < score.start * 1000) return;
	const group = score.services[trafficGroups[r.operation]];
	const second = Math.floor(r.start / 1000);
	const pending = group?.pending[second];
	if (!pending) return;
	if (replied) {
		score.replied++;
		if (succeeded) {
			score.succeeded = (score.succeeded ?? 0) + 1;
			if (replyQuality(duration, succeeded, correct, fresh, r.start, r.promiseMs) === 'On time') {
				score.timely = (score.timely ?? 0) + 1;
				group.timely = (group.timely ?? 0) + 1;
				const operation = score.operations?.[r.operation];
				if (operation) operation.timely++;
				const collection = r.collection && score.collections?.[r.collection.sections];
				if (collection) collection.timely++;
			}
		}
		group.replied++;
		if (!pending.replied) group.available++;
		pending.replied = true;
		recordTiming(score.response, duration);
		recordTiming(score.transport, r.transportMs ?? 0);
	} else {
		score.missing++;
		if (r.committed) score.committedWithoutReply++;
	}
	if (correct !== undefined) {
		score.evaluated++;
		score.correct += Number(correct);
	}
	if (fresh !== undefined && servesPosts(r.operation)) {
		if (!fresh) score.staleFeeds = (score.staleFeeds ?? 0) + 1;
	} else if (fresh !== undefined) {
		score.checkedFreshness++;
		score.fresh += Number(fresh);
	}
	if (--pending.remaining === 0) delete group.pending[second];
}

export function cityScorecard(score: CityScore, time: number, design: string): Scorecard {
	return {
		scenario: 'everything', stage: 'checkpoint', workload: `Scheduled city traffic · ${score.start}–${time} s`,
		design: score.design || design, changes: score.changes.slice(),
		rows: [
			{ id: 'cost', label: 'Accrued spend', value: '$' + score.cost.toFixed(3) },
			{ id: 'peak', label: 'Peak hourly lease', value: score.elapsed ? '$' + score.peak.toFixed(2) : null, unit: '/ hr' },
			countMetric('replies', 'Scheduled replies delivered', score.replied, score.offered),
			countMetric('succeeded', 'Successful replies', score.succeeded ?? 0, score.offered),
			countMetric('timely', 'Correct replies within their promise', score.timely ?? 0, score.offered),
			{ id: 'missing', label: 'Missing replies', value: score.missing },
			{ id: 'awaited', label: 'Still awaiting replies', value: score.offered - score.replied - score.missing },
			{ id: 'committed', label: 'Commits with missing acknowledgements', value: score.committedWithoutReply },
			countMetric('correct', 'Evaluated outcomes correct', score.correct, score.evaluated),
			countMetric('fresh', 'Fresh headline replies', score.fresh, score.checkedFreshness),
			{ id: 'stale', label: 'Stale headline replies', value: score.checkedFreshness - score.fresh },
			{ id: 'stale-feeds', label: 'Stale feed replies', value: score.staleFeeds ?? 0 },
			{ id: 'violations', label: 'Unauthorized effects', value: score.violations },
			...histogramMetrics(score.response),
			...histogramMetrics(score.transport, 'Network latency'),
			...Object.entries(score.services).flatMap(([group, counts]) => [
				countMetric(group + '-delivery', group + ' · Replies delivered', counts.replied, counts.offered),
				countMetric(group + '-uptime', group + ' · Observed uptime', counts.available, counts.seconds),
			]),
		],
	};
}
