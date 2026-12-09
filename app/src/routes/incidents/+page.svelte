<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Activity,
		ArrowLeft,
		ArrowUpRight,
		Clock3,
		FastForward,
		Pause,
		Play,
		RotateCcw,
		StepForward,
	} from 'lucide-svelte';
	import { cases, designFor, type CaseBrief, type Design } from '$lib/factory/cases/catalog';
	import { IncidentTrial } from '$lib/factory/cases/trial';
	import { newSeed } from '$lib/factory/incidents';
	import Plot from '$lib/factory/Plot.svelte';
	import '../factory.css';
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
	const view = $derived.by(() => {
		rev;
		return {
			time: sim.time,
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
		sim = new IncidentTrial(brief, design, seed);
		rev++;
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
	function step() {
		if (sim.done) reset();
		inspected = -1;
		sim.tick();
		rev++;
		if (sim.done) running = false;
	}
	function finish() {
		if (sim.done) reset();
		sim.finish();
		running = false;
		inspected = -1;
		rev++;
	}
	function play() {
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
		const timer = setInterval(() => {
			if (running) step();
		}, 350);
		return () => clearInterval(timer);
	});
</script>

<svelte:head>
	<title>Incident lab · Scale Me to the Moon</title><meta
		name="description"
		content="Replay service failures and compound incidents against your system design."
	/>
</svelte:head>
<header class="mast">
	<a class="brand" href="/">
		<img src="/machines/mark.png" alt="" /><strong>Scale Me to the Moon</strong>
	</a><a class="back" href="/?desk=contracts"><ArrowLeft size={15} />Contracts</a><a
		class="back"
		href="/sandbox"
	>
		Sandbox
	</a>
</header>
<main class="lab">
	<div class="eyebrow"><span class="bar"></span> Incident lab</div>
	<h1>{brief.name}</h1>
	<p class="brief">{brief.brief}</p>
	<nav aria-label="Incident scenarios">
		{#each cases as b}<button
				class:chosen={brief.id === b.id}
				aria-pressed={brief.id === b.id}
				onclick={() => select(b)}
			>
				{b.workload}
			</button>{/each}
	</nav>
	<div class="columns">
		<section class="panel rig">
			<div class="panel-title">
				<Activity size={16} />
				<h2>Trial recorder</h2>
				<span class="clock"><Clock3 size={14} />{view.time} / {sim.duration}s</span>
			</div>
			<div class="inside">
				<div class="runbar">
					<button class="primary" onclick={play}>
						{#if running}<Pause size={14} />Pause{:else}<Play size={14} />{view.done
								? 'Replay'
								: 'Run trial'}{/if}
					</button>
					<button
						class="secondary"
						onclick={() => {
							running = false;
							step();
						}}
					>
						<StepForward size={14} />Step 1s
					</button><button class="secondary" onclick={finish}>
						<FastForward size={14} />Finish trial
					</button>
				</div>
				<div class="forecast">
					Forecast {seed}{#each sim.schedule as e}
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
				<h3>{frame ? frame.phase : 'Awaiting traffic'}</h3>
				<div class="stages">
					{#each sim.circuit.monitors as panel}{@const piece = panel.monitor}{@const status =
							frame?.stages[panel.id]}
						<div class:impaired={status && !status.up}>
							<img alt="" src={'/machines/' + piece.art + '.png'} />
							<div><strong>{piece.name}</strong><small>{status?.detail ?? piece.idle}</small></div>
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
				{#if frame}<p class="sample">
						At {shown}s{#each brief.recipe.promises as m, i}
							· {m.counter ?? m.label}
							{frame.measures[i].achieved}{m.counter
								? ''
								: '/' + frame.measures[i].offered}{/each}{#each brief.recipe.gauges ?? [] as g}
							· {g.label} {frame.gauges[g.signal]}{/each}
					</p>{/if}
			</div>
		</section>
		<section class="panel">
			<div class="panel-title">
				<h2>Service design</h2>
				<b class:over={view.result.cost > brief.budget}>
					${view.result.cost} / ${brief.budget} per hour
				</b>
			</div>
			<div class="inside knobs">
				{#each brief.dials as d}<label>
						<span>
							<strong>{d.label}</strong>{#if !d.options}<b>{design[d.key]} {d.unit}</b>{/if}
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
						<small>
							{d.detail}
							{d.price ? '$' + d.price + ' per ' + d.step + ' ' + d.unit + '.' : ''}
						</small>
					</label>{/each}
				<button class="text-action" onclick={() => reset()}>
					<RotateCcw size={13} />Restart this forecast
				</button>
			</div>
		</section>
	</div>
	<section class="panel report">
		<div class="panel-title">
			<h2>Customer promises</h2>
			<b>
				{view.done
					? view.result.passed
						? 'Contract met'
						: 'Contract missed'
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
				</div>{/each}
		</div>
		{#if previous}<div class="previous">
				<strong>Previous design · same forecast</strong><span>
					{previous.scores.map((s) => s.toFixed(1) + '%').join(' / ')} · ${previous.cost}/hr
				</span><small>
					{brief.dials
						.map(
							(d) =>
								d.label + ' ' + (d.options?.[previous!.design[d.key]] ?? previous!.design[d.key]),
						)
						.join(' · ')}
				</small>
			</div>{/if}
	</section>
	<details class="panel research">
		<summary>{brief.incident}</summary>
		<p>{brief.finding}</p>
		<p><strong>Game assumptions.</strong> {brief.assumptions}</p>
		<div>
			<a href={brief.source} target="_blank" rel="noreferrer">
				Operator’s incident report <ArrowUpRight size={14} />
			</a>{#if brief.additionalSource}<a
					href={brief.additionalSource.url}
					target="_blank"
					rel="noreferrer"
				>
					{brief.additionalSource.label}<ArrowUpRight size={14} />
				</a>{/if}<a href={brief.prompt} target="_blank" rel="noreferrer">
				Interview problem <ArrowUpRight size={14} />
			</a>
		</div>
	</details>
</main>

<style>
	.lab {
		max-width: 1280px;
		padding-bottom: 40px;
	}
	.lab h1 {
		font-size: clamp(30px, 4vw, 48px);
		letter-spacing: -0.045em;
		margin: 8px 0;
	}
	.brief,
	.inside p,
	.research p,
	.forecast,
	.sample {
		color: var(--muted);
		line-height: 1.55;
	}
	.back,
	.runbar,
	.clock,
	.text-action,
	.research a {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.back {
		color: var(--muted);
	}
	nav {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		margin: 21px 0;
	}
	nav button,
	.phasebar button {
		background: var(--panel);
		border: 1px solid var(--edge);
		padding: 9px 15px;
		border-radius: 4px;
	}
	.chosen {
		color: var(--orange);
		border-color: var(--orange);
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
	.runbar,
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
	.stages img {
		width: 38px;
		height: 38px;
		object-fit: contain;
		image-rendering: pixelated;
		flex-shrink: 0;
	}
	.knobs select,
	.chart-label select {
		background: var(--base);
		color: var(--ink);
		padding: 5px;
		border: 1px solid var(--edge);
		margin: 5px 0;
		border-radius: 3px;
		max-width: 100%;
	}
	.stages > div {
		display: flex;
		align-items: center;
		gap: 8px;
		border-left: 3px solid #91bd9c;
		background: #2a3234;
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
	.knobs label span,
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
	.knobs label span {
		justify-content: space-between;
	}
	.knobs label b {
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
		.mast {
			height: auto;
			min-height: 62px;
			flex-wrap: wrap;
			gap: 12px;
			padding-block: 10px;
		}
		.stages {
			grid-template-columns: 1fr 1fr;
		}
		.scores > div {
			flex: 1;
		}
		.brand strong {
			font-size: 16px;
		}
		.runbar button {
			padding-inline: 8px;
		}
	}
</style>
