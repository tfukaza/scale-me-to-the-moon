<script lang="ts">
	import { tierDesk } from './availability';
	import type { Tier } from './runtime';
	import GameWindow from '../ui/GameWindow.svelte';

	let { open, title, summary, dismiss, tier = 'New Grad', returnToMainMenu = false }: {
		open: boolean;
		title: string;
		summary: string;
		tier?: Tier;
		returnToMainMenu?: boolean;
		dismiss: () => void;
	} = $props();
</script>

<GameWindow {open} title="Workshop complete" subtitle={title} icon="Check" tone="success"
	size="compact" result {dismiss} dismissOnBackdrop={false}>
	<p>{summary}</p>
	{#snippet footer()}
		<a class="primary" href={returnToMainMenu ? '/' : tierDesk(tier)} onclick={dismiss}>
			{returnToMainMenu ? 'Return to main menu' : 'Return to scenarios'}
		</a>
	{/snippet}
</GameWindow>
