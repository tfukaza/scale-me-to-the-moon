<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import BlueprintColumnIcon, { blueprintColumnLabel } from '$lib/pallet/works/BlueprintColumnIcon.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import type { Row, Value } from '$lib/game/resources/rows';
	import type { RecordItem, RecordReply } from './linked-tables';

	let { reply, expected, label }: { reply?: RecordReply; expected?: RecordItem; label?: string } = $props();

	interface PartSlot {
		field: string;
		value: Value | undefined;
		target: Value | undefined;
	}

	const planSpine = ['cone', 'body'];
	const chambers = ['chamberA', 'chamberB'];
	const fittings = ['pipe', 'valve'];
	const planDrawn = new Set(['name', ...planSpine]);
	const engineDrawn = new Set(['id', 'tank', ...chambers, 'nozzle', ...fittings]);

	function slots(row: Row | null | undefined, target: Row | null | undefined) {
		const fields = new Set([...Object.keys(target ?? {}), ...Object.keys(row ?? {})]);
		return [...fields].map(field => ({ field, value: row?.[field], target: target?.[field] }));
	}

	function inOrder(slots: readonly PartSlot[], fields: readonly string[]) {
		return fields.flatMap(field => slots.find(slot => slot.field === field) ?? []);
	}

	function valueText(value: Value | undefined, engineId: boolean) {
		if (value === undefined) return 'Missing';
		return engineId ? '#' + value : String(value);
	}
</script>

{#snippet tile(slot: PartSlot, related = false, identity = false)}
	{@const engineId = related && slot.field === 'id'}
	{@const column = engineId ? 'engine_id' : slot.field}
	{@const name = blueprintColumnLabel(column)}
	{@const different = !!expected && slot.value !== slot.target}
	{@const actual = valueText(slot.value, engineId)}
	{@const wanted = slot.target === undefined ? 'No value expected' : 'Expected ' + valueText(slot.target, engineId)}
	<HelpTip text={name}>
		{#snippet target(tip, toggle)}
			<button type="button" class="slot" class:identity class:different class:missing={slot.value === undefined}
				aria-label={name + ' · ' + actual + (different ? ' · ' + wanted : '')} aria-describedby={tip} onclick={toggle}>
				{#if !identity}<span class="sprite"><BlueprintColumnIcon {column} variant={slot.value} size={36} /></span>{/if}
				{#if different}<span class="mismatch"><PixelIcon name="X" size={11} /></span>{/if}
				<span class="actual">{actual}</span>
				{#if different}<small>{wanted}</small>{/if}
			</button>
		{/snippet}
	</HelpTip>
{/snippet}

{#snippet engineLink(fitted: boolean)}
	<div class="engine-link" class:unfitted={!fitted} aria-hidden="true">
		<span>Engine slot</span>
		<div class="link-line"><PixelIcon name="ArrowRight" size={18} /></div>
	</div>
{/snippet}

{#snippet assembly(item: RecordItem)}
	{@const root = slots(item.root, expected?.root)}
	{@const related = slots(item.related, expected?.related)}
	{@const namedPlan = root.find(slot => slot.field === 'name')}
	{@const rocketParts = inOrder(root, planSpine)}
	{@const engineId = related.find(slot => slot.field === 'id')}
	{@const tank = related.find(slot => slot.field === 'tank')}
	{@const nozzle = related.find(slot => slot.field === 'nozzle')}
	{@const engineChambers = inOrder(related, chambers)}
	{@const engineFittings = inOrder(related, fittings)}
	{@const hasEngine = item.related !== undefined || expected?.related !== undefined}
	<div class="diagram" class:paired={hasEngine}>
		<section class="assembly" aria-label="Plan">
			<div class="assembly-head">
				<BlueprintColumnIcon column="plans" size={36} />
				<span class="assembly-title">Plan</span>
				{#if namedPlan}{@render tile(namedPlan, false, true)}{/if}
				{#if hasEngine && !rocketParts.length}{@render engineLink(!!item.related)}{/if}
			</div>
			{#if rocketParts.length}
				<div class="plan-spine spine">
					{#each rocketParts as slot (slot.field)}
						{@render tile(slot)}
					{/each}
					{#if hasEngine}{@render engineLink(!!item.related)}{/if}
				</div>
			{:else if !root.length}
				<span class="empty">No plan fields</span>
			{/if}
			{#if root.some(slot => !planDrawn.has(slot.field))}
				<div class="extra-fields">
					{#each root.filter(slot => !planDrawn.has(slot.field)) as slot (slot.field)}
						{@render tile(slot)}
					{/each}
				</div>
			{/if}
		</section>
		{#if hasEngine}
			<section class="assembly engine" aria-label="Engine">
				<div class="assembly-head">
					<BlueprintColumnIcon column="engines" size={36} />
					<span class="assembly-title">Engine</span>
					{#if engineId}{@render tile(engineId, true, true)}{/if}
				</div>
				{#if !item.related}
					<span class="empty">{item.related === null ? 'No engine' : 'No engine returned'}</span>
				{/if}
				{#if expected?.related === null && item.related !== null}
					<div class="empty"><PixelIcon name="X" size={12} /> Expected no engine</div>
				{/if}
				{#if tank || nozzle || engineChambers.length || engineFittings.length}
					<div class="engine-parts" class:with-fittings={!!engineFittings.length}>
						{#if tank || nozzle || engineChambers.length}
							<div class="engine-spine spine">
								{#if tank}{@render tile(tank, true)}{/if}
								{#if engineChambers.length}
									<div class="chambers">
										{#each engineChambers as slot (slot.field)}
											{@render tile(slot, true)}
										{/each}
									</div>
								{/if}
								{#if nozzle}{@render tile(nozzle, true)}{/if}
							</div>
						{/if}
						{#if engineFittings.length}
							<div class="fittings">
								{#each engineFittings as slot (slot.field)}
									{@render tile(slot, true)}
								{/each}
							</div>
						{/if}
					</div>
				{/if}
				{#if related.some(slot => !engineDrawn.has(slot.field))}
					<div class="extra-fields">
						{#each related.filter(slot => !engineDrawn.has(slot.field)) as slot (slot.field)}
							{@render tile(slot, true)}
						{/each}
					</div>
				{/if}
			</section>
		{/if}
	</div>
{/snippet}

<div class="record">
	{#if label}<b class="record-label">{label}</b>{/if}
	{#if !reply}
		<span>No schematic</span>
	{:else if 'items' in reply}
		<span>{reply.items.map(item => {
			const name = item.root.name ?? Object.values(item.root).join(' ');
			const engine = item.related?.id;
			return name + (engine !== undefined ? ' (engine #' + engine + ')' : item.related === null ? ' (no engine)' : '');
		}).join(' → ') || 'Empty page'}</span>
	{:else}
		{@render assembly(reply)}
	{/if}
</div>

<style>
	.record { container-type: inline-size; margin-block: 6px; }
	.record-label { display: block; margin-bottom: 4px; }
	.diagram.paired {
		--engine-link-width: 78px;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--engine-link-width) minmax(0, 1.65fr);
		align-items: start;
	}
	.engine { grid-column: 3; }
	.assembly {
		display: grid;
		align-content: start;
		min-width: 0;
		background: var(--desktop-face);
		border: 1px solid;
		border-color: var(--desktop-pressed);
	}
	.assembly-head {
		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 4px;
		padding: 2px 6px;
		min-height: 40px;
		border-bottom: 1px solid var(--lunar-edge);
		background: var(--desktop-paper);
	}
	.assembly-title { font-weight: bold; min-width: 0; }
	.engine-link {
		position: absolute;
		inset-inline-start: calc(100% + 1px);
		inset-block-end: 24px;
		display: grid;
		grid-template-rows: auto 18px;
		justify-items: center;
		inline-size: var(--engine-link-width);
		color: var(--desktop-title);
		font-size: 12px;
	}
	.assembly-head .engine-link { inset-block-end: 8px; }
	.engine-link span { padding-inline: 4px; }
	.link-line {
		position: relative;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		inline-size: 100%;
	}
	.link-line::before {
		position: absolute;
		content: '';
		inset-inline: 0 14px;
		border-top: 2px solid var(--desktop-title);
	}
	.engine-link.unfitted .link-line { opacity: .55; }
	.engine-link.unfitted .link-line::before { border-top-style: dashed; }
	.spine { position: relative; display: grid; justify-items: center; align-content: start; gap: 5px; }
	.spine::before {
		position: absolute;
		content: '';
		inset: 4px auto;
		left: calc(50% - 1px);
		width: 2px;
		background: var(--lunar-edge);
	}
	.plan-spine { padding: 6px; }
	.engine-parts {
		--fitting-gap: 12px;
		display: grid;
		justify-content: center;
		align-items: center;
		gap: 5px;
		padding: 6px;
	}
	.engine-parts.with-fittings:has(.engine-spine) {
		grid-template-columns: minmax(0, max-content) minmax(0, max-content);
		gap: var(--fitting-gap);
	}
	.fittings {
		position: relative;
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 5px;
	}
	.engine-spine + .fittings::before {
		position: absolute;
		content: '';
		inset-inline-end: 100%;
		top: calc(50% - 1px);
		width: var(--fitting-gap);
		height: 2px;
		background: var(--lunar-edge);
	}
	.chambers { display: flex; align-items: center; justify-content: center; gap: 3px; z-index: 0; }
	.extra-fields { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; padding: 6px; }
	.slot {
		position: relative;
		display: flex;
		flex: 1;
		min-width: 0;
		min-height: 52px;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1px;
		margin: 0;
		padding: 3px 6px;
		border: 1px solid;
		border-color: var(--desktop-bevel);
		background: var(--desktop-paper);
		color: var(--desktop-title);
		font: inherit;
		font-size: 12px;
		cursor: help;
		overflow-wrap: anywhere;
	}
	.slot:hover, .slot:focus-visible { border-color: currentColor; }
	.slot.identity { min-height: 30px; }
	.slot.different {
		border-color: var(--desktop-title);
		background: color-mix(in srgb, var(--desktop-paper) 94%, var(--desktop-title));
	}
	.slot.different.identity { padding-inline-end: 13px; }
	.sprite { display: grid; place-items: center; block-size: 36px; }
	.slot.missing .sprite { opacity: .48; }
	.actual { font-weight: bold; line-height: 1.15; }
	.mismatch { position: absolute; top: 1px; right: 1px; display: grid; place-items: center; }
	.empty { display: flex; align-items: center; gap: 3px; margin: 4px 6px; }
	small { display: block; font-size: .86em; line-height: 1.1; }
	@container (max-width: 410px) {
		.diagram.paired {
			--engine-link-width: 20px;
			grid-template-columns: minmax(84px, .85fr) var(--engine-link-width) minmax(0, 1.7fr);
		}
		.assembly-head { display: flex; flex-wrap: wrap; gap: 2px; justify-content: center; }
		.engine-link { grid-template-rows: 18px; }
		.engine-link span { display: none; }
		.link-line::before { inset-inline-end: 10px; }
		.engine-parts { --fitting-gap: 4px; }
		.slot { padding-inline: 3px; }
	}
	@container (max-width: 310px) {
		.diagram.paired { grid-template-columns: minmax(0, 1fr); }
		.engine { grid-column: 1; }
		.engine-link {
			position: relative;
			inset: auto;
			inline-size: 100%;
			grid-template: 1fr / auto 18px;
			justify-content: center;
			align-items: center;
			margin: 0;
			min-height: 28px;
		}
		.assembly-head .engine-link { inset: auto; }
		.engine-link span { display: inline; }
		.link-line { rotate: 90deg; width: 28px; }
	}
</style>
