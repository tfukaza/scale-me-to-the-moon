<script lang="ts">
	import ClientInspector from '$lib/ui/ClientInspector.svelte';
	import { diagramFloor } from '$lib/campaign/diagram-floor';
	import PreviewFloor from '../PreviewFloor.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { end, intervals, observe } from './study';

	let interval = $state(1200);
	let linked = $state(true);
	let selection = $state<string>();
	let cursor = $state(end);
	const replay = $derived(observe(interval, linked, end));
	const sample = $derived(cursor === end ? replay : observe(interval, linked, cursor));
	const pilot = $derived.by(() => {
		const selected = sample.people.findIndex(p => p.id === selection && p.mood !== 'idle');
		if (selected >= 0) return selected;
		return Math.max(0, sample.people.findIndex(p => p.mood === 'waiting' || p.mood === 'concerned'));
	});
	const person = $derived(sample.people[pilot]);
	const trace = $derived(replay.people[pilot]);
	const reply = $derived(person.checks.at(-1));
	// advanceTo excludes the boundary. Stop at the first whole millisecond
	// that includes this reply, while still showing its exact delivery time.
	const after = (at: number) => Math.min(end, Math.floor(at) + 1);
	const previous = $derived(trace.checks.findLast(check => after(check.at) < cursor));
	const next = $derived(trace.checks.find(check => after(check.at) > cursor));
	const status = (s: string) => s === 'Completed' ? 'Done' : s;
	const ms = (at: number) => Number(at.toFixed(2)).toLocaleString('en-US') + ' ms';
	const position = (at: number) => (100 * at / end) + '%';
	// Keep the scale fixed while scrubbing. The two pilots share this installation.
	let viewport = $state(1024);
	const size = $derived(viewport < 820 ? 224 : viewport < 930 ? 256 : 288);
	const floor = $derived(diagramFloor({
		description: 'Blueprint preview service',
		platforms: [{ x: 0, y: 0, width: size, height: size }],
		nodes: [
			{ id: 'api', label: 'Server', tool: 'app', x: 48, y: size - 48 },
			{ id: 'queue', label: 'Queue', tool: 'queue', x: 48, y: 48 },
			{ id: 'work', label: 'Worker', tool: 'worker', x: size - 48, y: 48 },
			{ id: 'db', label: 'Database', tool: 'db', x: size - 48, y: size - 48 },
		],
		routes: [
			{ label: 'Prepare preview', path: linked ? ['api', 'queue', 'work', 'db'] : ['api', 'queue', 'work'] },
			{ label: 'Check progress', path: ['api', 'db'] },
		],
	}, 0));
</script>

<svelte:head>
	<title>Is my preview ready? · Blueprint library</title>
	<meta name="robots" content="noindex" />
</svelte:head>
<svelte:window bind:innerWidth={viewport} />

<main use:pixelDensity>
	<article>
		<header>
			<nav><a href="/preview/blueprint-library">← Blueprint library</a>
				<a href="/preview/blueprint-library/newsletter">Newsletter →</a></nav>
			<h1>Is my preview ready?</h1>
			<p>Each pilot orders one blueprint preview. Every status check (GET) asks about the same job.</p>
		</header>

		<div class="stage">
			<div class="desk">
				<ClientInspector people={sample.people} bind:selection />
				<section class="controls" aria-label="Service settings">
					<div class="setting">
						<span>Check every</span>
						<div role="group" aria-label="Status check interval">
							{#each intervals as delay}
								<button aria-pressed={interval === delay} onclick={() => interval = delay}>
									{delay >= 1000 ? delay / 1000 + ' s' : delay + ' ms'}
								</button>
							{/each}
						</div>
					</div>
					<div class="setting">
						<span>Worker reports to database</span>
						<button role="switch" aria-checked={linked} aria-label="Worker reports to database"
							onclick={() => linked = !linked}><i></i>{linked ? 'On' : 'Off'}</button>
					</div>
				</section>
			</div>

			<div class="scene" role="img" aria-label={'The server queues previews and reads status from the database. Worker reporting is ' + (linked ? 'on.' : 'off.')}>
				<PreviewFloor {floor}>
					{#each floor.nodes as node}
						<span class="plate" data-node={node.id}
							style:left={'calc(' + (node.x - floor.frame.left) + ' * var(--pitch))'}
							style:top={'calc(' + (node.y - floor.frame.top + (node.id === 'queue' ? -104 : 47)) + ' * var(--pitch))'}>
							{#if node.id === 'work'}Worker{#if person.ready !== undefined}<b>✓</b>{/if}
							{:else if node.id === 'db'}Database{#if person.published !== undefined}<b>✓</b>{/if}
							{:else}{node.id === 'api' ? 'Server' : 'Queue'}{/if}
						</span>
					{/each}
				</PreviewFloor>
			</div>
		</div>

		<section class="timeline" aria-label="Preview timeline">
			<div class="top">
				<h2>Service trace · {person.name} · {person.polls} {person.polls === 1 ? 'GET' : 'GETs'}</h2>
				<output>{ms(sample.now)}</output>
			</div>
			<div class="chart" style:--cursor={position(sample.now)}>
				{#each [
					{ label: 'Worker done', at: person.ready },
					{ label: 'Done saved', at: person.published },
					{ label: 'Saw Done', at: person.seen },
				] as lane, i}
					<span class="label">{lane.label}</span>
					<div class="track">
						{#if i === 2}
							{#if person.ready !== undefined}
								<span class="wait" style:left={position(person.ready)}
									style:right={position(end - (person.seen ?? sample.now))}></span>
							{/if}
							{#each person.checks as check}
								<i class="check" class:failed={check.state === '503' || check.state === '404'}
									style:left={position(check.at)} title={status(check.state) + ' at ' + ms(check.at)}></i>
							{/each}
						{/if}
						{#if lane.at !== undefined}
							<i class="hit" style:left={position(lane.at)}></i>
						{/if}
					</div>
					<span class="time" class:done={lane.at !== undefined}>
						{lane.at !== undefined ? ms(lane.at) : cursor === end ? 'No' : '—'}
					</span>
				{/each}
				<span>0 ms</span>
				<input type="range" aria-label="Replay time" min="0" max={end} step="1" bind:value={cursor}
					aria-valuetext={ms(sample.now)} />
				<span class="time">{end / 1000} s</span>
			</div>
			<footer>
				<p>
					{#if reply}Last GET · {status(reply.state)} at {ms(reply.at)}{:else}No status replies yet{/if}
					{#if person.lag !== undefined}
						<small>{ms(person.lag)} after the worker finished</small>
					{:else if person.ready !== undefined}
						<small>{person.name} hasn’t seen Done yet.</small>
					{/if}
				</p>
				<nav aria-label="Replay controls">
					<button onclick={() => cursor = 0} disabled={cursor === 0}>Start</button>
					<button onclick={() => { if (previous) cursor = after(previous.at); }} disabled={!previous} aria-label="Previous reply" title="Previous reply">‹</button>
					<button onclick={() => { if (next) cursor = after(next.at); }} disabled={!next} aria-label="Next reply" title="Next reply">›</button>
					<button onclick={() => { if (trace.ready !== undefined) cursor = after(trace.ready); }} disabled={trace.ready === undefined}>Worker done</button>
					<button onclick={() => cursor = end} disabled={cursor === end}>End</button>
				</nav>
			</footer>
		</section>
	</article>
</main>

<style>
	:global(body) { margin: 0; background: var(--lunar-night); }
	main {
		--art-unit: 1px;
		--physical-pixel: 1px;
		--fit: min(1.2px, .105vw);
		--pitch: max(var(--physical-pixel), min(var(--art-unit), round(down, var(--fit), var(--physical-pixel))));
		display: grid;
		place-items: center;
		min-height: 100svh;
		background: #0d1821 url('/orbital-sky.webp') 0 0 / calc(960 * var(--pitch)) calc(640 * var(--pitch));
		color: var(--lunar-text);
		font: var(--game-reading);
		image-rendering: pixelated;
	}
	article { width: min(960px, 94vw); padding-block: 16px; }
	h1, h2, p { margin: 0; font-weight: 400; }
	a, .setting, .chart, footer { font: var(--game-label); }
	a { display: inline-block; color: var(--lunar-muted); text-decoration: none; padding-block: 8px; }
	a:hover { color: var(--lunar-light); }
	header nav { justify-content: space-between; }
	h1 { font-size: clamp(22px, 4vw, 34px); line-height: 1.25; margin-bottom: 5px; color: var(--lunar-sand); }
	h2 { font: var(--game-reading); color: var(--lunar-light); }
	.stage { display: grid; grid-template-columns: minmax(370px, 43%) 1fr; align-items: center; margin: 14px 0; }
	.timeline { background: var(--lunar-inset); border: 1px solid var(--lunar-edge); }
	nav, footer, .top, .setting, .setting div { display: flex; align-items: center; gap: 6px; }
	button {
		font: inherit; color: var(--lunar-light); background: var(--lunar-raised); border: 1px solid var(--lunar-edge);
		min-height: 40px; padding: 7px 11px; cursor: pointer; white-space: nowrap;
	}
	:is(button:enabled, a):hover, :focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: 1px; z-index: 1; }
	button:disabled { cursor: default; opacity: .46; }
	.setting, footer, .top { justify-content: space-between; }
	output { color: var(--lunar-amber); }
	.controls { background: var(--lunar-panel); padding: 11px 15px; margin-top: 12px; border: 1px solid var(--lunar-edge); }
	.setting + .setting { margin-top: 8px; }
	.setting button[aria-pressed=true] { background: #493b2f; border-color: var(--lunar-amber); color: var(--lunar-sand); }
	[role=switch] { display: flex; align-items: center; justify-content: center; gap: 8px; min-width: 82px; }
	[role=switch] i { width: 10px; height: 10px; background: var(--lunar-stone); }
	[role=switch][aria-checked=true] i { background: var(--lunar-mint); }
	.scene { display: flex; justify-content: center; overflow: hidden; padding: 12px 0 0; }
	.plate {
		position: absolute; transform: translate(-50%, -50%); padding: 3px 7px; font: var(--game-label);
		color: var(--lunar-sand); background: var(--lunar-inset); white-space: nowrap;
	}
	b { color: var(--lunar-mint); margin-left: 6px; }
	.timeline { padding: 14px 18px; }
	.chart {
		display: grid; grid-template-columns: 124px 1fr 111px; align-items: center; margin: 7px 0;
		grid-auto-rows: 29px; color: var(--lunar-muted);
	}
	.track {
		height: 100%; position: relative;
		background: repeating-linear-gradient(to right, var(--lunar-track) 0 1px, transparent 1px calc(100% / 9));
	}
	.track::before, .track::after { content: ''; position: absolute; }
	.track::before { top: calc(50% - 1px); width: 100%; height: 2px; background: var(--lunar-edge); }
	.track::after { left: var(--cursor); width: 1px; height: 100%; background: var(--lunar-sand); }
	.track i { position: absolute; top: 50%; transform: translate(-50%, -50%); z-index: 1; }
	.check { background: var(--lunar-cyan); width: 3px; height: 10px; }
	.check.failed { background: var(--lunar-coral); height: 16px; }
	.wait { position: absolute; inset-block: 25%; background: #a27e4759; border-inline: 1px solid var(--lunar-amber); }
	.hit { width: 11px; height: 11px; background: var(--lunar-mint); border: 2px solid var(--lunar-inset); }
	.time { text-align: right; }
	.done { color: var(--lunar-mint); }
	input { height: 28px; width: calc(100% + 16px); margin: 0 -8px; cursor: pointer; accent-color: var(--lunar-amber); }
	footer { border-top: 1px solid var(--lunar-track); padding-top: 10px; }
	footer button { min-width: 40px; }
	footer p { color: var(--lunar-sand); min-height: 2.7em; }
	small { display: block; color: var(--lunar-amber); font-size: inherit; }
	@media (max-width: 980px) {
		.setting button { padding-inline: 7px; }
		.stage { grid-template-columns: 360px 1fr; }
	}
	@media (max-width: 819px) {
		main { --fit: min(.88px, .23vw); font: var(--game-label); }
		article { width: min(580px, 96vw); padding-block: 2px 5px; }
		a { padding-block: 6px; }
		.stage { grid-template-columns: 1fr; margin: 6px 0; }
		.scene { grid-row: 1; margin: 0 auto calc(-12 * var(--pitch)); width: 100%; max-width: 96vw; padding-top: 8px; }
		.desk { position: relative; }
		.setting, .chart, footer, .plate { font-size: 12px; }
		.setting div, footer nav { gap: 4px; }
		.controls, .timeline { padding: 6px 9px; }
		.setting + .setting { margin-top: 5px; }
		.controls button, footer button { padding: 6px 8px; min-height: 42px; }
		.chart { grid-template-columns: 105px 1fr 92px; grid-auto-rows: 24px; margin: 2px 0; }
		footer { flex-direction: column; align-items: stretch; padding-top: 6px; gap: 4px; }
		footer nav { justify-content: space-between; }
	}
	@media (max-width: 374px) {
		.controls, .timeline { padding: 7px; }
		.controls button, footer button { padding-inline: 5px; }
		.setting, .chart, footer, .plate { font-size: 11px; }
		.chart { grid-template-columns: 89px 1fr 80px; }
	}
</style>
