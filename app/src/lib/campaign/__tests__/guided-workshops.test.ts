import { expect, it } from 'vitest';
import { cacheLiveGoals, cacheResultGoals, cacheTuningComplete, cacheWorkshopPassed, connectedCache } from '../cache-walkthrough';
import { matchingReply } from '../../factory/http-service';
import { RenderFarm, type Policy } from '../../factory/video';
import { forecastFactory, measureFactory } from '../../factory/engine';
import { setCacheLifetime } from '../../factory/cache-policy';
import { link, offers, place, publishingStarter } from '../../factory/topology';
import { workshopSeed } from '../guided-progress';

it('requires the cache and author routes and grades freshness on the matched replay', () => {
	const board = publishingStarter(false);
	const app = board.nodes.find(node => node.kind === 'app')!;
	const primary = board.nodes.find(node => node.kind === 'primary')!;
	const cache = place(board, 'cache', 550, 50)!;
	const baseline = forecastFactory(board, offers[0], workshopSeed);

	expect(connectedCache(board)).toBe(false);
	expect(link(board, cache, primary)).toBe(true);
	expect(connectedCache(board)).toBe(false);
	expect(link(board, app, cache)).toBe(true);
	expect(connectedCache(board)).toBe(true);

	const long = forecastFactory(board, offers[0], workshopSeed);
	setCacheLifetime(cache, 2);
	const short = forecastFactory(board, offers[0], workshopSeed);
	expect(long.database!.waiting).toBeLessThan(baseline.database!.waiting);
	expect(long.result.deadlineScore).toBe(100);
	expect(cacheWorkshopPassed(long)).toBe(false);
	setCacheLifetime(cache, 8);
	const trial = measureFactory(board, offers[0], workshopSeed);
	let frame = trial.next();
	while (!frame.done && !frame.value.surges.last) frame = trial.next();
	if (frame.done) throw new Error('Missing final live frame');
	expect(cacheLiveGoals(frame.value)).toEqual(cacheResultGoals(long));
	expect(cacheLiveGoals(frame.value).map(goal => [goal.id, goal.met]))
		.toEqual([['public', true], ['author', true], ['stale', false]]);
	expect(cacheWorkshopPassed(short)).toBe(true);
	expect(short.result.metrics?.reads).toBe(long.result.metrics?.reads);
});

it('teaches a cold miss, an author-routing failure, and the longest viable lifetime', () => {
	const board = publishingStarter(true);
	const cache = board.nodes.find(node => node.kind === 'cache')!;
	const run = () => forecastFactory(board, offers[0], workshopSeed);
	const long = run();
	expect(long.coldRead?.cacheLookup?.outcome).toBe('cold');
	expect(long.repeatedRead?.cacheLookup?.outcome).toBe('hit');
	expect(long.repeatedRead?.key).toBe(long.coldRead?.key);
	board.authorPrimary = false;
	const shared = run();
	expect(shared.result.metrics?.authors).toBe(0);
	expect(shared.result.deadlineScore).toBe(long.result.deadlineScore);
	board.authorPrimary = true;
	setCacheLifetime(cache, 4);
	const middle = run();
	setCacheLifetime(cache, 2);
	const short = run();
	expect(cacheTuningComplete({ 2: short }, 2)).toBe(false);
	expect(cacheTuningComplete({ 4: middle, 2: short }, 4)).toBe(false);
	expect(cacheTuningComplete({ 4: middle, 2: short }, 2)).toBe(true);
});

it.each<[number, Policy, number]>([
	[1, 'Arrival order', 40], [2, 'Arrival order', 21], [2, 'Previews first', 20],
])('replays the opening for %i workers on %s and closes in %i seconds', (workers, policy, close) => {
	const farm = new RenderFarm(workers, policy);
	while (!farm.checkpoint) farm.step();
	expect(farm.batchFinishAt()).toBe(close);
	expect(farm.time).toBe(6);
	const restored = RenderFarm.restoreBatch(farm.saveBatch())!;
	expect(restored.jobs).toEqual(farm.jobs);
	while (!restored.finished) restored.step();
	expect(restored.time).toBe(close);
	expect(RenderFarm.restoreBatch(restored.saveBatch())?.jobs).toEqual(restored.jobs);
});

it('charges for a disconnected FFmpeg worker without sending it work', () => {
	const starter = new RenderFarm(1, 'Arrival order', 1, 1);
	const disconnected = new RenderFarm(1, 'Arrival order', 1, 2);
	while (!disconnected.checkpoint) {
		starter.step();
		disconnected.step();
	}
	expect(disconnected.checkpoint).toEqual(starter.checkpoint);
	expect(disconnected.hourlyLease).toBe(starter.hourlyLease + 8);
	const floor = disconnected.floorActivity(['connected-worker']);
	expect([...floor.flow.keys(), ...floor.replyFlow.keys()].every(key => key === 'intake>connected-worker')).toBe(true);
});
