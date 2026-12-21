<script lang="ts">
	import PixelIcon from '$lib/ui/kit/PixelIcon.svelte';
	import { drawStock, gridArt } from '../../floor/deck/grid-floor';
	import { platformModules, type ModuleChoice } from '../../floor/deck/platform-modules';

	/** The modules a server platform can fit. The picked one stays armed until Esc, another tool or another window. */
	let { armed, fitted, cells, onarm }: {
		/** The armed module's id. */
		armed?: string;
		fitted: number;
		cells: number;
		onarm: (choice?: ModuleChoice) => void;
	} = $props();

	let art = $state.raw<Awaited<ReturnType<typeof gridArt>>>();
	$effect(() => {
		let gone = false;
		void gridArt().then(result => { if (!gone) art = result; });
		return () => { gone = true; };
	});
	function paint(canvas: HTMLCanvasElement, choice: ModuleChoice) {
		$effect(() => {
			if (art && choice.block) drawStock(canvas, art, choice.block);
		});
	}
</script>

<div class="grid" role="group" aria-label="Fit a module">
	{#each platformModules as choice (choice.id)}
		<button type="button" class="card" data-ui={'module.' + choice.id} aria-pressed={armed === choice.id} title={choice.description}
			onclick={() => onarm(armed === choice.id ? undefined : choice)}>
			<span class="art">
				{#if choice.block}<canvas width="96" height="74" aria-hidden="true" {@attach c => paint(c, choice)}></canvas>
				{:else}<PixelIcon name="Trash2" size={27} />{/if}
			</span>
			<span class="name">{choice.name}</span>
		</button>
	{/each}
</div>
<p class="hint" role="status">
	{armed ? 'Click cells on the platform to fit it. R turns it. Esc puts it back.' : 'Pick a module, then click a cell on the platform. Click a fitted Query or Router to set it. Drag the far end of a Router to resize it.'}
	<span class="count">{fitted} of {cells} cells fitted</span>
</p>

<style>
	.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--ui-gap, 4px); }
	.card { display: grid; justify-items: center; gap: 2px; padding: 4px; min-width: 0; height: auto; }
	.card[aria-pressed='true'] { background: var(--desktop-title); color: white; }
	.art { display: grid; place-items: center; width: 72px; max-width: 100%; height: 56px; }
	.art canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; }
	.name { font: 11px 'Space Mono', monospace; }
	.hint { margin: 6px 0 8px; font-size: 12px; line-height: 1.35; }
	.count { display: block; font: 11px 'Space Mono', monospace; opacity: 0.7; }
</style>
