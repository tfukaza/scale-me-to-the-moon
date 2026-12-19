<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { hasJack } from './construction';
	import LocalTool from './LocalTool.svelte';
	import WorkshopCue from './WorkshopCue.svelte';
	import { timestamp } from '$lib/pallet/works/playback';
	import type { Layout, Tool } from './construction';
	import type { DispatchWindow } from './dispatch-trace';
	import type { LocalBay } from './local-bay';
	import type { readerFloor } from './reader-floor';
	import type { Cue } from './tutorial';
	import type { StockItem } from '$lib/game/packet-mark';
	import type { Shift } from '$lib/pallet/works/catalog';
	import type { DispatchStop } from '$lib/pallet/works/dispatch-board';
	import type { worksArt } from '$lib/pallet/works/floor';
	import type { Playback } from '$lib/pallet/works/playback';
	import type { FloorControl, Mark, OrderCard, PodState, Receipt, Socket } from '$lib/pallet/works/types';

	let {
		aiming,
		art,
		at,
		bay,
		building,
		campaign,
		card,
		contacts,
		control,
		cue,
		dispatches,
		dispatchFocus,
		integrated,
		keyedTable,
		layout,
		linkedTool,
		machineStops,
		opened,
		operable,
		operations,
		play,
		projector,
		readers,
		receipt,
		selected,
		socket,
		tableRows,
		time,
		choiceStyle,
		chooseTool,
		closeParts,
		entryText,
		fit,
		focus,
		inspectHost,
		jump,
		podState,
		seekFloor,
		selectLocal,
		viewFloor,
		bench = $bindable(),
		carrying = $bindable(),
		hover = $bindable(),
		info = $bindable(),
		linkSlot = $bindable(),
		slot = $bindable(),
	}: {
		aiming: boolean;
		art: Awaited<ReturnType<typeof worksArt>> | undefined;
		at: number;
		bay: LocalBay | undefined;
		building: boolean;
		campaign: readonly Shift[] | undefined;
		card: OrderCard;
		contacts: ({ slot: number; x: number; y: number; width: number; height: number; }[] | undefined)[] | undefined;
		control: FloorControl | undefined;
		cue: Cue | undefined;
		dispatches: readonly number[] | undefined;
		dispatchFocus: DispatchWindow | undefined;
		integrated: boolean;
		keyedTable: Receipt['keyedTable'];
		layout: Layout;
		linkedTool: boolean | undefined;
		machineStops: false | DispatchStop[] | undefined;
		opened: boolean;
		operable: number[][];
		operations: { index: number; label: string; }[] | undefined;
		play: Playback;
		projector: number | undefined;
		readers: ReturnType<typeof readerFloor> | undefined;
		receipt: Receipt;
		selected: number;
		socket: Socket;
		tableRows: readonly StockItem[] | undefined;
		time: number;
		choiceStyle: (i: number, shape?: boolean) => string;
		chooseTool: (next: Tool) => void;
		closeParts: () => void;
		entryText: (mark: Mark) => string;
		fit: (i: number) => void;
		focus: (i: number) => void;
		inspectHost: (pad: number, slot: number, change?: number | undefined) => void;
		jump: (i: number) => void;
		podState: (pad: number) => PodState | undefined;
		seekFloor: (t: number) => void;
		selectLocal: (b: LocalBay) => void;
		viewFloor: (index: number) => void;
		bench: HTMLElement | undefined;
		carrying: LocalBay | undefined;
		hover: number;
		info: boolean;
		linkSlot: number;
		slot: number;
	} = $props();
</script>

<section class="window fitter desktop-panel desktop-window game-keys" class:inline={integrated}
	class:rule-fitter={!!socket?.ruleEditor} class:stamps={!!socket?.podGauge || !!readers || projector !== undefined} bind:this={bench}>
	{#if cue}<WorkshopCue {cue} ready={!!art && opened} />{/if}
	<div class="row" class:title-bar={!!socket?.ruleEditor} class:game-titlebar={!!socket?.ruleEditor}>
		<strong>{card.pads[selected].name}{receipt.fitted?.[selected]?.offline ? ' · Offline' : ''}</strong>
		{#if receipt.program}
			{@const roof = receipt.program.hosts.findIndex(host => host.pad === selected)}
			{#if !integrated && roof >= 0}<button onclick={() => viewFloor(roof)}>Edit roof</button>{/if}
		{/if}
		{#if operations && building && hasJack(card, receipt.fitted, selected, layout)}
			<button onclick={() => { const pad = selected; chooseTool('fiber'); linkSlot = pad; }}>Fiber</button>
		{/if}
		{#if bay && art}
			<LocalTool {art} {bay} shared={!!linkedTool} armed={aiming} select={() => bay && selectLocal(bay)} drag={() => (carrying = bay)} />
		{/if}
		{#each operable[selected] as j}
			<button class:chosen={slot === j && !aiming} aria-pressed={slot === j && !aiming} data-slot={j} onclick={() => { carrying = undefined; slot = j; }}
				>{card.sockets[j].title}</button
			>
		{/each}
		{#if socket?.ruleEditor}
			<HelpTip label="?" triggerLabel="How it works"
				text={socket.toggles ? 'All enabled checks must pass. ' + socket.help : socket.help} />
		{:else if socket || bay}<button class:chosen={info} aria-pressed={info} aria-label="How it works"
				title="How it works" onclick={() => (info = !info)}>?</button
			>{/if}
		<button class="close" aria-label="Close parts" title="Close parts" onclick={closeParts}><PixelIcon name="X" size={16} /></button>
	</div>
	{#if keyedTable?.pad === selected}
		<table class="keyed-table">
			<caption>{keyedTable.name} · {tableRows?.length ?? 0} rows</caption>
			<thead><tr><th scope="col">{keyedTable.keyLabel}</th><th scope="col">{keyedTable.valueLabel}</th></tr></thead>
			<tbody>
				{#each tableRows ?? [] as row (row.key)}
					<tr><th scope="row">{keyedTable.addresses[row.key]}</th><td>{row.cargo}</td></tr>
				{:else}<tr><td colspan="2">No pipes saved yet.</td></tr>{/each}
			</tbody>
		</table>
	{/if}
	{#if dispatchFocus && machineStops}
		{@const ticket = dispatchFocus.dispatch}
		<div class="choices service-steps" role="group" aria-label={ticket.label + ' at ' + card.pads[selected].name}>
			<strong>{ticket.label}</strong>
			{#if !machineStops.length || machineStops[0].at > time}
				<span>No stop recorded here by {timestamp(time)}.</span>
			{/if}
			{#each machineStops as stop}
				{#if stop.at <= time}
					<button onclick={() => seekFloor(stop.at)}>{stop.text} · {timestamp(stop.at)}</button>
				{/if}
			{/each}
		</div>
	{:else if operations?.length}
		<div class="choices service-steps" role="group" aria-label="Application operations">
			<strong>Application</strong>
			{#each operations as step}
				{@const event = receipt.marks[step.index]}
				<button data-app-step={step.index} class:chosen={at === step.index} aria-pressed={at === step.index} title={event.text} onclick={() => jump(step.index)}>
					{step.label} · {timestamp(event.at)}
				</button>
			{/each}
		</div>
	{/if}
	{#if contacts?.[selected]}
		<div class="choices">
			{#each contacts[selected] ?? [] as cell}
				<button aria-label={'Follow ' + card.pads[selected].name + ' slot ' + (cell.slot + 1)}
					onclick={() => inspectHost(selected, cell.slot)}>Slot {cell.slot + 1}</button>
			{/each}
		</div>
	{/if}
	{#if dispatches}
		{#if dispatches.length}
			{@const parcel = receipt.marks[dispatches[0]].request!}
			<div class="row">
				<strong>{parcel.operation} {parcel.object} · {parcel.address}</strong>
				<span>Trace dispatch (ms)</span>
				{#each dispatches as i}
					<button onclick={() => jump(i)}>{receipt.marks[i].at}</button>
				{/each}
			</div>
		{:else}
			<p>Parked · Fit a stamp to start sending parcels.</p>
		{/if}
	{/if}
	{#if bay && (aiming || !socket)}
		{#if aiming}<p>{bay.installed ? 'Pick up the module on the deck.' :
			bay.cable !== undefined ? linkedTool ? 'Fit on both hosts and disconnect RabbitMQ.' :
				'Place here to disconnect the queue and build locally.' : 'Place on the marked socket.'}</p>{/if}
		{#if info}<p>{card.sockets[bay.slot].help}</p>{/if}
	{:else if socket?.ruleEditor}
		{@const { input, action, output, choices } = socket.ruleEditor}
		<div class="rule-flow">
			<span><PixelIcon name={input.icon} size={18} />{input.label}</span>
			<PixelIcon name="ArrowRight" size={14} />
			<strong><PixelIcon name="Database" size={18} />{action}</strong>
			<PixelIcon name="ArrowRight" size={14} />
			<span><PixelIcon name={output.icon} size={18} />{output.label}</span>
		</div>
		<div class="choices rule-choices" data-tool-group role="group" aria-label={action}>
			{#each choices as choice, i}
				{@const value = play.pins[slot]}
				{@const active = socket.toggles ? !!(value & (1 << i)) : value === i}
				<HelpTip hold text={choice.detail}>
					{#snippet target(id)}
						<button class:chosen={active} aria-pressed={active} aria-describedby={id}
							onclick={() => fit(socket.toggles ? value ^ (1 << i) : i)}>
							<PixelIcon name={choice.icon} size={18} />
							<span>{choice.label}</span>
							<span class="rule-light" class:exclusive={!socket.toggles} aria-hidden="true">
								{#if active}
									{#if socket.toggles}<PixelIcon name="Check" size={13} />{:else}<i></i>{/if}
								{/if}
							</span>
						</button>
					{/snippet}
				</HelpTip>
			{/each}
		</div>
	{:else if socket}
		<div class="rack">
			{#if info}
				<p>
					{socket.help}{#if socket.jack !== undefined && socket.dial}
						{' '}Cut the fiber to disconnect.{:else if socket.jack !== undefined}
						{' '}Drag between here and {card.pads[socket.jack].name} to toggle fiber, or tap a part.{/if}
				</p>
			{/if}
			<div class="choices" class:sieve={!!socket.symbols}>
				{#if socket.toggles}
					{#each socket.toggles as label, i}
						{@const attached = (play.pins[slot] & (1 << i)) !== 0}
						<button
							aria-label={label}
							data-bit={i}
							class:chosen={attached}
							aria-pressed={attached}
							onclick={() => fit(play.pins[slot] ^ (1 << i))}
						>
							<i style={choiceStyle(i + 1)}></i>{attached ? '✓ ' : ''}{label}
						</button>
					{/each}
				{:else if socket.symbols}
					{@const masks = 1 << socket.symbols.length}
					{@const mask = play.pins[slot] < masks ? play.pins[slot] : 0}
					{#each socket.symbols as symbol, i}
						{@const included = (mask & (1 << i)) !== 0}
						<button
							aria-label={symbol.name}
							data-bit={i}
							aria-pressed={included}
							class:chosen={included}
							onclick={() => fit(mask ^ (1 << i))}
						>
							<i class="piece" style={choiceStyle(symbol.part, true)}></i>
							<span
								>{included ? '✓ ' : ''}{symbol.name}{#if socket.reach}<small>{symbol.reach} boxes</small
									>{/if}</span
							>
						</button>
					{/each}
					<button onclick={() => fit(0)}>None</button>
					<button onclick={() => fit(masks - 1)}>All</button>
					{#each socket.options.slice(masks) as label, i}
						<button
							data-part={masks + i}
							aria-pressed={play.pins[slot] === masks + i}
							class:chosen={play.pins[slot] === masks + i}
							onclick={() => fit(masks + i)}>{label}</button
						>
					{/each}
				{:else if control?.kind === 'filter'}
					{@const mask = control.masks[play.pins[slot]]}
					{#each control.keys as key}
						{@const enabled = !!(mask & key.bit)}
						<button
							aria-pressed={enabled}
							class:chosen={enabled}
							onclick={() => fit(control.masks.indexOf(mask ^ key.bit))}
							>{enabled ? '✓ ' : ''}{key.name}</button
						>
					{/each}
				{:else}
					{#each socket.options as label, i}
						{#if !campaign || socket.jack === undefined || i > 0}
						<button
							data-part={i}
							draggable="true"
							ondragstart={(e) => {
								e.dataTransfer?.setData('application/x-factory-part', String(i));
							}}
							ondragend={() => (hover = -1)}
							aria-pressed={play.pins[slot] === i}
							class:chosen={play.pins[slot] === i}
							onclick={() => fit(i)}
						>
							{#if socket.faces}<i class="piece" style={choiceStyle(socket.faces[i], true)}></i>
							{:else if !campaign}<i style={choiceStyle(i)}></i>{/if}{label}
						</button>
						{/if}
					{/each}{/if}
			</div>
		</div>
	{:else if keyedTable?.pad !== selected || receipt.fitted?.[selected]?.offline}
		{@const link = card.sockets.find((s) => s.jack === selected)}
		{#if receipt.fitted?.[selected]?.offline && link}
			<p>Offline. Connect fiber from {card.pads[link.pad].name} to bring this machine online.</p>
			<button onclick={() => link && focus(link.pad)}>Open {card.pads[link.pad].name}</button>
		{:else}
			{@const focused = receipt.marks[at]}
			{@const latest = operations && focused && (focused.pad === selected || focused.from === selected)
				? focused : play.stations[selected].last}
			{@const state = receipt.disks?.at(time)}
			{@const scheduling = !receipt.fitted?.[selected]?.host && podState(selected)}
			<p>
				{#if scheduling}
					Kubernetes places Pods on hosts. Ready Pods answer requests.
					{#if scheduling.pending}{scheduling.pending} pending. {scheduling.reason}
					{:else}{scheduling.ready} of {scheduling.desired} ready.{/if}
				{:else if state && state.pad === selected}
					PostgreSQL · Pod {state.pod} · {state.phase} · {state.restarts} {state.restarts === 1 ? 'restart' : 'restarts'}.
					{state.volume ? 'Volume in zone ' + state.zone : 'Pod storage'} ·
					{state.rows.length ? state.rows.map(row => '#' + row.key + ' v' + row.version).join(', ') : 'Empty'}.
				{:else if state && receipt.fitted?.[selected]?.host}
					No PostgreSQL writer here. {state.host ? 'Writer on ' + state.host + '.' : 'Waiting for placement.'}
				{:else}{latest ? entryText(latest) :
					(operations ? operations.length ? 'Select an operation to replay its first occurrence.' : 'No application traffic in this run.' : 'Fixed equipment. Follow the first delivery on the floor.')}
				{/if}
			</p>
			{@const first = operations?.length ? -1 : receipt.marks.findIndex((m) => m.pad === selected)}
			{#if first !== -1}
				<button onclick={() => jump(first)}>{scheduling ? 'First placement' : 'First receipt'}</button>
			{/if}
		{/if}
	{/if}
</section>

<style>
	:global(.flight) .fitter .rack {
		justify-content: flex-start;
	}
	:global(.flight) .fitter .rack p {
		order: 1;
		max-width: 550px;
	}
	:global(.flight) .fitter > .row > button,
	:global(.flight) .choices button {
		min-height: 40px;
	}
	:global(.flight) .fitter.stamps :is(.choices button, .close) {
		min-width: 44px;
		min-height: 44px;
	}
	.choices.sieve {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.sieve button {
		font-size: 13px;
		min-height: 44px;
		justify-content: center;
		text-wrap: balance;
	}
	.sieve small {
		display: block;
		color: var(--lunar-muted);
		margin-top: 4px;
	}
	i.piece {
		background-image: url(/machines/pallet-parts.png);
		background-size: calc(128 * var(--art-unit)) auto;
		flex-shrink: 0;
	}
	.rack:has(.sieve) p {
		max-width: 29%;
	}
	:global(.above) .fitter {
		order: -1;
	}
	p {
		margin: 0;
	}
	.row,
	.rack {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.rack {
		justify-content: space-between;
	}
	button {
		font: var(--game-label);
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 0;
		padding: 2px 5px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button.chosen,
	button:focus-visible {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	small {
		font: var(--game-label);
		color: var(--lunar-muted);
	}
	.choices {
		display: flex;
		gap: 4px;
	}
	.service-steps { align-items: center; max-height: 22dvh; overflow: auto; }
	.fitter { padding: 6px; background: var(--lunar-panel); }
	.keyed-table { width: 100%; margin-block: var(--ui-gap); border-collapse: collapse; text-align: left; }
	.keyed-table caption { padding-block: 4px; text-align: left; color: var(--lunar-sand); }
	.keyed-table th,
	.keyed-table td { padding: 4px 6px; border-bottom: 1px solid var(--lunar-edge); }
	.fitter.rule-fitter {
		width: min(100%, 386px);
		padding: var(--ui-seam);
		margin-inline: auto 0;
		font: var(--game-label);
	}
	.rule-fitter .game-titlebar { gap: var(--ui-seam); }
	.rule-fitter .game-titlebar strong { color: white; margin-inline-end: var(--ui-gap); }
	.rule-fitter .game-titlebar button { min-height: var(--ui-key-height); padding: var(--ui-key-padding); }
	.rule-fitter button.chosen { background: var(--desktop-title); color: white; }
	.rule-flow {
		display: grid;
		grid-template-columns: 1fr auto 1.45fr auto 1fr;
		gap: var(--ui-seam);
		align-items: center;
		padding: var(--ui-gap);
		background: var(--desktop-paper);
		text-align: center;
		font-size: 11px;
	}
	.rule-flow :is(span, strong) { display: grid; justify-items: center; gap: var(--ui-seam); }
	.rule-fitter .game-titlebar :global(.help-trigger) {
		background: var(--lunar-raised);
		color: var(--desktop-title);
		min-width: var(--ui-key-height);
		min-height: var(--ui-key-height);
		text-align: center;
		border: 1px solid;
		border-color: var(--desktop-bevel);
	}
	.rule-fitter .rule-choices { display: grid; gap: var(--ui-seam); }
	.rule-fitter .rule-choices button {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: var(--ui-gap);
		text-align: left;
		width: 100%;
		min-height: 40px;
		padding: var(--ui-seam) var(--ui-gap);
	}
	.rule-light {
		box-sizing: border-box;
		width: 15px;
		height: 15px;
		border: 1px solid currentColor;
		display: grid;
		place-items: center;
	}
	.rule-light.exclusive { border-radius: 50%; }
	.rule-light.exclusive i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
	@media (min-width: 960px) and (pointer: fine) {
		:global(.flight) .fitter.rule-fitter .game-titlebar button { min-height: var(--ui-key-height); }
		.rule-fitter .rule-choices button { min-height: var(--ui-key-height); }
		:global(.flight) .fitter.rule-fitter {
			position: fixed;
			z-index: 4;
			inset: auto var(--desktop-gap) calc(var(--dock) + var(--ui-gap)) auto;
			margin: 0;
			width: 386px;
		}
	}
	.row,
	.choices {
		flex-wrap: wrap;
		gap: 6px;
	}
	.rack {
		margin-top: 9px;
	}
	.rack p {
		max-width: 54%;
	}
	.choices button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 5px 9px;
	}
	i {
		display: block;
		background: url(/machines/pallet-switchbank.png) no-repeat;
		image-rendering: pixelated;
		background-size: calc(192 * var(--art-unit)) auto;
	}
	.close {
		margin-left: auto;
	}
	strong {
		color: var(--lunar-sand);
		font-weight: 400;
	}
	:global(.workbench) .game-keys button:is(.chosen, [aria-pressed=true]) {
		background: var(--desktop-title);
		color: white;
	}
	@media (max-width: 740px) {
		.choices.sieve {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.rack:has(.sieve) p {
			max-width: none;
		}
		button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.row {
			gap: 4px;
		}
		.rack {
			display: block;
		}
		.rack p {
			max-width: 100%;
			margin-bottom: 7px;
		}
		.fitter {
			padding: 7px;
		}
	}
	:global(.flight) .fitter.inline { width: 100%; padding: 4px; }
	:global(.flight) .fitter.inline button { min-width: 44px; min-height: 44px; }
	:global(.flight) .fitter {
		box-sizing: border-box;
		width: min(calc(100% - 2 * var(--desktop-gap)), 1080px);
		margin: 4px auto;
		position: relative;
		flex: none;
	}
	:global(.expanse) .fitter { position: fixed; bottom: 66px; inset-inline: 0; z-index: 4; background: var(--lunar-panel); }
	:global(.flight.overlay) *:is(.fitter:not(.inline), :global(.assembly-controls)) {
		position: fixed;
		inset: auto var(--desktop-gap) calc(var(--dock) + var(--ui-gap)) auto;
		width: min(calc(100% - 2 * var(--desktop-gap)), 420px);
		max-height: calc(100dvh - var(--dock) - 64px);
		overflow: auto;
		margin: 0;
		z-index: 5;
	}
	:global(.flight.overlay) .fitter.rule-fitter { width: min(calc(100% - 2 * var(--desktop-gap)), 386px); }
	@media (max-width: 665px) {
		:global(.flight.overlay) *:is(.fitter:not(.inline), :global(.assembly-controls)) {
			inset: auto var(--desktop-gap) calc(var(--dock) + var(--ui-gap));
			width: auto;
			max-height: 55dvh;
		}
	}
</style>
