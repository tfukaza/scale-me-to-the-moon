<script lang="ts">
	import type { WorkshopCamera } from '$lib/render/workshop-camera';
	import type { Platform } from '../../game/placeables/entities';
	import { atOffset, type WorldPoint } from '../../game/placeables/defs';
	import type { Block, Grid } from '../../game/resources/module-grid';
	import { moduleIssue } from './build-graph';
	import { seated } from './platform-modules';

	/**
	 * The cells of one server platform on the floor while a module is armed.
	 * Hovering shows where and which way the module would sit; a click fits
	 * it. The same rim rules as the build decide whether it fits.
	 */
	let { camera, unit, board, platform, grid, width, name, block, quarter, onfit }: {
		camera: WorkshopCamera;
		unit: number;
		board: { w: number; h: number };
		platform: Platform;
		grid: Grid;
		width: number;
		/** The armed module's name. */
		name: string;
		/** The armed module, or null to remove one. */
		block: Block | null;
		/** Quarter turns from R. */
		quarter: number;
		onfit: (cell: number, issue: string) => void;
	} = $props();

	let hover = $state(-1);
	const rows = $derived(grid.length / width);
	const cells = $derived(grid.map((_, i) => {
		const center = platform.cellPosition({ col: i % width, row: Math.floor(i / width) });
		const { tiles, depth } = platform.footprint();
		const du = tiles / width / 2, dv = depth / rows / 2;
		const corners = [[-du, -dv], [du, -dv], [du, dv], [-du, dv]].map(([u, v]) => camera.project(atOffset(center, u, v, 0)));
		return { center, du, dv, points: corners.map(p => p.x * unit + ',' + p.y * unit).join(' ') };
	}));
	function plan(cell: number) {
		if (block === null) return { issue: grid[cell] ? '' : 'Nothing to remove here.', fit: null };
		const fit = seated(block, cell, width, grid, quarter);
		return { issue: moduleIssue(grid, width, cell, fit), fit };
	}
	const ghost = $derived.by(() => {
		if (hover < 0 || hover >= grid.length) return;
		const { issue, fit } = plan(hover);
		const { center, du, dv } = cells[hover];
		const c = camera.project(center);
		// Module directions run clockwise from the right: +u, +v, −u, −v.
		const arrow = fit && fit.kind !== 'reply' ? (() => {
			const step: [number, number] = [[du, 0], [0, dv], [-du, 0], [0, -dv]][fit.direction] as [number, number];
			const tip: WorldPoint = atOffset(center, step[0] * 0.8, step[1] * 0.8, 0);
			const p = camera.project(tip);
			return { x1: c.x * unit, y1: c.y * unit, x2: p.x * unit, y2: p.y * unit };
		})() : undefined;
		return { issue, arrow, x: c.x * unit, y: c.y * unit };
	});
</script>

<svg class="cells" viewBox={'0 0 ' + board.w * unit + ' ' + board.h * unit}
	style:width={board.w * unit + 'px'} style:height={board.h * unit + 'px'}>
	{#each cells as cell, i (i)}
		<polygon data-roof-cell={i} role="button" tabindex="-1" aria-label={(block === null ? 'Remove module at cell ' : 'Fit ' + name + ' at cell ') + (i + 1)}
			class:hover={hover === i} class:bad={hover === i && !!ghost?.issue} class:filled={!!grid[i]} points={cell.points}
			onpointerenter={() => (hover = i)} onpointerleave={() => { if (hover === i) hover = -1; }}
			onclick={(e) => { e.stopPropagation(); onfit(i, plan(i).issue); }}
			onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') onfit(i, plan(i).issue); }} />
	{/each}
	{#if ghost?.arrow}
		<line class="arrow" class:bad={!!ghost.issue} {...ghost.arrow} marker-end="url(#module-arrow)" />
	{/if}
	<defs>
		<marker id="module-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
			<path d="M0,0 L6,3 L0,6 z" fill="currentColor" />
		</marker>
	</defs>
</svg>
{#if ghost}
	<output class="ghost-label" class:bad={!!ghost.issue} style:left={ghost.x + 'px'} style:top={ghost.y - 18 * unit + 'px'}>
		{ghost.issue || (block === null ? 'Remove' : name)}
	</output>
{/if}

<style>
	.cells { position: absolute; left: 0; top: 0; z-index: 4; pointer-events: none; overflow: visible; }
	polygon {
		pointer-events: all; cursor: crosshair; outline: none;
		fill: rgb(206 255 239 / .06); stroke: rgb(206 255 239 / .35); stroke-width: 1;
	}
	polygon.hover { fill: rgb(206 255 239 / .35); stroke: #ceffef; stroke-width: 2; }
	polygon.bad { fill: rgb(255 120 100 / .3); stroke: #ff8a70; }
	/* The tutorial's suggested cell. */
	polygon:global([data-cue]):not(.hover) { fill: rgb(255 255 225 / .35); stroke: #ffffe1; stroke-width: 2; animation: cue-pulse 1.2s ease-in-out infinite alternate; }
	@keyframes cue-pulse { from { fill-opacity: .2; } to { fill-opacity: .6; } }
	@media (prefers-reduced-motion: reduce) { polygon:global([data-cue]) { animation: none; } }
	.arrow { stroke: #ceffef; color: #ceffef; stroke-width: 3; pointer-events: none; }
	.arrow.bad { stroke: #ff8a70; color: #ff8a70; }
	.ghost-label {
		position: absolute; z-index: 5; transform: translate(-50%, -100%); pointer-events: none; white-space: nowrap;
		font: var(--game-label); padding: 1px 4px; color: var(--lunar-sand); background: var(--lunar-panel);
	}
	.ghost-label.bad { color: var(--lunar-coral); }
</style>
