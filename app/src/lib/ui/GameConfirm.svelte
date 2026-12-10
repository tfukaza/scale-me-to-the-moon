<script lang="ts">
	import GameButton from './GameButton.svelte';
	import GameWindow from './GameWindow.svelte';

	let { message, confirmLabel, decide }: {
		message?: string;
		confirmLabel: string;
		decide: (accepted: boolean) => void;
	} = $props();
</script>

<GameWindow open={!!message} title={confirmLabel + '?'} icon="LogOut" tone="warning" size="compact"
	dismissOnBackdrop={false} dismiss={() => decide(false)}>
	<p>{message}</p>
	{#snippet footer()}
		<GameButton onclick={() => decide(false)}>Cancel</GameButton>
		<GameButton variant="primary" onclick={() => decide(true)}>{confirmLabel}</GameButton>
	{/snippet}
</GameWindow>
