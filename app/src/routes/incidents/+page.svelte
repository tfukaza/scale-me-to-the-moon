<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import { MonitorTransitions, type RunRecorder, type RunLog } from '$lib/measure/run';
	import { goalReading } from '$lib/factory/scorecard';
	import { finishRun } from '$lib/factory/finish-run';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { PaceClock } from '$lib/game/pace';
	import { onMount } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { cases, designFor, type CaseBrief, type Design } from '$lib/factory/cases/catalog';
	import { IncidentTrial } from '$lib/factory/cases/trial';
	import { newSeed } from '$lib/factory/incidents';
	import Plot from '$lib/factory/Plot.svelte';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import { countMetric, type Scorecard } from '$lib/factory/scorecard';
	import '../factory.css';
	let speed = $state(1);
	let panel = $state('Recorder');

	let brief = $state<CaseBrief>(cases[0]),
		seed = $state(7143);
	let layouts = $state<Record<string, Design>>({});
	let design = $state<Design>(designFor(cases[0]));
	let sim = $state.raw(new IncidentTrial(cases[0], designFor(cases[0]), 7143)),
		rev = $state(0),
		running = $state(false);
	let series = $state('promise-0');
	let inspected = $state(-1),
		previous = $state<ReturnType<typeof summary> | null>(null);
	let attempt = $state.raw<Scorecard | undefined>(undefined);
	// The recorder plays on the shell's loop: about three simulated seconds a second at 1×, as before.
	const pace = new PaceClock();
	const live: LiveModel = {
		active: () => running && !sim.done,
		pace: () => 1000 / 350,
		traffic: () => sim.traffic,
		busy: () => true,
		now: () => sim.now,
		advance(target) {
			const seconds = sim.time;
			sim.advanceTo(target);
			if (sim.time !== seconds) settle();
			return sim.now;
		},
		changed() {},
	};
	const view = $derived.by(() => {
		rev;
		return {
			time: sim.time, dashboard: sim.dashboard,
			done: sim.done,
			result: sim.result,
			phases: sim.phases,
			frames: sim.frames.slice(),
		};
	});
	const shown = $derived(inspected < 0 ? view.frames.length - 1 : inspected),
		frame = $derived(view.frames[shown]);
	const chartValues = $derived.by(() => {
		rev;
		return sim.series(series);
	});
	function summary() {
		return { ...sim.result, design: { ...sim.design } };
	}
	function reset(remember = true) {
		if (remember && sim.done) previous = summary();
		running = false;
		inspected = -1;
		attempt = undefined;
		sim = new IncidentTrial(brief, design, seed);
		pace.reset();
		rev++;
	}
	function recordAttempt(log?: RunLog) {
		if (attempt || !sim.done) return;
		const result = sim.result;
		attempt = {
			log, scenario: 'incidents', stage: brief.id, passed: result.passed,
			workload: brief.name + ' · Forecast ' + seed + ' · ' + sim.duration + ' s',
			design: brief.dials.map(d => d.label + ' ' + (d.options?.[sim.design[d.key]] ?? sim.design[d.key])).join(' · '),
			rows: [
				...brief.recipe.promises.map((promise, index) =>
					countMetric('promise-' + index, promise.label, result.achieved[index], result.offered[index])),
				...result.continuity.map(item => ({
					id: 'blackout-' + item.promise, label: 'Longest total interruption',
					value: item.longest + ' / ' + item.allowed + ' s allowed',
				})),
				{ id: 'lease', label: 'Lease', value: result.cost + ' / ' + brief.budget, unit: '$/hr' },
				{ id: 'granularity', label: 'Measurement interval', value: 'One second per recorder sample' },
			],
		};
		attempt = finishRun(attempt) ?? attempt;
	}
	let measuring = $state(false);
	function* measure(_opener: HTMLButtonElement, record: RunRecorder) {
		const saved = { sim, seed, attempt, inspected };
		const trial = new IncidentTrial(brief, design, record.log.seed);
		const monitor = new MonitorTransitions();
		let complete = false;
		try {
			measuring = true; seed = record.log.seed; sim = trial; inspected = -1; attempt = undefined;
			while (!trial.done) {
				trial.tick(); rev++;
				const result = trial.result;
				const events = monitor.read(trial.dashboard);
				yield { stage: trial.frames.at(-1)?.phase || brief.name, elapsed: trial.time, total: trial.duration, events,
					goals: brief.recipe.promises.map((p,i) => goalReading('promise-' + i, p.label, result.scores[i], p.goal, '%')) };
			}
			record.log.cases[0].passed = trial.result.passed;
			recordAttempt(record.log); panel = 'Results'; complete = true;
		} finally {
			measuring = false;
			if (!complete) { sim = saved.sim; seed = saved.seed; attempt = saved.attempt; inspected = saved.inspected; rev++; }
			pace.reset(sim.now);
		}
	}
	function select(b: CaseBrief, updateUrl = true) {
		brief = b;
		series = 'promise-0';
		design = designFor(b, layouts[b.id]);
		previous = null;
		reset(false);
		if (updateUrl) {
			const url = new URL(location.href);
			url.searchParams.set('case', b.id);
			window.history.replaceState(window.history.state, '', url);
		}
	}
	function change(key: string, n: number) {
		design = designFor(brief, { ...design, [key]: n });
		layouts[brief.id] = { ...design };
		reset();
		try {
			localStorage.setItem('moon-incident-designs-v1', JSON.stringify(layouts));
		} catch {}
	}
	/** Plays to the end of the second under way. */
	function step() {
		if (sim.done) reset();
		sim.tick();
		pace.reset(sim.now);
		settle();
	}
	/** Reads the trial after a second has ended, and records the result when it was the last. */
	function settle() {
		inspected = -1;
		rev++;
		if (sim.done) {
			recordAttempt();
			running = false;
			panel = 'Results';
		}
	}
	function finish() {
		if (sim.done) reset();
		sim.finish();
		pace.reset(sim.now);
		running = false;
		settle();
	}
	function play() {
		panel = 'Recorder';
		if (sim.done) reset();
		inspected = -1;
		running = !running;
	}
	function seek(i: number) {
		running = false;
		inspected = i;
	}
	onMount(() => {
		try {
			layouts = JSON.parse(localStorage.getItem('moon-incident-designs-v1') ?? '{}') ?? {};
		} catch {}
		select(
			cases.find((b) => b.id === new URL(location.href).searchParams.get('case')) ?? cases[0],
			false,
		);
	});
</script>

<svelte:head>
	<title>Incident lab · Scale Me to the Moon</title><meta
		name="description"
		content="Replay service failures and compound incidents against your system design."
	/>
</svelte:head>
<div use:pixelDensity class="game-session">
	<GameShell factoryDock={{ result: view.done ? () => { panel = 'Results'; } : undefined }} {measure}
		monitor={view.dashboard} monitorMode={'incidents-' + brief.id}
		inspectMonitor={target => { const [channel, second] = target.split('/'); series = channel; panel = 'Recorder'; seek(Number(second)); }}
		mode="Incident lab"
		title={brief.name}
		state={view.done ? 'Complete' : running ? 'Running' : view.time ? 'Paused' : 'Planning'}
		bind:speed {live} clock={pace} measureClock={() => sim.now}
		views={['Recorder', 'Service design', 'Results']}
		time={view.time + ' / ' + sim.duration + 's'}
		toggle={play}
		stats={[
			{ label: 'Promise', value: view.time ? view.result.scores[0].toFixed(1) : '—', unit: '%' },
			{ label: 'Lease', value: '$' + view.result.cost, unit: '/hr' },
		]}
		bind:active={panel}
		objective={brief.recipe.promises[0].label + ' · target ' + brief.recipe.promises[0].goal + '%'}
		bind:running
		dismiss={() => {
			if (panel === 'Recorder') return false;
			panel = 'Recorder';
			return true;
		}}
		loss={view.time > 0 && !view.done
			? 'The current trial recording will be lost. Your service design is saved.'
			: ''}
		controls="Choose a scenario, adjust Service design, and run the trial. Use the recorder to step through phases. Open Results to compare each customer promise."
	>
		{#snippet runSetup()}
			<PracticeTraffic roles={[sim.userType]} send={(_role,count) => sim.testTraffic(count)} />
			<button
				onclick={() => {
					running = false;
					step();
				}}><PixelIcon name="StepForward" size={14} />Step 1s</button
			>
			<button onclick={finish}><PixelIcon name="FastForward" size={14} />Finish trial</button>
		{/snippet}
		{#snippet menuActions(closeMenu)}
			<label class="case-picker"
				>Incident scenario
				<select
					aria-label="Incident scenario"
					value={brief.id}
					onchange={(e) => {
						const next = cases.find((item) => item.id === e.currentTarget.value);
						if (next) {
							closeMenu(false);
							select(next);
						}
					}}
				>
					{#each cases as item}<option value={item.id}>{item.workload}</option>{/each}
				</select>
			</label>
		{/snippet}
	</GameShell>
	<main class="mode-workspace lab">
		<div class="mode-content">
			{@render labView('Recorder')}
			{#if panel !== 'Recorder'}
				<GameWindow open title={panel === 'Results' ? 'Result' : panel} icon="Activity" size="wide"
					result={panel === 'Results'} dismiss={() => { panel = 'Recorder'; }}>
					{@render labView(panel)}
				</GameWindow>
			{/if}
			{#snippet labView(viewName: string)}

			<p class="brief">{brief.brief}</p>
			{#if brief.recipe.promises.some(promise => promise.maxBlackoutSeconds !== undefined)}
				<p class="brief">Once the incident begins, the service can go at most one second with demand and no public replies.</p>
			{/if}

			{#if viewName !== 'Results'}<div class="columns">
					{#if viewName === 'Recorder'}
						<section class="panel rig">
							<div class="panel-title">
								<PixelIcon name="Activity" size={16} />
								<h2>Trial recorder</h2>
								<span class="clock"><PixelIcon name="Clock3" size={14} />{view.time} / {sim.duration}s</span>
							</div>
							<div class="inside">
								<div class="forecast">
									Forecast {seed}{#each sim.schedule.filter(event => !measuring || event.second < sim.time) as e}
										· {e.name} at {e.second}s{/each}
									<button
										class="text-action"
										onclick={() => {
											seed = newSeed();
											previous = null;
											reset(false);
										}}
									>
										New forecast
									</button>
								</div>
								<h3 tabindex="-1" data-monitor-evidence>{frame ? frame.phase : 'Awaiting traffic'}</h3>
								<div class="stages">
									{#each sim.circuit.monitors as panel}{@const piece =
											panel.monitor}{@const status = frame?.stages[panel.id]}
										<div class:impaired={status && !status.up}>
											<MachineBadge kind={piece.art} />
											<div>
												<strong>{piece.name}</strong><small>{status?.detail ?? piece.idle}</small>
											</div>
										</div>{/each}
								</div>
								<div class="chart-label">
									<label>
										Recorder channel <select aria-label="Recorder channel" bind:value={series}>
											{#each sim.channels as channel}<option value={channel.id}>
													{channel.label}
												</option>{/each}
										</select>
									</label>
								</div>

								<div class="chart">
									<Plot
										values={chartValues}
										high={sim.channels.find((c) => c.id === series)?.percent
											? 100
											: Math.max(1, ...chartValues)}
										large
									/>
								</div>
								{#if view.time}<label class="scrub">
										Inspect second {shown}
										<input
											aria-label="Inspect recorded second"
											type="range"
											min="0"
											max={view.time - 1}
											value={shown}
											oninput={(e) => seek(+e.currentTarget.value)}
										/>
									</label>
									<div class="phasebar">
										{#each view.phases as p}<button onclick={() => seek(p.second)}>
												{p.second}s · {p.label}
											</button>{/each}
									</div>{/if}
								{#if frame && brief.id === 'backbone'}
									<p class="sample" aria-label="Reader path at second {shown}">
										At {shown}s · {frame.measures[0].offered} readers arrived ·
										{frame.measures[0].achieved} had an address ·
										{frame.measures[1].achieved} received a feed page
									</p>
								{:else if frame}<p class="sample">
										At {shown}s{#each brief.recipe.promises as m, i}
											· {m.counter ?? m.label}
											{frame.measures[i].achieved}{m.counter
												? ''
												: '/' +
													frame.measures[i].offered}{/each}{#each brief.recipe.gauges ?? [] as g}
											· {g.label} {frame.gauges[g.signal]}{/each}
									</p>{/if}
							</div>
						</section>{:else}
						<section class="panel">
							<div class="panel-title">
								<h2>Service design</h2>
								<b class:over={view.result.cost > brief.budget}>
									${view.result.cost} / ${brief.budget} per hour
								</b>
							</div>
							<div class="inside knobs">
								{#each brief.dials as d}<div class="dial-help">
										<span>
											<strong>{#if d.detail}<HelpTip label={d.label} text={d.detail} />{:else}{d.label}{/if}</strong>{#if !d.options}<b>{design[d.key]} {d.unit}</b>{/if}
										</span>
										{#if d.options}<select
												aria-label={d.label}
												value={design[d.key]}
												onchange={(e) => change(d.key, +e.currentTarget.value)}
											>
												{#each d.options as option, i}<option value={i}>{option}</option>{/each}
											</select>{:else}<input
												aria-label={d.label}
												type="range"
												min={d.min ?? 0}
												max={d.max}
												step={d.step}
												value={design[d.key]}
												oninput={(e) => change(d.key, +e.currentTarget.value)}
											/>{/if}
										{#if d.price}<small>${d.price} per {d.step} {d.unit}</small>{/if}
									</div>{/each}
								<button class="text-action" onclick={() => reset()}>
									<PixelIcon name="RotateCcw" size={13} />Restart this forecast
								</button>
							</div>
						</section>
					{/if}
				</div>{:else}
				<section class="panel report">
					<div class="panel-title">
						<h2>Customer promises</h2>
						<b>
							{view.done
								? view.result.passed
									? 'Scenario complete'
									: 'Scenario failed'
								: 'Measured through ' + view.time + 's'}
						</b>
					</div>
					<div class="scores">
						{#each brief.recipe.promises as m, i}<div>
								<small>{m.label}</small><strong>
									{view.time ? view.result.scores[i].toFixed(1) + '%' : '—'}
								</strong><span>
										{view.result.achieved[i]} / {view.result.offered[i]} · target ≥ {m.goal}%
								</span>
									{#if m.maxBlackoutSeconds !== undefined}
										<span>Longest total interruption {view.result.continuity.find(item => item.promise === i)?.longest ?? 0}s · up to {m.maxBlackoutSeconds}s allowed</span>
									{/if}
							</div>{/each}
					</div>
					{#if previous}<div class="previous">
							<strong>Previous design · same forecast</strong><span>
								{previous.scores.map((s) => s.toFixed(1) + '%').join(' / ')} · ${previous.cost}/hr
							</span><small>
								{brief.dials
									.map(
										(d) =>
											d.label +
											' ' +
											(d.options?.[previous!.design[d.key]] ?? previous!.design[d.key]),
									)
									.join(' · ')}
							</small>
						</div>{/if}
				</section>
				<ScenarioScorecard card={attempt} scenario="incidents" stage={brief.id} />
				<details class="panel research">
					<summary>{brief.incident}</summary>
					<p>{brief.finding}</p>
					<p><strong>Game assumptions.</strong> {brief.assumptions}</p>
					<div>
						<a href={brief.source} target="_blank" rel="noreferrer">
							Operator’s incident report <PixelIcon name="ArrowUpRight" size={14} />
						</a>{#if brief.additionalSource}<a
								href={brief.additionalSource.url}
								target="_blank"
								rel="noreferrer"
							>
								{brief.additionalSource.label}<PixelIcon name="ArrowUpRight" size={14} />
							</a>{/if}<a href={brief.prompt} target="_blank" rel="noreferrer">
							Interview problem <PixelIcon name="ArrowUpRight" size={14} />
						</a>
					</div>
				</details>
			{/if}
		{/snippet}</div>
	</main>
</div>

<style>
	.dial-help { display: grid; gap: 4px; }
	.lab .columns {
		grid-template-columns: minmax(0, 1fr);
	}

	.brief,
	.inside p,
	.research p,
	.forecast,
	.sample {
		color: var(--muted);
		line-height: 1.55;
	}
	.clock,
	.text-action,
	.research a {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}

	.case-picker {
		display: grid;
		gap: 5px;
		font: 12px var(--body);
		color: var(--muted);
		margin-top: 12px;
	}
	.case-picker select {
		background-color: var(--base);
		color: var(--ink);
		padding: 10px;
		padding-inline-end: var(--ui-select-arrow);
		border: 1px solid var(--edge);
	}
	.phasebar button {
		background: var(--panel);
		border: 1px solid var(--edge);
		padding: 9px 15px;
		border-radius: 4px;
	}
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(300px, 1fr);
		gap: 16px;
	}
	.inside,
	.scores,
	.research,
	.previous {
		padding: 18px;
	}
	.panel-title b,
	.clock {
		margin-left: auto;
		font: 12px var(--mono);
	}
	.panel-title .over,
	.impaired strong {
		color: #f3ae91;
	}
	.phasebar {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.forecast,
	.sample,
	.chart-label,
	.scrub {
		font-size: 12px;
	}
	.forecast {
		margin: 12px 0 20px;
	}
	.text-action,
	.research a {
		background: transparent;
		color: #eabb93;
		padding: 2px 4px;
	}
	.inside h3 {
		font-size: 19px;
		margin: 0 0 12px;
	}
	.stages {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
	}

	.knobs select,
	.chart-label select {
		background-color: var(--base);
		color: var(--ink);
		padding: 5px;
		padding-inline-end: var(--ui-select-arrow);
		border: 1px solid var(--edge);
		margin: 5px 0;
		border-radius: 3px;
		max-width: 100%;
	}
	.stages > div {
		display: flex;
		align-items: center;
		gap: 8px;
		border-left: 3px solid var(--lunar-muted);
		background: var(--lunar-raised);
		padding: 9px;
	}
	.stages .impaired {
		border-color: #d88e67;
	}
	.stages small,
	.knobs small,
	.scores span,
	.previous small {
		display: block;
		color: var(--muted);
		line-height: 1.5;
	}
	.chart-label {
		margin: 18px 0 5px;
	}
	.chart {
		height: 55px;
		border: 1px solid var(--edge);
	}
	.scrub,
	.knobs .dial-help > span,
	.scores {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.scrub {
		margin: 10px 0;
	}
	.scrub input {
		flex: 1;
		min-width: 0;
	}
	.phasebar button {
		font-size: 11px;
		padding: 4px 6px;
	}
	.sample {
		margin-top: 8px;
	}
	.knobs {
		display: grid;
		gap: 15px;
	}
	.knobs .dial-help > span {
		justify-content: space-between;
	}
	.knobs .dial-help b {
		font: 12px var(--mono);
		color: var(--orange);
	}
	.knobs input {
		width: 100%;
		margin: 9px 0;
		accent-color: var(--orange);
	}
	.report,
	.research {
		margin-top: 16px;
	}
	.scores {
		gap: clamp(20px, 6vw, 80px);
	}
	.scores strong {
		display: block;
		font: 26px var(--mono);
		margin: 3px 0;
	}
	.previous {
		border-top: 1px solid var(--edge);
	}
	.previous span {
		margin-left: 12px;
	}
	.research summary {
		cursor: pointer;
		font-weight: 600;
	}
	.research p {
		margin-top: 9px;
		max-width: 90ch;
	}
	.research a {
		margin: 8px 16px 0 0;
	}
	.clock {
		font-size: 12px;
	}
	@media (max-width: 760px) {
		.columns {
			grid-template-columns: 1fr;
		}
		.scores {
			align-items: start;
		}

		.stages {
			grid-template-columns: 1fr 1fr;
		}
		.scores > div {
			flex: 1;
		}
	}
</style>
