<script lang="ts">
	import GoalStatus from './GoalStatus.svelte';
	import type { GoalProgress, ScenarioGoal } from './scenario-menu';
	let { goals, progress = {} }: { goals: readonly ScenarioGoal[]; progress?: GoalProgress } = $props();
</script>

<ol class="goals">
	{#each goals as goal (goal.id)}
		{@const passed = !!progress.passed?.includes(goal.id)}
		{@const missed = !!progress.missed?.includes(goal.id)}
		<li aria-current={goal.id === progress.active ? 'step' : undefined}>
			<div><strong>{goal.label}</strong>
				{#if goal.detail}<small>{goal.detail}</small>{/if}
			</div>
			{#if passed || missed}<GoalStatus met={passed} />
			{:else if goal.id === progress.active}<span>Current</span>{/if}
		</li>
	{/each}
</ol>

<style>
	.goals { margin: 0; padding: 0; list-style: none; }
	li { display: flex; justify-content: space-between; align-items: start; gap: 12px; padding: 5px 0; border-top: 1px solid var(--line, var(--lunar-edge)); }
	li strong { font-size: 14px; }
	li small { display: block; margin-top: 3px; color: var(--muted); line-height: 1.4; }
	li span { font: 12px var(--mono); color: var(--muted); white-space: nowrap; }
</style>
