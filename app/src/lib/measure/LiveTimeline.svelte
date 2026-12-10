<script lang="ts">
	import type { RunEvent } from './run';
	import { eventLabels } from './run';
	import { MediaQuery } from 'svelte/reactivity';
	import { slide } from 'svelte/transition';
	let { events, critical = false, clockOffset = 0 }: { events: readonly RunEvent[]; critical?: boolean; clockOffset?: number } = $props();
	const reducedMotion = new MediaQuery('prefers-reduced-motion: reduce');
</script>
<div class="log">
<ol class:critical aria-label="Live event log" aria-live="off">
	{#each events as e (e)}
		<li class:alert={e.critical} class:recovered={e.kind === 'recovery'} in:slide={{ duration: reducedMotion.current ? 0 : 160 }}>
			<time>{Number((e.at - clockOffset).toFixed(2))} s</time>
			<div><strong>{eventLabels[e.kind]}</strong> {e.label}
				{#if e.critical && e.detail}<small>{e.detail}</small>{/if}
			</div>
		</li>
	{/each}
</ol>
</div>
<style>
	.log {
		flex: 1 0 2.5rem;
		max-height: 8rem;
		overflow: hidden;
		mask-image: linear-gradient(black calc(100% - 24px), transparent);
	}
	ol { margin:0; padding:0; list-style:none; font:12px/1.4 var(--body,sans-serif); }
	li { display:grid; grid-template-columns:5.5ch 1fr; gap:.5rem; padding:.25rem .4rem; border-left:2px solid transparent; }
	time, strong { font:11px/1.5 var(--mono,monospace); }
	time, small { color:var(--lunar-muted,#a6b0ba); } small { display:block; }
	.alert { border-color:var(--lunar-copper,#e4a779); } .alert strong { color:var(--lunar-copper,#e4a779); }
	.recovered strong { color:var(--lunar-mint,#90d5af); }
	.critical .alert { background:color-mix(in srgb,#d78462 13%,transparent); }
</style>
