<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import type { RowBinding } from '$lib/game/resources/row-binding';
	import BlueprintColumnIcon, { blueprintColumnLabel } from '$lib/pallet/works/BlueprintColumnIcon.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PixelIcon from '../PixelIcon.svelte';

	type Field = 'key' | 'field';
	let { lookup, reference, rowFields, ticketFields, columns, destination, batchable, update }: {
		lookup: RowBinding;
		reference: string;
		rowFields: readonly string[];
		ticketFields: readonly string[];
		columns: readonly string[];
		destination?: Snippet<[string]>;
		batchable: boolean;
		update: (binding: RowBinding) => void;
	} = $props();

	const pickerId = $props.id();
	const fieldNames = { key: 'Key field', field: 'Match column' };
	let editing = $state<Field>();
	let tray = $state<HTMLDivElement>();
	let trigger: HTMLButtonElement | undefined;
	const keyFields = $derived(lookup.from === 'row' ? rowFields : ticketFields);
	const choices = $derived(editing === 'key' ? keyFields : columns);

	async function open(field: Field, button: HTMLButtonElement, keyboard: boolean) {
		if (editing === field) {
			close();
			return;
		}
		trigger = button;
		editing = field;
		if (keyboard) {
			await tick();
			(tray?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
				?? tray?.querySelector<HTMLButtonElement>('.part-choice'))?.focus();
		}
	}

	function close() {
		editing = undefined;
		trigger?.focus();
	}

	function dismiss(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		close();
	}

	function choose(field: Field, column: string) {
		if (lookup[field] !== column) update({ ...lookup, [field]: column });
		close();
	}
</script>

{#snippet socket(field: Field)}
	{@const label = fieldNames[field] + ': ' + blueprintColumnLabel(lookup[field])}
	<HelpTip text={label} hold>
		{#snippet target(id)}
			<button class="game-key socket" aria-label={label} aria-describedby={id}
				aria-expanded={editing === field} aria-controls={editing ? pickerId : undefined}
				onclick={event => open(field, event.currentTarget, event.detail === 0)}>
				<span class="part"><BlueprintColumnIcon column={lookup[field]} size={45} /></span>
				<span class="purpose">{field === 'key' ? 'Key' : 'Match column'}</span>
				<span class="disclose" aria-hidden="true"></span>
			</button>
		{/snippet}
	</HelpTip>
{/snippet}

{#snippet keySource()}
	<HelpTip text="Key source · Choose where to read the incoming value." hold>
		{#snippet target(id)}
			<label class="selector">
				<PixelIcon name="FileText" size={18} />
				<select class="game-field" aria-label="Key source" aria-describedby={id} value={lookup.from} onchange={event => {
					const from = event.currentTarget.value;
					editing = undefined;
					update(from === 'row'
						? { ...lookup, from, key: reference }
						: { ...lookup, from: 'ticket', key: ticketFields[0], mode: undefined });
				}}>
					<option value="ticket">Ticket</option>
					<option value="row">Returned row</option>
				</select>
			</label>
		{/snippet}
	</HelpTip>
{/snippet}

{#snippet batchControl()}
	{#if batchable && lookup.from === 'row'}
		<div class="strategy">
			<HelpTip text="Fetch all matching keys in one query. Switch off to query one key at a time." hold>
				{#snippet target(id)}
					<button class="game-key batch" aria-label="Batch keys" aria-pressed={lookup.mode === 'batch'}
						aria-describedby={id} onclick={() => update({ ...lookup, mode: lookup.mode === 'batch' ? undefined : 'batch' })}>
						<span class="batch-state" aria-hidden="true">
							{#if lookup.mode === 'batch'}<PixelIcon name="Check" size={9} />{/if}
						</span>
						Batch keys
					</button>
				{/snippet}
			</HelpTip>
		</div>
	{/if}
{/snippet}

<div class="lookup-schematic">
	{#if destination}
		<div class="lookup-diagram" role="group" aria-label="Prepare a key and match column">
			<section class="terminal">
				<b>Read key</b>
				{@render keySource()}
				{@render socket('key')}
			</section>
			<div class="travel" aria-hidden="true"><span>Look up</span><div class="wire"></div></div>
			<section class="terminal table-stage">
				<b>Search table</b>
				<HelpTip text="Table · Choose which table to search." hold>
					{#snippet target(id)}
						<div class="selector">
							<PixelIcon name="Database" size={18} />
							{@render destination(id)}
						</div>
					{/snippet}
				</HelpTip>
				{@render socket('field')}
				{@render batchControl()}
			</section>
		</div>
	{:else}
		<div class="builder-fields" role="group" aria-label="Prepare a key and match column">
			<div class="builder-source">
				{#if batchable && lookup.from === 'row'}
					{@render keySource()}
					{@render batchControl()}
				{:else}
					<b>Read key from</b>
					{@render keySource()}
				{/if}
			</div>
			<div class="builder-sockets">
				{@render socket('key')}
				{@render socket('field')}
			</div>
		</div>
	{/if}

	{#if editing}
		{@const field = editing}
		<div class="tray" data-tool-group id={pickerId} role="group" aria-label={fieldNames[field]} bind:this={tray}>
			<div class="tray-head">
				<b>{fieldNames[field]}</b>
				<button class="game-key close-tray" aria-label="Close column picker" onclick={close} onkeydown={dismiss}>
					<PixelIcon name="X" size={18} />
				</button>
			</div>
			<div class="choices">
				{#each choices as column (column)}
					{@const name = blueprintColumnLabel(column)}
					<HelpTip text={name} hold>
						{#snippet target(id)}
							<button class="game-key part-choice" aria-label={name} aria-pressed={lookup[field] === column}
								aria-describedby={id} onclick={() => choose(field, column)} onkeydown={dismiss}>
								<BlueprintColumnIcon {column} size={27} />
							</button>
						{/snippet}
					</HelpTip>
				{/each}
			</div>
		</div>
	{/if}

</div>

<style>
	.lookup-schematic { container-type: inline-size; }
	.builder-fields, .builder-source, .builder-sockets { display: grid; gap: 4px; }
	.builder-source, .builder-sockets { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; }
	.builder-fields .socket { grid-template-columns: auto minmax(0, 1fr) 9px; }
	.builder-fields .part { grid-column: 1; grid-row: 1; }
	.builder-fields .purpose { grid-column: 2; grid-row: 1; justify-self: start; }
	.builder-fields .disclose { grid-column: 3; }
	.lookup-diagram {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(48px, .45fr) minmax(0, 1fr);
		align-items: start;
		margin-block: 3px;
	}
	.terminal {
		display: grid;
		grid-template-rows: auto 30px auto;
		min-width: 0;
		gap: 4px;
		padding: 6px;
		border: 1px solid;
		border-color: var(--desktop-pressed);
		background: var(--desktop-paper);
		color: var(--desktop-title);
	}
	.terminal > b { font-size: var(--game-body-size, 14px); }
	.table-stage { background: var(--lunar-raised); }

	.selector { display: flex; align-items: center; gap: 3px; min-width: 0; width: 100%; }
	.selector :global(select) { min-height: 28px; }
	.selector :global(label) { flex: 1; min-width: 0; }
	.socket {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) 12px;
		gap: 4px;
		align-items: center;
		justify-items: center;
		width: 100%;
		min-height: 49px;
		margin: 0;
		padding: 2px 4px;
	}
	.part { grid-column: 1; grid-row: 1; display: grid; place-items: center; }
	.purpose { grid-column: 2; grid-row: 1; justify-self: start; text-align: left; }
	.disclose {
		grid-column: 3;
		grid-row: 1;
		border: 4px solid transparent;
		border-bottom: 0;
		border-top-color: currentColor;
	}
	.socket[aria-expanded="true"] { border-color: var(--desktop-pressed); background: var(--desktop-paper); }
	.travel {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 4px;
		text-align: center;
		margin-top: 66px;
		color: var(--desktop-title);
	}
	.travel span { font-size: 11px; }
	.wire { position: relative; height: 2px; background: currentColor; }
	.wire::after {
		content: ''; position: absolute; right: 0; top: 50%; transform: translateY(-50%);
		border: 5px solid transparent; border-right: 0; border-left: 6px solid currentColor;
	}
	@container (max-width: 370px) {
		.terminal { padding: 4px; }
		.socket { grid-template-columns: minmax(0, 1fr) 9px; }
		.part, .purpose { grid-column: 1; justify-self: center; }
		.part { grid-row: 1; }
		.purpose { grid-row: 2; font-size: 11px; }
		.disclose { grid-column: 2; }
		.travel { margin-top: 69px; }
	}

	.tray {
		margin-top: 4px;
		padding: 3px;
		border: 1px solid;
		border-color: var(--desktop-pressed);
		background: var(--desktop-paper);
		color: var(--desktop-title);
	}
	.tray-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 3px; padding-left: 3px; }
	.close-tray { display: grid; place-items: center; min-height: 24px; width: 24px; padding: 0; }
	.choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(42px, 1fr)); gap: 2px; }
	.part-choice { display: grid; place-items: center; min-height: 42px; width: 100%; padding: 2px; }
	.strategy { display: flex; }
	.batch { display: flex; align-items: center; min-height: 26px; gap: 4px; }
	.batch-state { display: grid; place-items: center; box-sizing: border-box; width: 13px; height: 13px; border: 1px solid currentColor; }
</style>
