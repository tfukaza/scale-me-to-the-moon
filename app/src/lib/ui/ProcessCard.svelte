<script lang="ts">
	import '$lib/ui/theme.css';
	import type { RoutingRule } from '$lib/game/types';
	import RoutingRuleRow from './RoutingRuleRow.svelte';

	interface Props {
		rule: RoutingRule;
		reachableTargets: { ip: string; label: string }[];
		onchange: (rule: RoutingRule) => void;
		ondelete: () => void;
	}

	let { rule, reachableTargets, onchange, ondelete }: Props = $props();
</script>

<div class="process-card">
	<RoutingRuleRow {rule} {reachableTargets} {onchange} {ondelete} />
</div>

<style>
	.process-card {
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--surface);
		padding: var(--space-sm);
	}

	/* Reset the inner RoutingRuleRow border since the card provides its own */
	.process-card :global(.rule-row) {
		border: none;
		padding: 0;
		background: transparent;
	}
</style>
