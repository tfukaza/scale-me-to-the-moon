import type { Board } from '../factory/topology';
import type { Factory, forecastFactory } from '../factory/engine';
import { goalReading } from '../factory/scorecard';
import { surgeAuthorTarget, surgeReadTarget } from '../factory/surges';

export const cacheStaleLimit = 200;

export function cacheWorkshopGoals(score: number | null, authors: number | null, stale: number | null, wrongDataset = 0) {
	const reads = goalReading('public', 'Reads within 200 ms', score, surgeReadTarget, '%');
	if (wrongDataset > 0) {
		reads.label += ' from the correct dataset';
		reads.met = false;
	}
	return [reads, goalReading('author', 'Fresh author rereads', authors, surgeAuthorTarget, 'count'),
		goalReading('stale', 'Stale public replies', stale, cacheStaleLimit, 'count', true)];
}

export function cacheResultGoals({ result }: Pick<CacheRun, 'result'>) {
	return cacheWorkshopGoals(result.metrics?.reads ? result.score : null, result.metrics?.authors ?? null,
		result.staleReads ?? null, result.metrics?.wrongDataset);
}

export function cacheLiveGoals(factory: Factory) {
	const { surges, offer } = factory;
	if (surges.last) return cacheResultGoals({ result: surges.last });
	const counts = surges.counts;
	return cacheWorkshopGoals(surges.score(offer), counts.fresh, counts.staleReads, counts.wrongDataset);
}

export type CachePhase = 'baseline' | 'install' | 'capacity' | 'author' | 'tune' | 'review' | 'free';
export type CacheRun = ReturnType<typeof forecastFactory>;

export function connectedCache(board: Board) {
	const app = board.nodes.find(node => node.kind === 'app');
	const primary = board.nodes.find(node => node.kind === 'primary');
	const cache = board.nodes.find(node => node.kind === 'cache');
	const wired = (from?: string, to?: string) => board.links.some(link => link[0] === from && link[1] === to && link[3] !== 'block');
	return !!(app && primary && cache && wired(app.id, cache.id) && wired(cache.id, primary.id) && wired(app.id, primary.id));
}

export function cacheWorkshopPassed(forecast: CacheRun) {
	return cacheResultGoals(forecast).every(goal => goal.met === true);
}

export function cacheTuningComplete(runs: Readonly<Partial<Record<number, CacheRun>>>, ttl: number) {
	return ttl === 2 && !!runs[4] && !!runs[2] &&
		!cacheWorkshopPassed(runs[4]) && cacheWorkshopPassed(runs[2]);
}
