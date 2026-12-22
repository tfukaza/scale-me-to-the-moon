<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import type { Building, Module } from '$lib/game/placeables/entities';
	import { moduleProgram } from '$lib/game/live/floor-board';
	import { attachedOutlets } from '$lib/game/resources/module-grid';
	import type { TableDef } from '$lib/game/resources/statement';
	import { requestFieldNames } from '$lib/game/service/workload';
	import PoolUsage from './PoolUsage.svelte';
	import type { PoolReading } from '$lib/game/service/connection-pool';
	import Stat from '$lib/ui/kit/Stat.svelte';
	import { drawStock, gridArt } from '../../floor/deck/grid-floor';
	import RouterEditor from './RouterEditor.svelte';
	import StatementEditor from './StatementEditor.svelte';
	import { routeValues } from './route-values';

	/**
	 * The window of one fitted module: its picture, where it stands and what it is plugged into, then its settings: the
	 * statement a Query asks, or a Router's outlets and the conditions on each. It reports each change; the floor applies it.
	 */
	let { module, target, pool, tables, endpoints, revision, onconfigure }: {
		module: Module;
		/** The building a Query's cable reaches. */
		target?: Building;
		pool?: PoolReading;
		tables: readonly TableDef[];
		endpoints: readonly string[];
		/** Changes whenever the floor does, so what is read from the platform is read again. */
		revision: number;
		onconfigure: (config: PartConfig) => void;
	} = $props();

	/** The module as the floor holds it now. A change edits the same module, so it is read again whenever the floor changes. */
	const now = $derived.by(() => {
		void revision;
		return { config: module.config, cell: module.cell, direction: module.direction };
	});
	const config = $derived(now.config);
	/** The module as the platform runs it, and for a Router the outlets that have a module to take a tray. */
	const fitted = $derived.by(() => {
		void revision;
		const { grid, width } = moduleProgram(module.host), index = module.cell.row * width + module.cell.col, block = grid[index];
		return { block, attached: block?.kind === 'router' ? attachedOutlets(grid, width, index, block) : [] };
	});
	/** The four ways a module faces, as they point on the screen. */
	const faces = { right: '↘', down: '↙', left: '↖', up: '↗' } as const;

	/** A Router's length in cells, and its outlets: one on the left of each cell, then straight on out of the last, then
	 * one on the right of each cell. */
	const length = $derived(Math.max(1, config?.length ?? 1));
	const outlets = $derived(Array.from({ length: 2 * length + 1 }, (_, i) => ({
		id: String(i + 1), label: (i + 1) + (i < length ? ' ←' : i === length ? ' ↑' : ' →'),
		off: fitted.attached.includes(i) ? undefined : 'Nothing is fitted at this outlet, so no tray can leave by it.',
	})));
	/** What a Router's conditions can test: the request's own fields and the columns of the rows it may carry. */
	const routeFields = $derived([...requestFieldNames, ...tables.flatMap(t => t.columns.map(c => c.name)).filter(c => !requestFieldNames.includes(c))]);

	let art = $state.raw<Awaited<ReturnType<typeof gridArt>>>();
	$effect(() => {
		let gone = false;
		void gridArt().then(result => { if (!gone) art = result; });
		return () => { gone = true; };
	});
	function paint(canvas: HTMLCanvasElement) {
		$effect(() => {
			if (art && fitted.block) drawStock(canvas, art, fitted.block);
		});
	}
	/** The schematic's cell size, in px. */
	const box = 26;
</script>

<div class="head">
	<div class="picture"><canvas width="96" height="74" aria-hidden="true" {@attach paint}></canvas></div>
	<div class="tiles">
		<Stat icon="Pin" label="Cell" value={(now.cell.col + 1) + ',' + (now.cell.row + 1)} help="Its column and row on the platform, counted from the back-left cell." />
		<Stat label="Faces" value={faces[now.direction]} help="The way trays leave it. The Move tool and R turn it." />
		{#if module.type === 'query'}
			<Stat wide icon="Database" label="Asks" value={target ? target.def.name : 'No cable'} tone={target ? undefined : 'bad'}
				help={target ? 'The store this Query is cabled to.' : 'Pull a fiber from this Query to a store. Without one the tray stops here.'} />
		{:else if module.type === 'router'}
			<Stat icon="Route" label="Outlets" value={fitted.attached.length} unit={'/' + (2 * length + 1)} help="Outlets with a module to take a tray, of all its outlets: one on each side of each cell, and one straight on." />
		{/if}
	</div>
</div>

{#if module.type === 'query'}
	{#if pool}<PoolUsage {pool} />{/if}
	<StatementEditor {config} {tables} storeModel={target?.def.storeModel} {onconfigure} />
{:else if module.type === 'router'}
	<div class="router" data-ui="module.routes">
		<!-- The Router as a tray meets it: in at the bottom, an outlet on each side of each cell, and straight on out of the last. -->
		<svg class="plan" width={box * 4} height={box * (length + 2)} viewBox="0 0 {box * 4} {box * (length + 2)}" role="img" aria-label="The Router's outlets">
			<path class="flow" d="M{box * 2} {box * (length + 2) - 4} V{box * (length + 1) + 4}" marker-end="url(#router-tip)" />
			{#each { length } as _, i}
				{@const y = box * (length - i)}
				{@const left = fitted.attached.includes(i)}
				{@const right = fitted.attached.includes(length + 1 + i)}
				<rect class="cell" x={box * 1.5} {y} width={box} height={box} />
				<path class="flow" class:off={!left} d="M{box * 1.5 - 2} {y + box / 2} H{box * 0.9}" marker-end="url(#router-tip)" />
				<text class:off={!left} x={box * 0.45} y={y + box / 2 + 5} text-anchor="middle">{i + 1}</text>
				<path class="flow" class:off={!right} d="M{box * 2.5 + 2} {y + box / 2} H{box * 3.1}" marker-end="url(#router-tip)" />
				<text class:off={!right} x={box * 3.55} y={y + box / 2 + 5} text-anchor="middle">{length + 2 + i}</text>
			{/each}
			<path class="flow" class:off={!fitted.attached.includes(length)} d="M{box * 2} {box - 2} V{box * 0.55}" marker-end="url(#router-tip)" />
			<text class:off={!fitted.attached.includes(length)} x={box * 2.6} y={box * 0.6} text-anchor="middle">{length + 1}</text>
			<defs><marker id="router-tip" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L6 3 L0 6 z" fill="context-stroke" /></marker></defs>
		</svg>
		<RouterEditor routes={config?.routes} {outlets} fields={routeFields} sources={requestFieldNames} values={routeValues(endpoints, tables)}
			onchange={routes => onconfigure({ ...config, routes })} />
	</div>
{/if}

<style>
	.head { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: stretch; margin-bottom: 10px; }
	.picture { display: grid; place-items: center; padding: 2px 6px; background: #1b2332; box-shadow: inset 1px 1px #0a0a0a, inset -1px -1px #fff; }
	.picture canvas { width: 96px; height: 74px; image-rendering: pixelated; }
	.tiles { display: flex; gap: var(--ui-gap, 4px); min-width: 0; }
	.router { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px; align-items: start; }
	.plan { background: var(--lunar-inset); box-shadow: inset 1px 1px #808080, inset -1px -1px #fff; }
	.cell { fill: #cfd6e0; stroke: #1b2332; stroke-width: 2; }
	.flow { fill: none; stroke: var(--desktop-title); stroke-width: 2; }
	.flow.off { stroke: #9aa1ab; stroke-dasharray: 3 3; }
	text { font: bold 13px 'Space Mono', monospace; fill: var(--desktop-title); }
	text.off { fill: #9aa1ab; }
</style>
