<script lang="ts">
	import { onMount } from 'svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { PaceClock, webTiming } from '$lib/game/pace';
	import type { Grid } from '$lib/game/resources/module-grid';
	import { gridCursor } from '$lib/pallet/works/grid-reads';
	import ProgramFloor from '$lib/pallet/works/ProgramFloor.svelte';
	import { AnimationFrames } from '$lib/ui/animation-frames';
	import { fault, initial, limit, measure, patterns, stock, tickets, width } from './study';

	const clock = new PaceClock();
	let ready = $state(false);
	let resetKey = $state(0);
	let labels = $state(false);
	let grid = $state.raw<Grid>(initial);
	let history = $state.raw<Grid[]>([]);
	const service = (id?: string) => id === 'redis' ? 'Redis' : id === 'postgres' ? 'Postgres' : 'Call';
	let sample = $state(1);
	let rush = $state(true);
	let slow = $state(true);
	let playing = $state(false);
	let reduced = $state(false);
	let now = $state(0);
	const trial = $derived(measure(grid, rush));
	const receipt = $derived(trial.receipts[sample]);
	const trace = $derived(receipt.trace);
	const cursor = $derived(gridCursor(trace, now));
	const traces = $derived(rush ? trial.receipts.map(r => r.trace) : [trace]);
	const end = $derived(rush ? trial.end : trace.end);
	const stops = $derived(rush ? trial.stops : receipt.stops);
	const done = $derived(now >= end);
	const finished = $derived(now >= trace.end);
	const current = $derived(finished ? trace.steps.at(-1)?.index : cursor.step?.index);
	const label = (block: Grid[number]) => block?.kind === 'read' ? service(block.source)
		: block?.kind === 'filter' ? (block.match ?? 'Any pipe') + '?'
		: block ? stock.find(s => s.block?.kind === block.kind)?.label : 'Vacant';
	const message = $derived.by(() => {
		const { phase, step, call } = cursor;
		const source = service(call?.source);
		switch (phase) {
			case 'upcoming': return tickets[sample].name + ' arrives at ' + trace.at + ' ms.';
			case 'arrival': return 'A ticket arrives at Node.js.';
			case 'queued': return 'Waiting for the intake to clear.';
			case 'cpu': return 'Waiting for the Node.js CPU.';
			case 'disk': return 'Waiting for ' + source + ' to finish another read.';
			case 'lift': return 'Waiting below the return lift.';
			case 'blocked': return 'The next machine is still occupied.';
			case 'local': {
				const block = grid[step!.index];
				if (block?.kind === 'filter') return block.match ? 'Checking for a ' + block.match.toLowerCase() + ' pipe.' : 'Checking for a pipe on the pallet.';
				return call ? 'Lowering the ticket for ' + source + '.' : label(block) + ' takes the pallet.';
			}
			case 'send': return 'Sending the lookup to ' + source + '.';
			case 'read': return source + ' is checking the address.';
			case 'return': return source + ' is sending a result back.';
			case 'resume': return source + (call?.value !== undefined ? ' found a ' + call.value.toLowerCase() + ' pipe.' : ' missed. The ticket keeps its address.');
			case 'delivery': return 'Sending the answer to ' + tickets[sample].name + '.';
			case 'done': return trace.stop ? fault[trace.stop] : (trace.empty ? 'No record' : trace.value + ' pipe') +
				' delivered in ' + (trace.end - trace.at) + ' ms.';
		}
	});
	function seek(t: number) {
		playing = false;
		clock.reset(t);
		now = t;
	}
	function replay(i: number) {
		sample = i;
		seek(reduced ? end : 0);
		playing = !reduced;
	}
	function setRush(together: boolean) {
		rush = together;
		replay(sample);
	}
	function follow(i: number) {
		if (rush) sample = i;
		else replay(i);
	}
	function toggle() {
		if (done) seek(0);
		playing = !playing;
	}
	onMount(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		function update() {
			reduced = media.matches;
			if (reduced) playing = false;
		}
		update();
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	});
	$effect(() => {
		if (!playing || !ready) return;
		const frames = new AnimationFrames();
		let handle = requestAnimationFrame(tick);
		function tick(t: number) {
			if (frames.sample(t) !== undefined) {
				clock.advance(frames.elapsedMs, webTiming.pace, slow ? 0.5 : 1, true);
				clock.hold(end);
				now = clock.playhead;
				if (now >= end) { playing = false; return; }
			}
			handle = requestAnimationFrame(tick);
		}
		return () => cancelAnimationFrame(handle);
	});

	function edit(next: Grid) {
		if (next.every((b, i) => b === grid[i])) return;
		history = [...history.slice(-31), grid];
		grid = next;
		replay(sample);
	}
	function undo() {
		if (!history.length) return;
		grid = history[history.length - 1];
		history = history.slice(0, -1);
		resetKey++;
		replay(sample);
	}
</script>

<svelte:head>
	<title>Where did the green pipe go? · Node.js workshop</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main use:pixelDensity>
	<article>
		<nav>
			<a href="/preview/blueprint-library">← Pipe library</a>
			<span>Node.js workshop</span>
			<button aria-pressed={labels} onclick={() => labels = !labels}>Labels</button>
			<button disabled={!history.length} onclick={undo}>Undo</button>
			<button onclick={() => { resetKey++; edit(initial); }}>Reset</button>
		</nav>
		<h1>Where did the green pipe go?</h1>
		<p>Bo saved a green pipe. Get all three answers right with at most two Postgres reads.</p>
		<ProgramFloor {grid} {width} {traces} time={now} onedit={edit} {labels} {current}
			{resetKey} failed={finished && !receipt.ok} tools={stock} {patterns}
			onready={() => { ready = true; replay(sample); }}>
			{#snippet aside()}
				<section>
					<div class="legend"><span>○ Found</span><span>□ Miss</span></div>
					<div class="score" class:ok={trial.passed}>
						<span>{trial.correct}/{tickets.length} correct</span>
						<span class:bad={trial.reads > limit.reads}>{trial.reads}/{limit.reads} Postgres reads</span>
					</div>
					<div class="mode" role="group" aria-label="Arrival pattern">
						<button aria-pressed={!rush} onclick={() => setRush(false)}>One at a time</button>
						<button aria-pressed={rush} onclick={() => setRush(true)}>Rush ×{tickets.length}</button>
					</div>
					<div class="tickets" role="group" aria-label="Follow a request">
						{#each tickets as ticket, i}
							{@const visit = trial.receipts[i]}
							<button aria-pressed={i === sample} onclick={() => follow(i)}>
								{#if rush}<span class="when">{visit.trace.at} ms</span>{/if}
								<span class:ok={visit.ok} class:bad={!visit.ok}>{visit.ok ? '✓' : '×'}</span>
								{ticket.name} / {ticket.rocket}
							</button>
						{/each}
					</div>
					<div class="path">
						{#each receipt.path as result, i}
							{#if result.at <= now}
								{#if i}<span class="next">→</span>{/if}<span class:ok={result.found} class:miss={!result.found}>{#if result.source}{service(result.source)} {result.found ? '○ Found' : '□ Miss'}{:else}{result.match ?? 'Any pipe'}? {result.found ? '» Match' : '› Else'}{/if}</span>
							{/if}
						{/each}
					</div>
					<p class="promise">{tickets[sample].name} expects {tickets[sample].expected ? 'a ' + tickets[sample].expected?.toLowerCase() + ' pipe.' : 'no record.'}</p>
					<p aria-live="polite" class="feedback" class:bad={finished && !receipt.ok} class:ok={finished && receipt.ok}>{message}</p>
					<div class="controls">
						<button onclick={toggle}>{playing ? 'Pause' : done ? 'Replay' : 'Play'}</button>
						<button onclick={() => seek(stops.find(t => t > now) ?? 0)}>Step</button>
						<button aria-label="Slow motion" aria-pressed={slow} onclick={() => slow = !slow}>{slow ? '½×' : '1×'}</button>
						<span>{playing ? Math.floor(now) : Number(now.toFixed(2))} ms</span>
					</div>
					<input aria-label="Replay time" type="range" min="0" max={end} step="0.25" value={now}
						oninput={e => seek(e.currentTarget.valueAsNumber)} />
				</section>
			{/snippet}
		</ProgramFloor>
	</article>
</main>

<style>
	:global(body) { margin: 0; background: var(--lunar-night); }
	main {
		--physical-pixel: 1px; --art-unit: 1px;
		--pitch: max(var(--physical-pixel), round(down, min(2.005px, (96vw - 310px) / 400), var(--physical-pixel)));
		background: #101820 url('/orbital-sky.webp') center / calc(960 * var(--pitch)) calc(640 * var(--pitch));
		font: var(--game-reading); color: var(--lunar-light); min-height: 100svh; display: grid; place-items: center;
	}
	article { width: min(96vw, calc(400 * var(--pitch) + 310px)); padding: 8px 0; }
	nav, .controls, .score, .tickets { display: flex; align-items: center; gap: 6px; }
	nav, .legend, section { font: var(--game-label); }
	a, nav span { margin-right: auto; color: var(--lunar-muted); text-decoration: none; }
	a:hover { color: var(--lunar-sand); }
	h1, p { margin: 0; font-weight: 400; }
	h1 { font-size: clamp(20px, 3vw, 31px); color: var(--lunar-sand); }
	button { min-height: 44px; font: var(--game-label); color: var(--lunar-text); background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge); cursor: pointer; padding: 5px 12px; }
	button:hover, button:focus-visible { border-color: var(--lunar-sand); color: var(--lunar-light); }
	button:disabled { opacity: 0.45; cursor: default; }
	button[aria-pressed=true] { border-color: var(--lunar-amber); background: #483a2d; color: var(--lunar-sand); }
	.legend { position: absolute; bottom: 5%; left: 1%; display: grid; gap: 5px; }
	.path { min-height: 2.6em; margin-bottom: 4px; }
	.path span { white-space: nowrap; }
	.next { padding: 0 0.4em; }
	.legend span:first-child, .ok { color: var(--lunar-mint); }
	.miss, .legend span:last-child { color: var(--lunar-amber); }
	.bad { color: var(--lunar-coral); }
	section { padding: 14px; border: 1px solid var(--lunar-edge); background: var(--lunar-inset); }
	.score { justify-content: space-between; }
	.mode { display: flex; gap: 4px; margin-top: 14px; }
	.mode button { flex: 1; padding: 4px; }
	.when { float: right; color: var(--lunar-muted); }
	.tickets { flex-direction: column; margin: 8px 0 14px; }
	.tickets button { text-align: left; width: 100%; }
	.tickets span { margin-right: 8px; }
	.promise { color: var(--lunar-sand); }
	.feedback { min-height: 3em; margin: 6px 0; }
	.controls span { margin-left: auto; }
	input { width: 100%; margin: 4px 0 0; accent-color: var(--lunar-mint); height: 28px; cursor: pointer; }
	@media(max-width: 760px) {
		main { align-items: start; --pitch: max(round(up, 0.75px, var(--physical-pixel)), round(down, min(1.75px, 96vw / 400), var(--physical-pixel))); }
		article { width: min(96vw, max(600px, calc(400 * var(--pitch)))); }
		section { display: grid; grid-template-columns: 1fr auto; gap: 5px; padding: 10px; }
		.tickets { flex-direction: row; margin: 1px 0; }
		.legend { position: static; grid-column: 1 / -1; display: flex; justify-content: center; gap: 1em; }
		.mode { grid-column: 1 / -1; margin-top: 0; }
		.when { display: none; }
		.tickets, .score, input, .path { grid-column: 1 / -1; }
		.tickets button { text-align: center; padding: 4px 2px; }
		.controls { grid-column: 2; grid-row: 6 / span 2; }
		.feedback { min-height: 2.5em; margin: 0; }
		.controls span { width: 48px; text-align: right; }
	}
	@media(max-width: 680px) {
		main, button, nav, section, .legend { font-size: 12px; }
		nav span { display: none; }
		nav button { padding-inline: 6px; }
		nav { gap: 3px; }
		nav, nav button { font-size: 11px; }
		section { padding: 8px; }
		.controls { grid-column: 1 / -1; grid-row: 8; }
		.feedback, .promise { grid-column: 1 / -1; }
		.promise { margin-top: 3px; }
		.feedback { min-height: 2.4em; }
		.path { margin: 0; min-height: 1.3em; }
		section { gap: 3px; }
		.tickets span { margin-right: 1px; }
		.legend { font-size: 11px; }
		h1 { margin-top: 4px; }
		input { margin: 0; }
	}
</style>
