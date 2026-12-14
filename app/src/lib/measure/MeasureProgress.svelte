<script lang="ts">
	import type { MeasureMarker, MeasureSample } from './run';
	let { frame, markers }: { frame: MeasureSample; markers: readonly MeasureMarker[] } = $props();
	const time = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
	function position(at: number, unit: MeasureSample['unit']) {
		if (unit === 'days') return 'Day ' + at;
		if (unit === 'cases') return 'Case ' + at;
		return time.format(at) + ' s';
	}
	const schedule = $derived(frame.planned ?? []);
	const next = $derived(schedule.find(event => event.at > frame.elapsed));
	const active = $derived(schedule.findLast(event => event.at <= frame.elapsed && event.at + 1 > frame.elapsed));
	let inspected = $state<number>();
	const selected = $derived(inspected === undefined ? undefined : schedule[inspected]);
	const shown = $derived(selected ?? active ?? next);
</script>

<div class="timeline">
	<progress value={frame.elapsed} max={frame.total || 1} aria-label={frame.stage}></progress>
	{#if markers.length}
		<ul aria-label="Timeline events">
			{#each markers as marker (marker.at)}
				{@const label = position(marker.at, frame.unit) + ' · ' + marker.labels.join(' / ')}
				<li class:critical={marker.critical} class:recovery={marker.recovery}
					style:--at={100 * marker.at / (frame.total || 1) + '%'} title={label}>
					<span>{label}</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#each schedule as event, i}
		{@const label = position(event.at, frame.unit) + ' · ' + event.label}
		<button type="button" class="event" class:past={event.at <= frame.elapsed} class:current={event === shown}
			style:--at={100 * event.at / (frame.total || 1) + '%'} aria-label={label}
			onmouseenter={() => inspected = i} onmouseleave={() => inspected = undefined}
			onfocus={() => inspected = i} onblur={() => inspected = undefined}
			onclick={() => inspected = i}></button>
	{/each}
</div>
{#if schedule.length}
	<div class="upcoming">
		{#if shown}
			<span>{selected ? (selected.at > frame.elapsed ? 'Scheduled' : 'Past') : active ? 'Now' : 'Next'}</span>
			{position(shown.at, frame.unit)} · {shown.label}
		{:else}
			All scheduled events have started
		{/if}
	</div>
{/if}

<style>
	.event {
		position: absolute; left: clamp(6px, var(--at), calc(100% - 6px)); top: 50%;
		translate: -50% -50%; display: grid; place-items: center; width: 18px; height: 20px;
		background: transparent; border: 0; padding: 0; min-width: 0; min-height: 0; cursor: pointer;
	}
	.event::before {
		content: ''; width: 8px; height: 8px; transform: rotate(45deg);
		background: var(--lunar-amber); border: 2px solid var(--lunar-night);
	}
	.event.past::before { background: var(--lunar-stone); }
	.event.current::before { outline: 1px solid var(--lunar-amber); background: var(--lunar-amber); }
	.upcoming { color: var(--lunar-light); font: 12px/1.35 var(--body); }
	.upcoming span { color: var(--lunar-amber); margin-right: 5px; }
	.timeline { position: relative; padding-block: 6px; }
	.timeline progress {
		display: block; width: 100%; height: 5px; margin: 0;
		appearance: none; border: 0; background: var(--lunar-track); accent-color: var(--lunar-cyan);
	}
	.timeline progress::-webkit-progress-bar { background: var(--lunar-track); }
	.timeline progress::-webkit-progress-value { background: var(--lunar-cyan); }
	.timeline progress::-moz-progress-bar { background: var(--lunar-cyan); }
	ul { position: absolute; inset: 0; list-style: none; margin: 0; padding: 0; pointer-events: none; }
	li {
		position: absolute; top: 50%; left: clamp(2px, var(--at), calc(100% - 2px));
		translate: -50% -50%; width: 2px; height: 11px; background: var(--lunar-sand); pointer-events: auto;
	}
	li.recovery { height: 9px; border-radius: 3px; width: 4px; background: var(--lunar-mint); }
	li.critical { height: 15px; width: 4px; border-radius: 0; background: var(--lunar-coral); }
	li span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
