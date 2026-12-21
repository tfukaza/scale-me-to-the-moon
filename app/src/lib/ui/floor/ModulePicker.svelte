<script lang="ts">
	import HelpTip from '$lib/ui/kit/HelpTip.svelte';
	import PixelIcon from '$lib/ui/kit/PixelIcon.svelte';
	import { drawStock, gridArt } from '../../floor/deck/grid-floor';
	import { platformModules, type ModuleChoice } from '../../floor/deck/platform-modules';

	/** The modules a server platform can fit, one square card each. The picked one stays armed until Esc, another tool or another window. */
	let { armed, onarm }: {
		/** The armed module's id. */
		armed?: string;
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

<div class="palette" role="group" aria-label="Fit a module">
	{#each platformModules as choice (choice.id)}
		<HelpTip text={choice.description}>
			{#snippet target(id)}
				<button type="button" class="card" data-ui={'module.' + choice.id} aria-pressed={armed === choice.id} aria-describedby={id}
					onclick={() => onarm(armed === choice.id ? undefined : choice)}>
					<span class="art">
						{#if choice.block}<canvas width="96" height="74" aria-hidden="true" {@attach c => paint(c, choice)}></canvas>
						{:else}<PixelIcon name="Trash2" size={36} />{/if}
					</span>
					<span class="name">{choice.name}</span>
				</button>
			{/snippet}
		</HelpTip>
	{/each}
</div>

<style>
	/* Every card is the same square, whatever its module's art or name. */
	.palette { --card: 92px; display: grid; grid-template-columns: repeat(auto-fill, var(--card)); justify-content: space-between; gap: 6px; }
	.card { display: grid; grid-template-rows: minmax(0, 1fr) auto; justify-items: center; gap: 2px; box-sizing: border-box; width: var(--card); height: var(--card); min-width: 0; padding: 4px; }
	.card[aria-pressed='true'] { background: var(--desktop-title); color: white; box-shadow: inset 1px 1px #0a0a0a, inset -1px -1px #fff; }
	.art { display: grid; place-items: center; width: 100%; min-height: 0; overflow: hidden; }
	/* The art keeps one scale: a 96 × 74 cell drawn at three quarters. */
	.art canvas { width: 72px; height: 55.5px; image-rendering: pixelated; }
	.name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 12px 'Space Mono', monospace; }
</style>
