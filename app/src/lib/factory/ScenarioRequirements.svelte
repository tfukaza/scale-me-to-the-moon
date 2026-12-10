<script lang="ts">
	import type { ScenarioBrief } from './scenario-menu';
	import { surgeAuthorTarget, surgeLength, surgeReadTarget } from './surges';
	let { scenario }: { scenario: ScenarioBrief } = $props();
	const offer = $derived(scenario.offer);
</script>

<section class="requirements" aria-label="Scenario requirements">
	<h3>Requirements</h3>
	{#if offer}
		<p>{scenario.description}</p>
		<ol>
			<li><strong>Public reads.</strong> Across the {surgeLength}-second surge, at least <b>{surgeReadTarget}%</b> of incoming public reads must receive a successful reply within <b>200 ms</b>{offer.requireFreshReads ? ', and that reply must contain the latest edition' : ''}. Late or missing replies count against the target.</li>
			{#if offer.hazard}
				<li><strong>{offer.hazard === 'disk-pressure' ? 'Storage slowdown' : 'App-server outage'}.</strong> Meet the same read requirement using only requests that arrive during the incident. The design must pass for every eligible machine and incident start time in the benchmark.</li>
			{/if}
			<li><strong>Author rereads.</strong> Return the version the author just saved on all {surgeAuthorTarget} author rereads.</li>
			<li><strong>Peak lease.</strong> The hourly lease for the factory must stay at or below <b>${offer.budget}/hr</b> throughout the surge.</li>
		</ol>
	{:else}
		<p>{scenario.description}</p>
		{#if scenario.winCondition}<p>{scenario.winCondition}</p>{/if}
		{#if scenario.id === 'link-exchange'}
			<p>Creator pages must show the latest 10 links in order. A lease of $15/hr or less earns the bonus.</p>
		{/if}
	{/if}
</section>

<style>
	.requirements { max-width:65ch; }
	h3 { color:var(--lunar-sand); font:600 15px/1.25 var(--lunar-pixel); margin:0 0 7px; }
	p, li { color:var(--lunar-text); font:14px/1.55 var(--lunar-pixel); }
	p + p { margin-top:9px; }
	ol { padding-inline-start:22px; margin:9px 0 0; }
	li + li { margin-top:7px; }
	li::marker { color:var(--lunar-sand); }
	strong, b { color:var(--lunar-light); }
</style>
