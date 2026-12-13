<script lang="ts">
	import { tierDesk } from './availability';
	import type { Tier } from './runtime';
	import GameWindow from '../ui/GameWindow.svelte';

	let { open, title, summary, dismiss, tier = 'New Grad' }: {
		open: boolean;
		title: string;
		summary: string;
		tier?: Tier;
		dismiss: () => void;
	} = $props();
</script>

<GameWindow {open} title="Workshop complete" subtitle={title} icon="Check" tone="success"
	size="compact" result {dismiss} dismissOnBackdrop={false}>
	<p>{summary}</p>
	{#snippet footer()}
		<!-- A finished level always returns to scenario selection, never straight into another scenario. -->
		<a class="primary" href={tierDesk(tier)} onclick={dismiss}>Return to scenarios</a>
	{/snippet}
</GameWindow>
