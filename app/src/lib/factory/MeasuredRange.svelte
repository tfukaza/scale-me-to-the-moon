<script lang="ts">
	let { value, target, max, label, showLabel = true, exceeded = false, fill }: {
		value: number | null; target: number; max: number; label: string; showLabel?: boolean; exceeded?: boolean; fill?: string;
	} = $props();
	const percent = (n: number) => Math.min(100, Math.max(0, 100 * n / (max || 1)));
</script>

<div class="measured-range" class:labelled={showLabel} style:--fill={fill} style:--target={percent(target) + '%'} class:exceeded>
	<div class="rail" aria-hidden="true">
		{#if value !== null}<i style:width={percent(value) + '%'}></i>{/if}
		<b></b>
	</div>
	{#if showLabel}<span>{label}</span>{/if}
</div>

<style>
	.measured-range { position: relative; margin: 5px 0 3px; }
	.labelled { padding-bottom: 18px; }
	.rail { position:relative; height:7px; background:var(--lunar-track); }
	.rail i { display:block; height:100%; background:var(--fill, var(--lunar-stone)); }
	.exceeded .rail i { background:var(--lunar-clay); }
	.rail b { position:absolute; top:-2px; bottom:-3px; left:clamp(0px,var(--target),100% - 2px); width:2px; background:var(--lunar-light); }
	.measured-range span { position:absolute; top:10px; left:var(--target); transform:translateX(calc(-1 * var(--target))); color:var(--lunar-light); font:12px/1.3 var(--mono,monospace); white-space:nowrap; }
</style>
