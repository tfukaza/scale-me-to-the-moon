<script lang="ts">
	import { beginStampDrag, endStampTap } from './stamp-drag';
	import type { Detent, PodGauge } from './pod-gauge';

	let { gauge, pin, place, preview, onpoint }: {
		gauge: PodGauge;
		pin: number;
		place: (slot: number, value: number) => void;
		preview: (choice?: Detent) => void;
		onpoint?: (choice?: Detent) => void;
	} = $props();

	let pointer = -1;
	function cancel() {
		if (pointer < 0) return;
		pointer = -1;
		preview();
	}
	function start(event: PointerEvent, choice: Detent) {
		const id = beginStampDrag(event);
		if (id === undefined) return;
		if (document.activeElement instanceof HTMLButtonElement && document.activeElement.hasAttribute('data-gauge'))
			document.activeElement.blur();
		pointer = id;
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
		class:painted={!!onpoint}
		onfocus={e => { if (e.currentTarget.matches(':focus-visible')) onpoint?.(choice); }}
		onblur={() => onpoint?.()}
		onpointerenter={e => {
			if (e.pointerType === 'mouse') onpoint?.(choice);
			if (pointer === e.pointerId) preview(choice);
		}}
		onpointerleave={() => onpoint?.()}
		onpointerup={e => release(e, choice)}
		ontouchend={endStampTap}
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
		touch-action: none;
	}
	button:not(.painted):hover { background: #a4e3ff55; }
	button:active { cursor: grabbing; }
	button:not(.painted):focus { background: #c0ffcd70; outline: none; }
</style>
