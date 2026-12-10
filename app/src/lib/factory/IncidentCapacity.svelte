<script lang="ts">
	import PixelIcon from './PixelIcon.svelte';
	import type { CapacityWindow } from './scorecard';
	let { window: event, machine, reading, readLabel }: {
		window: CapacityWindow; machine: string; reading: number | null; readLabel: string;
	} = $props();
	const start = $derived(100 * event.start / event.duration);
	const end = $derived(100 * event.end / event.duration);
	const low = $derived(100 - event.capacity);
	const profile = $derived('M0 0H' + start + 'V' + low + 'H' + end + 'V0H100');
</script>

<figure class="capacity">
	<figcaption><strong>{machine}</strong><span><PixelIcon name="Activity" size={14} /> Serving capacity</span></figcaption>
	<div class="profile" role="img" aria-label={'Capacity falls from 100% to ' + event.capacity + '% from ' + event.start + ' to ' + event.end + ' seconds of the ' + event.duration + '-second surge.'}>
		<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			<path d={profile + 'V100H0Z'} fill="var(--lunar-track)" />
			<path d={profile} fill="none" stroke="var(--lunar-sand)" stroke-width="2" vector-effect="non-scaling-stroke" />
		</svg>
		<span class="normal">100%</span>
		<strong class="low" style:left={(start + end) / 2 + '%'} style:top={low + '%'}>{event.capacity}%</strong>
		<span class="start" style:left={start + '%'}>{event.start}s</span>
		<span class="end" style:right={100 - end + '%'}>{event.end}s</span>
	</div>
	<p><strong>{reading === null ? 'No sample' : reading.toLocaleString('en-US', {maximumFractionDigits: 2}) + '%'}</strong> {readLabel} during the incident</p>
</figure>

<style>
	.capacity { margin:0; min-width:0; padding:12px; border:1px solid var(--lunar-edge); background:var(--lunar-inset); color:var(--lunar-text); }
	figcaption { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:4px 9px; font:12px var(--body); }
	figcaption span { display: flex; align-items: center; gap: 4px; }
	figcaption span :global(svg) { color: var(--lunar-cyan); }
	figcaption strong { font:600 17px var(--lunar-pixel); color:var(--lunar-light); }
	.profile { height:61px; margin:24px 0; position:relative; border-bottom:1px solid var(--lunar-edge); }
	svg { display:block; width:100%; height:100%; overflow:visible; }
	.profile span,.low { position:absolute; font:11px/1.1 var(--mono); }
	.normal { left:0; bottom:calc(100% + 3px); }
	.low { transform:translate(-50%,calc(-100% - 3px)); color:var(--lunar-sand); }
	.start,.end { top:calc(100% + 4px); }
	p { margin:0; font:12px/1.4 var(--body); }
	p strong { font:600 18px var(--lunar-pixel); color:var(--lunar-sand); }
</style>
