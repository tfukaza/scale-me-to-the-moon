<script lang="ts">
	import { pixelDensity } from '$lib/factory/pixel-density';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { craftingTrees, type CraftPart } from '$lib/gallery/crafting-tree';
	import BlueprintColumnIcon from '$lib/pallet/works/BlueprintColumnIcon.svelte';
	import Sprite from '$lib/gallery/Sprite.svelte';
	import '../gallery.css';
	import './crafting.css';

	let view = $state<keyof typeof craftingTrees>('campaign');
	let selected = $state.raw(craftingTrees.campaign.root);
	let inspected = $state(false);
	const tree = $derived(craftingTrees[view]);

	function show(next: keyof typeof craftingTrees) {
		view = next;
		selected = craftingTrees[next].root;
		inspected = false;
	}
</script>

<svelte:head><title>Crafting tree · Scale Me to the Moon</title></svelte:head>

{#snippet art(part: CraftPart, scale = 1)}
	{#if 'entry' in part.art}
		<Sprite entry={part.art.entry} frame={(part.art.entry.frames ?? 1) - 1} variant={part.art.variant} artScale={scale} />
	{:else}
		<BlueprintColumnIcon column={part.art.column} artworkScale={scale} />
	{/if}
{/snippet}

{#snippet details(part: CraftPart)}
	<h2>{part.name}</h2>
	{#if part.children}
		<p class="craft-formula">{part.children.map(child => child.name + (child.optional ? ' (optional)' : '')).join(' + ')}</p>
	{/if}
	{#if part.detail}<p>{part.detail}</p>{/if}
	{#if part.optional}<p>The customer can leave this slot empty. A save must preserve it when supplied.</p>{/if}
	{#if part.variants}
		<h3>Allowed variants</h3>
		<ul class="craft-variants" role="list">
			{#each part.variants as variant}<li>{variant}</li>{/each}
		</ul>
	{/if}
	{#if 'entry' in part.art}
		<a class="craft-art-link" href={'/gallery#' + part.art.entry.id}>Inspect art in the Entity gallery <PixelIcon name="ArrowUpRight" size={14} /></a>
	{/if}
{/snippet}

{#snippet branch(part: CraftPart)}
	<li class:assembly={part.children}>
		<button class="craft-node" class:optional={part.optional} aria-pressed={selected.id === part.id} onclick={() => {
			selected = part;
			inspected = true;
		}}>
			<span class="craft-icon">{@render art(part)}</span>
			<span class="craft-name">{part.name}{#if part.optional}<small>Optional</small>{/if}</span>
		</button>
		{#if inspected && selected.id === part.id}
			<div class="craft-inline craft-details" role="region" aria-label="Selected part">{@render details(part)}</div>
		{/if}
		{#if part.children}
			<ul class="craft-branches" role="list">
				{#each part.children as child (child.id)}
					{@render branch(child)}
				{/each}
			</ul>
		{/if}
	</li>
{/snippet}

<main class="gallery crafting" use:pixelDensity>
	<header>
		<a href="/gallery" class="gx-back" aria-label="Entity gallery"><PixelIcon name="ArrowLeft" /> <span>Entity gallery</span></a>
		<h1>Crafting tree</h1>
	</header>
	<nav aria-label="Recipe view">
		<button aria-pressed={view === 'campaign'} onclick={() => show('campaign')}>Campaign</button>
		<button aria-pressed={view === 'blueprint'} onclick={() => show('blueprint')}>Blueprint preview</button>
	</nav>
	<div class="craft-scroll">
		<div class="craft-layout">
			<div class="craft-intro">
				<div><h2>{tree.name}</h2><p>{tree.description}</p></div>
				{#if 'play' in tree}<a class="gx-play" href={tree.play}>{tree.action} <PixelIcon name="ArrowRight" size={14} /></a>{/if}
			</div>
			<div class="craft-board gx-plate" role="region" aria-label={tree.name + ' crafting tree'}>
				<ul class="craft-tree" role="list" aria-label="Assembly and its parts">
					{@render branch(tree.root)}
				</ul>
			</div>
			<div class="craft-inspector" role="region" aria-label="Selected part" aria-live="polite">
				<div class="craft-specimen gx-plate" aria-hidden="true">
					{#key selected.id}{@render art(selected, 2)}{/key}
				</div>
				<div class="craft-details">{@render details(selected)}</div>
			</div>
		</div>
	</div>
</main>
