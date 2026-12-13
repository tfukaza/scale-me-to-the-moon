<script lang="ts">
	import MeasuredRange from './MeasuredRange.svelte';
	let { sample, measured, label = 'Incoming' }: {
		sample: { incoming: number; waiting: number; capacity: number };
		measured: boolean; label?: string;
	} = $props();
	// Keep the capacity marker on the same scale as the incoming bar, including during overload.
	const scale = $derived(Math.max(sample.incoming, sample.capacity, 1) * 1.12);
</script>

<div class="load" data-teach="machine-load">
	<div class="reading"><span>{label}</span><strong>{measured ? sample.incoming + ' req/s' : 'Awaiting traffic'}</strong></div>
	<MeasuredRange value={measured ? sample.incoming : null} target={sample.capacity} max={scale}
		exceeded={measured && sample.incoming > sample.capacity} label={'Capacity ' + sample.capacity + ' req/s'} />
	<small>Waiting <b>{measured ? sample.waiting : '—'}</b></small>
</div>

<style>
	.load { padding:6px 7px; margin:4px 0 6px; background:var(--lunar-panel); border:1px solid var(--lunar-edge); font:12px var(--body); }
	.reading { display:flex; align-items:baseline; justify-content:space-between; gap:5px; }
	.reading strong { font:550 13px var(--mono); }
</style>
