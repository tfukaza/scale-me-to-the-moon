<script lang="ts">
	import type { MeasureMarker, MeasureSample } from './run';
	let { frame, markers }: { frame: MeasureSample; markers: readonly MeasureMarker[] } = $props();
	const time = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
</script>

<div class="timeline">
	<progress value={frame.elapsed} max={frame.total || 1} aria-label={frame.stage}></progress>
	{#if markers.length}
		<ul aria-label="Timeline events">
			{#each markers as marker (marker.at)}
				{@const label = (frame.unit === 'cases' ? 'Case ' + marker.at : time.format(marker.at) + ' s') + ' · ' + marker.labels.join(' / ')}
				<li class:critical={marker.critical} class:recovery={marker.recovery}
					style:--at={100 * marker.at / (frame.total || 1) + '%'} title={label}>
					<span>{label}</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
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
