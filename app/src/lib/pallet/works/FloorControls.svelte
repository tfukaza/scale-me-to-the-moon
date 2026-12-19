<script lang="ts">
	import type { OrderCard } from './types';
	import RecipeIcon from './RecipeIcon.svelte';
	import { frames } from './parts.json';

	let {
		card,
		slots,
		installed, live,
		reader,
		newSize,
		sample,
		pins,
		place,
		compact,
	}: {
		installed?: number;
		live?: number;
		card: OrderCard;
		slots: readonly number[];
		sample: number;
		reader?: 'ready' | 'missing' | 'unwired';
		newSize?: number;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		compact: boolean;
	} = $props();

	const damaged = $derived(installed !== undefined && live !== undefined && installed > live);
	const first = $derived(card.controls?.[slots[0]]);
	const recipe = $derived(first?.kind === 'switch' ? first.ingredient : undefined);
	const fittedOutput = $derived(
		slots.some((i) => {
			const control = card.controls?.[i];
			return control?.kind === 'switch' && control.output;
		}),
	);
	const filter = $derived(slots.find((i) => card.controls?.[i].kind === 'filter'));
	const rail = $derived(filter === undefined ? undefined : card.controls?.[filter]);
	const switches = $derived(slots.filter((i) => card.controls?.[i].kind === 'switch'));
</script>

<div class="block">
	{#if filter !== undefined && rail?.kind === 'filter'}
		{@const mask = rail.masks[pins[filter]]}
		{@const socket = card.sockets[filter]}
		<div
			class="rail"
			data-reader={reader}
			class:parts={rail.keys[0].part !== undefined}
			class:pair={rail.keys[0].part !== undefined && rail.keys.length === 2}
			style:grid-template-columns={'repeat(' + Math.min(rail.keys.length, compact ? 3 : 6) + ', 1fr)'}
		>
			{#if rail.keys[0].part !== undefined}
				{@const full = rail.keys.reduce((value, k) => value | k.bit, 0)}
				{@const action = mask === full ? 'Clear all' : 'Fit all'}
				<button
					class="all"
					title={action}
					aria-label={rail.label + ' · ' + action}
					data-bank={filter}
					onclick={() => place(filter, rail.masks.indexOf(mask === full ? 0 : full))}
				>
					{rail.label} <span aria-hidden="true">{mask === full ? '−' : '+'}</span>
				</button>
			{:else}<strong
					>{reader === 'missing' ? 'No Filter' : reader === 'unwired' ? 'Filter ×' : rail.label}</strong
				>{/if}
			{#each rail.keys as key}
				{@const on = !!(mask & key.bit)}
				{@const added = newSize !== undefined && key.size === newSize}
				{@const name = socket.title + ' · ' + key.name + (added ? ' · New size' : '')}
				<button
					class:lit={on}
					class:added
					title={name}
					aria-label={name}
					aria-pressed={on}
					data-route={filter + '-' + key.bit}
					onclick={() => place(filter, rail.masks.indexOf(mask ^ key.bit))}
				>
					{#if key.part !== undefined}
						{@const [x, y, w, h] = frames[key.part][5]}
						<i
							aria-hidden="true"
							style:width={'calc(' + w + ' * var(--art-unit))'}
							style:height={'calc(' + h + ' * var(--art-unit))'}
							style:background-position={'calc(-' +
								x +
								' * var(--art-unit)) calc(-' +
								y +
								' * var(--art-unit))'}
						></i>
					{:else}
						<span>{key.count && key.count > 1 ? key.count + '×' : ''}{key.size}</span><small>crews</small>
					{/if}
				</button>
			{/each}
		</div>
	{/if}
	{#if switches.length}
		<div class="switches" class:recipe={!!recipe} class:tight={compact && switches.length > 2 && !recipe}>
			{#each switches as i}
				{@const socket = card.sockets[i]}
				{@const control = card.controls?.[i]}
				{@const value = pins[i]}
				{#if control?.kind === 'switch'}
					{@const next = (value + 1) % socket.options.length}
					{#if recipe && i !== slots[0]}<b aria-hidden="true">{control.output ? '→' : '+'}</b>{/if}
					<button
						class:lit={!!value}
						class:damaged
						class:inset={filter !== undefined}
						aria-label={socket.title + ' · ' + socket.options[value] + ' → ' + socket.options[next]}
						aria-pressed={socket.options.length === 2 ? !!value : undefined}
						data-switch={i}
						title={socket.help}
						onclick={() => place(i, next)}
					>
						{#if control.output}
							<div class="piece"><RecipeIcon {sample} kind={control.output} /></div>
						{:else if control.ingredient}
							<div class="piece"><RecipeIcon {sample} kind={control.ingredient.part} /></div>
						{/if}
						<small>{damaged ? 'Live' : control.label}</small>
						<span class:tag={control.ingredient && value}>
							{#if control.ingredient && value}<RecipeIcon {sample} kind="key" />{/if}
							{damaged ? live + ' / ' + installed : control.settings?.[value] ?? socket.options[value]}
						</span>
					</button>
				{/if}
			{/each}
			{#if recipe && !fittedOutput}
				{@const output = recipe.into}
				<b aria-hidden="true">→</b>
				<div class="product" role="img" aria-label={output} title={output}>
					<RecipeIcon {sample} kind={output} />
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.block {
		display: grid;
		width: max-content;
		padding: 2px;
		gap: 2px;
		background: #0c161e;
		border: 1px solid #4b6574;
	}
	.rail {
		display: grid;
		gap: 2px;
	}
	.rail strong,
	.rail .all {
		grid-row: 1;
		grid-column: 1 / -1;
		font: var(--game-label);
		color: #c1d3da;
		text-align: center;
	}
	.rail .all {
		flex-direction: row;
		gap: 5px;
		min-height: 30px;
		padding: 1px;
		background: #243745;
	}
	.rail.parts.pair {
		grid-template-columns: auto auto auto !important;
	}
	.rail.pair .all {
		grid-column: 1;
		min-width: 40px;
		gap: 0;
		flex-direction: column;
	}
	.rail.pair button { min-width: 42px; }
	.rail .all::after {
		display: none;
	}
	button {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		min-width: 44px;
		min-height: 42px;
		padding: 2px 4px 6px;
		border: 1px solid #455662;
		background: #172530;
		color: #acbbc4;
		cursor: pointer;
		font: var(--game-label);
	}
	.parts button {
		min-width: 36px;
		padding-inline: 1px;
	}
	button::after {
		content: '';
		position: absolute;
		bottom: 2px;
		left: 4px;
		width: 5px;
		height: 3px;
		background: #76848c;
	}
	button.lit {
		color: #e7f2ec;
		background: #25413f;
		border-color: #60958c;
	}
	button.lit::after {
		width: calc(100% - 8px);
		background: var(--lunar-mint);
	}
	/* Pair the new controls without covering the selected route's lower bar. */
	button.added::before,
	button.added span::after {
		content: '';
		position: absolute;
		top: -1px;
		width: 7px;
		height: 7px;
		border-top: 2px solid var(--lunar-sand);
	}
	button.added::before {
		left: -1px;
		border-left: 2px solid var(--lunar-sand);
	}
	button.added span::after {
		right: -1px;
		border-right: 2px solid var(--lunar-sand);
	}
	[data-reader='ready'] button.lit {
		border-color: #7295b3;
		background: #223c52;
	}
	[data-reader='ready'] button.lit::after {
		background: #a6d5f8;
	}
	[data-reader]:not([data-reader='ready']) strong {
		color: var(--lunar-coral);
	}
	[data-reader]:not([data-reader='ready']) button {
		background: #16232e;
		color: var(--lunar-muted);
		border-color: #455662;
	}
	[data-reader]:not([data-reader='ready']) button.lit::after {
		background: #80929e;
	}
	button:hover,
	button:focus-visible {
		border-color: #f9faf3;
	}
	i {
		display: block;
		background: url(/machines/pallet-parts.png) no-repeat;
		background-size: calc(128 * var(--art-unit)) auto;
		image-rendering: pixelated;
	}
	button:not(.lit) i {
		opacity: 0.48;
	}
	small {
		font-size: 11px;
		color: #b7c9d1;
	}
	.switches {
		display: flex;
		gap: 2px;
	}
	.switches button {
		flex: 1 auto;
		min-width: 58px;
	}
	.switches button.damaged { border-color: var(--lunar-coral); }
	.switches button.damaged::after { background: var(--lunar-coral); }
	.switches.tight button {
		min-width: 42px;
		padding-inline: 2px;
		font-size: 12px;
	}
	.switches.tight button small { font-size: 10px; }
	.switches button.inset {
		flex-direction: row;
		gap: 8px;
		min-height: 34px;
	}
	.recipe {
		align-items: center;
		gap: 1px;
	}
	.switches.recipe button {
		min-width: 50px;
		padding-inline: 2px;
	}
	.tag {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.recipe b {
		font: var(--game-label);
		color: #a6c1cd;
	}
	.piece,
	.product {
		display: grid;
		place-items: center;
		height: calc(24 * var(--art-unit));
	}
	.product {
		margin-inline: 3px;
	}
</style>
