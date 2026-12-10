<script lang="ts">
	import MachineBadge from './MachineBadge.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import ReplyTrace from './ReplyTrace.svelte';
	import { cacheLookupLabel } from './cache-policy';
	import { traceOutcome, type Trace } from './workload';
	let { trace, showReturn = false }: { trace: Trace; showReturn?: boolean } = $props();
	const outcome = $derived(traceOutcome(trace));
	const showReplies = $derived(!!trace.replies?.length && (showReturn || trace.replies.some(hop => hop.lost)));
	const kindLabels = { read: 'Public read', edit: 'Edit', author: 'Author reread' };
</script>

<section class="request-trace" aria-label="Request trace">
	<div class="outcome" class:problem={!trace.ok || trace.stale}>
		<PixelIcon name={trace.ok ? trace.stale ? 'Clock3' : 'Check' : 'X'} size={17} />
		<strong>{outcome} after {trace.ms} ms</strong>
	</div>
	<small class="request-id">{kindLabels[trace.kind]} · #{trace.id} · key {trace.key}{trace.dataset ? ' · ' + trace.dataset : ''}{trace.status ? ' · status ' + trace.status : ''}</small>
	{#if trace.steps.length}
		<ol class="route" aria-label="Request path">
			{#each trace.steps as step, i}
				<li class:rejected={step.rejected}>
					{#if i}<span class="arrow"><PixelIcon name="ChevronRight" size={10} /></span>{/if}
					{#if step.kind}<MachineBadge kind={step.kind} />{:else}<PixelIcon name="Route" />{/if}
					<span>{step.name}</span>
					{#if step.rejected}
						<strong><PixelIcon name="X" size={10} /> Queue full</strong>
						<small>{step.wait} ms estimated wait</small>
					{:else if step.wait > 0}<small>{step.wait} ms wait</small>{/if}
				</li>
			{/each}
		</ol>
	{/if}
	{#if trace.ok}
		<dl class="versions">
			<div class:stale={trace.stale}><dt>Returned</dt><dd>v{trace.version}</dd></div>
			{#if trace.stale || trace.kind === 'author'}
				<div><dt>{trace.stale ? 'Latest at request start' : 'Expected'}</dt><dd>v{trace.expected}{trace.expectedDataset ? ' · ' + trace.expectedDataset : ''}</dd></div>
			{/if}
		</dl>
	{:else if trace.failure && outcome !== 'Rejected'}
		<div class="failure">{trace.failure}</div>
	{/if}
	{#if trace.cacheLookup}<div class="note"><PixelIcon name="Layers3" size={13} />{cacheLookupLabel(trace.cacheLookup)}</div>{/if}
	{#if trace.committed}<div class="note"><PixelIcon name="Database" size={13} />{trace.ok ? 'Commit acknowledged' : 'Write committed'}</div>{/if}
	{#if showReplies}<ReplyTrace {trace} />{/if}
	{#if trace.steps.length || trace.replies?.length && !showReplies}
		<details>
			<summary>{showReplies ? 'Request timing' : 'Timing & return path'}</summary>
			{#if trace.steps.length}
				<ol class="timing">{#each trace.steps as step}
					<li>{step.name}{step.operation ? ' · ' + step.operation : ''} · {step.wait} ms {step.rejected ? 'estimated wait' : 'wait'}</li>
				{/each}</ol>
			{/if}
			{#if !showReplies}<ReplyTrace {trace} />{/if}
		</details>
	{/if}
</section>

<style>
	.request-trace { display:grid; gap:6px; padding:10px; background:var(--lunar-panel); border:1px solid var(--edge); min-width:0; }
	.outcome, .note { display:flex; align-items:center; gap:6px; }
	.outcome { color:var(--lunar-text); font:600 14px/1.25 var(--body); }
	.outcome.problem, .failure { color:#f2b69a; }
	.request-id, .note, .failure { color:var(--lunar-text); font:12px/1.4 var(--body); overflow-wrap:anywhere; }
	.route { display:flex; flex-wrap:wrap; gap:6px 13px; margin:2px 0; padding:0; list-style:none; }
	.route li { display:grid; justify-items:center; align-content:start; position:relative; flex:1 1 50px; max-width:116px;
		gap:4px; padding:5px; border:1px solid var(--lunar-edge); text-align:center; overflow-wrap:anywhere; font:11px/1.2 var(--body); }
	.route li.rejected { border-color:#ac7159; background:#402d27; flex-basis:78px; }
	.route strong { display:flex; align-items:center; gap:3px; color:#ffbf9c; }
	.route small { color:var(--lunar-text); font-size:10px; }
	.arrow { position:absolute; left:-12px; top:13px; color:#d4b58c; }
	.versions { display:flex; gap:6px; align-items:center; margin:0; }
	.versions div { padding:4px 6px; min-width:0; background:var(--lunar-raised); border:1px solid var(--lunar-edge); }
	.versions .stale { border-color:#ac7159; }
	.versions dt { color:var(--lunar-text); font:11px/1.2 var(--body); }
	.versions dd { margin:2px 0 0; overflow-wrap:anywhere; font:600 13px/1.2 var(--mono); }
	details { font:12px/1.5 var(--body); color:var(--lunar-text); }
	summary { cursor:pointer; padding:4px 0; }
	.timing { margin:4px 0; padding-left:20px; }
	@media (max-width: 500px) {
		.route { column-gap: 9px; }
		.route li { padding-inline: 3px; }
		.arrow { left: -10px; }
	}
</style>
