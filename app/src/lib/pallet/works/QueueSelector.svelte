<script lang="ts">
	import type { Playback } from './playback';
	import type { AssemblyWindow } from './assembly-trace';
	import type { clusterDeck } from './cluster-deck';

	let { play, model, canvas, time, onwatch }: {
		play: Playback;
		model: ReturnType<typeof clusterDeck>;
		canvas: HTMLCanvasElement;
		time: number;
		onwatch: (window: AssemblyWindow) => void;
	} = $props();

	const seat = $derived(model.rail!.rows[0].rail);
	const item = $derived(play.assembly!.item);
	const waiting = $derived.by(() => { void time; return model.broker.line.depth; });
	function select(event: MouseEvent) {
		const id = model.cartons?.select(canvas, event);
		onwatch(play.assembly!.sorter(time, id));
	}
</script>

<button style:left={'calc(' + (seat.x - 70) + ' * var(--art-unit))'}
	style:top={'calc(' + (seat.y - 84) + ' * var(--art-unit))'}
	aria-label={waiting ? 'Select a waiting ' + item : 'Find next ' + item + ' arrival'}
	title={waiting ? 'Tap a load or select the next waiting ' + item : 'Jump to the next arrival'}
	onclick={select}></button>

<style>
	button {
		position: absolute;
		border: 0;
		background: transparent;
		width: calc(140 * var(--art-unit));
		height: calc(126 * var(--art-unit));
		clip-path: polygon(0 59%, 18% 45%, 18% 0, 82% 0, 82% 45%, 100% 59%, 100% 74%, 50% 100%, 0 74%);
		cursor: pointer;
		touch-action: manipulation;
	}
	button:focus-visible { background: #a4e3ff44; }
</style>
