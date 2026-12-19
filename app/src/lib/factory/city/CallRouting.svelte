<script lang="ts">
	import { onMount } from 'svelte';
	import { exitFor, opposite, returnTile, type Block, type Direction } from '$lib/game/resources/module-grid';
	import { moduleArt, paintCasting, stockCells } from '$lib/pallet/works/grid-floor';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { turnDirection } from '../board-orbit';
	import PixelIcon from '../PixelIcon.svelte';

	let { block, socket, width, viewTurn, swap, split, setRefusal }: {
		block: Block;
		socket: number;
		width: number;
		viewTurn: Direction;
		swap: () => void;
		split: () => void;
		setRefusal?: (enabled: boolean) => void;
	} = $props();

	const plateWidth = 224, plateHeight = 108, scale = 2;
	const anchor = { x: plateWidth / 2, y: 61 };
	let canvas = $state<HTMLCanvasElement>();
	let atlas = $state<HTMLImageElement>();
	const hit = $derived(returnTile(socket, block.direction, exitFor(block, true), width));
	const miss = $derived(returnTile(socket, block.direction, exitFor(block, false), width));
	const shared = $derived(hit === miss);
	const spare = $derived(returnTile(socket, block.direction, opposite[exitFor(block, true)], width));
	const facing = $derived(turnDirection(block.direction, viewTurn));
	const display = $derived({
		...block,
		direction: facing,
		found: turnDirection(exitFor(block, true), viewTurn),
		miss: turnDirection(exitFor(block, false), viewTurn),
	});
	const castings = $derived(stockCells(display));
	const fittings = $derived(castings.map(({ machine, x, y }) => {
		const port = machine.port;
		const tile = port === 'hit' ? hit : port === 'park' ? spare : port === 'miss' ? miss : socket;
		return {
			x: anchor.x + x * scale,
			y: anchor.y + y * scale + 5,
			tile,
			label: !port ? 'Send' : tile === hit ? (shared ? 'Hit + Miss' : 'Hit') : tile === miss ? 'Miss' : 'Idle',
		};
	}).sort((a, b) => a.x - b.x));
	const replyWells = $derived(fittings.filter(({ tile }) => tile === hit || tile === miss));
	const replyStart = $derived((replyWells[0]?.x ?? anchor.x) - anchor.x);

	onMount(() => {
		const image = new Image();
		image.src = moduleArt;
		void image.decode().then(() => { atlas = image; }).catch(() => {});
	});

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context || !atlas) return;
		context.clearRect(0, 0, plateWidth, plateHeight);
		context.imageSmoothingEnabled = false;
		context.save();
		context.translate(anchor.x, anchor.y);
		context.scale(scale, scale);
		for (const { machine, x, y } of castings) paintCasting(context, { atlas }, machine, x, y);
		context.restore();
	});
</script>

<div class="route-diagram" style:--first-return={replyStart + 'px'}>
	<section class="routing" aria-label="Route reply">
		<details class="well-detail">
			<summary>Fitting diagram</summary>
			<div class="reply-path" aria-hidden="true"><span>Reply</span></div>
			<div class="plate" role="group" aria-label="Call lifts in floor orientation" style:--plate={plateWidth + 'px'}>
				<canvas width={plateWidth} height={plateHeight} bind:this={canvas} aria-hidden="true"></canvas>
				{#each replyWells as { x, y, tile } (tile)}
					<span class="reply-feed" style:left={100 * x / plateWidth + '%'} style:height={y - 14 + 'px'} aria-hidden="true"></span>
				{/each}
				{#each fittings as {x, y, tile, label} (tile)}
					<span class="mark" class:idle={label === 'Idle'} style:left={100 * x / plateWidth + '%'}
						style:--wire={plateHeight - y + 'px'}>
						<HelpTip text={label + ' · Socket #' + (tile + 1)}>
							{#snippet target(id, reveal)}
								<button class="game-key well" aria-label={label + ' · Socket #' + (tile + 1)}
									aria-describedby={id} onclick={reveal}>
									<span>{label}</span><span>#{tile + 1}</span>
								</button>
							{/snippet}
						</HelpTip>
					</span>
				{/each}
			</div>
		</details>
		<div class="settings">
			<div class="lift-actions">
				<button class="game-key" onclick={swap}><PixelIcon name="Shuffle" size={18} />{shared ? 'Move both' : 'Swap lifts'}</button>
				<button class="game-key" onclick={split}><PixelIcon name="GitBranch" size={18} />{shared ? 'Split returns' : 'Share lift'}</button>
			</div>
			{#if setRefusal}
				<HelpTip text="Send a refused read to Miss. An empty page is a successful reply." hold>
					{#snippet target(id)}
						<label class="refusal">
							<input type="checkbox" aria-describedby={id} checked={!!block.refusalOnMiss}
								onchange={event => setRefusal?.(event.currentTarget.checked)} />
							Send refusals to Miss
						</label>
					{/snippet}
				</HelpTip>
			{/if}
		</div>
	</section>
</div>

<style>
	.route-diagram { container-type: inline-size; --plate-center: 25%; }
	.reply-path {
		position: relative;
		box-sizing: border-box;
		border-right: 2px solid var(--desktop-title);
		border-bottom: 2px solid var(--desktop-title);
		height: 22px;
		margin: -3px 20% 0 calc(var(--plate-center) + var(--first-return) - 1px);
	}
	.reply-path span { position: absolute; right: 5px; top: 2px; font-size: 11px; }
	.routing { display: grid; gap: 6px; padding: 2px 0 5px; }
	.well-detail { order: 1; }
	.well-detail summary { cursor: pointer; }
	.well-detail[open] .plate { margin: 0 auto; }
	.plate { width: var(--plate); height: 145px; position: relative; isolation: isolate; }
	canvas { display: block; image-rendering: pixelated; }
	.reply-feed { position: absolute; top: -2px; width: 2px; transform: translateX(-50%); background: var(--desktop-title); }
	.reply-feed::after {
		content: ''; position: absolute; left: 50%; bottom: -4px; transform: translateX(-50%);
		border: 4px solid transparent; border-bottom: 0; border-top: 5px solid var(--desktop-title);
	}
	.mark { position: absolute; top: 108px; transform: translateX(-50%); }
	.mark::before {
		content: ''; position: absolute; pointer-events: none; bottom: 100%; left: calc(50% - 1px);
		height: var(--wire); width: 2px; background: var(--desktop-title);
	}
	.mark.idle::before { background: var(--lunar-edge); }
	.mark.idle button { color: var(--lunar-edge); }
	.well { display: grid; justify-items: center; align-content: center; width: 47px; min-height: 36px; padding: 1px; }
	.well span:first-child { font-size: 11px; line-height: 1; }
	.well span:last-child { font-size: 11px; color: inherit; }
	.settings { display: grid; gap: 4px; }
	.lift-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 3px; }
	.lift-actions button { display: flex; align-items: center; gap: 3px; min-height: 28px; }
	.refusal { display: flex; align-items: center; gap: 4px; cursor: pointer; }
	.refusal input { margin: 1px; accent-color: var(--desktop-title); }
	.reply-path { --plate-center: 50%; }
</style>
