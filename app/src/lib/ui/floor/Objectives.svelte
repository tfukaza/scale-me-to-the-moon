<script lang="ts">
	import Window from '$lib/ui/kit/Window.svelte';
	import { meterInfo } from '$lib/game/live/meters';
	import { formatMeter, goalTarget } from './meter-format';
	import type { LiveSnapshot } from '$lib/game/live/world';
	import type { LiveLevel } from '$lib/campaign/level';

	/** The level's promises, read live: each goal's value and lamp, the streak and the money. */
	let { level, chapter, snapshot, onclose, onstart }: {
		level: LiveLevel;
		chapter: string;
		snapshot: LiveSnapshot;
		onclose: () => void;
		/** Shows the panel as the level's opening overview, centred with a Start button, until this is called. */
		onstart?: () => void;
	} = $props();

	let showBrief = $state(true);

	const format = formatMeter, target = goalTarget;
	const seconds = (ms: number) => (ms / 1000).toFixed(1) + ' s';
	const held = $derived(Math.min(1, snapshot.held / snapshot.holdMs));
	const money = $derived(level.economy ? snapshot.meters : undefined);
</script>

<Window title={chapter} icon="Activity" class={onstart ? 'objectives intro' : 'objectives'} key={onstart ? 'live-objectives-intro' : 'live-objectives'}
	remember={!onstart} onclose={onstart ?? onclose} closeLabel={onstart ? 'Start' : 'Hide objectives'}>
	<h2>{level.title}</h2>
	{#if showBrief}
		<p class="brief">{level.brief}</p>
		{#if level.hints?.length && !level.coach}
			<ol class="hints">{#each level.hints as hint}<li>{hint}</li>{/each}</ol>
		{/if}
	{/if}
	{#if onstart}
		<p class="running">The service starts the moment you press Start. Space pauses it while you build.</p>
	{:else}
	<button type="button" class="link" onclick={() => (showBrief = !showBrief)}>{showBrief ? 'Hide brief' : 'Show brief'}</button>
	{/if}

	<table class="goals" data-ui="objectives.goals">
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

	{#if snapshot.problems.length && snapshot.wonAt === null}
		<ul class="problems" aria-label="Why promises broke" data-ui="objectives.problems">
			{#each snapshot.problems as problem (problem.label + problem.reason)}
				<li><b>{problem.count} × {problem.label}</b> {problem.reason}</li>
			{/each}
		</ul>
	{/if}

	{#if money}
		<dl class="money">
			<div><dt>Balance</dt><dd>{format('balance', money.balance)}</dd></div>
			<div><dt>Revenue</dt><dd>{format('revenueRate', money.revenueRate)}</dd></div>
			<div><dt>Rent</dt><dd>{format('rentRate', money.rentRate)}</dd></div>
		</dl>
	{/if}

	{#snippet footer()}
		{#if onstart}<button type="button" class="default" onclick={onstart}>Start</button>{/if}
	{/snippet}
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
	:global(.objectives.intro) {
		z-index: 7;
		top: 50%;
		left: 50%;
		width: min(420px, calc(100vw - 16px));
		transform: translate(-50%, -50%);
	}
	.running { margin: 0 0 6px; font-size: 12px; font-weight: bold; line-height: 1.4; }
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
	.problems { margin: 6px 0 0; padding: 0; list-style: none; font-size: 11px; line-height: 1.35; }
	.problems li { padding: 2px 4px; border-left: 3px solid #d64545; background: var(--lunar-inset); }
	.problems li + li { margin-top: 2px; }
	.problems b { display: block; font: bold 11px 'Space Mono', monospace; }
	.money { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin: 8px 0 0; }
	.money div { padding: 2px 4px; background: var(--lunar-inset); }
	.money dt { font-size: 10px; color: #555; }
	.money dd { margin: 0; font: bold 12px 'Space Mono', monospace; }
</style>
