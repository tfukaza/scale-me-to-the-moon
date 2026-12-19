<script lang="ts">
	import ClientInspector from '$lib/ui/ClientInspector.svelte';
	import { diagramFloor } from '$lib/campaign/diagram-floor';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import PreviewFloor from '../PreviewFloor.svelte';
	import { compare, plans } from './study';

	let inbox = $state(true);
	let originals = $state(false);
	let index = $state(0);
	const openings = $derived(compare(inbox, originals));
	const edition = $derived(openings[index]);

	let viewport = $state(1024);
	const side = $derived(viewport < 920 ? 224 : viewport < 1000 ? 256 : 320);
	const floor = $derived(diagramFloor({
		description: 'Newsletter delivery',
		platforms: [{ x: 0, y: 0, width: side, height: side }],
		nodes: [
			{ id: 'api', label: 'Server', tool: 'app', x: 48, y: side - 48 },
			{ id: 'queue', label: 'Queue', tool: 'queue', x: 48, y: 48 },
			{ id: 'worker', label: 'Worker', tool: 'worker', x: side - 48, y: 48 },
			{ id: 'db', label: 'Database', tool: 'db', x: side - 48, y: side - 48 },
		],
		routes: inbox
			? [
				{ label: 'Copy to inboxes', path: ['api', 'queue', 'worker', 'db'] },
				{ label: 'Read plans', path: ['api', 'db'] },
			]
			: [{ label: 'Publish and read plans', path: ['api', 'db'] }],
	}, originals && inbox ? 1 : 0));
</script>

<svelte:head>
	<title>Did you see Comet? · Blueprint library</title>
	<meta name="robots" content="noindex" />
</svelte:head>
<svelte:window bind:innerWidth={viewport} />

{#snippet sheet(ids: readonly number[])}
	<div class="sheet">
		{#each ids as id}
			<span><small>#{id}</small> {plans[id]}</span>
		{:else}
			<span>Empty</span>
		{/each}
	</div>
{/snippet}

<main use:pixelDensity>
	<article>
		<header>
			<nav><a href="/preview/blueprint-library/clients">← Preview jobs</a>
				<a href="/preview/blueprint-library">Pipe library →</a></nav>
			<h1>Did you see Comet?</h1>
			<p>Rae and Bo follow Sol and Uma. Send both friends the three newest rocket plans in time.</p>
		</header>
		<div class="bench">
			<div class="scene">
				<PreviewFloor {floor}>
					{#each floor.nodes as node}
						{#if node.id === 'worker' || node.id === 'api'}
							{@const copies = node.id === 'worker'}
							{@const active = copies ? inbox : originals}
							<button class="plug" aria-pressed={active}
								style:left={'calc(' + (node.x - floor.frame.left) + ' * var(--pitch))'}
								style:top={'calc(' + (node.y - floor.frame.top + 47) + ' * var(--pitch))'}
								onclick={() => { if (copies) inbox = !inbox; else originals = !originals; }}>
								<span aria-hidden="true">{active ? '✓' : '+'}</span>
								{copies ? 'Copy to inboxes' : 'Read originals'}
							</button>
						{/if}
					{/each}
				</PreviewFloor>
			</div>
			<div class="page">
				<h2>At the launch canteen</h2>
				<p>Sol posts Comet at 200 ms. Uma posts Wisp at 800 ms. Compare what the friends got.</p>
				<nav aria-label="Open the newsletter">
					{#each openings as item, i}
						<button aria-pressed={i === index} onclick={() => index = i}>{item.sent} ms</button>
					{/each}
				</nav>
				<div aria-live="polite">
					<small>Published by {edition.sent} ms · newest first</small>
					{@render sheet(edition.expected)}
				</div>
			</div>
		</div>
		<ClientInspector people={edition.copies}>
			{#snippet children(person)}
				{@const copy = edition.copies.find(c => c.id === person.id)}
				{#if copy}{@render sheet(copy.received)}{/if}
			{/snippet}
		</ClientInspector>
		<footer>Try both routes. Copies take time to arrive. Reading originals adds a lookup per publisher.</footer>
	</article>
</main>

<style>
	:global(body) { margin: 0; background: var(--lunar-night); }
	main {
		--art-unit: 1px;
		--physical-pixel: 1px;
		--fit: min(1.15px, .11vw);
		--pitch: max(var(--physical-pixel), min(var(--art-unit), round(down, var(--fit), var(--physical-pixel))));
		display: grid;
		place-items: center;
		min-height: 100svh;
		background: #0d1821 url('/orbital-sky.webp') 0 0 / calc(960 * var(--pitch)) calc(640 * var(--pitch));
		color: var(--lunar-text);
		font: var(--game-reading);
		image-rendering: pixelated;
	}
	article { width: min(970px, 95vw); padding: 12px 0; }
	nav, .sheet { display: flex; align-items: center; justify-content: space-between; gap: 5px; }
	small, a, button, footer { font: var(--game-label); }
	a, small { color: var(--lunar-muted); }
	a { padding: 7px 0; text-decoration: none; }
	h1, h2, p { margin: 0; font-weight: 400; }
	h1 { font-size: clamp(22px, 4vw, 34px); color: var(--lunar-sand); margin-bottom: 6px; }
	h2 { font: var(--game-reading); color: var(--lunar-light); }
	.bench { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; }
	.bench { grid-template-columns: minmax(0, 1.23fr) minmax(325px, 1fr); align-items: center; margin: 8px 0; }
	.scene { display: flex; justify-content: center; overflow: hidden; }
	button { cursor: pointer; border: 1px solid var(--lunar-edge); background: var(--lunar-panel);
		color: var(--lunar-light); padding: 8px; min-height: 44px; white-space: nowrap; }
	.page nav { margin: 16px 0; }
	.page nav button { flex: 1; }
	button[aria-pressed=true] { border-color: var(--lunar-amber); background: #493b2f; color: var(--lunar-sand); }
	button:hover, a:hover, :focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: 1px; }
	.plug { position: absolute; transform: translate(-50%, -15%); border-bottom-width: 4px; }
	.plug span { color: var(--lunar-amber); }
	.page { background: var(--lunar-inset); border: 1px solid var(--lunar-edge); padding: 16px; }
	.page p { margin: 9px 0; }
	.sheet { margin-top: 8px; flex-wrap: wrap; }
	.sheet span { background: var(--lunar-panel); padding: 8px; flex: 1; color: var(--lunar-light); white-space: nowrap; }
	.page .sheet span { color: var(--lunar-sand); }
	footer { padding-top: 12px; color: var(--lunar-clay); }
	@media (max-width: 940px) {
		.page { padding: 10px; }
		.sheet span { padding: 6px; }
		.plug { font-size: 12px; }
	}
	@media (max-width: 759px) {
		main { --fit: min(.88px, .23vw); font: var(--game-label); }
		article { width: min(520px, 96vw); padding-block: 4px; }
		.bench { grid-template-columns: 1fr; gap: 5px; }
		.bench { margin: 4px 0; }
		.scene { margin-bottom: calc(-8 * var(--pitch)); }
		.page { position: relative; }
		.plug { font-size: 11px; padding: 5px; }
		.page p, .page nav { margin: 5px 0; }
		h2 { font-size: 15px; }
		small, a, button, footer { font-size: 12px; }
		.sheet { margin-top: 4px; }
		.page nav button { padding-inline: 4px; }
		footer { padding-top: 8px; }
	}
	@media (max-width: 374px) {
		.page { padding: 6px; }
		.plug { font-size: 10px; }
		.sheet span { padding-inline: 3px; font-size: 12px; }
	}
</style>
