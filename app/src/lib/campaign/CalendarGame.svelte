<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { PaceClock } from '../game/pace';
	import GameShell from '../ui/GameShell.svelte';
	import { pixelDensity } from '../factory/pixel-density';
	import {
		portfolio,
		calendarPace,
		day,
		initialPolicy,
		type Policy,
		type Reading,
		demandAt,
	} from '../game/resources/portfolio';
	import StoryWindow from './StoryWindow.svelte';
	import { calendarStory } from './calendar-stories';
	import type { CalendarChapter } from './seasons';
	import { chapterHref } from './chapters';
	import { tierDesk } from './availability';
	import WorthKnowing from '../campaign/WorthKnowing.svelte';
	import { recaps } from '../campaign/recaps';
	import GameWindow from '../ui/GameWindow.svelte';
	import { nextChapterWorkload, passedChapterWorkloads, playthrough, rememberChapter, restartCompleted, workloadPassKey } from './chapter-progress';
	import '../../routes/factory.css';
	let { chapter, id }: { chapter: CalendarChapter; id: string } = $props();
	const clock = new PaceClock();
	const index = untrack(() => chapter.workloads.indexOf(id));
	const season = untrack(() => chapter.plans[index]);
	const starter = { ...initialPolicy, start: season.peak, duration: season.length };
	type Trial = ReturnType<typeof portfolio>;
	type Attempt = { policy: Policy; trial: Trial; pass: boolean };
	let policy = $state({ ...starter });
	let completion = $state<'result' | 'recap'>();
	let next = $state<string>();
	let history = $state.raw<Attempt[]>([]);
	let current = $state.raw<Trial>();
	let selected = $state(0),
		cursor = $state(1),
		view = $state(0),
		speed = $state(1),
		running = $state(false),
		ready = $state(false),
		measuring = $state(false);
	let preview = untrack(() => portfolio(season, starter));
	let elapsed = $state(0);
	let progress = untrack(() => playthrough(chapter));
	let guided = $state(untrack(() => chapter.type === 'Tutorial'));
	const key = untrack(() => 'calendar:v1:' + id);
	const story = untrack(() => calendarStory(chapter, index));
	const reviewPages = untrack(() => story?.pages.map((page, i) =>
		i === story.pages.length - 1 ? { ...page, action: 'Back to planner' } : page));
	let reading = $state<'opening' | 'review'>();
	function dismissStory() {
		if (reading === 'opening') progress.write(key + ':intro', '1');
		reading = undefined;
	}
	const attempt = $derived(history[view]);
	const active = $derived(current ?? attempt?.trial);
	const fleet = $derived.by(() => {
		void elapsed;
		return active?.fleets[selected];
	});
	const rows = $derived.by(() => {
		void elapsed;
		return fleet?.history.slice() ?? [];
	});
	const row = $derived(rows[cursor - 1]);
	const report = $derived.by(() => {
		void elapsed;
		return fleet?.report();
	});
	const summary = $derived.by(() => {
		void elapsed;
		return active?.metrics();
	});
	const forecast = $derived(season.forecasts[selected]);
	const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
	const allOptions: [string, [keyof Policy, string, number, number, string[]?][], string][] = [
		[
			'Cloud pool',
			[
				['minimum', 'Minimum nodes', 0, 24],
				['maximum', 'Node limit', 1, 24],
				['interruptible', 'Lease', 0, 1, ['Standard', 'Interruptible']],
				['large', 'Machine', 0, 1, ['Small', 'Large']],
				['dynamic', 'Provisioning', 0, 1, ['Fixed', 'Dynamic']],
				['spare', 'Spare equivalents', 0, 6],
				['idle', 'Idle delay (h)', 0, 96],
				['drain', 'Release', 0, 1, ['Immediate', 'Drain']],
			],
			'Small costs 8 cr/day. Large supplies three equivalents for 24. Interruptible costs 3 per equivalent, cannot use commitments and can be reclaimed mid-run. Boot takes 6 h. Draining adds 2 h before 1 h shutdown. All stages are billed. Immediate eviction loses five minutes of displaced work.',
		],
		[
			'Deployment',
			[
				['replicas', 'Minimum Pods', 1, 48],
				['maxPods', 'Maximum Pods', 1, 48],
				['target', 'Target load (%)', 50, 100],
				['image', 'Pod startup (h)', 1, 6],
			],
			'Each equivalent fits two Pods. The pool starts with the minimum nodes and as many minimum Pods as fit. A lower target asks for more replicas. New Pods wait for a node and then start.',
		],
		[
			'Schedule',
			[
				['extra', 'Extra cloud nodes', 0, 24],
				['start', 'Event day', 1, season.days],
				['duration', 'Duration (days)', 1, season.days],
				['lead', 'Lead time (h)', 0, 72],
			],
			'Raise the cloud minimum ahead of an event. The node limit still applies.',
		],
		[
			'Hardware',
			[
				['buy', 'Purchase quantity', 0, 20],
				['big', 'Size', 0, 1, ['Small', 'Large']],
				['order', 'Order day', 1, season.days],
			],
			'Small costs 400 cr and arrives in 14 days. Large costs 1,200 and takes 21 days. Operations cost 1 cr per equivalent per day after delivery.',
		],
		[
			'Contracts',
			[
				['covered', 'Covered equivalents', 0, 24],
				['begin', 'First day', 1, season.days],
				['term', 'Term (days)', 30, 180, ['30', '90', '180']],
				['renew', 'Auto-renew', 0, 1, ['Off', 'On']],
			],
			'30 / 90 / 180 days cost 6 / 5 / 4 cr per equivalent daily. Pay even when idle. Unexpired terms count toward the budget.',
		],
	];
	// The policy editor and saved-board restore use the same scenario boundary.
	const allowed = untrack(() => chapter.policyFields);
	const options = allOptions.map(([title, fields, help]): typeof allOptions[number] => [
		title, fields.filter(([key]) => !allowed || allowed.includes(key)),
		allowed && title === 'Cloud pool'
			? 'Small nodes cost 8 credits per day. New nodes take six hours to start. Idle delay keeps spare machines ready after demand falls. Draining and shutdown add three billed hours.'
			: help,
	]).filter(([, fields]) => fields.length);
	let adjusted = $state(false);
	function currentPolicy(saved: Policy) {
		if (!allowed) return saved;
		const next = { ...starter };
		for (const field of allowed) next[field] = saved[field];
		return next;
	}
	function invalidPolicy(policy: Policy) {
		return (
			policy.maximum < policy.minimum ||
			policy.maxPods < policy.replicas ||
			options.some(([, fields]) =>
				fields.some(([k, , min, max]) => !Number.isInteger(policy[k]) || policy[k] < min || policy[k] > max),
			) ||
			![30, 90, 180].includes(policy.term)
		);
	}
	const invalid = $derived(invalidPolicy(policy));
	const graphs: [keyof Reading, keyof Reading, string][] = [
		['demand', 'ready', 'Demand / ready'],
		['desired', 'pods', 'Desired / ready Pods'],
		['owned', 'cloud', 'Owned / leased'],
		['cost', 'unused', 'Daily bill / unused contract'],
		['spent', 'spent', 'Cumulative bill'],
		['missed', 'missed', 'Unserved (%)'],
	];
	function restore(p: Policy) {
		policy = currentPolicy({ ...p });
		running = false;
		current = undefined;
		elapsed = 0;
		preview = portfolio(season, policy);
	}
	function inspectDay(e: MouseEvent) {
		if (!rows.length) return;
		const bounds = (e.currentTarget as HTMLElement).getBoundingClientRect();
		cursor = Math.min(
			rows.length,
			Math.max(1, 1 + Math.floor(((e.clientX - bounds.left) * season.days) / bounds.width)),
		);
	}
	function show(i: number) {
		running = false;
		current = undefined;
		elapsed = 0;
		view = i;
		cursor = 1;
	}
	function replay(p: Policy) {
		const trial = portfolio(season, p);
		trial.run.finish();
		return { trial, policy: p, pass: trial.passed() };
	}
	onMount(() => {
		if (new URLSearchParams(location.search).has('restart')) restartCompleted(chapter);
		progress = playthrough(chapter);
		rememberChapter(chapter, id);
		next = nextChapterWorkload(chapter, id, passedChapterWorkloads(chapter));
		try {
			const saved = JSON.parse(progress.read(key) ?? 'null');
			if (saved) {
				if (!invalidPolicy(saved.policy)) {
					restore(saved.policy);
					adjusted = Object.keys(starter).some(k => policy[k as keyof Policy] !== saved.policy[k]);
				}
				history = saved.history
					.slice(0, 5)
					.filter((p: Policy) => !invalidPolicy(p))
					.map((p: Policy) => replay(currentPolicy({ ...starter, ...p })));
			} else if (index > 0) {
				const previous = JSON.parse(progress.read('calendar:v1:' + chapter.workloads[index - 1]) ?? 'null');
				if (previous?.history?.length) {
					const inherited = previous.history[0];
					if (!invalidPolicy(inherited)) restore(inherited);
				}
			}
		} catch {
			restore(starter);
		}
		if (story) {
			if (new URLSearchParams(location.search).has('lesson')) reading = 'review';
			else if (!progress.read(key + ':intro') && !history.length) reading = 'opening';
		}
		ready = true;
	});
	$effect(() => {
		if (ready && !invalid) progress.write(key, JSON.stringify({ policy, history: history.map((a) => a.policy) }));
	});
	function practice() {
		if (invalid) return;
		if (preview.run.done || !current) {
			clock.reset();
			preview = portfolio(season, { ...policy });
			elapsed = 0;
			cursor = 1;
		}
		current = preview;
		running = true;
	}
	const live = {
		active: () => running,
		pace: () => calendarPace,
		traffic: () => undefined,
		now: () => preview.run.time,
		advance(target: number) {
			const r = preview.run;
			r.advanceTo(Math.min(r.duration, Math.ceil(target / r.interval) * r.interval));
			if (r.done) running = false;
			return r.time;
		},
		changed() {
			if (!measuring && current === preview) {
				elapsed = preview.run.time;
				cursor = Math.max(1, Math.floor(elapsed / day));
			}
		},
	};
	function* measure() {
		const design = { ...policy },
			trial = portfolio(season, design);
		const planned = season.forecasts.length === 1
			? season.forecasts[0].waves.slice(1).map(([at, hosts]) => ({ at, label: 'Demand · ' + hosts + ' host equivalents' }))
			: undefined;
		measuring = true;
		current = trial;
		cursor = 1;
		try {
			for (let i = 1; i <= season.days; i++) {
				trial.run.advanceTo(i * day);
				elapsed = trial.run.time;
				cursor = i;
				yield {
					elapsed: i,
					total: season.days,
					stage: 'Capacity plan',
					planned,
					unit: 'days' as const,
					stepSeconds: 86400,
				};
			}
			const pass = trial.passed();
			history = [{ trial, policy: design, pass }, ...history].slice(0, 5);
			if (pass) {
				progress.write(workloadPassKey(id), '1');
				next = nextChapterWorkload(chapter, id, [...passedChapterWorkloads(chapter), id]);
				if (!next) completion = 'result';
			}
		} finally {
			measuring = false;
			show(0);
		}
	}
	function manual(n: number) {
		for (const f of preview.fleets) f.manual(n);
	}
</script>

<div class="game-session" use:pixelDensity>
	<GameShell
		title={chapter.title}
		mode={chapter.tier}
		state={running ? 'Practice' : 'Planning'}
		objective={chapter.brief}
		controls={chapter.lesson}
		time={'Day ' + cursor}
		bind:speed
		bind:running
		{live}
		{clock}
		toggle={practice}
		locked={invalid}
		speeds={[1, 2, 4]}
		{measure}
		measureClock={() => elapsed}
		measureDisabled={!ready || invalid}
		measurementDetail={meter}
		showScenarioOnStart={false}
		factoryDock={{ result: history.length ? () => show(0) : undefined }}
	/>
	{#snippet meter()}
		{#if summary && row}<p>Day {cursor} · {row.ready} ready / {row.demand} needed</p>
			<p>{money(summary.cost)} cr including commitments · {summary.service.toFixed(2)}% served</p>
			<p>
				{row.incident ||
					(row.pending ? row.pending + ' peak Pending Pods' : 'Longest shortage · ' + summary.longest + ' h')}
			</p>{/if}
	{/snippet}
	<main>
		<div class="mode-content">
			<div class="planner">
				<header>
					<a href={tierDesk(chapter.tier)}>← Scenarios</a>
					{chapter.tier} / {chapter.type}　·　Goal {index + 1} of {chapter.plans.length}
				</header>
				<h1>{chapter.title}</h1>
				{#if story}
					<button onclick={() => reading = 'review'} disabled={measuring}>Review lesson</button>
				{:else}
					<p>{chapter.brief}</p>
				{/if}
				<div class="line">
					<strong>{season.days} days</strong><strong>Serve ≥ {season.service}%</strong><strong
						>Shortages ≤ 12 h</strong
					><strong>Budget {money(season.budget)} cr</strong>
				</div>
				<div class="layout">
					<section>
						<h2>Infrastructure policy</h2>
						{#if adjusted}<p>We kept your editable settings. The team now manages the other settings, so previous plans were recalculated.</p>{/if}
						<p>Measure starts fresh on day 1. Use ▶ for practice.</p>
						{#each options as [title, fields, help], i}
							<details open={i === 0}>
								<summary>{title}</summary>
								<p>{help}</p>
								{#each fields as [k, label, min, max, labels]}
									<label
										>{label}
										{#if labels}<select bind:value={policy[k]}
												>{#each labels as name, j}<option value={k === 'term' ? Number(name) : j}>{name}</option
													>{/each}</select
											>
										{:else}<input type="number" {min} {max} bind:value={policy[k]} />{/if}</label
									>
								{/each}
								{#if title === 'Deployment' && !invalid}
									<details>
										<summary>HPA preview</summary>
										<p>Corresponding Kubernetes fields. The game estimates load from the forecast.</p>
										<pre>spec:
  minReplicas: {policy.replicas}
  maxReplicas: {policy.maxPods}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: {policy.target}</pre>
									</details>
								{/if}
							</details>
						{/each}
						{#if invalid}<p role="alert">Use whole numbers in range. Keep minimums within limits.</p>{/if}
						<button onclick={() => restore(starter)}>Reset policy</button>
					</section>
					<section>
						<details bind:open={guided}>
							<summary>{chapter.type === 'Tutorial' ? 'Guided lesson' : 'Try an experiment'}</summary>
							{#if story}
								{#each story.experiment as instruction}<p>{instruction}</p>{/each}
							{:else}
								<p>{chapter.lesson}</p>
								<p>{chapter.experiment}</p>
							{/if}
						</details>
						<div class="line">
							<h2>Forecast</h2>
							{#each season.forecasts as f, i}<button aria-pressed={selected === i} onclick={() => (selected = i)}
									>{f.name}</button
								>{/each}
						</div>
						<p>{forecast.waves.map(([d, n]) => 'Day ' + d + ' · ' + n + ' hosts').join('　 /　 ')}</p>
						{#if season.forecasts.length > 1}<p>
								Every forecast must meet service targets. Cost is the average across forecasts.
							</p>{/if}
						{#if current && !measuring}
							<h2>Practice · day {cursor}</h2>
							<p>Settings apply on the next run. Override the current cloud pool below.</p>
							<button onclick={() => manual(1)}>Lease one</button>
							<button onclick={() => manual(-1)}>Release one</button>
							<button onclick={() => restore({ ...policy })}>End practice</button>
						{:else if history.length}
							<div class="line">
								{#each history as a, i}<button aria-pressed={view === i} onclick={() => show(i)}
										>{i === 0 ? 'Latest' : '−' + i} · {money(a.trial.metrics().cost)} cr</button
									>{/each}
							</div>
						{/if}
						{#if summary && report}
							{#if !current && attempt}
								<h2 class:success={attempt.pass} data-benchmark-result tabindex="-1">
									{attempt.pass ? 'Targets met' : 'Revise your plan'}
								</h2>
								{#if attempt.pass && story}
									<p>{story.success}</p>
								{:else if !attempt.pass}
									<p>
										{summary.longest > 12
											? 'A shortage lasted more than 12 hours. Check the node limit and maximum replicas against peak demand.'
											: summary.service < season.service
												? 'Demand exceeded ready capacity. Inspect the first spike in unserved demand and compare startup time with your lead time.'
												: 'The bill exceeds the budget. Compare unused coverage with recurring on-demand charges.'}
									</p>
								{/if}
								<button onclick={() => restore(attempt.policy)}>Restore this policy</button>
								{#if attempt.pass}
									{#if next}<a href={chapterHref(chapter, next)}>Next goal →</a>
									{:else}<button onclick={() => completion = 'recap'}>What you learned</button>{/if}
								{/if}
							{/if}
							<div class="line">
								<strong>{money(summary.cost)} cr</strong><strong>{summary.service.toFixed(2)}% served</strong
								><strong>{summary.longest} h shortage</strong>
							</div>
							{#if !current && history[view + 1]}
								{@const before = history[view + 1].trial.metrics()}
								<p>
									Change from previous · {money(summary.cost - before.cost)} cr · {(
										summary.service - before.service
									).toFixed(2)} percentage points
								</p>
							{/if}
							<p>
								Hardware {money(report.purchase)} · Operations {money(report.operations)} · Contracts {money(
									report.contracts,
								)} · On-demand {money(report.overage)} · Transfer {money(report.transfer)} · Outstanding {money(
									report.remaining,
								)} cr
							</p>
							<p>
								Idle capacity at list rate {money(report.idle)} cr · Unused coverage {money(report.unused)} cr · {report.starts}
								starts · {report.interruptions} interruptions · Worst day {report.worst.toFixed(2)}%
							</p>
							{#if row}
								<p>
									Blue shows the first reading. Green marks the second. Select a chart or move the slider to
									inspect a day.
								</p>
								<div class="inspect">
									<label>Day {cursor} <input type="range" min="1" max={rows.length} bind:value={cursor} /></label>
									<p>
										{row.incident}
										{row.ready} ready / {row.demand} needed · Daily peaks · {row.pending} Pending Pods · {row.starting}
										starting / {row.stopping} leaving · {money(row.missed)}% unmet · {money(row.cost)} cr
									</p>
								</div>
							{/if}
						{:else}<p>Expected daily demand · host equivalents</p>{/if}
						<div class="plots" class:forecastOnly={!active}>
							{#each graphs.slice(0, active ? 6 : 1) as [a, b, title]}
								{@const high = Math.max(
									1,
									...forecast.waves.map((w) => (active ? 0 : w[1])),
									...rows.map((r) => Math.max(Number(r[a]), Number(r[b]))),
								)}
								<div>
									<small>{title} {row ? row[a] + (a === b ? '' : ' / ' + row[b]) : high + ' peak'}</small>
									<button
										class="graph"
										disabled={!rows.length}
										aria-label={'Inspect ' + title}
										onclick={inspectDay}
									>
										<svg
											viewBox={'0 0 ' + season.days + ' 50'}
											shape-rendering="crispEdges"
											preserveAspectRatio="none"
											aria-label={title}
											role="img"
										>
											{#each active ? rows : Array(season.days) as r, i}
												<rect
													x={i}
													y={50 - (48 * Number(r ? r[a] : demandAt(forecast, i + 1))) / high}
													width="1.05"
													height={(48 * Number(r ? r[a] : demandAt(forecast, i + 1))) / high}
													fill="#698baa"
												/>
												{#if r && a !== b}<rect
														x={i}
														y={48 - (46 * Number(r[b])) / high}
														width="1.05"
														height="2"
														fill="#a3dfad"
													/>{/if}
											{/each}
											{#if row}<line x1={cursor - 0.5} x2={cursor - 0.5} y1="0" y2="50" stroke="#f2c276" stroke-width="2" vector-effect="non-scaling-stroke" />{/if}
										</svg></button
									>
									<div class="axis"><span>Day 1</span><span>Day {season.days}</span></div>
								</div>
							{/each}
						</div>
					</section>
				</div>
			</div>
		</div>
	</main>
	{#if reading && story}
		<StoryWindow pages={reading === 'review' && reviewPages ? reviewPages : story.pages} subtitle={chapter.title} reviewing={reading === 'review'}
			independent={reading === 'opening' && chapter.type === 'Campaign' ? dismissStory : undefined}
			finish={() => {
				if (reading === 'opening') guided = true;
				dismissStory();
			}} />
	{:else if completion === 'result' && summary}
		<GameWindow open title="Scenario complete" subtitle={chapter.title} icon="Check" tone="success" result
			closeLabel="Close results" dismissOnBackdrop={false} dismiss={() => completion = 'recap'}>
			<p>{summary.service.toFixed(2)}% served · {money(summary.cost)} cr</p>
			<p>Longest shortage · {summary.longest} h</p>
			{#snippet footer()}
				<button class="primary" onclick={() => completion = 'recap'}>Continue</button>
			{/snippet}
		</GameWindow>
	{:else if completion === 'recap'}
		<WorthKnowing subtitle={chapter.title} paragraphs={recaps[chapter.id]} href={tierDesk(chapter.tier)}
			dismiss={() => completion = undefined} />
	{/if}
</div>

<style>
	pre {
		overflow: auto;
		font: 12px/1.5 monospace;
	}
	section {
		min-width: 0;
	}
	.planner {
		max-width: 1140px;
		margin: auto;
		padding: 12px 0 40px;
		font: var(--game-label);
	}
	header,
	a,
	.success {
		color: var(--lunar-mint);
	}
	h1 {
		font: var(--game-title);
		margin-bottom: 8px;
	}
	h2,
	summary,
	strong {
		font: var(--game-reading);
		color: var(--lunar-sand);
	}
	p {
		color: var(--lunar-muted);
		margin: 9px 0;
		line-height: 1.55;
	}
	.layout,
	.plots {
		display: grid;
		gap: 14px;
		grid-template-columns: minmax(280px, 1fr) minmax(0, 2fr);
		margin-top: 12px;
	}
	.plots {
		grid-template-columns: 1fr 1fr;
	}
	section {
		padding: 16px;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
	}
	details {
		padding: 9px 0;
		border-bottom: 1px solid var(--lunar-edge);
	}
	summary {
		cursor: pointer;
	}
	label,
	.line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin: 6px 0;
		flex-wrap: wrap;
	}
	button,
	select,
	input {
		background: var(--lunar-inset);
		border: 1px solid var(--lunar-edge);
		padding: 7px;
		color: var(--lunar-light);
	}
	input,
	select {
		width: 110px;
	}
	input[type='range'] {
		flex: 1;
		accent-color: var(--lunar-amber);
	}
	button {
		margin: 5px 4px 5px 0;
	}
	button:hover,
	button[aria-pressed='true'] {
		border-color: var(--lunar-mint);
		color: var(--lunar-mint);
	}
	.graph {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		margin: 0;
		background: transparent;
		cursor: crosshair;
	}
	.graph:disabled {
		opacity: 1;
		cursor: default;
	}
	svg {
		display: block;
		background: var(--lunar-night);
		width: 100%;
		height: 68px;
		margin-top: 5px;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		color: var(--lunar-muted);
		font-size: 11px;
	}
	.forecastOnly {
		grid-template-columns: 1fr;
	}
	.forecastOnly .graph {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		margin: 0;
		background: transparent;
		cursor: crosshair;
	}
	.graph:disabled {
		opacity: 1;
		cursor: default;
	}
	svg {
		height: 140px;
	}
	.inspect {
		padding: 6px 12px;
		background: var(--lunar-night);
	}
	@media (max-width: 760px) {
		.layout,
		.plots {
			grid-template-columns: 1fr;
		}
		.layout section:first-child {
			order: 2;
		}
		section {
			padding: 10px;
		}
	}
</style>
