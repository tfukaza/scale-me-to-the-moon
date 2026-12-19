<script lang="ts">
	import type { DiskFrame, DiskPressure, DiskVisit } from './mounted-disks';
	import type { Fitted, Socket } from './types';

	type Rack = NonNullable<Fitted['host']>;
	let { frame, pad, name, power, phase, control, option, left, top, unit, visit, pressure, clock, rentTop, start, rent, onclick }: {
		frame: DiskFrame;
		visit?: DiskVisit;
		pressure?: DiskPressure;
		pad: number;
		name: string;
		power?: Rack['power'];
		phase?: Rack['placements'][number]['phase'];
		control?: Socket;
		option: number;
		clock?: Socket;
		rentTop: number;
		start: number;
		rent: (value: number) => void;
		left: number;
		top: number;
		unit: number;
		onclick: (e: MouseEvent) => void;
	} = $props();

	const owns = $derived(frame.pad === pad);
	const template = $derived(control?.templateUnits);
	const burst = $derived(pressure && pressure.arrived > 1 ? pressure : undefined);
	const half = $derived(Math.max(clock || template ? 70 : 59, 72 * unit));
	const contents = $derived(frame.rows.length === 1 ? '#' + frame.rows[0].key
		: frame.rows.length ? frame.rows.length + ' rows' : 'Empty');
	const off = $derived(phase === 'offline' || phase === 'unavailable');
	const boot = $derived(owns && frame.phase === 'starting');
	const header = $derived(template ? name : power ? power.id + (owns && !frame.volume ? ' · ' + power.zone + ' · Pod ' + frame.pod : ' · Zone ' + power.zone)
		: frame.volume ? frame.zone ? 'Volume · ' + frame.zone : 'Volume' : '+ Volume');
	const hint = $derived(template ? control?.help : power
		? control?.powerZones ? 'Move ' + power.id + ' to zone ' + control.powerZones[(option + 1) % control.options.length] : 'Inspect ' + power.id
		: frame.volume ? 'Switch to Pod storage' : 'Fit a persistent volume');
</script>

<button data-pad={pad} class:volume={!power && !template} class:fixed={!control}
	class:warn={off || boot || (!power && frame.volume && !frame.host)} class:refused={burst?.refused}
	style:left={'clamp(var(--half), ' + left + 'px, 100% - var(--half))'} style:top={top + 'px'}
	style:--half={half + 'px'}
	aria-label={template && control ? control.title + ' · ' + control.options[option] : undefined}
	title={burst ? burst.queued + ' queued, ' + burst.waiting + ' waiting for a connection. ' + hint : hint} {onclick}>
	{#if burst?.refused}{power?.id} · {power?.zone} · {burst.refused} refused
	{:else}{header}{#if control?.powerZones}{' ↻'}{/if}{/if}
	<small>
		{#if template && control}
			Writer · {control.options[option]} ↻
		{:else if burst}
			{#if burst.active || burst.queued}{burst.active} busy · {burst.queued} queued
			{:else}{burst.returned}/{burst.total} back{/if}
		{:else if visit && visit.pod === frame.pod && (power ? owns && !frame.volume : frame.volume)}
			{visit.action === 'write' ? 'Writing' : 'Finding'} #{visit.key}
		{:else if !power}
			{frame.volume ? (frame.host ?? 'Detached') + ' · ' + contents : 'Using local'}
		{:else if off}
			Power out
		{:else if !owns}
			{phase === 'starting' ? 'Booting' : phase === 'idle' ? 'Not leased' : 'No writer'}
		{:else if !frame.volume}
			{boot ? frame.restarts ? 'Restart' : 'Starting' : 'Local'} · {contents}
		{:else}
			Pod {frame.pod} · {boot ? frame.restarts ? 'Restart' : 'Starting' : 'Mounted'}
		{/if}
	</small>
	<span>{hint}</span>
</button>
{#if clock}
	<button class="rent" style:left={'min(' + (left + half + 4) + 'px, 100% - 96px)'} style:top={(rentTop || top) + 'px'}
		aria-label={clock.title + ' · ' + clock.options[start]} title={clock.help}
		onclick={() => clock && rent((start + 1) % clock.options.length)}>
		Rent ↻<small>{clock.options[start]}</small>
	</button>
{/if}

<style>
	button {
		position: absolute;
		width: calc(2 * var(--half));
		transform: translateX(-50%);
		border: 1px solid #a48a5c;
		background: #142331;
		padding: 3px 1px;
		color: #ffd284;
		line-height: 1.35;
		min-height: 44px;
	}
	button.fixed { color: #d3dee2; border-color: transparent; }
	button.refused { color: var(--lunar-coral); border-color: var(--lunar-coral); }
	button.rent { width: 94px; transform: none; }
	button:is(:focus-visible, :hover) { border-color: var(--lunar-mint); }
	button[data-pad]::before {
		content: '';
		position: absolute;
		bottom: 100%;
		left: 50%;
		transform: translateX(-50%);
		width: calc(135 * var(--art-unit));
		height: calc(139 * var(--art-unit));
	}
	button.volume::before {
		width: calc(92 * var(--art-unit));
		height: calc(109 * var(--art-unit));
	}
	small {
		display: block;
		font-size: 12px;
		color: #e0e4e8;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.warn small { color: #ffbd91; }
	span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
