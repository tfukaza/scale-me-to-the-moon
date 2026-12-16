<script lang="ts">
	import '../../factory.css';
	import Sprite from './Sprite.svelte';
	import { onMount } from 'svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import {
		cargoIndex, cargoSources, loadCargoIndex, shelves, type CargoSheets,
	} from '$lib/pallet/cargo-index';

	let sheets = $state.raw<CargoSheets>();
	let failed = $state(false);
	let shelf = $state<(typeof shelves)[number]>('Packages');
	let zoom = $state(2);
	let position = $state(100);
	let sources = $state(false);
	const groups = $derived(cargoIndex.filter(g => g.shelf === shelf));
	const movable = $derived(groups.some(g => g.samples.some(s => s.poses > 1)));
	const count = $derived(groups.reduce((n, g) => n + g.samples.length, 0));

	onMount(() => {
		loadCargoIndex().then(images => sheets = images).catch(() => failed = true);
	});
</script>

<svelte:head><title>Cargo register · Scale Me to the Moon</title></svelte:head>
<main use:pixelDensity style:--pitch={'calc(var(--art-unit) * ' + zoom + ')'}>
	<div class="head">
		<header>
			<div>
				<a href="/preview/factory-art/catalog">Machine catalog</a> <span>/</span> Workshop
				<h1>Cargo register</h1>
			</div>
			<div class="controls">
				{#if movable}
					<label>Pose <input aria-label="Pose" type="range" min="0" max="100" bind:value={position} /></label>
				{/if}
				<button aria-pressed={sources} onclick={() => sources = !sources}>Sources</button>
				<div class="scale" role="group" aria-label="Art scale">
					{#each [1, 2, 3] as level}
						<button aria-pressed={level === zoom} onclick={() => zoom = level}>{level}×</button>
					{/each}
				</div>
			</div>
		</header>
		<nav aria-label="Cargo families">
			{#each shelves as label}
				<button aria-pressed={shelf === label} onclick={() => {
					shelf = label;
					position = 100;
					window.scrollTo(0, 0);
				}}>{label}</button>
			{/each}
			<span>{count} samples · native ink size</span>
		</nav>
	</div>
	{#if failed}
		<p role="alert">A workshop sprite could not load. Reload the page to retry.</p>
	{:else if sheets}
		{#each groups as group (group.name)}
			{@const source = cargoSources[group.source]}
			{@const sheet = sheets[group.source]}
			<section>
				<div class="legend">
					<small>{group.change}</small>
					<h2>{group.name}</h2>
					<p>{group.note}</p>
					{#if sources}
						<a href={source.url} target="_blank" rel="noreferrer">{source.url.split('/').at(-1)} ↗</a>
						<code>{source.bake}</code>
					{/if}
				</div>
				<div class="samples">
					{#each group.samples as item}
						<Sprite {item} img={sheet} {position} />
					{/each}
				</div>
			</section>
		{/each}
	{:else}
		<p role="status">Loading workshop sprites…</p>
	{/if}
</main>

<style>
	main {
		margin: 0 auto;
		max-width: 1580px;
		padding: 6px 4vw 56px;
		font: var(--game-label);
	}
	.head { position: sticky; top: 0; padding-top: 12px; background: var(--base); }
	header, nav, .controls, .scale, label {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	header { justify-content: space-between; color: var(--muted); }
	a { color: var(--lunar-mint); text-decoration: none; }
	a:hover { text-decoration: underline; }
	h1 { font: var(--game-title); margin: 10px 0 0; color: var(--ink); }
	h2 { margin: 6px 0; font-size: 15px; font-weight: 400; }
	nav {
		margin-top: 20px;
		gap: 6px;
		background: var(--panel);
		padding: 6px;
		border-bottom: 2px solid var(--edge);
	}
	nav span { margin-left: auto; padding-right: 8px; color: var(--muted); font-size: 11px; }
	.scale { gap: 2px; }
	button {
		background: var(--panel2);
		padding: 8px 12px;
		border: 1px solid transparent;
		color: var(--ink);
	}
	button:hover { border-color: var(--lunar-rim); }
	button[aria-pressed='true'] { color: var(--base); background: var(--lunar-mint); }
	input { width: 120px; accent-color: var(--lunar-mint); }
	section {
		display: grid;
		grid-template-columns: minmax(210px, 21%) 1fr;
		gap: 18px;
		padding: 18px 0;
		border-bottom: 1px solid var(--edge);
		align-items: center;
	}
	.legend small { color: var(--lunar-mint); }
	.legend a, code { font-size: 11px; display: block; overflow-wrap: anywhere; margin-top: 5px; }
	p { font-size: 12px; color: var(--muted); line-height: 1.55; margin: 0; }
	.samples {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(max(122px, calc(54 * var(--pitch))), 1fr));
		gap: 4px;
	}
	@media (max-width: 1000px) {
		section { grid-template-columns: 1fr; }
	}
</style>
