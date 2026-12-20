<script lang="ts">
	import Window from '$lib/ui/kit/Window.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Grid } from '../../game/resources/module-grid';
	import type { RoofSize } from '../../game/resources/node-program';
	import { roofMin } from '../../game/resources/node-program';
	import { platformMax } from './build-graph';
	import { drawStock, gridArt } from './grid-floor';
	import type { ModuleChoice } from './platform-modules';

	/**
	 * A server platform's settings. Modules picks a module to fit on the
	 * platform on the floor; the choice stays armed until Esc, another tab
	 * or another window. Platform resizes, watches or removes it.
	 */
	let { name, pad, size, grid, modules, armed, sqlite = false, tab = $bindable('modules'), issue = '', onarm, onsqlite, onresize, onwatch, onremove, onclose }: {
		name: string;
		pad: number;
		size: RoofSize;
		grid: Grid;
		modules: readonly ModuleChoice[];
		/** The armed module's id. */
		armed?: string;
		tab?: 'modules' | 'platform';
		/** Why the last fit or resize was refused. */
		issue?: string;
		/** A local SQLite file is fitted on the platform's corner. */
		sqlite?: boolean;
		onarm: (choice?: ModuleChoice) => void;
		/** Fit or lift the SQLite file. It has one seat, so it needs no cell. */
		onsqlite: (fitted: boolean) => void;
		onresize: (size: RoofSize) => void;
		onwatch: () => void;
		onremove: () => void;
		onclose: () => void;
	} = $props();

	const fitted = $derived(grid.filter(Boolean).length);
	let art = $state.raw<Awaited<ReturnType<typeof gridArt>>>();
	$effect(() => {
		let gone = false;
		void gridArt(true).then(result => { if (!gone) art = result; });
		return () => { gone = true; };
	});
	function paint(canvas: HTMLCanvasElement, choice: ModuleChoice) {
		$effect(() => {
			if (art && choice.block) drawStock(canvas, art, choice.block);
		});
	}
	function choose(next: 'modules' | 'platform') {
		if (next === tab) return;
		// Switching tabs puts the armed module back.
		onarm(undefined);
		tab = next;
	}
	const step = (axis: keyof RoofSize, by: number) => onresize({ ...size, [axis]: size[axis] + by });
</script>

<Window class="platform-window" title={name} icon="Server" key={'platform-' + pad} {onclose} data-platform={pad}>
	<div class="tabs" role="tablist">
		<button role="tab" data-ui="platform.tab.modules" aria-selected={tab === 'modules'} onclick={() => choose('modules')}>Modules</button>
		<button role="tab" data-ui="platform.tab.platform" aria-selected={tab === 'platform'} onclick={() => choose('platform')}>Platform</button>
	</div>
	{#if tab === 'modules'}
		<div class="grid" role="group" aria-label="Fit a module">
			{#each modules as choice (choice.id)}
				<button class="card" data-ui={'module.' + choice.id} aria-pressed={armed === choice.id} title={choice.description}
					onclick={() => onarm(armed === choice.id ? undefined : choice)}>
					<span class="art">
						{#if choice.block}<canvas width="96" height="74" aria-hidden="true" {@attach (c) => paint(c, choice)}></canvas>
						{:else}<PixelIcon name="Trash2" size={27} />{/if}
					</span>
					<span class="name">{choice.name}</span>
				</button>
			{/each}
			<button class="card" data-ui="module.sqlite" aria-pressed={sqlite}
				title="A local file on the platform’s corner. Calls save and read here when no PostgreSQL is wired."
				onclick={() => { onarm(undefined); onsqlite(!sqlite); }}>
				<span class="art"><PixelIcon name="Database" size={36} /></span>
				<span class="name">SQLite{sqlite ? ' · fitted' : ''}</span>
			</button>
		</div>
		<p class="hint" class:issue={!!issue} role="status">
			{issue || (armed ? 'Click cells on the platform to fit it. R turns it. Esc puts it back.' : 'Pick a module, then click the platform.')}
		</p>
	{:else}
		<dl class="facts">
			<dt>Size</dt>
			<dd>
				<span class="stepper">
					<button aria-label="Narrower" disabled={size.width <= roofMin} onclick={() => step('width', -1)}>−</button>
					{size.width}
					<button aria-label="Wider" disabled={size.width >= platformMax} onclick={() => step('width', 1)}>+</button>
				</span>
				×
				<span class="stepper">
					<button aria-label="Shallower" disabled={size.height <= roofMin} onclick={() => step('height', -1)}>−</button>
					{size.height}
					<button aria-label="Deeper" disabled={size.height >= platformMax} onclick={() => step('height', 1)}>+</button>
				</span>
			</dd>
			<dt>Modules</dt>
			<dd>{fitted} fitted on {size.width * size.height} cells</dd>
		</dl>
		{#if issue}<p class="hint issue" role="status">{issue}</p>{/if}
		<div class="actions">
			<button onclick={onwatch}>Watch platform</button>
			<button class="danger" onclick={onremove}>Remove platform</button>
		</div>
	{/if}
</Window>

<style>
	:global(.platform-window) {
		position: fixed; z-index: 8; right: 16px; top: 72px; width: min(360px, calc(100vw - 32px));
	}
	.tabs { display: flex; gap: var(--ui-seam); margin-bottom: var(--ui-gap); }
	.tabs button[aria-selected='true'] { background: var(--desktop-title); color: white; }
	.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--ui-gap); }
	.card {
		display: grid; justify-items: center; gap: 2px; padding: 4px; min-width: 0; height: auto;
	}
	.card[aria-pressed='true'] { background: var(--desktop-title); color: white; }
	.art { display: grid; place-items: center; width: 96px; max-width: 100%; height: 74px; }
	.art canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; }
	.name { font: var(--game-label); }
	.hint { margin: var(--ui-gap) 0 0; font-size: 12px; }
	.hint.issue { color: #a00; }
	.facts { display: grid; grid-template-columns: auto 1fr; gap: var(--ui-gap) var(--ui-inset); margin: 0; align-items: center; }
	.facts dd { margin: 0; display: flex; align-items: center; gap: 6px; }
	.stepper { display: inline-flex; align-items: center; gap: 4px; }
	.stepper button { min-width: 24px; padding: 0 4px; }
	.actions { display: flex; gap: var(--ui-gap); margin-top: var(--ui-inset); justify-content: flex-end; }
	.actions .danger { color: #a00; }
</style>
