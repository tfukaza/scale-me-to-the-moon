import { permitted, clusterProfiles, restoreMission } from '../cluster-profiles';
import { describe, expect, it } from 'vitest';
import { clusterChapters, score, wan } from '../infrastructure';
import { InfrastructureRun } from '../../game/infrastructure/runtime';
import { host, validPlan, workload, type Infrastructure } from '../../game/infrastructure/plan';
const designs: Record<string, (plan: Infrastructure) => void> = {
	'first-cut': (p) => (p.workloads[0].units = 4),
	'ten-previews': (p) => Object.assign(p.workloads[0], { units: 1, replicas: 10 }),
	'host-loss': (p) => (p.workloads[0].replicas = 3),
	'zone-loss': (p) => (p.hosts[1].zone = 'B'),
	'saved-seat': (p) => (p.workloads[0].volume = true),
	'move-disk': (p) => (p.hosts[1].zone = 'A'),
	'scheduled-nodes': (p) => {
		p.workloads[0].replicas = 4;
		Object.assign(p.hosts[1], { start: 'scheduled', from: 4, until: 16 });
	},
	'autoscale-web': (p) => Object.assign(p.workloads[0], { autoscale: true, max: 4 }),
	'gpu-batch': (p) => {
		Object.assign(p.workloads[0], { replicas: 3, tolerate: true });
		p.hosts[1].purchase = 'owned';
	},
	'scheduled-export': (p) => {
		p.workloads[1].every = 5;
		p.workloads.push(workload('monitor', 'West', 'otel'));
	},
	'safe-rollout': (p) => {
		p.hosts[0].width = 3;
		p.workloads[0].nextVersion = 2;
	},
	'canary-web': (p) => {
		p.workloads[0].replicas = 3;
		p.workloads[0].weight = 90;
		p.workloads[1].weight = 10;
	},
	'two-fibers': (p) => {
		p.regions[1].weight = 100;
		p.ttl = 0;
	},
	'regional-failover': (p) => {
		p.workloads[1].replicas = 2;
		p.ttl = 0;
	},
	'private-api': (p) => p.links.push(wan('West', 'East')),
	'hybrid-burst': (p) => p.hosts.push(host('rental', 'West', { x: 7, y: 5, width: 4, height: 1 }, 'committed')),
};
for (const chapter of clusterChapters)
	describe(chapter.title, () => {
		for (const goal of chapter.goals)
			it(goal.id + ' changes the outcome for the same customers', () => {
				const plan = structuredClone(goal.starter);
				expect(validPlan(plan)).toBe(true);
				const baseline = new InfrastructureRun(plan, goal.demand);
				baseline.advanceTo(60000);
				expect(score(baseline.snapshot(), goal.targets).every((r) => r.pass)).toBe(false);
				designs[goal.id](plan);
				const profile = clusterProfiles[chapter.id];
				expect(profile).toBeDefined();
				expect(permitted(plan, goal.starter, profile)).toBe(true);
				expect(restoreMission(goal.starter, plan, profile)).toEqual(plan);
				expect(validPlan(plan)).toBe(true);
				const run = new InfrastructureRun(plan, goal.demand);
				run.advanceTo(60000);
				const result = score(run.snapshot(), goal.targets);
				expect(result.filter((r) => !r.pass)).toEqual([]);
				const replay = new InfrastructureRun(plan, goal.demand);
				for (let ms = 0; ms < 60000; ms += 137) replay.advanceTo(ms);
				expect(replay.snapshot()).toEqual(run.snapshot());
			});
	});

it('keeps legacy settings in free play while restoring chapter boundaries', () => {
	const chapter = clusterChapters[0],
		base = chapter.goals[0].starter,
		profile = clusterProfiles[chapter.id];
	const old = structuredClone(base);
	old.workloads[0].units = 4;
	old.workloads[0].version = 3;
	old.hosts[0].gpu = true;
	expect(permitted(old, base, profile)).toBe(false);
	expect(permitted(old, base)).toBe(true);
	const restored = restoreMission(base, old, profile);
	expect(restored.hosts).toEqual(base.hosts);
	expect(restored.workloads[0]).toEqual({ ...base.workloads[0], units: 4 });
	expect(old.workloads[0].version).toBe(3);
});

it('reports contiguous allocation offsets and deterministic placement and ready signals', () => {
	const goal = clusterChapters[0].goals[1],
		plan = structuredClone(goal.starter);
	designs[goal.id](plan);
	const run = new InfrastructureRun(plan, goal.demand);
	const host = run.snapshot().nodes[0];
	expect(host.pods.map((p) => p.offset)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
	expect(host.signalAt).toBe(0);
	expect(host.acknowledgedAt).toBe(-1);
	run.advanceTo(1000);
	expect(run.snapshot().nodes[0].acknowledgedAt).toBe(-1);
	run.advanceTo(1001);
	expect(run.snapshot().nodes[0].acknowledgedAt).toBe(1000);
});

function missedTargets(id: string, edit: (plan: Infrastructure) => void) {
	const goal = clusterChapters.find((c) => c.id === id)!.goals[0];
	const plan = structuredClone(goal.starter);
	edit(plan);
	expect(permitted(plan, goal.starter, clusterProfiles[id])).toBe(true);
	const run = new InfrastructureRun(plan, goal.demand);
	run.advanceTo(goal.demand.duration * 1000);
	return score(run.snapshot(), goal.targets).filter((row) => !row.pass).map((row) => row.label);
}

it('charges for keeping the same four replicas warm outside the ticket rush', () => {
	const compare = (start: 'always' | 'automatic' | 'scheduled') =>
		missedTargets('opening-night', (plan) => {
			plan.workloads[0].replicas = 4;
			Object.assign(plan.hosts[1], { start, from: 4, until: 16 });
		});
	expect(compare('always')).toEqual(['Cost']);
	expect(compare('automatic')).toEqual(['Cost']);
	expect(compare('scheduled')).toEqual([]);
});

it('distinguishes contract cost, supply guarantees and interruption on the same four-unit rental', () => {
	const compare = (purchase: Infrastructure['hosts'][number]['purchase'], start: 'always' | 'scheduled') =>
		missedTargets('hybrid-migration', (plan) => {
			const rental = host('rental', 'West', { x: 7, y: 5, width: 4, height: 1 }, purchase);
			plan.hosts.push({ ...rental, start, from: 6, until: 24 });
		});
	expect(compare('on-demand', 'always')).toEqual(['Cost']);
	expect(compare('on-demand', 'scheduled')).toEqual(['Videos']);
	expect(compare('reserved', 'scheduled')).toEqual(['Cost']);
	expect(compare('spot', 'always')).toContain('Videos');
	expect(compare('committed', 'scheduled')).toEqual(['Videos']);
	expect(compare('committed', 'always')).toEqual([]);
});
