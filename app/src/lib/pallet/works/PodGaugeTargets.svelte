<script lang="ts">
	import type { Detent, PodGauge } from './pod-gauge';

	let { gauge, pin, place, preview }: {
		gauge: PodGauge;
		pin: number;
		place: (slot: number, value: number) => void;
		preview: (choice?: Detent) => void;
	} = $props();

	let pointer = -1;
	function cancel() {
		if (pointer < 0) return;
		pointer = -1;
		preview();
	}
	function start(event: PointerEvent, choice: Detent) {
		if (event.button !== 0) return;
		event.preventDefault();
		if (document.activeElement instanceof HTMLButtonElement && document.activeElement.hasAttribute('data-gauge'))
			document.activeElement.blur();
		pointer = event.pointerId;
		preview(choice);
	}
	function release(event: PointerEvent, choice: Detent) {
		if (pointer !== event.pointerId) return;
		cancel();
		place(choice.index, choice.value);
	}
</script>

<svelte:window onpointercancel={cancel} onpointerup={cancel} onblur={cancel}
	onkeydown={(e) => { if (e.key === 'Escape') cancel(); }} />

{#each gauge.choices as choice}
	<button
		data-gauge={choice.axis + '-' + choice.count}
		style:left={'calc(' + choice.x + ' * var(--art-unit))'}
		style:top={'calc(' + choice.y + ' * var(--art-unit))'}
		style:width={'calc(' + choice.width + ' * var(--art-unit))'}
		style:height={'calc(' + choice.height + ' * var(--art-unit))'}
		style:clip-path={choice.clip}
		aria-label={choice.title}
		aria-pressed={pin === choice.value}
		title={choice.title}
		onpointerdown={e => start(e, choice)}
		onpointerenter={e => { if (pointer === e.pointerId) preview(choice); }}
		onpointerup={e => release(e, choice)}
		onclick={e => { if (!e.detail) place(choice.index, choice.value); }}
	></button>
{/each}

<style>
	button {
		position: absolute;
		z-index: 3;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: grab;
	}
	button:hover { background: #a4e3ff55; }
	button:active { cursor: grabbing; }
	button:focus { background: #c0ffcd70; outline: none; }
</style>
