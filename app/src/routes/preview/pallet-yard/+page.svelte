<script lang="ts">
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { PaceClock } from '$lib/game/pace';
	import { mountShellLoop } from '$lib/ui/GameShell.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { bay, board, assets, scene } from '$lib/pallet/scene';
	import { levels } from '$lib/pallet/levels';
	import {
		Yard,
		machines,
		names,
		tracks,
		policies,
		type Side,
		type Ticket,
		type Layout,
		type Machine,
	} from '$lib/pallet/yard';
	let index = $state(0);
	const level = $derived(levels[index]);
	let yard = $state.raw(new Yard(levels[0], structuredClone(levels[0].start)));
	const layout = $derived(yard.layout);
	const lanes = $derived(Object.keys(layout.paths) as Ticket[]);
	let host: HTMLDivElement, canvas: HTMLCanvasElement;
	let b = $state(board(960, 490)),
		unit = $state(1),
		art = $state.raw<Awaited<ReturnType<typeof assets>>>(),
		error = $state('');
	let draw = $state.raw<(still: boolean, selected?: number) => void>();
	let open = $state<Side | 'link' | null>(null),
		hint = $state(false),
		running = $state(false),
		speed = $state(1),
		time = $state(0),
		selected = $state(-1);
	let history: Layout[] = [];
	let edits = $state(0);
	let cleared = $state<number[]>([]);
	let status = $state.raw(untrack(() => ({ ...yard.result })));
	let turn = $state(-1),
		flash = $state(false);
	const done = $derived(time >= level.duration),
		locked = $derived((time > 0 && !done) || running);
	const clock = new PaceClock();
	let reduced = false;
	function refresh() {
		turn = yard.lastTurn;
		time = yard.engine.now;
		status = { ...yard.result };
		if (yard.engine.done) {
			running = false;
			if (yard.won && !cleared.includes(index)) cleared = [...cleared, index];
		}
	}
	function load(next: Layout) {
		clock.reset();
		running = false;
		open = null;
		selected = -1;
		yard = new Yard(level, structuredClone(next));
		refresh();
	}
	function change(next: Layout) {
		if (locked) return;
		history.push(layout);
		if (history.length > 60) history.shift();
		edits++;
		load(next);
	}
	function reset() {
		history = [];
		edits = 0;
		hint = false;
		load(level.start);
	}
	function enter(i: number) {
		if (i === index) return;
		index = i;
		reset();
		const url = new URL(location.href);
		url.searchParams.set('level', String(i + 1));
		replaceState(url, page.state);
	}
	function install(side: Side, m: Machine) {
		const pads: Layout['pads'] = [...layout.pads];
		pads[side] = m;
		change({ ...layout, pads });
	}
	let dragging: Ticket | undefined;
	function route(side: Side) {
		if (!dragging) return;
		if (layout.paths[dragging] !== side) change({ ...layout, paths: { ...layout.paths, [dragging]: side } });
		dragging = undefined;
	}
	function flip(k: Ticket) {
		change({ ...layout, paths: { ...layout.paths, [k]: layout.paths[k] ? 0 : 1 } });
	}
	function toggleTurn(i: number) {
		const turns = [...(layout.turns ?? [])];
		turns[i] = !turns[i];
		change({ ...layout, turns });
	}
	function inspect(t: (typeof yard.trays)[number]) {
		if (t.stage !== 'done') return t.stage;
		return (
			(t.reason || 'Delivered') +
			' in ' +
			(t.end - t.order.at) +
			' ms · ' +
			(t.side ? 'B' : 'A') +
			(t.fetched ? ' → A → B' : '') +
			' · ' +
			t.queued +
			' ms waiting' +
			(t.actual ? ' · ' + (t.actual > 1 ? 'sealed' : 'original') : '')
		);
	}
	function play() {
		if (done) load(layout);
		open = null;
		running = !running;
	}
	function finish() {
		running = false;
		open = null;
		yard.engine.advanceTo(level.duration);
		refresh();
		draw?.(reduced);
	}
	function style(x: number, y: number) {
		return 'left:' + Math.round(x * unit) + 'px;top:' + Math.round(y * unit) + 'px';
	}
	function allowed(i: Side) {
		return level.machines.length > 0 && (i === 1 || level.start.pads[0] === 'empty');
	}
	function resize() {
		const dpr = devicePixelRatio || 1;
		unit =
			Math.max(
				1,
				Math.min(
					Math.round(dpr),
					Math.floor((host.clientWidth * dpr) / 355),
					Math.floor(((innerHeight - 265) * dpr) / 510),
				),
			) / dpr;
		host.style.setProperty('--art-unit', unit + 'px');
		const w = Math.floor(host.clientWidth / unit);
		b = board(
			w,
			w < 660
				? Math.max(475, Math.min(570, Math.floor((innerHeight - 263) / unit)))
				: Math.max(448, Math.min(610, Math.floor((innerHeight - 315) / unit))),
		);
	}
	$effect(() => {
		if (!art) return;
		draw = scene(canvas, b, art, yard);
	});
	$effect(() => {
		draw?.(reduced, selected);
	});
	onMount(() => {
		const q = matchMedia('(prefers-reduced-motion: reduce)');
		const motion = () => {
			reduced = q.matches;
			draw?.(reduced);
		};
		motion();
		q.addEventListener('change', motion);
		const obs = new ResizeObserver(resize);
		obs.observe(host);
		resize();
		window.addEventListener('resize', resize);
		const start = Number(new URLSearchParams(location.search).get('level'));
		if (levels[start - 1]) {
			index = start - 1;
			reset();
		}
		assets()
			.then((a) => (art = a))
			.catch(() => (error = 'Could not load the machinery. Reload to retry.'));
		const loop = mountShellLoop(
			{
				active: () => running,
				pace: () => 0.085,
				speed: () => speed,
				traffic: () => undefined,
				busy: () => true,
				advance: (t) => {
					yard.engine.advanceTo(t);
					draw?.(reduced, selected);
					return yard.engine.now;
				},
				changed: refresh,
			},
			clock,
		);
		return () => {
			loop.stop();
			obs.disconnect();
			q.removeEventListener('change', motion);
			window.removeEventListener('resize', resize);
		};
	});
</script>

<svelte:head><title>Pallet Yard · Scale Me to the Moon</title></svelte:head>
<main use:pixelDensity>
	<header>
		<h1><span>◈</span> Pallet Yard</h1>
		<nav aria-label="Level">
			{#each levels as l, i}
				<button class:active={index === i} aria-pressed={index === i} aria-label={l.title} onclick={() => enter(i)}
					>{cleared.includes(i) ? '✓' : i + 1}<span>{l.title}</span></button
				>{/each}
		</nav>
	</header>
	<div class="brief">
		<div>
			<h2>0{index + 1} · {level.title}</h2>
			{level.intro}
		</div>
		<button onclick={() => (hint = !hint)}>{hint ? 'Close' : 'Hint'}</button>
	</div>
	{#if hint}<p class="hint">{level.hint}</p>{/if}
	<div class="field" bind:this={host}>
		<div class="world" style:width={b.w * unit + 'px'} style:height={b.h * unit + 'px'}>
			<canvas
				bind:this={canvas}
				aria-label="Fiber links carry requests and replies between the crane, sorter and warehouses"
			></canvas>
			{#if !art}<div class="loading">{error || 'Lowering the crane…'}</div>{/if}
			{#each yard.trays as job, i}
				{@const origin = bay(b, i)}
				<button
					class="dockslot"
					style={style(origin[0], origin[1] - 12)}
					style:width={42 * unit + 'px'}
					style:height={32 * unit + 'px'}
					aria-label={'Inspect pallet ' + job.id}
					onclick={() => (selected = selected === i ? -1 : i)}
				></button>
			{/each}
			<div class="pin source" style={style(b.dock, b.mid + 32)}>Dock</div>
			{#each [0, 1] as n}
				{@const side = n as Side}
				{#if !side || level.machines.length}
					{@const kind = layout.pads[side]}
					{@const sideName = side ? 'B' : 'A'}
					<button
						class="hit"
						aria-label={(allowed(side) ? 'Build on pad ' : 'Inspect pad ') + sideName}
						disabled={locked}
						style={style(b.store, b.rows[side] - 30)}
						ondragover={(e) => e.preventDefault()}
						ondrop={(e) => {
							e.preventDefault();
							route(side);
						}}
						onclick={() => {
							if (allowed(side)) open = open === side ? null : side;
							else hint = !hint;
						}}
					></button>
					<div class="pin station" style={style(b.store, b.rows[side] + (!side && b.compact ? -124 : 46))}>
						<button
							class:empty={kind === 'empty'}
							disabled={locked || !allowed(side)}
							onclick={() => (open = open === side ? null : side)}
							>{sideName} · {kind === 'empty' ? '+ Build' : machines[kind]}</button
						>
						{#if open === side}
							<div class="pick">
								{#each level.machines as m}<button onclick={() => install(side, m)}>{machines[m]}</button>{/each}
								{#if kind !== 'empty'}<button onclick={() => install(side, 'empty')}>Remove</button>{/if}
							</div>
						{/if}
					</div>
				{/if}
			{/each}
			{#if level.links.length}
				<div class="pin link" style={style(b.link - Math.round(52 / unit), b.mid - 30)}>
					<button
						disabled={locked}
						class:empty={layout.track === 'none'}
						onclick={() => (open = open === 'link' ? null : 'link')}
						>{layout.track === 'none' ? '+ Link' : tracks[layout.track]}</button
					>
					{#if open === 'link'}<div class="pick">
							{#each level.links as k}<button onclick={() => change({ ...layout, track: k })}>{tracks[k]}</button
								>{/each}<button onclick={() => change({ ...layout, track: 'none' })}>Cut</button>
						</div>{/if}
				</div>
			{/if}
			<button
				class="hit"
				aria-label="Inspect sorter"
				style={style(b.gate, b.mid - 32)}
				onclick={() => {
					flash = !flash;
					hint = flash;
				}}
			></button>
			<div
				class="pin gate"
				class:wheel={level.interval}
				class:flash
				style={style(b.gate, b.mid + (level.interval ? 119 : b.compact ? 56 : 46))}
			>
				{#if level.interval}
					{#each layout.turns ?? [] as rush, i}
						<button
							class:lit={time > 0 && turn === i}
							class:lower={rush}
							disabled={locked}
							aria-label={'Turn ' + (i + 1) + ' ' + (rush ? 'Rush' : 'Regular')}
							onclick={() => toggleTurn(i)}>{i + 1} {rush ? '●' : '◆'}</button
						>
					{/each}
					<small>◆ Regular · ● Rush</small>
				{:else}
					{#each lanes as k}
						<button
							draggable={!locked}
							ondragstart={(e) => {
								dragging = k;
								e.dataTransfer?.setData('text/plain', k);
							}}
							ondragend={() => (dragging = undefined)}
							class:lower={layout.paths[k]}
							disabled={locked}
							onclick={() => flip(k)}>{names[k]} {layout.paths[k] ? '↘ B' : '↗ A'}</button
						>
					{/each}
				{/if}
			</div>
		</div>
	</div>
	<section>
		<div class="play">
			<button class="run" disabled={!art} onclick={play}
				>{running ? 'Pause' : done ? 'Replay' : time ? 'Resume' : '▶ Run'}</button
			>
			<button disabled={done} onclick={finish}>Finish</button>
			<button onclick={() => (speed = speed === 1 ? 2 : speed === 2 ? 4 : 1)}>{speed}×</button>
			<button
				disabled={locked || !edits}
				onclick={() => {
					load(history.pop()!);
					edits--;
				}}>Undo</button
			>
			<button onclick={reset}>Restart</button>
		</div>
		<div class="slots" aria-label="Delivery tickets">
			{#each yard.trays as t, i}
				{@const arrived = time >= t.end && t.stage === 'done'}
				<button
					class:ok={arrived && !t.reason}
					class:failed={arrived && !!t.reason}
					class:current={selected === i}
					aria-label={'Ticket ' + t.id}
					onclick={() => (selected = selected === i ? -1 : i)}
				>
					{arrived
						? t.reason
							? '×'
							: '✓'
						: t.order.urgent
							? '!'
							: t.order.editor
								? 'E'
								: t.order.write
									? '↓'
									: '↑'}{t.order.key === 0 ? '◆' : '●'}
				</button>
			{/each}
		</div>
		<strong>{status.good}/{level.orders.length} · {Math.floor(time)} ms</strong>
	</section>
	<div class="notice" aria-live="polite">
		{#if selected >= 0 && !done}
			{@const t = yard.trays[selected]}
			Ticket {t.id} · {t.order.editor ? 'Editor' : t.order.urgent ? 'Rush' : t.order.write ? 'Store' : 'Collect'}
			{t.order.key ? 'orange circle' : 'teal diamond'} · {t.order.limit} ms allowed · {time < t.order.at
				? 'Waiting at dock'
				: inspect(t)}
		{:else if done && yard.won}<span>✓ {level.lesson}</span><button
				class="run"
				onclick={() => enter((index + 1) % levels.length)}
				>{index === levels.length - 1 ? 'Play again' : 'Next level →'}</button
			>
		{:else if done && selected < 0}<span class="bad">{status.first || 'Unfinished deliveries'}</span> Inspect a red ticket
			or change the floor and run again.
		{:else if done}<span>Inspect another ticket or adjust the floor.</span>
		{:else if time}{status.last || 'Follow the first tray from the crane.'}
		{:else}{level.interval
				? 'Tap each wheel slot to toggle its pickup. The wheel advances only when both lines have work.'
				: 'Tap + to build. Switch a sign or drag it onto a pad. Fiber takes 4 ms per hop at any distance.'} Select a ticket
			to see its deadline.{/if}
	</div>
	{#if done && selected >= 0}
		{@const job = yard.trays[selected]}
		<div class="analysis">
			Ticket {job.id} · {job.order.editor
				? 'Editor'
				: job.order.urgent
					? 'Rush'
					: job.order.write
						? 'Write'
						: 'Read'}
			{job.order.key ? '●' : '◆'} · {job.order.limit} ms allowed · {inspect(job)}
		</div>
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		background: #0c151f;
		color: var(--lunar-text);
	}
	main {
		max-width: 1400px;
		margin: auto;
		padding: 14px 2.5vw;
		font: var(--game-reading);
	}
	header,
	.brief,
	section,
	.notice {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
	}
	header {
		border-bottom: 2px solid var(--lunar-track);
		padding-bottom: 12px;
	}
	h1,
	h2 {
		font: var(--game-title);
		color: var(--lunar-sand);
		margin: 0;
	}
	h1 span {
		color: var(--lunar-amber);
	}
	h2 {
		font-size: 18px;
		margin-bottom: 4px;
	}
	nav,
	.play,
	.slots {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}
	nav span {
		margin-left: 7px;
	}
	button {
		background: #213240;
		color: var(--lunar-light);
		font: var(--game-label);
		border: 2px solid #465e6d;
		padding: 9px 11px;
		cursor: pointer;
	}
	button:hover:enabled,
	button:focus-visible,
	button.active {
		border-color: var(--lunar-amber);
		color: var(--lunar-amber);
	}
	button:disabled {
		cursor: default;
	}
	.brief {
		padding: 14px 0;
	}
	.hint {
		color: var(--lunar-amber);
	}
	.field {
		position: relative;
		background: #0b1825;
		outline: 2px solid #435661;
	}
	.world {
		position: relative;
		margin: auto;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}
	.analysis {
		color: var(--lunar-amber);
		margin: 6px 0 12px;
	}
	.dockslot {
		position: absolute;
		transform: translate(-50%, -50%);
		border: 1px solid transparent;
		background: transparent;
		padding: 0;
	}
	.hit {
		position: absolute;
		width: 108px;
		height: 92px;
		transform: translate(-50%, -50%);
		border: 2px solid transparent;
		background: transparent;
	}
	.hit:enabled:hover {
		background: #fff1bf16;
		border-style: dashed;
	}
	.gate.wheel {
		grid-template-columns: repeat(3, 1fr);
	}
	.gate.wheel small {
		grid-column: 1/-1;
		background: #13222d;
		padding: 3px;
		text-align: center;
	}
	.gate .lit,
	.gate.flash button {
		outline: 2px solid #ffdab0;
	}
	.pin {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
		font: var(--game-label);
	}
	.pin button,
	.source {
		background: #152330f5;
		padding: 7px 10px;
		border: 2px solid #768e9d;
	}
	.gate {
		display: grid;
		grid-template-columns: auto auto;
		gap: 4px;
	}
	.gate button {
		border-color: #92c7de;
		color: #b7dfec;
	}
	.gate .lower {
		border-color: #d18e4e;
		color: #ffcc96;
	}
	.pin .empty {
		border-style: dashed;
		color: var(--lunar-amber);
		border-color: var(--lunar-amber);
	}
	.pick {
		position: absolute;
		display: grid;
		gap: 3px;
		bottom: 100%;
		background: #101a21;
		padding: 6px;
		right: 0;
		border: 2px solid #8fa6ab;
	}
	.pin:has(.pick) {
		z-index: 5;
	}
	section {
		margin-top: 14px;
		flex-wrap: wrap;
	}
	strong {
		font: var(--game-label);
		color: #bcd8e2;
	}
	.slots button {
		padding: 7px 8px;
	}
	.slots .ok,
	.run {
		background: #a5dcaf;
		color: #111e26;
		border-color: #b9f3c6;
	}
	.run:hover:enabled {
		background: #2c4b42;
	}
	.play button:disabled {
		opacity: 0.45;
	}
	.slots .ok:hover,
	.slots .ok:focus-visible {
		color: #11292b;
		outline: 2px solid var(--lunar-sand);
	}
	.slots .failed {
		border-color: #fa9489;
		color: #fa9489;
	}
	.slots .current {
		outline: 2px solid var(--lunar-sand);
	}
	.notice {
		justify-content: start;
		padding: 10px 0;
		color: #c6d1d8;
	}
	.notice .bad {
		color: #ffae91;
	}
	.notice .run {
		margin-left: auto;
		white-space: nowrap;
	}
	.loading {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: #142331;
		z-index: 8;
	}
	@media (max-width: 1350px) {
		nav button:not(.active) span {
			display: none;
		}
	}
	@media (max-width: 700px) {
		main {
			font-size: 13px;
		}
		h1 {
			font-size: 18px;
		}
		nav span,
		.source {
			display: none;
		}
		header {
			gap: 4px;
		}
		header button {
			padding: 5px 7px;
		}
		.pin button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.station button {
			padding: 5px;
		}
		.gate:not(.wheel) {
			margin-left: -54px;
		}
		.gate {
			grid-template-columns: auto auto;
		}
		.notice {
			flex-wrap: wrap;
		}
		.slots button {
			padding: 6px 4px;
		}
		.play button {
			padding: 8px 7px;
		}
		.brief {
			align-items: start;
		}
	}
</style>
