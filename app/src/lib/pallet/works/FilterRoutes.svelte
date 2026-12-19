<script lang="ts">
	import { onDestroy } from 'svelte';
	import { exitFor, opposite, type Block, type Direction } from '../../game/resources/module-grid';
	import PixelIcon from '../../factory/PixelIcon.svelte';
	import { drawStock, type gridArt } from './grid-floor';
	import { diagramHeight, diagramWidth, drawFilterDiagram, inletY } from './route-sprites';
	import type { BeltRoute } from './filter-routes';

	type Output = 'found' | 'miss';
	let { filter, art, routes, labels, positive, negative, outlet, directions, pick, route, preview }: {
		filter: Block;
		art?: Awaited<ReturnType<typeof gridArt>>;
		routes: readonly BeltRoute[];
		labels: boolean;
		positive: string;
		negative: string;
		outlet?: Output;
		directions: readonly string[];
		pick: (output: Output) => void;
		route: (direction: Direction, output: Output) => void;
		preview: (direction?: Direction) => void;
	} = $props();

	const group = $props.id();
	const symbols = { blocked: 'Blocked', edge: 'Edge', loop: 'RotateCcw' } as const;
	const ports = ['found', 'miss'] as const;
	const inlet = $derived(opposite[filter.direction]);
	const icons: HTMLCanvasElement[] = [];
	interface Choice {
		port: Output;
		direction: Direction;
	}
	let pointer = $state<Choice>();
	let focus = $state<Choice>();
	const hovered = $derived(pointer ?? focus);
	$effect(() => preview(hovered?.direction));
	onDestroy(() => preview());
	$effect(() => {
		if (!art) return;
		for (const [row, port] of ports.entries()) {
			drawFilterDiagram(icons[row], art, filter, port === 'found',
				hovered?.port === port ? hovered.direction : undefined);
		}
	});
</script>

<section aria-label="Filter destinations" class:labels style:--diagram-width={diagramWidth} style:--inlet-y={inletY}>
	{#each ports as port, row}
		{@const name = row ? negative : positive}
		{@const selected = exitFor(filter, !row)}
		<div class="diagram" role="group" aria-label={name}>
			<canvas class="plan" bind:this={icons[row]} width={diagramWidth} height={diagramHeight} aria-hidden="true"></canvas>
			<button class="source" class:cargo={filter.match === undefined} data-dir={inlet} aria-pressed={outlet === port}
				title={'Inlet · ' + directions[inlet] + ' · Pick the ' + name + ' route on the floor'}
				onpointerenter={() => pointer = { port, direction: selected }} onpointerleave={() => pointer = undefined}
				onfocus={e => focus = e.currentTarget.matches(':focus-visible') ? { port, direction: selected } : undefined} onblur={() => focus = undefined}
				onclick={() => pick(port)}>
				{name}
			</button>
			{#each routes as path}
				{@const title = name + ' to ' + path.name + ' · ' + directions[path.direction]}
				{@const target = path.destination}
				<label data-dir={path.direction} {title}
					class:rising={typeof target !== 'string' && target.kind === 'read' && target.direction % 2 === 0}>
					<input type="radio" name={group + port} checked={path.direction === selected}
						aria-label={title}
						onpointerenter={() => pointer = { port, direction: path.direction }} onpointerleave={() => pointer = undefined}
						onfocus={e => focus = e.currentTarget.matches(':focus-visible') ? { port, direction: path.direction } : undefined} onblur={() => focus = undefined}
						onclick={() => route(path.direction, port)} />
					{#if target === 'gap'}
						<svg class="vacancy" viewBox="0 0 28 18" aria-hidden="true" shape-rendering="crispEdges">
							<path d="M14 2 26 9 14 16 2 9Z" fill="none" stroke="currentColor" stroke-width="2"
								stroke-dasharray="4 3" stroke-dashoffset="2" />
						</svg>
					{:else if typeof target === 'string'}
						<PixelIcon name={symbols[target]} size={22} />
					{:else}
						<canvas class="machine" width="96" height="74" aria-hidden="true"
							{@attach canvas => { if (art) drawStock(canvas, art, target); }}></canvas>
					{/if}
					{#if path.badge && !labels}<small aria-hidden="true">#{path.badge}</small>{/if}
					{#if path.direction === selected}
						<span class="check"><PixelIcon name="Check" size={12} /></span>
					{/if}
					{#if labels}<span class="caption">{path.name}</span>{/if}
				</label>
			{/each}
		</div>
	{/each}
</section>

<style>
	/* Place both plans on a fixed drawing surface. No button or text
	   measurement can move the casting when its inlet rotates. */
	section {
		container-type: inline-size;
		display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-gap);
		font: 12px/1.25 var(--lunar-pixel);
	}
	.diagram {
		position: relative;
		--fit: calc((100cqw - var(--ui-gap)) / (2 * var(--diagram-width)));
		--unit: min(var(--art-unit), max(var(--physical-pixel), round(down, var(--fit), var(--physical-pixel))));
		--lane: calc(31 * var(--unit));
		--reach: calc(21 * var(--unit));
		--key: max(32px, calc(37 * var(--unit) + 2px));
		--port: calc(var(--key) + 6px);
		height: calc(2 * (var(--port) + var(--lane)));
		background: var(--desktop-paper);
	}
	.labels .diagram { --port: calc(var(--key) + 22px); }
	canvas { image-rendering: pixelated; pointer-events: none; }
	.plan {
		position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
		width: calc(var(--diagram-width) * var(--unit));
	}
	[data-dir] {
		position: absolute; display: grid; place-items: center;
		box-sizing: border-box; transform: translate(-50%, -50%);
	}
	[data-dir='2'], [data-dir='3'] { top: calc(var(--port) / 2); }
	[data-dir='0'], [data-dir='1'] { top: calc(100% - var(--port) / 2); }
	[data-dir='1'], [data-dir='2'] { left: 25%; }
	[data-dir='0'], [data-dir='3'] { left: 75%; }
	@container program (max-width: 1050px) {
		[data-dir] { font-size: 11px; }
	}
	.diagram .source {
		width: min(68px, 50% - var(--ui-gap));
		height: var(--port); align-content: center; padding: 0; cursor: pointer;
		background: transparent; color: var(--desktop-title); font: inherit; box-shadow: none;
	}
	/* Extend the inlet's hit area through its arrow, just like the exits. */
	.source::after {
		content: ''; position: absolute; inset: 100% 0 auto; height: var(--reach);
	}
	.source:is([data-dir='0'], [data-dir='1'])::after { inset: auto 0 100%; }
	.diagram .source:hover { background: var(--lunar-raised); border-color: var(--desktop-bevel); }
	.diagram .source[aria-pressed=true] { background: var(--desktop-title); color: white; border-color: var(--desktop-pressed); }
	/* The caption stays outside the pallet on either side of the casting. */
	.source.cargo {
		--x: min(var(--inlet-x) * var(--unit), 50% - var(--caption-space));
		--y: calc((var(--inlet-y) + 14) * var(--unit) + 12px);
		--reach: calc(var(--y) - 11px - 10 * var(--unit));
		width: 54px; height: 22px;
		left: calc(50% - var(--x)); top: calc(50% - var(--y));
	}
	.source.cargo:is([data-dir='0'], [data-dir='3']) { left: calc(50% + var(--x)); }
	.source.cargo:is([data-dir='0'], [data-dir='1']) { top: calc(50% + var(--y)); }
	.source.cargo:is([data-dir='1'], [data-dir='2'])::after { right: calc(-16 * var(--unit)); }
	.source.cargo:is([data-dir='0'], [data-dir='3'])::after { left: calc(-16 * var(--unit)); }
	label {
		width: max(52px, calc(48 * var(--unit) + 10px)); height: var(--key);
		background: var(--lunar-raised); box-sizing: border-box; border: 1px solid;
		border-color: var(--desktop-bevel);
	}
	.machine { width: calc(48 * var(--unit)); }
	.vacancy { width: calc(28 * var(--unit)); }
	label > :not(input) { pointer-events: none; }
	.check, small {
		position: absolute; line-height: 1;
		display: grid; place-items: center;
	}
	/* Leave the long Call casting clear, whichever way it faces. */
	.check { top: 0; right: 0; color: white; }
	small { bottom: 0; left: 0; font-size: 10px; padding: 1px; }
	.rising .check { top: auto; bottom: 0; }
	.rising small { top: 0; bottom: auto; }
	.labels label { height: calc(var(--key) + 16px); grid-template-rows: 1fr 16px; width: min(76px, 50% - 4px); }
	.caption { font-size: 10px; white-space: nowrap; }
	.labels .rising .check { bottom: 16px; }
	label:has(:checked) { background: var(--desktop-title); color: white; border-color: var(--desktop-pressed); }
	label:is(:hover, :has(:focus-visible)) { outline: 1px solid var(--desktop-title); }
	label:hover:not(:has(:checked)) { background: white; }
	label:active { border-color: var(--desktop-pressed); }
	label > input {
		/* The arrow and its destination are one control. Leave a clear
		   band through the casting so a center click never picks an exit. */
		position: absolute; inset: 0 0 auto; margin: 0; z-index: 1;
		height: calc(50% + var(--port) / 2 + var(--reach)); padding: 0;
		appearance: none; background: transparent; cursor: pointer; color: inherit;
	}
	:is([data-dir='0'], [data-dir='1']) input { inset: auto 0 0; }
	.diagram label input:focus-visible { outline: none; }
	label:has(:focus-visible) { outline: 2px dotted var(--desktop-title); outline-offset: 1px; }
	label[data-dir] input { left: 50%; width: max(100%, 68px); transform: translateX(-50%); }
</style>
