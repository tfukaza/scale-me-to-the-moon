<script lang="ts">
	import Window from '$lib/ui/kit/Window.svelte';
	import { meterInfo, type MeterId } from '$lib/game/live/meters';
	import type { Goal } from '$lib/game/live/streak';
	import type { LiveSnapshot } from '$lib/game/live/world';
	import type { LiveLevel } from '$lib/campaign/live/level';

	/** The level's promises, read live: each goal's value and lamp, the streak and the money. */
	let { level, chapter, snapshot, onclose }: {
		level: LiveLevel;
		chapter: string;
		snapshot: LiveSnapshot;
		onclose: () => void;
	} = $props();

	let showBrief = $state(true);

	function format(id: MeterId, value: number | null) {
		if (value === null) return '—';
		const unit = meterInfo[id].unit;
		if (unit === '$' || unit === '$/s') return (value < 0 ? '−$' : '$') + Math.abs(value).toFixed(unit === '$' ? 0 : 2) + (unit === '$/s' ? '/s' : '');
		if (unit === '%') return value.toFixed(value >= 99.95 ? 0 : 1) + '%';
		if (unit === 'ms') return Math.round(value) + ' ms';
		return String(Math.round(value));
	}
	function target(goal: Goal) {
		const bound = goal.atLeast ?? goal.atMost ?? 0;
		return (goal.once ? 'reach ' : goal.atLeast !== undefined ? '≥ ' : '≤ ') + format(goal.meter, bound);
	}
	const seconds = (ms: number) => (ms / 1000).toFixed(1) + ' s';
	const held = $derived(Math.min(1, snapshot.held / snapshot.holdMs));
	const money = $derived(level.economy ? snapshot.meters : undefined);
</script>

<Window title={chapter} icon="Activity" class="objectives" key="live-objectives" {onclose} closeLabel="Hide objectives">
	<h2>{level.title}</h2>
	{#if showBrief}
		<p class="brief">{level.brief}</p>
		{#if level.hints?.length}
			<ol class="hints">{#each level.hints as hint}<li>{hint}</li>{/each}</ol>
		{/if}
	{/if}
	<button type="button" class="link" onclick={() => (showBrief = !showBrief)}>{showBrief ? 'Hide brief' : 'Show brief'}</button>

	<table class="goals">
		<tbody>
			{#each snapshot.goals as row}
				<tr class:kept={row.kept}>
					<td><span class="lamp" class:on={row.kept} aria-label={row.kept ? 'Kept' : 'Broken'}></span></td>
					<th scope="row">{meterInfo[row.goal.meter].label}</th>
					<td class="value">{format(row.goal.meter, row.value)}</td>
					<td class="target">{target(row.goal)}</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<div class="streak" role="meter" aria-label="Streak" aria-valuemin={0} aria-valuemax={snapshot.holdMs} aria-valuenow={snapshot.held}>
		<div class="fill" class:won={snapshot.wonAt !== null} style:width={held * 100 + '%'}></div>
		<span>{snapshot.wonAt !== null ? 'Held · level complete' : 'Held ' + seconds(snapshot.held) + ' / ' + seconds(snapshot.holdMs)}</span>
	</div>
	{#if snapshot.best > snapshot.held && snapshot.wonAt === null}
		<p class="best">Best streak {seconds(snapshot.best)}</p>
	{/if}

	{#if money}
		<dl class="money">
			<div><dt>Balance</dt><dd>{format('balance', money.balance)}</dd></div>
			<div><dt>Revenue</dt><dd>{format('revenueRate', money.revenueRate)}</dd></div>
			<div><dt>Rent</dt><dd>{format('rentRate', money.rentRate)}</dd></div>
		</dl>
	{/if}
</Window>

<style>
	:global(.objectives) {
		position: fixed;
		z-index: 3;
		top: var(--desktop-gap, 8px);
		left: var(--desktop-gap, 8px);
		width: min(340px, calc(100vw - 16px));
		max-height: calc(100dvh - 120px);
	}
	h2 { margin: 0 0 4px; font: bold 14px 'Space Mono', monospace; }
	.brief { margin: 0 0 6px; font-size: 12px; line-height: 1.4; }
	.hints { margin: 0 0 6px; padding-left: 18px; font-size: 12px; line-height: 1.4; }
	.link { min-width: 0; padding: 0 6px; font-size: 11px; }
	.goals { width: 100%; margin: 8px 0; border-collapse: collapse; font: 12px 'Space Mono', monospace; }
	.goals th { text-align: left; font-weight: normal; }
	.goals td, .goals th { padding: 2px 4px; }
	.value { text-align: right; font-weight: bold; }
	.target { text-align: right; color: #555; }
	.lamp { display: inline-block; width: 10px; height: 10px; border: 1px solid #333; background: #d64545; }
	.lamp.on { background: #2e9e5b; }
	.streak { position: relative; height: 20px; border: 1px solid #808080; background: #fff; box-shadow: inset 1px 1px #0a0a0a; }
	.fill { position: absolute; inset: 0 auto 0 0; background: #2f6fdf; transition: width 120ms linear; }
	.fill.won { background: #2e9e5b; }
	.streak span { position: relative; display: block; padding: 0 6px; font: 12px/20px 'Space Mono', monospace; color: #000; text-shadow: 0 0 2px #fff, 0 0 2px #fff; }
	.best { margin: 4px 0 0; font: 11px 'Space Mono', monospace; color: #555; }
	.money { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin: 8px 0 0; }
	.money div { padding: 2px 4px; background: var(--lunar-inset); }
	.money dt { font-size: 10px; color: #555; }
	.money dd { margin: 0; font: bold 12px 'Space Mono', monospace; }
</style>
