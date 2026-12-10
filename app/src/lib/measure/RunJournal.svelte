<script lang="ts">
	import { onDestroy } from 'svelte';
	import { eventLabels, type RunLog } from './run';
	let { log }: { log: RunLog } = $props();
	let selected = $state(0);
	let current = $derived(log.cases[selected] ?? log.cases[0]);
	let replaying = $state(false);
	let cursor = $state(0);
	let timer: ReturnType<typeof setTimeout> | undefined;
	function stop() { clearTimeout(timer); replaying = false; }
	function replay() {
		stop(); cursor = 0; replaying = true;
		function advance() {
			const previous = current.events[cursor++];
			if (cursor >= current.events.length) { stop(); return; }
			const gap = current.events[cursor].at - previous.at;
			timer = setTimeout(advance, Math.min(1500, Math.max(250, gap * 150)));
		}
		if (current.events.length) advance(); else stop();
	}
	$effect(() => { log; stop(); selected = 0; cursor = 0; });
	onDestroy(stop);
	let firstCritical = $derived(current.events.find(e => e.critical));
</script>
<section class="journal" aria-label="Run log">
	<header><strong>Run log</strong><small>Workload {log.seed}</small></header>
	{#if log.cases.length > 1}<label>Case <select bind:value={selected} onchange={stop}>
		{#each log.cases as c, i}<option value={i}>{i === 0 ? 'Watched · ' : ''}{c.name}{c.passed === undefined ? '' : c.passed ? ' · Passed' : ' · Missed'}</option>{/each}
	</select></label>{/if}
	<button onclick={() => replaying ? stop() : replay()}>{replaying ? 'Show full log' : 'Replay events'}</button>
	<ol>{#each (replaying ? current.events.slice(0, cursor) : current.events) as e}
		<li class:critical={e.critical}><time>{Number(e.at.toFixed(2))} s</time>
			<details open={!!e.detail && e === firstCritical}><summary>{e.label}</summary>
				<p>{eventLabels[e.kind]}{e.target ? ' · ' + e.target : ''}</p>{#if e.detail}<p>{e.detail}</p>{/if}</details></li>
	{/each}</ol>
</section>
<style>
	.journal { padding:10px; margin-block:8px; border:1px solid var(--lunar-edge,#626770); font:13px var(--body,sans-serif); }
	header,li,label { display:flex; gap:10px; align-items:baseline; } header { justify-content:space-between; }
	ol { margin:8px 0 0; padding:0; max-height:14rem; overflow:auto; } li { padding:5px 0; border-top:1px solid var(--lunar-edge,#626770); }
	time,small { font:11px var(--mono,monospace); } time { flex:0 0 5ch; } .critical summary { color:var(--lunar-copper,#f2b69a); }
	summary { cursor:pointer; } p { margin:4px 0; } select { min-width:0; max-width:85%; } label { margin-top:6px; }
</style>
