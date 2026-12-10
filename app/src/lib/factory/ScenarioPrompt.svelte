<script lang="ts">
	import TutorialPrompt from './TutorialPrompt.svelte';
	import type { GuideCue } from './scenario-guide.svelte';

	let { cue, complete, scope, inline = false }: {
		cue: GuideCue; complete: (id: string) => void; scope?: string; inline?: boolean;
	} = $props();
	const anchor = (id: string) => '[data-teach="' + id + '"]';
	const selector = $derived(anchor(cue.anchor));
	const text = $derived(cue.text);
	const destination = $derived(cue.destination ? anchor(cue.destination) : undefined);
	const label = $derived(cue.continueLabel);
</script>

<TutorialPrompt {scope} {inline} reveal message={{
	selector, text, destination,
	action: label ? { id: 'next', label } : undefined,
}} act={() => complete(cue.id)} />
