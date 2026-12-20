<script lang="ts">
	import { onMount } from 'svelte';
	import StageThumb from '$lib/factory/StageThumb.svelte';
	import { liveChapters } from '$lib/campaign/live/course';
	import { levelKey, type LiveChapter } from '$lib/campaign/live/level';
	import { loadCampaign } from '$lib/pallet/live/live-save';

	type Rank = LiveChapter['rank'];
	const ranks = [...new Set(liveChapters.map(c => c.rank))];

	let completed = $state<ReadonlySet<string>>(new Set());
	let rank = $state<Rank>(ranks[0]);
	onMount(() => {
		completed = new Set(loadCampaign().completed);
	});

	interface Stage { id: string; tutorial: boolean; title: string; premise: string; goals: number; passed: number; href: string }
	const stages = $derived.by(() => {
		const byRank = new Map<Rank, Stage[]>(ranks.map(r => [r, []]));
		for (const chapter of liveChapters) {
			const keys = chapter.levels.map(level => levelKey(chapter, level));
			const open = keys.find(key => !completed.has(key)) ?? keys[0];
			byRank.get(chapter.rank)?.push({
				id: chapter.id, tutorial: !!chapter.tutorial, title: chapter.title, premise: chapter.premise, goals: keys.length,
				passed: keys.filter(key => completed.has(key)).length,
				href: `/campaign?level=${open}`,
			});
		}
		return byRank;
	});
	const total = (r: Rank) => stages.get(r)?.reduce((n, s) => n + s.goals, 0) ?? 0;
	const passed = (r: Rank) => stages.get(r)?.reduce((n, s) => n + s.passed, 0) ?? 0;
	const shown = $derived(stages.get(rank) ?? []);
</script>

<div class="campaign-browser">
<menu role="tablist" aria-label="Campaigns" class="tabs">
	{#each ranks as r (r)}
		<li role="tab" aria-selected={rank === r}>
			<button type="button" aria-controls="campaign-stages" onclick={() => rank = r}>{r}</button>
		</li>
	{/each}
</menu>
<div class="window browser" role="tabpanel" id="campaign-stages">
	<div class="sunken-panel stages">
		<table class="interactive">
			<thead><tr><th>Stage</th><th>Levels</th></tr></thead>
			<tbody>
				{#each shown as stage (stage.id)}
					<tr>
						<td>
							<a href={stage.href}>
								<StageThumb id={stage.id} tutorial={stage.tutorial} />
								<span class="text">
									<strong>{stage.title}</strong>
									<span class="premise">{stage.premise}</span>
								</span>
							</a>
						</td>
						<td class="goals" class:done={stage.passed === stage.goals}>{stage.passed}/{stage.goals}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
<div class="status-bar">
	<p class="status-bar-field">{rank} · {shown.length} stages</p>
	<p class="status-bar-field">{passed(rank)} of {total(rank)} levels complete</p>
</div>
</div>

<style>
	.campaign-browser {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		height: 100%;
	}
	.tabs { margin: 0 0 -2px; padding-left: 3px; border: 0; align-items: flex-start; }
	.tabs [aria-selected='true'] { margin-bottom: -2px; padding-bottom: 4px; }
	.tabs button {
		display: block; margin: 6px 12px; padding: 0;
		border: 0; box-shadow: none; background: transparent; min-width: 0; min-height: 0;
		font: inherit; color: inherit; white-space: nowrap;
	}
	.tabs button:focus { outline: none; }
	.tabs button:focus-visible { outline: 1px dotted currentColor; }
	.browser { display: grid; min-height: 0; padding: 6px; }
	.stages { overflow: auto; height: auto; min-height: 0; }
	.stages table { width: 100%; }
	.stages th:last-child, .goals { width: 64px; text-align: right; }
	.stages td { vertical-align: top; padding: 8px; }
	.stages tbody tr + tr td { border-top: 1px solid #808080; }
	.stages a { display: flex; gap: 10px; align-items: center; color: inherit; text-decoration: none; }
	.text { display: grid; gap: 2px; }
	.stages a:hover strong, .stages a:focus-visible strong { text-decoration: underline; }
	.premise { font-size: 0.9em; opacity: 0.75; }
	.goals { font-family: var(--mono, monospace); }
	.goals.done { color: green; }
	.status-bar { margin-top: 6px; }
</style>
