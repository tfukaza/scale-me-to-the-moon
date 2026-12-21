<script lang="ts">
	import HelpTip from '$lib/ui/kit/HelpTip.svelte';
	import PixelIcon from '$lib/ui/kit/PixelIcon.svelte';
	import Stat from '$lib/ui/kit/Stat.svelte';
	import Stepper from '$lib/ui/kit/Stepper.svelte';
	import BuildingThumb from './BuildingThumb.svelte';

	/**
	 * The top of a building's window: its picture, then what it is doing now as a row of tiles (speed, rent) over its load bar,
	 * then its performance, a platform's throughput and autoscaling as steppers. It shows readings the floor gives it and
	 * reports each change.
	 */
	let { type, kind, replica, tier, maxTier, rent, capacity, load, offline, cells, decks, autoscale, ontier, ondecks, onautoscale }: {
		type: string;
		/** The engine kind the building runs as; undefined for one that carries no requests. */
		kind: string | undefined;
		tier: number;
		replica: boolean;
		maxTier: number;
		rent: number;
		/** Requests a second at its tier, for a building that is not a platform. */
		capacity: number;
		/** How busy it is now, from 0 to 1. */
		load: number;
		offline: boolean;
		/** A platform's cells: how many hold a module, of how many. */
		cells?: { fitted: number; of: number };
		/** A platform's stack: how many decks of its modules it runs, of how many it may. */
		decks?: { count: number; most: number };
		/** The most the autoscaler may raise performance to, and what it runs at now; left out where the level has no autoscaling. */
		autoscale?: { upTo: number; running: number };
		ontier: (tier: number) => void;
		ondecks: (count: number) => void;
		onautoscale: (upTo: number) => void;
	} = $props();

	const app = $derived(kind === 'app');
	const scaling = $derived(!!autoscale && autoscale.upTo > tier);
	const most = $derived(autoscale ? Math.max(autoscale.upTo, tier) : tier);
</script>

<div class="facts">
	<div class="picture"><BuildingThumb {type} size={84} level={autoscale?.running ?? tier} {replica} /></div>
	<div class="readings">
		{#if kind}
			<div class="tiles">
				{#if app}
					<Stat icon="Cpu" label="CPU speed" value={(autoscale && scaling ? autoscale.running : tier) + '×'} help="Every belt and module on this platform runs this many times faster. Cables keep their latency." />
				{:else}
					<Stat icon="Activity" label="Capacity" value={capacity} unit="req/s" help="The requests a second it answers at this performance." />
				{/if}
				{#if decks}<Stat icon="Layers3" label="Decks" value={decks.count} help="Decks of the same modules, stacked. Requests are shared between them, so the platform works on that many times more at once." />{/if}
				<Stat icon="Coins" label="Rent" value={'$' + rent} unit="/hr" help={decks ? 'What it costs each hour at this performance, with its decks.' : 'What it costs each hour at this performance.'} />
				{#if cells}<Stat icon="Boxes" label="Cells" value={cells.fitted} unit={'/' + cells.of} help="Cells that hold a module, of all the cells on the platform." />{/if}
			</div>
			<HelpTip text={offline ? 'It has no power: nothing it holds is answered until it is back.' : app ? 'How full its busiest module is. At 100% trays wait behind it.' : 'How much of its capacity is in use.'}>
				{#snippet target(id)}
					<div class="load" data-tone={offline || load >= 0.95 ? 'bad' : load >= 0.8 ? 'warn' : 'ok'} aria-describedby={id}>
						<PixelIcon name="Timer" size={16} />
						<span>{offline ? 'Offline' : 'Load'}</span>
						<span class="bar" aria-hidden="true"><i style:width={(offline ? 0 : Math.round(Math.min(1, load) * 100)) + '%'}></i></span>
						<strong>{offline ? '—' : Math.round(load * 100) + '%'}</strong>
					</div>
				{/snippet}
			</HelpTip>
		{:else}
			<div class="tiles"><Stat icon="Blocked" label="Requests" value="None" help="This building carries no requests." /></div>
		{/if}
	</div>
</div>
{#if kind && kind !== 'client'}
	<div class="steps">
		<Stepper label="Performance" icon="Cpu" name="building.performance" down={tier > 1} up={tier < maxTier}
			help={app ? 'Each step adds 1× CPU speed and its rent.' : 'Each step adds its capacity again and its rent.'}
			ondown={() => ontier(tier - 1)} onup={() => ontier(tier + 1)}>
			<span class="pips" aria-label={tier + ' of ' + maxTier}>{#each { length: maxTier } as _, i}<i class:on={i < tier}></i>{/each}</span>
		</Stepper>
		{#if decks}
			<Stepper label="Throughput" icon="Layers3" name="building.throughput" down={decks.count > 1} up={decks.count < decks.most}
				help="Each deck runs the same modules side by side. Requests are shared between decks. An extra deck costs half the platform's rent. Taking a deck off drops the trays on it."
				ondown={() => ondecks(decks.count - 1)} onup={() => ondecks(decks.count + 1)}>
				<span class="pips" aria-label={decks.count + ' of ' + decks.most}>{#each { length: decks.most } as _, i}<i class:on={i < decks.count}></i>{/each}</span>
			</Stepper>
		{/if}
		{#if autoscale && app}
			<Stepper label="Autoscale to" icon="ArrowUpRight" name="building.autoscale" value={scaling ? autoscale.upTo + '×' : 'Off'} down={scaling} up={most < maxTier}
				help="Under load the platform raises its own performance up to this, and lowers it again when calm. Rent follows what runs."
				ondown={() => onautoscale(autoscale.upTo - 1 > tier ? autoscale.upTo - 1 : 0)} onup={() => onautoscale(most + 1)} />
		{/if}
	</div>
{/if}

<style>
	.facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: stretch; margin-bottom: 8px; }
	.picture { display: grid; place-items: center; padding: 2px; background: #1b2332; box-shadow: inset 1px 1px #0a0a0a, inset -1px -1px #fff; }
	.readings { display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: var(--ui-gap, 4px); min-width: 0; }
	.tiles { display: flex; gap: var(--ui-gap, 4px); min-width: 0; }
	.load { display: grid; grid-template-columns: auto auto minmax(0, 1fr) 3.5em; align-items: center; gap: 6px; width: 100%; padding: 4px 6px;
		font: 13px 'Space Mono', monospace; background: var(--lunar-inset); box-shadow: inset 1px 1px #808080, inset -1px -1px #fff; }
	.load strong { text-align: right; font: bold 15px 'Space Mono', monospace; }
	.load .bar { height: 8px; background: #fff; box-shadow: inset 1px 1px #808080; }
	.load .bar i { display: block; height: 100%; background: #2e9e5b; }
	.load[data-tone='warn'] .bar i { background: #d98a1f; }
	.load[data-tone='bad'] .bar i { background: #d64545; }
	.load[data-tone='bad'] strong { color: #b32d2d; }
	.steps { display: grid; gap: 6px; margin-bottom: 10px; }
	.pips { display: flex; gap: 3px; }
	.pips i { width: 9px; height: 14px; background: #fff; box-shadow: inset 1px 1px #808080; }
	.pips i.on { background: #2e9e5b; box-shadow: inset -1px -1px #1c6b3c; }
</style>
