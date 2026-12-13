<script lang="ts">
	import type { Snippet } from 'svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import type { Scorecard } from '$lib/factory/scorecard';

	let { open, title, subtitle, card, dismiss, closeLabel, dismissOnBackdrop, celebrate = false, visual, actions, notes, children, footer }: {
		open: boolean;
		title?: string;
		subtitle: string;
		card?: Scorecard;
		dismiss: () => void;
		closeLabel?: string;
		dismissOnBackdrop?: boolean;
		celebrate?: boolean;
		visual?: Snippet;
		actions?: Snippet;
		notes?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	} = $props();
</script>

<GameWindow {open} title={title ?? 'Result'} {subtitle} result {dismiss} {closeLabel} {dismissOnBackdrop} {footer}
	icon={card?.passed === true ? 'Check' : card?.passed === false ? 'X' : 'Activity'}
	tone={card?.passed === true ? 'success' : card?.passed === false ? 'warning' : 'neutral'}
	backdropEffect={open && celebrate && card?.passed ? burst : undefined}>
	{@render visual?.()}
	{#if card}<ScenarioScorecard {card} {actions} {notes} resultOnly showStatus={!title} />{/if}
	{@render children?.()}
</GameWindow>

{#snippet burst()}<ResultConfetti small />{/snippet}
