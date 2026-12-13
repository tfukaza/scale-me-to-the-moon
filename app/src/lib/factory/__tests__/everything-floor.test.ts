import { describe, expect, it } from 'vitest';
import { advanceSeconds } from '../clock';
import { playSeconds } from '../floor/trial';
import { districts } from '../floor/catalog';
import { FactoryDistrict } from '../floor/factory-districts';
import { FloorSession, makeTrial } from '../floor/session';
import { initialPolicy, ScalingTrial } from '../scaling';
import { ClusterDistrict } from '../floor/cluster-district';

describe('Everything Floor', () => {
	it.each(districts.flatMap(district => district.drills.map(drill => [drill.id, drill.name])))(
		'%s runs, has inspectable equipment, and replays the same seed',
		(id) => {
			const first = makeTrial(id);
			const replay = first.replay(false);
			if (first instanceof ClusterDistrict && replay instanceof ClusterDistrict) {
				first.start();
				replay.start();
			}
			for (let seconds = 0; seconds < 380 && !first.done; seconds++) {
				playSeconds(first);
				playSeconds(replay);
			}
			expect(first.done).toBe(true);
			expect(first.view().stats).toEqual(replay.view().stats);
			expect(first.results?.()).toEqual(replay.results?.());
			expect(first.board.nodes.length).toBeGreaterThan(0);
			for (const machine of first.board.nodes) expect(first.inspect(machine).brief).toBeTruthy();
		},
	);

	it('keeps individual drills and compares their starter design on the same clock', () => {
		const floor = new FloorSession();
		playSeconds(floor.current, 8);
		expect(floor.compare().every(row => row.baseline === row.current)).toBe(true);
		floor.visit('history');
		playSeconds(floor.current);
		floor.visit('publishing');
		expect(floor.current.time).toBe(8);
		floor.reset(true);
		expect(floor.current.time).toBe(0);
		floor.visit('history');
		expect(floor.current.time).toBe(1);
	});

	it('changes Redis expiry and eviction with the same publishing workload', () => {
		const floor = new FactoryDistrict('catalog');
		const cache = floor.board.nodes.find(node => node.kind === 'cache')!;
		cache.cachePolicy = { ttl: 2, entries: 4 };
		playSeconds(floor, 10);
		const snapshot = floor.engine.cacheSnapshot(cache.id);
		expect(snapshot.resident).toBeLessThanOrEqual(4);
		expect(snapshot.evicted).toBeGreaterThan(0);
		expect(snapshot.misses).toBeGreaterThan(snapshot.hits);
		const article = new FactoryDistrict('blog');
		const hotCache = article.board.nodes.find(node => node.kind === 'cache')!;
		hotCache.cachePolicy = { ttl: 2, entries: 64 };
		playSeconds(article, 8);
		expect(article.engine.cacheSnapshot(hotCache.id).expired).toBeGreaterThan(0);
		expect(article.engine.cacheSnapshot(hotCache.id).hits).toBeGreaterThan(0);
	});

	it('keeps healthy Pods routing through failed readiness and replaces them during a healthy rollout', () => {
		const policy = initialPolicy('feature');
		policy.app.maximum = 4;
		const trial = new ScalingTrial('feature', policy, 'kubernetes');
		trial.setDesired(2);
		advanceSeconds(trial, 7);
		trial.deploy(false);
		advanceSeconds(trial, 9);
		const failed = trial.snapshot();
		expect(failed.apps.filter(pod => pod.phase === 'ready').map(pod => pod.revision)).toEqual([1, 1]);
		expect(failed.apps.some(pod => pod.readinessFailed && pod.requests === 0)).toBe(true);
		trial.deploy(true);
		advanceSeconds(trial, 18);
		expect(trial.snapshot().apps.filter(pod => pod.phase === 'ready').map(pod => pod.revision)).toEqual([3, 3]);
		trial.crashApp();
		expect(trial.snapshot().apps.filter(pod => pod.phase === 'ready')).toHaveLength(1);
		advanceSeconds(trial, 7);
		expect(trial.snapshot().apps.filter(pod => pod.phase === 'ready')).toHaveLength(2);
	});

	it('scales Kubernetes during a sustained burst and drains capacity after it', () => {
		const policy = initialPolicy('feature');
		Object.assign(policy.app, { maximum: 4, auto: true });
		const trial = new ScalingTrial('feature', policy, 'kubernetes');
		advanceSeconds(trial, 29);
		const peak = trial.desiredPods;
		expect(peak).toBeGreaterThan(1);
		advanceSeconds(trial, 6);
		expect(trial.desiredPods).toBeLessThan(peak);
		expect(trial.snapshot().apps.some(pod => pod.phase === 'draining')).toBe(true);
	});
});
