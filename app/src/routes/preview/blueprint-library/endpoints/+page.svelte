<script lang="ts">
	import { diagramFloor } from '$lib/campaign/diagram-floor';
	import { project } from '$lib/factory/isometric';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import PreviewFloor from '../PreviewFloor.svelte';
	import { colors } from '../orders';
	import pipes from '../pipes.png';
	import { allowance, measure, slots, type Installation } from './study';

	let viewport = $state(1024);
	const side = $derived(viewport < 375 ? 192 : viewport < 500 ? 224 : viewport < 980 ? 256 : 320);
	const edge = $derived(side - 48);
	// Reserve the same vertical room for touch controls at every zoom.
	const rise = $derived(project({ x: edge, y: edge }).y - project({ x: 48, y: edge }).y);
	const starter: Installation = { join: false, filter: false, left: 'owner', right: 'owner' };
	let rig = $state({ ...starter });
	let index = $state(0);
	const shift = $derived(measure(rig));
	const receipt = $derived(shift.receipts[index]);
	const request = $derived(receipt.request);
	const floor = $derived(diagramFloor({
		description: 'One Node.js application with cables to two PostgreSQL tables',
		platforms: [{ x: 0, y: 0, width: side, height: side }],
		nodes: [
			{ id: 'plans', label: 'Plans', tool: 'db', x: 48, y: edge },
			{ id: 'engines', label: 'Engines', tool: 'db', x: edge, y: 48 },
			{ id: 'server', label: 'Node.js', tool: 'app', x: edge, y: edge },
		],
		routes: [
			{ label: 'Find plan', path: ['server', 'plans'] },
			{ label: 'Find engine', path: ['server', 'engines'] },
		],
	}, receipt.reads - 1));
	function reset() {
		rig = { ...starter };
		index = 0;
	}
</script>

<svelte:head>
	<title>One engine, please · Blueprint library</title>
	<meta name="robots" content="noindex" />
</svelte:head>
<svelte:window bind:innerWidth={viewport} />

<main use:pixelDensity>
	<article>
		<nav><a href="/preview/blueprint-library">← Pipe library</a>
			<a href="/preview/blueprint-library/disassemble">Disassemble →</a><button onclick={reset}>Reset</button></nav>
		<h1>One engine, please</h1>
		<p>Six orders. Nine table lookups. Fit modules on Node.js and choose a field on each Postgres building.</p>
		<div class="bench">
			<div class="scene" style:--rise={rise}>
				<PreviewFloor {floor}>
					{#each floor.nodes as node}
						{@const app = node.id === 'server'}
						<div class="seat" class:app style:left={'calc(' + (node.x - floor.frame.left) + ' * var(--pitch))'}
							style:top={'calc(' + (node.y - floor.frame.top + 44) + ' * var(--pitch))'}>
							{#if app}
								<small>Node.js</small>
								<div class="tools">
									<button aria-pressed={rig.join} onclick={() => rig.join = !rig.join}>
										<span aria-hidden="true">{rig.join ? '✓' : '+'}</span> Join</button>
									<button aria-pressed={rig.filter} disabled={!rig.join} onclick={() => rig.filter = !rig.filter}>
										<span aria-hidden="true">{rig.filter ? '✓' : '+'}</span> Filter</button>
								</div>
							{:else if node.id === 'plans'}
								<small>Plans</small>
								<button disabled={!rig.join} aria-label={'Plans field · ' + rig.left}
									onclick={() => rig.left = rig.left === 'owner' ? 'engine_id' : 'owner'}>
									{rig.left} ↻</button>
							{:else}
								<small>Engines</small>
								<button disabled={!rig.join} aria-label={'Engines field · ' + rig.right}
									onclick={() => rig.right = rig.right === 'owner' ? 'id' : 'owner'}>
									{rig.right} ↻</button>
							{/if}
						</div>
					{/each}
				</PreviewFloor>
				<p class="guide">
					{#if !rig.join}Plans holds an engine ID. Fit Join to follow it to the Engines table.
					{:else if !rig.filter}Join looks for equal field values on every order. Filter can bypass it for tickets with no engine window.
					{:else}Filter checks the ticket first. Only orders with an engine window reach Join.{/if}
				</p>
			</div>
			<section aria-label="Repair desk">
				<div class="queue" aria-label="Orders">
					{#each shift.receipts as item, i}
						<button aria-pressed={index === i} class:ok={item.ok}
							aria-label={'Order ' + (i + 1) + ' · ' + item.request.parts.join(' + ') + (item.ok ? ' · correct' : ' · missed')}
							onclick={() => index = i}>{i + 1} {item.ok ? '✓' : '×'}</button>
					{/each}
				</div>
				<div class="ticket" aria-live="polite">
					<small>GET · {request.owner} / {request.name}</small>
					<h2>“Send {request.parts.length === slots.length ? 'the whole rocket' : 'the ' + request.parts.join(' and ')}.”</h2>
					<div class="stencil">
						{#each slots as part}
							{@const open = request.parts.includes(part)}
							<div class:open>
								<small>{part}</small>
								{#if !open}—
								{:else if !receipt.answer}Missing
								{:else if part !== 'engine'}{receipt.answer.root[part]}
								{:else if receipt.rows.length > 1}
									<div class="pair">
										{#each receipt.rows as row}
											{#if row.related.pipe !== undefined}
												<i style:background-image={'url(' + pipes + ')'} style:background-position={row.related.pipe * 50 + '% 0'}></i>
											{/if}
										{/each}
									</div>
									{receipt.rows.length} matches
								{:else if receipt.answer.related.pipe !== undefined}
									{@const color = receipt.answer.related.pipe}
									<i style:background-image={'url(' + pipes + ')'} style:background-position={color * 50 + '% 0'}></i>
									{colors[color]} pipe
								{:else}Missing{/if}
							</div>
						{/each}
					</div>
					<p class:ok={receipt.ok} class:miss={!receipt.ok}>
						{#if receipt.ok}Exact reply
						{:else if !rig.join}The engine is missing
						{:else if !receipt.matches}No matching row
						{:else}One ticket returned {receipt.matches} copies{/if}
					</p>
					{#if receipt.key !== undefined}
						<p class="path">Plans.{rig.left} → {receipt.key} → Engines.{rig.right}</p>
					{:else}<p class="path">Plans only · Engines cable idle</p>{/if}
					<small>{receipt.reads} {receipt.reads === 1 ? 'lookup' : 'lookups'} · Join × {receipt.joinOps} · Filter × {receipt.filterOps}</small>
				</div>
				<div class="summary" class:ok={shift.passed} aria-live="polite">
					<strong>{shift.correct}/{shift.receipts.length} correct</strong>
					<strong class:miss={shift.reads > allowance}>{shift.reads}/{allowance} lookups</strong>
				</div>
			</section>
		</div>
		<footer>
			<span>{#if shift.passed}All six fit. Try removing Filter and watch the lookups.
				{:else}One wiring serves all six. Select a ticket to inspect its reply.{/if}</span>
			<a href="/preview/blueprint-library/clients">Preview jobs →</a>
		</footer>
	</article>
</main>

<style>
	:global(body) { margin: 0; background: var(--lunar-night); }
	main {
		--art-unit: 1px; --physical-pixel: 1px;
		--pitch: max(var(--physical-pixel), min(var(--art-unit), round(down, 1.005px, var(--physical-pixel))));
		display: grid; place-items: center; min-height: 100svh;
		background: #0d1821 url('/orbital-sky.webp') 0 0 / calc(960 * var(--pitch)) calc(640 * var(--pitch));
		color: var(--lunar-text); font: var(--game-reading); image-rendering: pixelated;
	}
	article { width: min(1070px, 96vw); padding: 12px 0; }
	h1, h2, p { font-weight: 400; margin: 0; }
	h1 { font-size: clamp(24px, 4vw, 36px); color: var(--lunar-sand); margin: 10px 0 4px; }
	h2 { font: var(--game-reading); color: var(--lunar-light); margin-top: 6px; }
	button, small, nav, .guide, footer, .stencil, .path { font: var(--game-label); }
	small, nav, .guide, footer { color: var(--lunar-muted); }
	a { color: var(--lunar-light); text-decoration: none; }
	button { background: var(--lunar-panel); color: var(--lunar-light); cursor: pointer; padding: 7px;
		min-height: 44px; border: 1px solid var(--lunar-edge); white-space: nowrap; }
	button[aria-pressed=true] { background: #493b2f; border-color: var(--lunar-amber); }
	button:disabled { cursor: default; color: var(--lunar-muted); }
	button:enabled:hover, a:hover, :focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: 1px; }
	nav, footer, .summary { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
	nav button { background: transparent; border: none; }
	.bench { display: grid; grid-template-columns: 56% 1fr; align-items: center; gap: 14px; margin: 12px 0 22px; }
	.scene { display: flex; flex-direction: column; align-items: center; min-width: 0; }
	.scene { --shift: max(0px, 72px - var(--rise) * var(--pitch)); }
	.seat.app { margin-top: var(--shift); }
	.seat { position: absolute; transform: translateX(-50%); display: grid; text-align: center; }
	.seat small { padding: 3px 6px; color: var(--lunar-sand); background: var(--lunar-night); }
	.seat button { min-width: 102px; border-bottom-width: 4px; }
	.tools { display: flex; }
	.tools button { min-width: 76px; }
	button span { color: var(--lunar-amber); }
	.guide { margin-top: calc(46px + var(--shift)); max-width: 47ch; text-align: center; min-height: 3.4em; }
	section { background: var(--lunar-inset); border: 1px solid var(--lunar-edge); min-width: 0; }
	.queue, .stencil { display: flex; gap: 5px; }
	.queue button { flex: 1; color: var(--lunar-coral); }
	.ticket, .summary { padding: 16px; }
	.stencil { margin: 20px 0; }
	.stencil > div { display: grid; flex: 1; min-height: 90px; align-content: center; justify-items: center;
		gap: 4px; border: 1px dashed var(--lunar-edge); color: var(--lunar-muted); }
	.stencil .open { background: var(--lunar-panel); border: 1px solid var(--lunar-sand); color: var(--lunar-light); }
	.stencil small { text-transform: capitalize; }
	.pair { display: flex; }
	i { display: block; width: calc(32 * var(--pitch)); height: calc(32 * var(--pitch)); background-size: 300% 100%; }
	.path { margin: 8px 0; }
	.summary { border-top: 1px solid var(--lunar-edge); background: var(--lunar-panel); color: var(--lunar-sand); }
	strong { font-weight: 400; }
	.ok, .queue .ok { color: var(--lunar-mint); }
	.miss { color: var(--lunar-coral); }
	footer { flex-wrap: wrap; }
	@media(max-width: 979px) {
		article { width: min(530px, 96vw); }
		.bench { grid-template-columns: 100%; gap: 8px; }
		.guide { margin-top: calc(59px + var(--shift)); }
	}
	@media(max-width: 550px) {
		nav { font-size: 12px; }
		article { padding: 0 0 10px; }
		main, h2 { font: var(--game-label); }
		button, small, .guide, .stencil, .path, footer { font-size: 12px; }
		.bench { margin: 2px 0 12px; }
		.ticket, .summary { padding: 10px; }
		.stencil { margin: 10px 0; }
		.stencil > div { min-height: 78px; }
		.queue { gap: 2px; }
		.queue button { padding: 6px 2px; }
		.seat button { min-width: 78px; padding: 5px; }
		.tools button { min-width: 68px; }
		.scene { overflow: clip; }
		.guide { margin-top: calc(62px + var(--shift)); min-height: auto; }
		h1 { margin-top: 0; }
	}
</style>
