<script lang="ts">
	import { page } from '$app/state';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { menuChapters } from '$lib/campaign/chapters';
	import { grad } from '$lib/construction/grad';
	import { junior } from '$lib/construction/junior';
	import Lab from '$lib/construction/Lab.svelte';
	import First from '$lib/construction/First.svelte';
	import Bridge from '$lib/construction/Bridge.svelte';
	const ranks = [
		{
			tier: 'New Grad',
			list: [{ id: 'first-server', title: 'Your first web server' }, ...menuChapters('New Grad')],
		},
		{ tier: 'Junior', list: menuChapters('Junior') },
	];
	const id = $derived(page.url.searchParams.get('chapter') ?? 'lists');
	const all = { ...grad, ...junior };
	const card = $derived(Object.hasOwn(all, id) ? all[id] : undefined);
	const original = $derived(page.url.searchParams.has('compare'));
	const kit = $derived(['reading-list', 'celebrity', 'receipts'].includes(id));
	const orders = $derived(id === 'receipts' || id === 'credits');
	const href = (key: string) => '?chapter=' + key;
</script>

<svelte:head><title>Construction lab · Scale Me to the Moon</title></svelte:head>
<main use:pixelDensity>
	<header>
		<div>
			<small>SCALE ME TO THE MOON / DESIGN STUDY</small>
			<h1>Construction lab</h1>
		</div>
		<nav>
			<a href={'/preview/pallet-works' + (card ? '?chapter=' + id : '')}>Pallet Works</a>
			<a class:chosen={id === 'lists'} href="?chapter=lists">01 · Reading lists</a><a
				class:chosen={id === 'credits'}
				href="?chapter=credits">02 · Order credits</a
			><a class:chosen={!!card} href="?chapter=first-server">Campaigns · 44</a>
		</nav>
	</header>
	{#key id}
		{#if card}
			<div class="catalog">
				<section>
					<label for="chapter">Choose a scenario</label>
					<select id="chapter" value={id} onchange={(e) => (location.search = href(e.currentTarget.value))}>
						{#each ranks as rank}<optgroup label={rank.tier}
								>{#each rank.list as c}<option value={c.id}>{c.title}</option>{/each}</optgroup
							>{/each}
					</select>
				</section>
				<div>
					{card.pressure}
					<details>
						<summary>What to investigate</summary>{card.lesson}
						{card.evidence}
						<p>{card.failure}</p>
					</details>
				</div>
			</div>
			{#if kit}<nav>
					<a class:chosen={!original} href={href(id)}>Operation kit</a><a
						class:chosen={original}
						href={href(id) + '&compare'}>Original model · all goals</a
					>
				</nav>{/if}
			{#if id === 'first-server'}<First />
			{:else if kit && !original}<Lab {orders} start={id === 'celebrity' ? 2 : 0} />
			{:else}<p>Comparison bench · Original simulation and grading · {card.pieces.join(' → ')}</p>
				<Bridge chapter={id} />{/if}
		{:else}
			<Lab {orders} />
		{/if}
	{/key}
	<footer>Practice only · Switching chapters or reloading clears this build. Campaign saves are untouched.</footer>
</main>

<style>
	:global(body) {
		margin: 0;
		background: var(--lunar-night);
		color: var(--lunar-text);
	}
	main {
		font: var(--game-reading);
		max-width: 1260px;
		margin: auto;
		padding: 22px 3vw 40px;
	}
	header,
	.catalog {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 18px;
		border-bottom: 2px solid var(--lunar-track);
		padding-bottom: 18px;
		margin-bottom: 18px;
	}
	.catalog section {
		max-width: 52%;
	}
	select {
		display: block;
		max-width: 100%;
		margin-top: 6px;
		font: var(--game-reading);
	}
	small,
	footer {
		color: var(--lunar-muted);
		font: var(--game-label);
	}
	footer {
		display: block;
		margin-top: 26px;
	}
	main :global(h1),
	main :global(h2),
	main :global(h3) {
		font: var(--game-title);
		color: var(--lunar-sand);
		margin: 0 0 8px;
	}
	main :global(h3) {
		font-size: 15px;
	}
	main :global(h2) {
		font-size: 20px;
	}
	main :global(h1) {
		margin: 4px 0 0;
		font-size: 28px;
	}
	main :global(nav) {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	main :global(button),
	a,
	select {
		border: 2px solid var(--lunar-edge);
		background-color: var(--lunar-raised);
		color: var(--lunar-light);
		padding: 9px 11px;
		cursor: pointer;
		text-decoration: none;
		font: var(--game-label);
	}
	select { padding-inline-end: var(--ui-select-arrow); }
	main :global(.chosen) {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
		background: #38454a;
	}
	main :global(button:hover:enabled),
	a:hover {
		border-color: var(--lunar-amber);
	}
	main :global(button:disabled) {
		opacity: 0.52;
		cursor: default;
	}
	main :global(strong) {
		color: var(--lunar-mint);
		font-weight: 400;
	}
	main :global(p) {
		margin: 10px 0;
		color: var(--lunar-muted);
		font: var(--game-label);
		line-height: 1.6;
	}
	summary {
		color: var(--lunar-amber);
		cursor: pointer;
	}
	@media (max-width: 850px) {
		header,
		.catalog {
			align-items: start;
			flex-direction: column;
		}
		.catalog section {
			max-width: 100%;
		}
		main {
			padding: 14px;
		}
	}
</style>
