// Read-only transfer review. Replay the public campaigns, including construction boards,
// in the worktree's Vite server. The proposals in the report do not change these grades.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.goto(process.env.YARD_URL ?? 'http://127.0.0.1:5197', { waitUntil: 'networkidle' });
	const audit = await page.evaluate(async () => {
		const campaign = (file) => import('/src/lib/campaign/' + file + '.ts');
		const { menuChapters, chapterHref } = await campaign('chapters');
		const { rankChapters } = await campaign('rank-chapters');
		const { constructionStart } = await campaign('workshop-design');
		const { installedMission } = await campaign('workshop-run');
		const { measure } = await campaign('runtime');
		const { recipeControl } = await campaign('recipe-control');
		const { line } = await import('/src/lib/pallet/works/line.ts');
		const { videoReferences } = await campaign('video-designs');
		const { aiById, reference } = await campaign('ai-design');
		const { clusterById, constructionGoal, score, wan } = await campaign('infrastructure');
		const { constructionProfile, clusterProfiles, permitted } = await campaign('cluster-profiles');
		const { InfrastructureRun } = await import('/src/lib/game/infrastructure/runtime.ts');
		const { host, workload } = await import('/src/lib/game/infrastructure/plan.ts');
		const { servicesByChapter, seasonById } = await campaign('seasons');
		const { servicePlan } = await campaign('calendar-service');
		const { initialPolicy, portfolio } = await import('/src/lib/game/resources/portfolio.ts');
		const { inspectOrder, piece } = await import('/src/lib/game/resources/order.ts');
		const ranks = ['Senior', 'Staff'];
		// Keep the original side-by-side study reproducible when new desk chapters ship.
		const { campaign: course } = await import('/src/lib/pallet/works/course.ts');
		const visible = ranks.flatMap(menuChapters);
		const ported = new Set(course.map((s) => s.card.id));
		const chapters = visible.filter((c) => ported.has(c.id));
		const offDesk = ranks.map((rank) => ({
			rank,
			goals: rankChapters(rank)
				.filter((c) => !visible.some((entry) => entry.id === c.id))
				.flatMap((c) => c.workloads),
		}));
		const records = [];
		const alternatives = [];
		function pair(chapter, id, variant, win, change, run) {
			const other = structuredClone(win);
			change(other);
			const attempts = [7143, 4919].map((seed) => {
				const compare = (design) => run(structuredClone(design), seed);
				const before = compare(other);
				const after = compare(win);
				if (before.pass || !after.pass) throw Error(JSON.stringify({ id, seed, before, after }));
				return { seed, before, after };
			});
			records.push({ id, href: chapterHref(chapter, id), variant, attempts });
		}

		const tool = (board, name) => board.nodes.find((n) => n.tool === name);
		function omit(board, name, site) {
			const gone = board.nodes.find((n) => n.tool === name && (!site || n.settings.site === site));
			board.nodes = board.nodes.filter((n) => n !== gone);
			board.links = board.links.filter(([a, b]) => a !== gone.id && b !== gone.id);
		}
		// The last video goal starts with the previous working design. Break one dependency.
		const installationTrials = {
			'video-first-design': ['1× Node.js', (b) => (tool(b, 'app').level = 1)],
			'video-uploads': ['No encoder', (b) => omit(b, 'encode')],
			'video-viral': ['No Redis', (b) => omit(b, 'cache')],
			'video-views': ['No ClickHouse', (b) => omit(b, 'report')],
			'video-zone-failure': ['No B cache', (b) => omit(b, 'cache', 'Site B')],
			'video-debrief': ['No B app', (b) => omit(b, 'app', 'Site B')],
			'platform-teams': ['Serial checks', (b) => (tool(b, 'app').settings.workflow = 'One at a time')],
			'platform-status': [
				'Poll every 100 ms',
				(b) => (tool(b, 'fiber').settings[recipeControl('upload-status', 'poll')] = '100'),
			],
			'platform-surge': ['Three background slots', (b) => (tool(b, 'worker').level = 3)],
			'platform-recovery': ['RAM checkpoints', (b) => (tool(b, 'app').settings.tracking = 'Memory')],
			'knowledge-assistant-launch': ['4 s TTL', (b) => (tool(b, 'cache').settings.ttl = '4')],
			'knowledge-assistant-incident': [
				'Authorize on miss',
				(b) => (tool(b, 'app').settings.cacheOrder = 'On cache miss'),
			],
			'llm-serving-launch': ['One slot', (b) => (tool(b, 'worker').level = 1)],
			'llm-serving-incident': [
				'First queue accepts all',
				(b) => (tool(b, 'queue').settings.lane = 'All jobs'),
			],
		};
		function installed(c, id, i) {
			const board = constructionStart(c, id);
			if (aiById.has(id)) reference(board, aiById.get(id));
			else videoReferences[i]?.(board);
			const [variant, change] = installationTrials[id];
			function run(b, seed) {
				const { passed, metrics, elapsed } = measure(installedMission(id, b), {}, seed);
				return { pass: passed, elapsed, metrics };
			}
			pair(c, id, variant, board, change, run);
			if (id === 'video-debrief') {
				tool(board, 'encode').level = 1;
				alternatives.push({ id, variant: 'Half encoder capacity', ...run(board, 7143) });
			}
		}

		// Cumulative Senior builds follow campaign-construction.test.ts, not the introductory fixtures.
		function cluster(c) {
			const profile = c.tier === 'Senior' ? constructionProfile(c.id) : clusterProfiles[c.id];
			const plan = structuredClone(constructionGoal(c, 0).starter);
			const { hosts, workloads } = plan;
			function add(region, width, gpu = false, purchase = 'owned') {
				const area = { x: 7, y: hosts.length * 3, width, height: 1 };
				hosts.push({ ...host('H' + (hosts.length + 1), region, area, purchase), gpu });
			}
			function deploy(region, image, options = {}) {
				workloads.push({ ...workload('W' + workloads.length, region, image), ...options });
			}
			for (const [i, id] of c.workloads.entries()) {
				const g = constructionGoal(c, i);
				function runPlan(p, seed, demand = g.demand) {
					if (!permitted(p, g.starter, profile)) throw Error('Unavailable design for ' + id);
					const run = new InfrastructureRun(p, demand, seed);
					const elapsed = demand.duration * 1000;
					// Can a serving-version stamp on the receipt recover both rollout windows?
					// The customer promise comes from the offered wave, never the chosen Pod.
					const receipts = { original: 0, trial: 0, updated: 0 };
					if (g.targets.updated)
						run.onResponse = (origin, at, version) => {
							if (version === undefined) return;
							const wave = demand.requests.find((w) => origin >= w.at * 1000 && origin < w.until * 1000);
							const expected = wave.version ?? 2;
							const { slip } = inspectOrder(
								[piece(0, expected)],
								[piece(0, version)],
								at - origin,
								wave.deadline,
							);
							if (slip.complete && !slip.late)
								receipts[wave.version === 1 ? 'original' : wave.version === 2 ? 'updated' : 'trial']++;
						};
					run.advanceTo(elapsed);
					const frame = run.snapshot();
					const { served, total, completed, logged, crossings, versions, updated, cost } = frame;
					if (
						g.targets.updated &&
						(receipts.original !== frame.original ||
							receipts.updated !== updated ||
							receipts.trial !== (versions[2] ?? 0) - updated)
					)
						throw Error('Receipt mismatch in ' + id);
					const grades = score(frame, g.targets);
					return {
						pass: grades.every((r) => r.pass),
						elapsed,
						served,
						total,
						completed,
						logged,
						crossings,
						versions,
						updated,
						cost,
						grades,
						receipts: g.targets.updated ? receipts : undefined,
					};
				}
				const compare = (variant, change) => pair(c, id, variant, plan, change, runPlan);
				switch (id) {
					case 'gpu-batch':
						add('West', 3, true);
						deploy('West', 'ffmpeg', { gpu: true, replicas: 3 });
						compare('Spot', (p) => (p.hosts[0].purchase = 'spot'));
						break;
					case 'scheduled-export':
						add('West', 5);
						deploy('West', 'nodejs', { replicas: 3 });
						deploy('West', 'ffmpeg', { controller: 'CronJob', service: 'exports', every: 5 });
						deploy('West', 'otel');
						compare('10 s CronJob', (p) => (p.workloads[2].every = 10));
						{
							const warm = structuredClone(plan);
							warm.workloads[2].controller = 'Deployment';
							alternatives.push({ id, variant: 'Always on', ...runPlan(warm, 7143) });
						}
						break;
					case 'safe-rollout':
						add('West', 3);
						deploy('West', 'nodejs', { replicas: 2, rollAt: 5 });
						compare('Width two', (p) => (p.hosts[0].width = 2));
						break;
					case 'canary-web':
						hosts[0].width = 5;
						Object.assign(workloads[0], { replicas: 3, weight: 90, rollAt: 12 });
						deploy('West', 'nodejs', { version: 2, weight: 10 });
						compare('No rollout', (p) => (p.workloads[0].rollAt = 0));
						break;
					case 'two-fibers':
						for (const region of ['West', 'East']) {
							add(region, 1);
							deploy(region, 'nodejs');
						}
						plan.ttl = 0;
						compare('6 s DNS', (p) => (p.ttl = 6));
						break;
					case 'regional-failover':
						for (const h of hosts) h.width = 2;
						for (const w of workloads) w.replicas = 2;
						compare('One East replica', (p) => (p.workloads[1].replicas = 1));
						break;
					case 'private-api':
						hosts[1].width = 4;
						for (const w of workloads) w.calls = 'East/edition';
						deploy('East', 'nodejs', { service: 'edition', replicas: 2 });
						plan.links.push(wan('West', 'East'));
						compare('100 ms WAN', (p) => (p.links[0].latencyMs = 100));
						break;
					case 'hybrid-burst':
						alternatives.push(...hostLoss(g, runPlan));
						add('West', 4, false, 'committed');
						compare('Start at 6 s', (p) =>
							Object.assign(p.hosts[1], { start: 'scheduled', from: 6, until: 24 }),
						);
						break;
					default:
						throw Error('Missing infrastructure trial ' + id);
				}
			}
		}

		// A study-only perturbation. Keep every target and add one existing kind of failure.
		function hostLoss(g, runPlan) {
			const extra = { kind: 'host', target: 'H1', at: 10, until: 14 };
			const demand = { ...g.demand, faults: [...g.demand.faults, extra] };
			const single = structuredClone(g.starter);
			single.hosts[0].width = 6;
			const spare = structuredClone(g.starter);
			spare.hosts.push(host('H2', 'West', { x: 7, y: 5, width: 6, height: 1 }));
			const pinned = structuredClone(spare);
			pinned.workloads[0].requiredHost = 'H2';
			const crowded = structuredClone(pinned);
			crowded.workloads[0].replicas = 3;
			return [7143, 4919].flatMap((seed) =>
				[
					['Original, width 6', single, g.demand, true],
					['Outage, width 6', single, demand, false],
					['Outage, second host', spare, demand, false],
					['Outage, pin two', pinned, demand, true],
					['Outage, pin three', crowded, demand, false],
				].map(([variant, design, load, expected]) => {
					const result = runPlan(structuredClone(design), seed, load);
					if (result.pass !== expected) throw Error(JSON.stringify({ variant, result }));
					return { id: g.id, variant, seed, ...result };
				}),
			);
		}

		const base = { minimum: 0, buy: 6, covered: 2, term: 180 };
		const calendars = {
			'live-sports-season-1': [
				'Fixed rentals',
				{ minimum: 4, extra: 12, lead: 8, covered: 4, idle: 0 },
				(p) => (p.policy.dynamic = 0),
			],
			'render-platform-season-1': ['Buffer 16', { covered: 6, term: 90 }, (p) => (p.line.buffer = 16)],
			'capacity-plan-season-1': [
				'No lead time',
				{ minimum: 4, extra: 12, lead: 7 },
				(p) => (p.policy.lead = 0),
			],
			'capacity-plan-season-2': ['No purchase', base, (p) => (p.policy.buy = 0)],
			'capacity-plan-season-3': ['Ten rentals max', base, (p) => (p.policy.maximum = 10)],
			'cloud-migration-season-1': ['Auto-renew', { ...base, buy: 7 }, (p) => (p.policy.renew = 1)],
		};
		function calendar(c, id, i) {
			const season = c.plans[i];
			const demand = servicesByChapter[c.id];
			const stages = ['Node.js', 'RabbitMQ', 'FFmpeg', 'S3'];
			if (demand?.cacheable) stages.push('Cloudflare');
			const [variant, settings, change] = calendars[id];
			const defaults = { ...initialPolicy, start: season.peak, duration: season.length };
			const design = {
				policy: { ...defaults, ...settings },
				line: demand && { stages, buffer: demand.cacheable ? 64 : 32, workers: demand.workerShare * 100 },
			};
			function run({ policy, line }, seed) {
				const trial = portfolio(season, policy, seed, demand && servicePlan(demand, line));
				trial.run.finish();
				const forecasts = trial.fleets.map((f) => ({
					name: f.forecast.name,
					...f.report(),
					...f.flow?.report(),
				}));
				return { pass: trial.passed(), days: season.days, metrics: trial.metrics(), forecasts };
			}
			pair(c, id, variant, design, change, run);
			if (c.id === 'capacity-plan') {
				const policy = { ...defaults, minimum: 0, buy: 12 };
				alternatives.push({ id, policy, ...run({ policy }, 7143) });
			}
		}
		for (const c of chapters) {
			if (clusterById.has(c.id)) cluster(c);
			else c.workloads.forEach((id, i) => (seasonById.has(c.id) ? calendar : installed)(c, id, i));
		}
		// Use the existing physical fulfillment path with three required stamps, an extra copy
		// of the first and a restart before the last. No new operation or worker code.
		function clearance(durable, fields, last = 2) {
			const key = 37;
			const stamps = [0, 1, 2].map((part) => piece(part, key));
			const batch = {
				mode: 'jobs',
				duration: 1000,
				restart: 500,
				lease: 5,
				signals: [0, 1, 0, last].map((part, i) => ({
					at: [100, 200, 300, 700][i],
					key,
					field: String(part),
					item: stamps[part],
				})),
				work: [
					{
						key,
						kind: 'Publish',
						operation: 'ship',
						at: 0,
						work: 100,
						expiry: 1000,
						box: { wanted: stamps, payload: [] },
					},
				],
			};
			const card = {
				sockets: [],
				fixed: { fields, durable },
				load: batch,
				goals: [
					['correct', 'Cleared', 1],
					['early', 'Early', 0, true],
				],
			};
			const { marks, checks } = line.run(card, [], 7143);
			const lastDelivery = marks.find((m) => m.pad === 0 && (m.op === 'reply' || m.op === 'drop'));
			return { values: checks.map((c) => c.value), finish: lastDelivery.at, detail: lastDelivery.text };
		}
		const all = ['0', '1', '2'];
		const checks = [
			clearance(false, all),
			clearance(true, ['0', '1']),
			clearance(true, all, 1),
			clearance(true, all),
		];
		const { ViewCounts } = await import('/src/lib/factory/view-counts.ts');
		function summarize(keys) {
			const counter = new ViewCounts(() => 0);
			keys.forEach((key, at) => counter.append('analytics', key, at));
			return counter.take('analytics');
		}
		const wanted = [1, 1, 2],
			wrong = [1, 2, 2];
		const stamps = (keys) => keys.map((key) => piece(2, key));
		const batches = {
			a: summarize(wanted),
			b: summarize(wrong),
			comparison: inspectOrder(stamps(wanted), stamps(wrong)).slip,
		};

		// Denser than the catalog. Detect a future value leaking into an overlapping lookup.
		const { AIWorkload } = await campaign('ai-workload');
		const overlap = new AIWorkload(
			{
				kind: 'search',
				duration: 1000,
				jitter: 0,
				read: 'open',
				lease: 0,
				route: ['fiber', 'app', 'db'],
				cache: 'cache',
				index: 'index',
				ttl: 8000,
				loseSlot: false,
				resume: false,
				invalidate: false,
				checkHits: true,
				slots: [],
				sources: [],
				requests: [100, 200].map((at) => ({
					at,
					label: 'Same blueprint',
					key: 1,
					archive: false,
					output: 0,
				})),
			},
			7143,
		);
		overlap.advanceTo(1000);
		const cacheTrace = overlap.evidence()[1].rows;
		return {
			records,
			alternatives,
			offDesk,
			outsideStudy: visible.filter((c) => !ported.has(c.id)).map((c) => c.id),
			batches,
			checks,
			cacheTrace,
			goals: chapters.flatMap((c) => c.workloads),
		};
	});
	assert.deepEqual(
		audit.records.map((r) => r.id),
		audit.goals,
	);
	assert.equal(audit.records.length, 28);
	assert.deepEqual(
		audit.offDesk.map((r) => r.goals.length),
		[23, 37],
	);
	assert.deepEqual(audit.batches.a, audit.batches.b);
	assert.equal(audit.batches.comparison.matched, 2);
	assert.equal(audit.batches.comparison.complete, false);
	assert.deepEqual(
		audit.checks.map((c) => c.values),
		[
			[0, 0],
			[0, 1],
			[0, 0],
			[1, 0],
		],
	);
	console.log(JSON.stringify(audit, null, 2));
} finally {
	await browser.close();
}
