<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ClientMood, ClientView } from '$lib/game/resources/client';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';

	let { people, selection = $bindable(), children }: {
		people: readonly ClientView[];
		selection?: string;
		children?: Snippet<[ClientView]>;
	} = $props();
	const labels: Record<ClientMood, string> = {
		idle: 'Idle', waiting: 'Waiting', concerned: 'Concerned',
		satisfied: 'Satisfied', disappointed: 'Disappointed',
	};
	const groups = $derived([
		{ label: 'Connected', entries: people.filter(p => p.mood === 'waiting' || p.mood === 'concerned') },
		{ label: 'Recent', entries: people.filter(p => p.mood === 'satisfied' || p.mood === 'disappointed') },
	]);
	const person = $derived(people.find(p => p.id === selection && p.mood !== 'idle')
		?? people.find(p => p.selectedVisit)
		?? groups[0].entries[0] ?? groups[1].entries[0]);
</script>

<section class="customers" aria-label="Customers">
	{#if person}
		<div class="inside">
			<nav aria-label="Select a customer">
				{#each groups as group}
					{#if group.entries.length}
						<div class="heading"><PixelIcon name="Users" size={15} /> {group.label} · {group.entries.length}</div>
						{#each group.entries as item (item.id)}
							<button type="button" aria-pressed={person.id === item.id} data-mood={item.mood}
								onclick={() => selection = item.id}>
								<span>{item.name}</span>
								<small>{labels[item.mood]}</small>
							</button>
						{/each}
					{/if}
				{/each}
			</nav>
			<div class="profile" aria-live="polite" aria-atomic="true" data-mood={person.mood}>
				<div class="title"><strong>{person.name}</strong><small>{labels[person.mood]}</small></div>
				{#if person.selectedVisit}
					<p class="count">Selected visit{person.open ? ' · ' + person.open + ' open' : ''}</p>
				{:else if person.open && person.open > 1}
					<p class="count">{person.open} open visits · showing latest</p>
				{/if}
				<p class="wish">“{person.expectation}”</p>
				{@render children?.(person)}
				<p class="response">{person.feedback}</p>
				{#if person.record && person.record.ended > 0}
					<p class="count">Happy visits · {person.record.met}/{person.record.ended}</p>
				{/if}
			</div>
		</div>
	{:else}
		<p class="empty">No customers yet. Advance the replay to see who arrives.</p>
	{/if}
</section>

<style>
	.customers { container-type: inline-size; min-width: 0; font: var(--game-label); color: var(--lunar-text); }
	.inside { display: grid; grid-template-columns: minmax(136px, 35%) 1fr; align-items: stretch;
		background: var(--lunar-inset); border: 1px solid var(--lunar-edge); }
	nav { min-width: 0; max-height: min(290px, 38dvh); overflow-y: auto; background: var(--lunar-panel);
		border-right: 1px solid var(--lunar-edge); }
	.heading, button, .title { display: flex; gap: 6px; align-items: center; }
	.heading { color: var(--lunar-muted); font-size: 12px; padding: 8px 10px; }
	.heading:not(:first-child) { border-top: 1px solid var(--lunar-edge); }
	button { color: var(--lunar-light); background: transparent; font: inherit; cursor: pointer;
		text-align: left; width: 100%; flex-wrap: wrap; justify-content: space-between;
		border: none; border-left: 3px solid transparent; padding: 8px; min-height: 44px; }
	button:hover, button[aria-pressed=true] { background: var(--lunar-track); border-color: var(--lunar-amber); }
	button:focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: -2px; }
	[data-mood=waiting] { --signal: var(--lunar-cyan); }
	[data-mood=concerned] { --signal: var(--lunar-amber); }
	[data-mood=satisfied] { --signal: var(--lunar-mint); }
	[data-mood=disappointed] { --signal: var(--lunar-coral); }
	small { font-size: 12px; color: var(--signal); }
	.profile { min-width: 0; padding: 14px; overflow-wrap: anywhere; }
	.title { justify-content: space-between; flex-wrap: wrap; }
	strong { color: var(--lunar-sand); font: var(--game-reading); }
	p { margin: 8px 0 0; }
	.wish { font: var(--game-reading); color: var(--lunar-light); }
	.response { color: var(--signal); }
	.count, .empty { color: var(--lunar-muted); font-size: 12px; }
	.empty { padding: 10px 12px; }
	@container (max-width: 525px) {
		.inside { grid-template-columns: minmax(106px, 32%) 1fr; }
		.profile { padding: 10px; }
		.heading { padding: 7px; font-size: 11px; gap: 4px; }
		.heading :global(svg) { display: none; }
		.wish { font: var(--game-label); }
		button { display: grid; gap: 2px; padding: 6px 7px; }
		button small { font-size: 11px; }
	}
</style>
