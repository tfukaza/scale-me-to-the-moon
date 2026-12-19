<script lang="ts">
	import { diagramFloor } from '$lib/campaign/diagram-floor';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import type { Part } from '$lib/game/resources/assembly';
	import { pipeColors } from '$lib/pallet/works/blueprint-catalog';
	import PreviewFloor from '../PreviewFloor.svelte';
	import pipes from '../pipes.png';
	import { tickets, trySave, type Socket } from './study';

	let viewport = $state(1024);
	let index = $state(0);
	let accepts = $state<Socket>('engine');
	let extra = $state<string[]>([]);
	let reading = $state(false);
	const ticket = $derived(tickets[index]);
	const trial = $derived(trySave(ticket, accepts, extra));
	const side = $derived(viewport < 375 ? 192 : viewport < 520 ? 224 : viewport < 990 ? 256 : 320);
	const floor = $derived(diagramFloor({
		description: 'Disassemble on Node.js sends a replacement row to PostgreSQL',
		platforms: [{ x: 0, y: 0, width: side, height: side }],
		nodes: [
			{ id: 'server', label: 'Node.js', tool: 'app', x: 48, y: side - 48 },
			{ id: 'db', label: 'PostgreSQL', tool: 'db', x: side - 48, y: 48 },
		],
		routes: [{ label: 'Store and retrieve', path: ['server', 'db'] }],
	}, !reading && trial.error ? { stop: 'server' } : 0));
	const names: Record<string, string> = {
		chamberA: 'Chamber A', chamberB: 'Chamber B', valve: 'Relief valve', body: 'Fuselage',
	};
	function toggle(name: string) {
		extra = extra.includes(name) ? extra.filter(s => s !== name) : [...extra, name];
		reading = false;
	}
	function reset() {
		accepts = 'engine';
		extra = [];
		index = 0;
		reading = false;
	}
</script>

<svelte:head>
	<title>Open the schematic · Blueprint library</title>
	<meta name="robots" content="noindex" />
</svelte:head>
<svelte:window bind:innerWidth={viewport} />

{#snippet value(part?: Part)}
	{#if !part}<small>Empty</small>
	{:else if 'slots' in part}<span>Intact {part.kind}</span>
	{:else}
		{#if part.kind === 'pipe'}
			{@const color = pipeColors.findIndex(c => part.variant.startsWith(c))}
			<i style:background-image={'url(' + pipes + ')'} style:background-position={color * 50 + '% 0'}></i>
		{/if}
		<span>{part.variant}</span>
	{/if}
{/snippet}

<main use:pixelDensity>
	<article>
		<nav><a href="/preview/blueprint-library">← Pipe library</a>
			<a href="/preview/blueprint-library/endpoints">Join tables →</a>
			<button onclick={reset}>Reset</button></nav>
		<h1>Open the schematic</h1>
		<p>Rae sends a replacement. Each trial starts at revision 1. Can you save every part she supplied?</p>
		<div class="orders" role="group" aria-label="Sample uploads">
			{#each tickets as sample, i}
				<button aria-pressed={i === index} onclick={() => { index = i; reading = false; }}>{sample.title}</button>
			{/each}
		</div>
		<div class="bench">
			<div class="scene">
				<PreviewFloor {floor}>
					{#each floor.nodes as node}
						<div class="seat" style:left={'calc(' + (node.x - floor.frame.left) + ' * var(--pitch))'}
							style:top={'calc(' + (node.y - floor.frame.top + 46) + ' * var(--pitch))'}>
							{#if node.id === 'server'}
								<small>Disassemble</small>
								<button class="kind" aria-label={'Disassemble · ' + accepts}
									onclick={() => { accepts = accepts === 'engine' ? 'rocket' : 'engine'; reading = false; }}>
									{accepts} ↻
								</button>
							{:else}
								<small>Postgres</small>
								<div class="columns">
									{#each trial.rack as slot}
										{#if slot.optional}
											<button aria-pressed={slot.fitted} aria-label={names[slot.name] + ' column'}
												onclick={() => toggle(slot.name)}>
												{slot.fitted ? '✓' : '+'} {slot.name === 'chamberB' ? 'B' : 'Valve'}
											</button>
										{/if}
									{/each}
									{#if accepts === 'rocket'}<span>3 columns</span>{/if}
								</div>
							{/if}
						</div>
					{/each}
				</PreviewFloor>
				<p class="tip">
					{#if accepts === 'engine'}Four columns are ready. Fit B for a second chamber and Valve for a relief valve.
					{:else}A rocket opens into three parts. Its engine stays intact until another module opens it.{/if}
				</p>
			</div>
			<section aria-live="polite">
				<div class="head"><small>Rae / {ticket.address}</small>
					<button aria-pressed={reading} onclick={() => reading = !reading}>
						{reading ? 'Show upload' : 'Read back'}
					</button>
				</div>
				<h2>{reading ? 'Rebuilt from revision ' + trial.revision : 'Incoming · ' + (names[ticket.payload.kind] ?? ticket.payload.kind)}</h2>
				<div class="rack">
					{#if reading}
						{#each trial.stored as part}
							<div class:empty={!part.part}><b>{names[part.name] ?? part.name}</b>{@render value(part.part)}</div>
						{/each}
					{:else}
						{#each trial.rack as slot}
							<div class:empty={!slot.value} class:blocked={slot.value && !slot.fitted}>
								<b>{names[slot.name] ?? slot.name}{slot.optional ? '?' : ''}</b>
								{#if trial.outputs.length}
									{@render value(slot.value)}
									{#if slot.value && !slot.fitted}<small>No column</small>{/if}
								{:else}<small>—</small>{/if}
							</div>
						{/each}
					{/if}
				</div>
				<div class="receipt" class:failed={!!trial.error}>
					{#if trial.error}
						{#if trial.stage === 'storage'}
							<p>Save blocked · {trial.error.path} has no column.</p>
						{:else}
							<p>{trial.stage === 'input' ? 'Upload rejected' : 'Wrong module'} · {trial.error.path}</p>
							<p>Expected {trial.error.expected}, received {trial.error.received}{trial.error.received === 'body' ? ' (fuselage)' : ''}.</p>
						{/if}
					{:else}<p>Saved · {ticket.address} revision {trial.revision}</p>{/if}
					<small>{#if !trial.outputs.length}0 parts released · {/if}{trial.writes} {trial.writes === 1 ? 'write' : 'writes'} · {trial.writes ? 'Replacement committed' : 'Revision 1 intact'}</small>
				</div>
			</section>
		</div>
		<footer>“?” marks an optional socket. A number beside a color counts bands. Every supplied value must survive the round trip.</footer>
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
	h1, h2, p { margin: 0; font-weight: 400; }
	h1 { color: var(--lunar-sand); font-size: clamp(22px, 4vw, 36px); margin: 12px 0 4px; }
	h2 { font: var(--game-reading); margin: 12px 0; color: var(--lunar-light); }
	nav, .head, .orders { display: flex; gap: 6px; justify-content: space-between; align-items: center; }
	nav, button, small, .rack, footer, .tip, .columns { font: var(--game-label); }
	a, button { color: var(--lunar-light); text-decoration: none; }
	button { cursor: pointer; background: var(--lunar-panel); min-height: 44px; padding: 6px 10px; border: 1px solid var(--lunar-edge); }
	button[aria-pressed=true] { border-color: var(--lunar-amber); background: #493b2f; color: var(--lunar-sand); }
	button:hover, a:hover, :focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: 1px; }
	nav button { background: transparent; border: none; }
	.orders { margin: 18px 0 6px; }
	.orders button { flex: 1; }
	.bench { display: grid; grid-template-columns: 54% 1fr; gap: 10px; align-items: center; }
	.scene { display: flex; flex-direction: column; align-items: center; min-width: 0; }
	.seat { position: absolute; transform: translateX(-50%); text-align: center; min-width: 128px; }
	.seat small { background: var(--lunar-night); display: block; color: var(--lunar-sand); padding: 4px; }
	.seat button { border-bottom-width: 4px; }
	.kind { width: 100%; text-transform: capitalize; }
	.columns { display: flex; white-space: nowrap; align-items: center; min-height: 44px; background: var(--lunar-panel); }
	.columns > * { flex: auto; }
	small, footer, .tip { color: var(--lunar-muted); }
	.tip { text-align: center; max-width: 48ch; margin: 5px 0 12px; }
	section { border: 1px solid var(--lunar-edge); padding: 14px; background: var(--lunar-inset); }
	.rack { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
	.rack > div { display: grid; min-height: 96px; border: 1px solid var(--lunar-edge); justify-items: center;
		align-content: center; background: var(--lunar-panel); padding: 3px; text-align: center; gap: 3px; }
	.rack b { font-weight: 400; color: var(--lunar-sand); text-transform: capitalize; }
	.rack .empty { border-style: dashed; background: transparent; }
	.rack .blocked { border-color: var(--lunar-coral); }
	.blocked small { color: var(--lunar-coral); }
	i { display: block; width: calc(32 * var(--pitch)); height: calc(32 * var(--pitch)); background-size: 300% 100%; }
	.receipt { margin-top: 16px; color: var(--lunar-mint); border-top: 1px solid var(--lunar-edge); padding-top: 12px; }
	.failed { color: var(--lunar-coral); }
	footer { margin-top: 14px; }
	@media(max-width: 989px) {
		article { width: min(530px, 96vw); }
		.bench { grid-template-columns: 100%; }
		.tip { margin-top: 20px; }
	}
	@media(max-width: 550px) {
		main, nav, small, button, .rack, .tip, h2, footer, .columns { font-size: 12px; }
		article { padding-top: 0; }
		h1 { margin-top: 0; }
		.scene { overflow: clip; }
		.orders { gap: 2px; margin: 8px 0 0; }
		.orders button { padding: 3px; min-height: 48px; }
		.seat { min-width: 110px; }
		.seat button { padding: 5px; }
		.columns button { min-width: 44px; }
		.tip { margin: 34px 0 0; }
		section { padding: 8px; }
		.rack { gap: 3px; font-size: 11px; }
		.rack > div { min-height: 76px; }
		.receipt, h2 { margin-top: 6px; }
		footer { margin-top: 6px; }
	}
</style>
