<script lang="ts">
	import type { Snippet } from 'svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import type { Scorecard } from '$lib/factory/scorecard';

	let { open, subtitle, card, dismiss, celebrate = false, visual, actions, notes, children, footer }: {
		open: boolean;
		subtitle: string;
		card?: Scorecard;
		dismiss: () => void;
		celebrate?: boolean;
		visual?: Snippet;
		actions?: Snippet;
		notes?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	} = $props();
</script>

<GameWindow {open} title="Result" {subtitle} result {dismiss} {footer}
	icon={card?.passed === true ? 'Check' : card?.passed === false ? 'X' : 'Activity'}
	tone={card?.passed === true ? 'success' : card?.passed === false ? 'warning' : 'neutral'}
	backdropEffect={open && celebrate && card?.passed ? burst : undefined}>
	{@render visual?.()}
	{#if card}<ScenarioScorecard {card} {actions} {notes} resultOnly />{/if}
	{@render children?.()}
</GameWindow>

{#snippet burst()}<ResultConfetti small />{/snippet}
