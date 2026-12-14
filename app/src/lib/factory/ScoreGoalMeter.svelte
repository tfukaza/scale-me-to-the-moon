<script lang="ts">
	import MeasuredRange from './MeasuredRange.svelte';
	import GoalStatus from './GoalStatus.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import type { Glyph } from './pixel-glyphs';
	import type { ScoreGoal } from './scorecard';

	const goalIcons: Partial<Record<string, Glyph>> = {
		public: 'Timer',
		incident: 'Activity',
		author: 'Pencil',
		lease: 'Coins',
		cases: 'ShieldCheck',
	};

	let { goal, previous, comparisonName = 'Baseline', live = false }: {
		goal: ScoreGoal;
		previous?: ScoreGoal;
		comparisonName?: string;
		live?: boolean;
	} = $props();
	const icon = $derived(goalIcons[goal.id]);
	const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
	const scale = $derived(goal.unit === '%' ? 100 : Math.max(1, goal.scaleMax ?? 0, goal.unit === '$/hr' ? goal.target * 1.25 : goal.target, goal.actual ?? 0, previous?.target ?? 0, previous?.actual ?? 0));
	const format = (value: number, unit: ScoreGoal['unit']) =>
		unit === '$/hr' ? '$' + number.format(value) + '/hr' : number.format(value) + (unit === '%' ? '%' : '');
	function grade(metric: ScoreGoal) {
		if (!live) return metric.met ? 'Met' : 'Missed';
		if (metric.met) return 'On target';
		if (metric.limit || metric.unit === '$/hr') return 'Over limit';
		if (metric.unit === 'count' && metric.actual !== null) return (metric.target - metric.actual) + ' to go';
		return 'Below target';
	}
</script>

{#snippet status(metric: ScoreGoal)}
	{#if metric.met !== null}
		<GoalStatus met={metric.met} pending={live && !metric.met && !metric.limit && metric.unit === 'count'} label={grade(metric)} />
	{/if}
{/snippet}

{#snippet reading(metric: ScoreGoal, series?: string)}
	<div class="reading">
		<div class="value">
			{#if series}<span>{series}</span>{/if}
			<strong>{metric.actual === null ? (live ? metric.pendingLabel ?? 'Waiting' : 'No sample') : format(metric.actual, metric.unit)}</strong>
			{#if series && metric === previous}{@render status(metric)}{/if}
		</div>
		<MeasuredRange value={metric.actual} target={metric.target} max={scale} showLabel={metric !== previous || metric.target !== goal.target} fill={metric.met === true ? 'var(--lunar-mint)' : metric.met === false ? 'var(--lunar-coral)' : undefined}
			label={(metric.limit || metric.unit === '$/hr' ? 'Limit ' : 'Target ') + format(metric.target, metric.unit)} />
	</div>
{/snippet}

<div class="goal-meter" class:live>
	<div class="label">
		<span class="metric-name">
			{#if icon}<PixelIcon name={icon} size={14} />{/if}
			{goal.label}
		</span>
		{@render status(goal)}
	</div>
	{#if previous}{@render reading(previous, comparisonName)}{/if}
	{@render reading(goal, previous ? 'Current' : undefined)}
	{#if previous && previous.actual !== null && goal.actual !== null && previous.unit === goal.unit}
		{@const change = goal.actual - previous.actual}
		<small class="difference">{change === 0 ? 'No change' :
			(change > 0 ? '↑ ' : '↓ ') + (goal.unit === '%' ? number.format(Math.abs(change)) + ' percentage points' : format(Math.abs(change), goal.unit))}</small>
	{/if}
</div>

<style>
	.goal-meter { display: grid; gap: 2px; align-content: start; min-width: 0; padding: 6px 8px; border: 1px solid var(--edge); background: var(--lunar-panel); }
	.difference { color:var(--lunar-text); font:11px var(--body); }
	.label { display:flex; justify-content:space-between; align-items:start; gap:6px; color: var(--lunar-text); font: 600 12px/1.2 var(--body); }
	.metric-name { display: flex; align-items: center; gap: 4px; }
	.metric-name :global(svg) { color: var(--lunar-cyan); }
	.value { display: flex; gap: 2px 6px; align-items: baseline; flex-wrap: wrap; color: var(--lunar-text); font: 11px/1.3 var(--body); }
	.value strong { color: var(--ink); font: 600 18px/1.2 var(--mono); }
	.live .value strong { font-variant-numeric:tabular-nums; }
</style>
