<script lang="ts">
	import type { ScenarioDef } from '$lib/game/types';

	interface Props {
		scenarios: ScenarioDef[];
		selected: string;
		onchange: (scenarioId: string) => void;
	}

	let { scenarios, selected, onchange }: Props = $props();
</script>

<div class="scenario-selector">
	<span class="selector-label">SCENARIO</span>
	<select
		class="selector-select"
		value={selected}
		onchange={(e) => onchange((e.target as HTMLSelectElement).value)}
	>
		{#each scenarios as s}
			<option value={s.id}>{s.name}</option>
		{/each}
	</select>
</div>

<style>
	.scenario-selector {
		display: flex;
		align-items: center;
		gap: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 8px 12px;
	}

	.selector-label {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.selector-select {
		font-family: var(--font-mono);
		font-size: 12px;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: 4px 8px;
		color: var(--text-primary);
		outline: none;
	}

	.selector-select:focus { border-color: var(--primary); }
</style>
