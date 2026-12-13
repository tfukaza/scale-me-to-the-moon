import { connectedSandbox } from './connected-sandbox';
import { describe, expect, it } from 'vitest';
import { cases, designFor, type Design } from '../cases/catalog';
import { IncidentTrial } from '../cases/trial';
import { Sandbox } from '../sandbox';
import { advanceSeconds } from '../clock';
import { drawFault } from '../world-events';

const play = (id: string, config: Design = {}, seed = 7143) => {
	const brief = cases.find((b) => b.id === id)!;
	const trial = new IncidentTrial(brief, { ...designFor(brief), ...config }, seed);
	trial.finish();
	return trial;
};
describe('incident contracts', () => {
	for (const [id, designs] of Object.entries({
		backbone: [{ sites: 1, ttl: 12, crew: 2 }, { sites: 2, authority: 1 }],
		objects: [{ cache: 16, spool: 120 }, { replica: 32 }],
		'photo-wire': [
			{ authority: 1, sites: 2, replica: 32 },
			{ sites: 1, ttl: 12, crew: 2, cache: 8, replica: 8, uploadsFirst: 1 },
		],
		shards: [{ log: 256, workers: 3 }, { threads: 4 }, { cells: 2 }],
	} as Record<string, Design[]>)) {
		it(id + ' rewards different affordable designs on identical traffic', () => {
			for (const seed of [0, 1, 19, 789, 7143]) {
				const base = play(id, {}, seed);
				expect(base.result.passed).toBe(false);
				for (const d of designs) {
					const other = play(id, d, seed);
					expect(other.result.offered).toEqual(base.result.offered);
					expect(other.start).toBe(base.start);
					expect(other.result.passed).toBe(true);
				}
			}
		});
	}
	it('rejects total public blackouts when the blended rate and budget still pass', () => {
		const backbone = play('backbone', { crew: 3, ttl: 0 });
		const photos = play('photo-wire', { crew: 3, ttl: 0, cache: 8, replica: 8, uploadsFirst: 1 });
		for (const trial of [backbone, photos]) {
			expect(trial.result.scores.every((score, i) => score >= trial.brief.recipe.promises[i].goal)).toBe(true);
			expect(trial.result.cost).toBeLessThanOrEqual(trial.brief.budget);
			expect(trial.result.continuity[0]).toMatchObject({ longest: 3, allowed: 1 });
			expect(trial.result.passed).toBe(false);
		}
		const delayedUploads = play('objects', { cache: 8, spool: 120 });
		expect(delayedUploads.frames[delayedUploads.start].measures[1].achieved).toBe(0);
		expect(delayedUploads.result.continuity).toEqual([]);
		expect(delayedUploads.result.passed).toBe(true);
	});
	it('distinguishes resolving a name from reaching an origin', () => {
		const t = play('backbone', { authority: 1 });
		const cut = t.frames[t.start];
		expect(cut.measures[0].achieved).toBe(cut.measures[0].offered);
		expect(cut.measures[1].achieved).toBe(0);
		expect(cut.stages['transit.transit']).toEqual({
			up: false, detail: 'Main transit isolated · independent transit unconfigured',
		});
		const independent = play('backbone', { authority: 1, sites: 2 });
		const failover = independent.frames[independent.start];
		expect(failover.measures[1].achieved).toBeGreaterThan(0);
		expect(failover.stages['transit.transit']).toEqual({
			up: true, detail: 'Main transit isolated · independent transit 24 requests/s',
		});
		const cached = play('backbone', { ttl: 36, sites: 2 });
		expect(cached.frames[cached.start].measures[1].achieved).toBeGreaterThan(0);
		expect(
			cached.frames
				.slice(cached.start, cached.start + 22)
				.some((f) => f.measures[0].achieved > 0 && f.measures[0].achieved < f.measures[0].offered),
		).toBe(true);
	});
	it('recovers reads before placement, then pays down upload debt', () => {
		const t = play('objects', { spool: 120 });
		const midway = t.frames[t.start + 11];
		expect(midway.measures[0].achieved).toBe(midway.measures[0].offered);
		expect(midway.measures[1].achieved).toBe(0);
		expect(midway.gauges['writes.pending']).toBeGreaterThan(0);
		expect(t.frames[t.start + 22].measures[1].achieved).toBeGreaterThan(
			t.frames[t.start + 22].measures[1].offered,
		);
		expect(t.result.achieved[1]).toBe(t.result.offered[1]);
	});
	it('allocates scarce fallback capacity to the selected storage workload', () => {
		const reads = play('objects', { replica: 8 }),
			writes = play('objects', { replica: 8, uploadsFirst: 1 });
		expect(reads.result.achieved[0]).toBeGreaterThan(writes.result.achieved[0]);
		expect(reads.result.achieved[1]).toBeLessThan(writes.result.achieved[1]);
		expect(reads.result.cost).toBe(writes.result.cost);
	});
	it('retains producer events while routing is down and charges for the design', () => {
		const t = play('shards', { log: 256, workers: 3 });
		// The event a consumer was counting when routing stopped is finished. None is counted after it.
		expect(t.frames[t.start].measures[1].achieved).toBeLessThanOrEqual(1);
		expect(t.frames[t.start + 1].measures[1].achieved).toBe(0);
		expect(t.frames[t.start].measures[0].achieved).toBe(t.frames[t.start].measures[0].offered);
		expect(t.frames[t.start + 10].phase).toBe('Rebuilding shard maps');
		expect(t.frames.at(-1)?.gauges['events.pending']).toBe(0);
		expect(play('shards', { cells: 3, log: 384, workers: 4 }).result.passed).toBe(false);
	});
	it('produces the same recorder with single ticks or fast-forward and stops at close', () => {
		for (const brief of cases) {
			const trial = new IncidentTrial(brief, {}, 17);
			advanceSeconds(trial, 87);
			expect(trial.frames).toEqual(play(brief.id, {}, 17).frames);
			expect(trial.time).toBe(60);
		}
	});
});
describe('live incident drills', () => {
	it('needs independent DNS and a wired independent ingress. Private work stays online.', () => {
		const s = connectedSandbox(21);
		expect(s.startFault('backbone')).toBe(true);
		const client = s.state.board.nodes.find((n) => n.kind === 'client')!,
			router = s.state.board.nodes.find((n) => n.kind === 'router')!;
		s.tick();
		expect(s.state.lastServed).toBe(0);
		expect(s.allocation.count).toBeGreaterThan(0);
		client.externalAuthority = true;
		s.tick();
		expect(s.state.lastServed).toBe(0);
		router.independentTransit = true;
		s.tick();
		expect(s.state.lastServed).toBeGreaterThan(0);
		const restored = Sandbox.restore(JSON.stringify(s.save()))!;
		expect(restored.allocation).toEqual(s.allocation);
		s.disconnect(client.id, router.id);
		s.tick();
		expect(s.state.lastServed).toBe(0);
	});
	it('restores the primary read path before accepting new media', () => {
		const s = connectedSandbox(9);
		s.startFault('storage');
		s.tick();
		expect(s.state.lastServed).toBe(0);
		expect(s.allocation.uploadIngress).toBe(false);
		advanceSeconds(s, 11);
		expect(s.state.lastServed).toBeGreaterThan(0);
		expect(s.allocation.uploadIngress).toBe(false);
		advanceSeconds(s, 10);
		expect(s.allocation.uploadIngress).toBe(true);
	});
	it('buffers through a shard event and can restore routing with an independent cell', () => {
		const s = connectedSandbox(44);
		s.startFault('shards');
		s.tick();
		expect(s.state.total.accepted).toBeGreaterThan(0);
		expect(s.state.total.counted).toBe(0);
		const worker = s.state.board.nodes.find((n) => n.kind === 'counter')!;
		worker.splitRouting = true;
		s.tick();
		expect(s.state.total.counted).toBeGreaterThan(0);
	});
	it('adds the three incident families to the advanced random draw', () => {
		const s = connectedSandbox(33),
			clock = { rng: 3, nextAt: 0 };
		const sample = (advanced: boolean) =>
			new Set(
				Array.from(
					{ length: 200 },
					() => drawFault(clock, s.state.board, 0, false, advanced)?.kind,
				),
			);
		const early = sample(false),
			later = sample(true);
		for (const kind of ['storage-restart', 'backbone-isolation', 'shard-scaleout'] as const) {
			expect(early.has(kind)).toBe(false);
			expect(later.has(kind)).toBe(true);
		}
	});
});
