<script lang="ts">
	import '../../factory.css';
	import GameShell from '$lib/ui/GameShell.svelte';
	import { artStudy, type StudySettings } from '$lib/campaign/art-study';
	import { rise, rim } from '$lib/factory/lunar-atlas.json';
	import { lunarArt } from '$lib/factory/lunar-art';
	import { drawFloor } from '$lib/factory/floor-renderer';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { onMount } from 'svelte';

	let settings = $state<StudySettings>({
		dispatch: true,
		embedded: false,
		tier: 2,
		discipline: 'fifo',
		mixed: true,
		capacity: 16,
		workers: 2,
	});
	const raised = $derived(settings.dispatch && settings.discipline !== 'fifo');
	let running = $state(true),
		speed = $state(1),
		elapsed = $state(0),
		waiting = $state(0);
	let treatment = $state('Dither'),
		grid = $state(false),
		labels = $state(true);
	let study = $state.raw(artStudy(settings));
	let extent = $state.raw({ extra: 0, below: 0 });
	const view = $derived.by(() => {
		const base = study.frame.frame;
		return {
			...base,
			top: base.top - extent.extra,
			width: alignedSpan(base.width, scale),
			height: alignedSpan(base.height + extent.extra * 2 + extent.below, scale),
		};
	});
	let crane = $state(true);
	let layer: HTMLDivElement, viewport: HTMLDivElement, workspace: HTMLDivElement;
	let scale = $state(1),
		zoom = $state(0),
		error = $state('');
	function reset() {
		study = artStudy(settings);
		elapsed = waiting = 0;
		running = true;
	}
	const live = {
		now: () => study.clock.playhead,
		pace: () => study.pace,
		active: () => running,
		traffic: () => study.frame.traffic,
		busy: () => true,
		advance: (ms: number) => study.advance(ms),
		changed() {
			elapsed = Math.floor(study.clock.playhead);
			waiting = study.jobs?.readLine('host')?.depth ?? 0;
			if (elapsed >= study.end) running = false;
		},
	};
	function fit() {
		const d = devicePixelRatio || 1;
		// Keep both the hoist and the active machines in frame. Tall windows
		// get more world rows so the fibre runs off the bottom of the view.
		scale =
			Math.max(1, Math.floor(Math.min(viewport.clientWidth / 580, workspace.clientHeight / 390) * d) + zoom) / d;
		const base = study.frame.frame;
		const extra = Math.max(0, Math.ceil((workspace.clientHeight / scale - base.height) / 2));
		const below = Math.ceil((viewport.clientHeight - workspace.clientHeight) / scale);
		extent = { extra, below };
		queueMicrotask(() => {
			viewport.scrollLeft =
				!zoom && viewport.clientWidth < 580 * scale ? 0 : 300 * scale - viewport.clientWidth / 2;
			viewport.scrollTop = (180 - view.top) * scale - workspace.clientHeight / 2;
		});
	}
	onMount(() => {
		const params = new URL(window.location.href).searchParams;
		const scene = params.get('scene');
		crane = params.get('modem') !== 'compact';
		if (scene === 'guestbook' || scene === 'sqlite') {
			settings.dispatch = false;
			settings.embedded = scene === 'sqlite';
			reset();
		} else if (scene === 'priority' || scene === 'weighted') {
			settings.discipline = scene === 'priority' ? 'strict' : 'weighted';
			reset();
		}
		const observer = new ResizeObserver(fit);
		observer.observe(viewport);
		observer.observe(workspace);
		window.addEventListener('resize', fit);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', fit);
		};
	});
	$effect(() => {
		const current = study,
			bounds = view,
			style = treatment,
			marked = grid ? current.frame.nodes.map((n) => n.id) : undefined;
		const controller = new AbortController();
		error = '';
		async function render() {
			const art =
				style === 'Game'
					? undefined
					: await lunarArt(
							current.clock,
							current.jobs,
							style,
							crane ? { pace: current.pace, bottom: bounds.top + bounds.height } : undefined,
						);
			if (controller.signal.aborted) return;
			const frame = { ...current.frame, frame: bounds, art, marked,
				fibers: !art && crane ? undefined : current.frame.fibers };
			await drawFloor(
				layer,
				() => {
					frame.speed = speed;
					frame.paused = !running;
					return frame;
				},
				controller.signal,
			);
		}
		render().catch((e) => (error = String(e)));
		return () => controller.abort();
	});
</script>

<svelte:head><title>Lunar Industrial · Factory art study</title></svelte:head>
<main use:pixelDensity>
	{#key study}
		<GameShell
			title="Factory art study"
			mode="Preview"
			state={running ? 'Simulating' : 'Paused'}
			objective="Watch work move through the machines."
			controls="Use the study controls to replay the same workload."
			time={elapsed + ' ms'}
			bind:running
			speeds={[0.5, 1, 2, 4]}
			bind:speed
			{live}
			clock={study.clock}
			toggle={() => {
				if (elapsed >= study.end) reset();
				else running = true;
			}}
		/>
	{/key}
	<div class="workspace" bind:this={workspace}></div>
	<div class="viewport" bind:this={viewport}>
		<div
			class="floor"
			style:--unit={scale + 'px'}
			style:width={view.width * scale + 'px'}
			style:height={view.height * scale + 'px'}
		>
			<div class="layer" bind:this={layer}></div>
			{#if labels}
				{#each study.frame.nodes as n}
					{@const modem = n.kind === 'client'}
					<span
						class:above={n.sprite.art === 'rabbitmq'}
						class:modem
						style:left={'calc(var(--unit) * ' + (n.x - view.left) + ')'}
						style:top={'calc(var(--unit) * ' +
							(n.y -
								view.top +
								(n.sprite.art === 'rabbitmq' ? -94 - rise + (raised ? rim.bodyY : 0) : modem ? -10 : 42)) +
							')'}
					>
						{n.kind === 'client'
							? 'Modem'
							: n.sprite.art === 'rabbitmq'
								? 'RabbitMQ · ' + waiting + ' waiting'
								: n.sprite.art === 'celery'
									? 'Celery'
									: n.sprite.art === 'nodejs'
										? 'Node.js' + (settings.embedded ? ' + SQLite' : '')
										: 'PostgreSQL'}
					</span>
				{/each}
			{/if}
		</div>
	</div>
	<section>
		<header>
			<strong>Lunar Industrial</strong><a href="/preview/factory-art/catalog">Catalog ↗</a><a
				href={'/preview/factory-art/clockwork' +
					(settings.dispatch
						? raised
							? '?model=rabbitPriority'
							: crane
								? '?model=crane'
								: '?model=client'
						: settings.embedded
							? '?model=sqlite'
							: '?model=postgresql')}
			>
				Model study ↗
			</a>
		</header>
		<div class="row">
			{#each ['Dispatch desk', 'Guestbook'] as name, i}
				<button
					aria-pressed={settings.dispatch === (i === 0)}
					onclick={() => {
						settings.dispatch = i === 0;
						reset();
					}}
				>
					{name}
				</button>
			{/each}
			<button onclick={reset}>Replay</button>
			<button
				onclick={() => {
					reset();
					running = false;
				}}
			>
				Idle
			</button>
			{#if settings.dispatch}
				<button
					onclick={() => {
						settings.capacity = 4;
						settings.workers = 1;
						reset();
					}}
				>
					Overload
				</button>
			{/if}
		</div>
		<div class="row">
			{#if settings.dispatch}
				<select
					aria-label="Dispatch order"
					bind:value={settings.discipline}
					onchange={() => queueMicrotask(reset)}
				>
					<option value="fifo">FIFO</option>
					<option value="strict">Urgent first</option>
					<option value="weighted">Weighted 2:1</option>
				</select>
				<select aria-label="Arrival pattern" bind:value={settings.mixed} onchange={() => queueMicrotask(reset)}>
					<option value={true}>Mixed arrivals</option>
					<option value={false}>Urgent bursts</option>
				</select>
				<label>
					Queue <select bind:value={settings.capacity} onchange={() => queueMicrotask(reset)}>
						{#each [4, 8, 16] as n}<option value={n}>{n}</option>{/each}
					</select>
				</label>
				<button
					onclick={() => {
						settings.workers = 3 - settings.workers;
						reset();
					}}
				>
					{settings.workers === 1 ? '1 worker' : '2 workers'}
				</button>
			{:else}
				<button
					aria-pressed={settings.embedded}
					onclick={() => {
						settings.embedded = !settings.embedded;
						reset();
					}}
				>
					{settings.embedded ? 'Remove SQLite' : 'Mount SQLite'}
				</button>
				<label>
					Server tier <select bind:value={settings.tier} onchange={() => queueMicrotask(reset)}>
						{#each [1, 2, 3, 4] as n}<option value={n}>{n}</option>{/each}
					</select>
				</label>
			{/if}
		</div>
		<p>
			<b>{elapsed} ms</b> · {error ||
				(settings.dispatch
					? raised
						? 'Orange bands mark urgent jobs. The rollers lift each selected crate and open beneath it. A red × marks a refusal.'
						: 'Green light carries work. Blue light returns a reply. Orange crates are urgent. A red × marks a refusal.'
					: settings.embedded
						? 'The SQLite quill writes the entry, then scans it in reverse. Both operations stay on the server.'
						: 'Watch PostgreSQL extend the ear on the left to write the entry and the one on the right to read it back.')}
		</p>
		<div class="row">
			{#each ['Game', 'Raw', 'Flat', 'Dither'] as name}<button
					aria-pressed={treatment === name}
					onclick={() => (treatment = name)}
				>
					{name}
				</button>{/each}
			<button aria-pressed={grid} onclick={() => (grid = !grid)}>3×3</button>
			<button aria-pressed={labels} onclick={() => (labels = !labels)}>Labels</button>
			<button
				aria-label="Zoom out"
				onclick={() => {
					zoom = Math.max(-3, zoom - 1);
					fit();
				}}
			>
				−
			</button>
			<button
				aria-label="Zoom in"
				onclick={() => {
					zoom = Math.min(4, zoom + 1);
					fit();
				}}
			>
				+
			</button>
		</div>
	</section>
</main>

<style>
	main {
		position: fixed;
		inset: 0;
		background: #101620;
		color: #e8dfcb;
		display: flex;
		flex-direction: column;
		padding-inline: 0;
		padding-top: 4px;
		padding-bottom: 66px;
		font: 14px var(--mono);
		overflow: auto;
	}
	main :global(.tool-station),
	main :global(.measure-station) {
		display: none;
	}
	main :global(.transport) {
		grid-column: 1/-1;
		justify-self: center;
	}
	.workspace {
		flex: 1;
		min-height: 200px;
	}
	.viewport {
		position: absolute;
		inset: 4px 0 0;
		display: flex;
		overflow: auto;
		background: radial-gradient(ellipse, #233042, transparent 70%);
	}
	.floor {
		margin: auto;
		position: relative;
		flex: none;
	}
	.layer,
	.layer :global(canvas) {
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}
	span {
		position: absolute;
		white-space: nowrap;
		transform: translateX(-50%);
		padding: 3px 6px;
		background: #131c28;
		border: 1px solid #485467;
		font-size: clamp(10px, 17 * var(--unit), 12px);
		pointer-events: none;
	}
	span.above {
		transform: translate(max(-50%, -66 * var(--unit)), -100%);
	}
	span.modem {
		transform: translateX(calc(-100% - 68 * var(--unit)));
	}
	section {
		position: relative;
		align-self: center;
		width: min(100%, 780px);
		padding: 12px 16px 18px;
		background: #1b2332;
		border: 1px solid #475262;
	}
	header,
	.row {
		display: flex;
		gap: 6px;
		align-items: center;
		flex-wrap: wrap;
		margin: 5px 0;
	}
	a {
		color: #bde4dc;
	}
	header {
		justify-content: space-between;
		margin-bottom: 12px;
		color: #edc489;
	}
	strong {
		font-size: 18px;
	}
	p {
		color: #b6c2ce;
		margin: 10px 0;
		line-height: 1.45;
		font-size: 13px;
	}
	button,
	select {
		font: inherit;
		background-color: #242f40;
		color: inherit;
		border: 1px solid #586477;
		padding: 7px 10px;
		cursor: pointer;
	}
	select { padding-inline-end: var(--ui-select-arrow); }
	button:hover,
	button[aria-pressed='true'] {
		background: #e6c08b;
		color: #151c26;
	}
	label {
		padding-left: 6px;
	}
	@media (min-width: 1050px) {
		section {
			display: grid;
			grid-template-columns: 320px 1fr;
			column-gap: 16px;
			width: min(100%, 1080px);
			padding: 10px 16px;
		}
		header,
		p {
			margin: 0;
		}
		.row {
			margin: 3px 0;
		}
		p {
			grid-column: 1/-1;
			grid-row: 3;
		}
	}
	@media (max-width: 650px) {
		section {
			padding: 7px;
		}
		button,
		select {
			font-size: 12px;
			padding: 6px 4px;
		}
		select { padding-inline-end: var(--ui-select-arrow); }
		.row {
			gap: 4px;
		}
		main {
			padding-top: 0;
		}
	}
</style>
