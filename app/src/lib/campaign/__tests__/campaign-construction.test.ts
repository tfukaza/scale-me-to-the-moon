import { it, expect } from 'vitest';
import { servicePlan, type ServiceLine } from '../calendar-service';
import { clusterChapters, constructionGoal, score, wan } from '../infrastructure';
import { InfrastructureRun } from '../../game/infrastructure/runtime';
import { constructionProfile, permitted } from '../cluster-profiles';
import { host, workload, type Image, type WorkloadPlan } from '../../game/infrastructure/plan';
import { seasons, servicesByChapter } from '../seasons';
import { portfolio, initialPolicy } from '../../game/resources/portfolio';
import { chapters } from '../chapters';
import { attach, install, type Installed } from '../equipment';
import { constructionStart, starterInstallation } from '../workshop-design';
import { initializeSettings, capacityField } from '../inspector-profiles';
import { installedMission } from '../workshop-run';
import { isLabWorkload } from '../lab-profiles';
import { measure } from '../runtime';
import { solve, prepare, change } from './lab-solutions';

for (const c of clusterChapters.filter((c) => c.tier === 'Senior')) {
	it(c.title, () => {
		const b = structuredClone(constructionGoal(c, 0).starter);
		const add = (region: string, width: number, gpu = false) =>
			b.hosts.push({
				...host('H' + b.hosts.length, region, { x: 7, y: b.hosts.length * 3, width, height: 1 }),
				gpu,
			});
		const deploy = (region: string, image: Image, settings: Partial<WorkloadPlan>) =>
			b.workloads.push({ ...workload(image + b.workloads.length, region, image), ...settings });
		for (let i = 0; i < c.goals.length; i++) {
			const g = constructionGoal(c, i);
			function run() {
				const r = new InfrastructureRun(b, g.demand);
				r.advanceTo(60000);
				return score(r.snapshot(), g.targets);
			}
			const before = run();
			switch (g.id) {
				case 'gpu-batch':
					add('West', 3, true);
					deploy('West', 'ffmpeg', { gpu: true, replicas: 3 });
					break;
				case 'scheduled-export':
					add('West', 5);
					deploy('West', 'nodejs', { replicas: 3 });
					deploy('West', 'ffmpeg', { controller: 'CronJob', every: 5, service: 'exports' });
					deploy('West', 'otel', {});
					break;
				case 'safe-rollout':
					add('West', 3);
					deploy('West', 'nodejs', { replicas: 2, rollAt: 5 });
					break;
				case 'canary-web':
					b.hosts[0].width = 5;
					Object.assign(b.workloads[0], { replicas: 3, weight: 90, rollAt: 12 });
					deploy('West', 'nodejs', { weight: 10, version: 2 });
					break;
				case 'two-fibers':
					for (let region of ['West', 'East']) {
						add(region, 1);
						deploy(region, 'nodejs', {});
					}
					b.ttl = 0;
					break;
				case 'regional-failover':
					for (let h of b.hosts) h.width = 2;
					for (let w of b.workloads) w.replicas = 2;
					break;
				case 'private-api':
					b.hosts[1].width = 4;
					for (let w of b.workloads) w.calls = 'East/edition';
					deploy('East', 'nodejs', { service: 'edition', replicas: 2 });
					b.links.push(wan('West', 'East'));
					break;
			}
			expect(permitted(b, g.starter, constructionProfile(c.id)), g.id).toBe(true);
			expect(
				before.every((t) => t.pass),
				g.id,
			).toBe(false);
			expect(
				run().every((t) => t.pass),
				g.id,
			).toBe(true);
		}
	});
}
for (let c of seasons.filter((c) => servicesByChapter[c.id])) {
	it(c.title, () => {
		const s = c.plans[0],
			demand = servicesByChapter[c.id]!,
			p = {
				...initialPolicy,
				start: s.peak,
				duration: s.length,
				...(
					{
						'live-sports': { extra: 12, lead: 8, minimum: 4, covered: 4, idle: 0 },
						'second-rush': { extra: 5, lead: 8, idle: 25 },
						'hosting-bill': { covered: 3, term: 90, idle: 0 },
						'render-platform': { covered: 6, term: 90 },
					} as Record<string, Partial<typeof initialPolicy>>
				)[c.id],
			};
		const line: ServiceLine = {
			stages: [
				'Node.js',
				'RabbitMQ',
				demand.output === 'records' ? 'Celery' : 'FFmpeg',
				demand.output === 'records' ? 'PostgreSQL' : 'S3',
			],
			workers: demand.workerShare * 100,
			buffer: demand.pause ? 64 : 8,
		};
		if (demand.cacheable) line.stages.push('Cloudflare');
		function grade(line: ServiceLine, policy = p) {
			const a = portfolio(s, policy, 7143, servicePlan(demand, line));
			a.run.finish();
			return a.passed();
		}
		expect(grade({ ...line, stages: [] })).toBe(false);
		expect(grade({ ...line, stages: ['Node.js', 'PostgreSQL'] })).toBe(false);
		expect(grade({ ...line, stages: [...line.stages].reverse() })).toBe(false);
		expect(grade({ ...line, workers: 10 })).toBe(false);
		if (demand.pause) expect(grade({ ...line, stages: line.stages.filter((s) => s !== 'RabbitMQ') })).toBe(false);
		expect(grade(line, { ...initialPolicy, start: s.peak, duration: s.length })).toBe(false);
		expect(grade(line)).toBe(true);
	});
}

for (const c of chapters.filter(
	(c) => c.tier === 'Junior' && c.type === 'Campaign' && !c.hidden && c.id !== 'growing-pains',
)) {
	it('builds ' + c.title + ' without inheriting equipment or settings', () => {
		const first = c.workloads[0],
			fixture = starterInstallation(c, first),
			b = constructionStart(c, first);
		expect(b.nodes.map((n) => n.tool)).toEqual(['fiber']);
		expect(b.links).toEqual([]);
		expect(measure(installedMission(first, b), {}, 7143).passed).toBe(false);
		const nodes = new Map<string, Installed>();
		for (const n of fixture.nodes) {
			const m = n.tool === 'fiber' ? b.nodes[0] : install(b, n.tool, n.x, n.y);
			nodes.set(n.id, m);
			if (n.tool !== 'fiber') initializeSettings(first, c.tier, m, b);
		}
		for (const [a, z] of fixture.links) expect(attach(b, nodes.get(a)!, nodes.get(z)!)).toBe(true);
		for (const id of c.workloads) {
			const passed = () => measure(installedMission(id, b), {}, 7143).passed;
			expect(passed(), id).toBe(false);
			if (isLabWorkload(id)) prepare(id, b);
			else solve(id, b);
			if (id === 'upload-status') {
				expect(passed()).toBe(false);
				change(id, b, 'worker', capacityField, '2');
			}
			expect(passed(), id).toBe(true);
		}
	});
}
