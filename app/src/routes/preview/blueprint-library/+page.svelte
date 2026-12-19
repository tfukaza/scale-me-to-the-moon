<script lang="ts">
	import ClientInspector from '$lib/ui/ClientInspector.svelte';
	import { diagramFloor } from '$lib/campaign/diagram-floor';
	import PreviewFloor from './PreviewFloor.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { measureValues } from '$lib/pallet/works/keyed-values';
	import { colors, orders, pilots, stamps, type Field } from './orders';
	import pipes from './pipes.png';

	let viewport = $state(1024);
	// On the narrowest platform the server fits behind the two terminals.
	const narrow = $derived(viewport < 360);
	const side = $derived(narrow ? 224 : viewport < 821 ? 256 : 416);
	const inset = $derived(side === 256 ? 48 : 80);
	const center = $derived(narrow ? 80 : side / 2);
	const floor = $derived(diagramFloor({
		description: 'A repair desk wired to one server and one database',
		platforms: [{ x: 0, y: 0, width: side, height: side }],
		nodes: [
			{ id: 'desk', label: 'Repair desk', tool: 'fiber', x: inset, y: side - inset },
			{ id: 'app', label: 'Server', tool: 'app', x: center, y: center },
			{ id: 'db', label: 'Database', tool: 'db', x: side - inset, y: inset },
		],
		routes: [{ label: 'Store and retrieve', path: ['desk', 'app', 'db'] }],
	}, 0));

	let fields = $state<Field[]>([]);
	let index = $state(-1);
	let audience = $state(false);
	// Replay only through the selected request. Every experiment starts empty.
	const trial = $derived(measureValues(orders.slice(0, index + 1), fields));
	const receipt = $derived(trial.receipts[index]);
	const order = $derived(receipt?.order ?? orders[0]);
	const next = $derived(orders[index + 1]);
	const firstMiss = $derived(trial.firstMiss);
	const label = (key: string[]) => key.join(' / ') || 'Shared';
	function toggle(field: Field) {
		fields = fields.includes(field)
			? fields.filter(k => k !== field)
			: stamps.map(s => s.field).filter(k => k === field || fields.includes(k));
	}
	function restart() {
		index = -1;
		audience = false;
		fields = [];
	}
</script>

<svelte:head>
	<title>Which pipe was mine? · Blueprint library</title>
</svelte:head>

{#snippet pipe(value: number | undefined)}
	{#if value !== undefined}
		<i aria-hidden="true" style:background-image={'url(' + pipes + ')'}
			style:background-position={value * 50 + '% 0'}></i>{colors[value]}
	{:else}
		Empty
	{/if}
{/snippet}

<svelte:window bind:innerWidth={viewport} />

<main use:pixelDensity>
	<article>
		<header>
			<div class="rail"><span>Blueprint library &nbsp; / &nbsp; Tutorial preview</span>
				<button onclick={restart}>Restart</button>
			</div>
			<h1>Which pipe was mine?</h1>
			<p>Save a pipe color for each rocket. Print it again using only the pilot and rocket names.</p>
		</header>

		<div class="scene" aria-label="The repair desk connects to a server, then a database." role="img">
			<PreviewFloor {floor}>
				{#each floor.nodes as node}
					<span class="plate" data-node={node.id} style:--anchor={'calc(' + (node.x - floor.frame.left) + ' * var(--pitch))'}
						style:top={'calc(' + Math.max(18, node.y - floor.frame.top - 145) + ' * var(--pitch))'}>
						{node.id === 'desk' ? order.fields.owner + ' / ' + order.fields.rocket : node.id === 'app' ? 'Server' : 'Database'}
					</span>
				{/each}
			</PreviewFloor>
		</div>

		<div class="bench">
			<section aria-live="polite">
				<h2>{#if receipt}{'save' in order ? 'Save' : 'Print'} &nbsp; / &nbsp; {index + 1} of {orders.length}{:else}First order{/if}</h2>
				<h3>{order.fields.owner} &nbsp; / &nbsp; {order.fields.rocket}</h3>
				{#if 'save' in order}
					<div class="line">{@render pipe(order.save)}</div>
					<p>{!receipt ? 'Waiting to save' : receipt.ok ? 'Save confirmed' : 'No confirmation'}</p>
				{:else}
					<div class="line">Got {@render pipe(receipt.value)}</div>
					{#if receipt.ok}
						<p class="ok">Matches the order</p>
					{:else}
						<div class="line miss">Needed {@render pipe(receipt.expected)}</div>
					{/if}
				{/if}
			</section>
			<section class="stamp">
				<h2>{receipt ? 'Key · ' + label(receipt.address) : 'Stamp the key'}</h2>
				<div class="keys">
					{#each stamps as { field, title }}
						<button aria-pressed={fields.includes(field)} onclick={() => toggle(field)}>
							<span aria-hidden="true">{fields.includes(field) ? '✓' : '+'}</span> {title}
						</button>
					{/each}
				</div>
				<p>A key is a drawer address. Tap a stamp to replay the same orders.</p>
			</section>
			<section aria-live="polite" class="rows">
				<h2>Database · {trial.rows.length} {trial.rows.length === 1 ? 'row' : 'rows'}</h2>
				{#each trial.rows as row}
					<div class="line" class:active={row.key === receipt?.key}>
						<span>{label(row.address)}</span>{@render pipe(row.value)}
					</div>
				{:else}
					<p>No pipes saved</p>
				{/each}
			</section>
		</div>

		<div class="rail scores">
			<button aria-expanded={audience} onclick={() => audience = !audience}>
				{audience ? 'Hide customers' : 'Customers'} · {trial.clients.length}
			</button>
			<a href="/preview/blueprint-library/node">Node.js →</a>
			<a href="/preview/blueprint-library/endpoints">Join tables →</a>
			<a href="/preview/blueprint-library/clients">Preview jobs →</a>
		</div>
		{#if audience}
			<ClientInspector people={trial.clients.map(({ id, met, ended, last }) => ({
				id, name: pilots[id], mood: last.mood,
				expectation: last.expected === undefined ? 'I haven’t saved a pipe for ' + last.order.fields.rocket + '.' :
						('save' in last.order ? 'Save' : 'Print') + ' my ' +
						colors[last.expected].toLowerCase() + ' pipe for ' + last.order.fields.rocket + '.',
				feedback: last.value === undefined ? 'No pipe came back.' :
					('save' in last.order ? 'Confirmed' : 'Received') + ' · ' + colors[last.value],
				record: { met, ended },
			}))} />
		{/if}

		<footer>
			<div aria-live="polite">
				{#if !receipt}
					<p class="highlight">“I’m Rae. Save this purple pipe for Moth.”</p>
					<p>Watch where the server files the first order.</p>
				{:else if !receipt.ok}
					<p class="miss">
						{#if receipt.source}
							Wrong pipe. {order.fields.owner} got the one saved for {receipt.source.owner} / {receipt.source.rocket}.
						{:else}
							The desk couldn’t find a saved pipe.
						{/if}
					</p>
					<p>Which stamps keep those orders apart?</p>
				{:else if !next}
					{#if trial.complete}
						<p class="ok">Every pipe matched.</p>
						<p>Two stamps make one composite key. Rae’s edit changed only her Moth.</p>
					{:else}
						<p class="miss">An earlier order missed. Revisit it to compare the stamps.</p>
					{/if}
				{:else}
					{#if firstMiss >= 0}<p class="miss">Earlier mix-up on order {firstMiss + 1}.</p>{/if}
					<p class="highlight">Up next · {next.fields.owner} / {next.fields.rocket}</p>
					<p>{'save' in next ? '“Save my ' + colors[next.save].toLowerCase() + ' pipe.”' : '“Print my pipe.” Which color will come back?'}</p>
				{/if}
			</div>
			<nav aria-label="Order playback">
				<button disabled={index < 0} onclick={() => index--}>Back</button>
				{#if next}
					<button class="primary" onclick={() => index++}>{'save' in next ? 'Save' : 'Print'} for {next.fields.owner} →</button>
				{:else if firstMiss >= 0}
					<button class="primary" onclick={() => index = firstMiss}>First miss →</button>
				{:else}
					<button class="primary" onclick={() => index = -1}>Replay →</button>
				{/if}
			</nav>
		</footer>
	</article>
</main>

<style>
	:global(body) { margin: 0; background: var(--lunar-night); }
	main {
		--art-unit: 1px;
		--physical-pixel: 1px;
		/* Fit the station and its two neighbors at one shared whole-pixel zoom. */
		--fit: min(1.15px, 0.15vw);
		--pitch: max(var(--physical-pixel), min(var(--art-unit), round(down, var(--fit), var(--physical-pixel))));
		background: #0d1821 url('/orbital-sky.webp') 0 0 / calc(960 * var(--pitch)) calc(640 * var(--pitch));
		color: var(--lunar-text);
		min-height: 100svh;
		display: grid;
		place-items: center;
		font: var(--game-reading);
		image-rendering: pixelated;
	}
	article { width: min(896px, 94vw); padding: 16px 0; }
	.rail, footer, nav, .keys, .line { display: flex; align-items: center; gap: 8px; }
	.rail, footer { justify-content: space-between; }
	.scores { flex-wrap: wrap; }
	.rail, h2 { font: var(--game-label); color: var(--lunar-muted); }
	.scores { margin: -8px 0 6px; }
	.scores button { padding: 4px 10px; background: var(--lunar-panel); border: 1px solid var(--lunar-edge); }
	.scores a { padding: 6px 0; color: var(--lunar-sand); white-space: nowrap; }
	h1, h2, h3, p { margin: 0; font-weight: 400; }
	h1 { font-size: clamp(23px, 4vw, 34px); line-height: 1.2; margin-bottom: 8px; color: var(--lunar-sand); }
	h2 { margin-bottom: 12px; color: var(--lunar-clay); }
	h3 { font-size: 18px; color: var(--lunar-light); }
	.scene { display: flex; justify-content: center; overflow: hidden; margin: 6px 0 0; }
	.plate { position: absolute; left: var(--anchor); transform: translate(-50%, -50%); padding: 2px 6px; font: var(--game-label);
		color: var(--lunar-sand); background: var(--lunar-inset); white-space: nowrap; }
	.bench { display: grid; grid-template-columns: 1fr 1.14fr 1.15fr; gap: 12px; margin: calc(-90 * var(--pitch)) auto 16px; position: relative; }
	section, footer { padding: 16px; }
	section { min-height: 139px; border: 1px solid var(--lunar-rim); background: var(--lunar-panel); }
	.stamp { background: #15252eee; border-color: var(--lunar-edge); }
	@media (min-width: 821px) {
		.stamp { align-self: start; position: relative; top: calc(-35 * var(--pitch)); min-height: 0; text-align: center; }
		.keys { justify-content: center; }
	}
	.stamp p { font: var(--game-label); margin-top: 12px; color: var(--lunar-muted); }
	.rows, footer { background: var(--lunar-inset); }
	.line { min-height: 36px; }
	.rows .line { border-left: 3px solid transparent; padding: 0 7px; gap: 6px; }
	.line span { margin-right: auto; }
	.active { border-color: var(--lunar-amber) !important; background: var(--lunar-track); }
	i { display: inline-block; width: calc(32 * var(--pitch)); height: calc(32 * var(--pitch)); background-size: 300% 100%; flex: none; }
	button {
		background: var(--lunar-raised); border: 1px solid var(--lunar-rim); padding: 10px 13px; min-height: 44px;
		color: var(--lunar-light); cursor: pointer; font: var(--game-reading); white-space: nowrap;
	}
	.keys button { border-bottom-width: 4px; padding-inline: 8px; }
	.keys button[aria-pressed=true] { border-color: var(--lunar-amber); color: var(--lunar-sand); background: #494035; }
	.keys span, .highlight { color: var(--lunar-amber); }
	.rail button { background: transparent; font: var(--game-label); border-color: transparent; }
	button:enabled:hover, button:focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: 2px; }
	button:disabled { opacity: 0.45; cursor: default; }
	footer { border: solid var(--lunar-edge); border-width: 1px; min-height: 54px; }
	.primary { background: var(--lunar-mint); color: var(--lunar-night); border-color: transparent; }
	.ok { color: var(--lunar-mint); }
	.miss { color: var(--lunar-coral); }
	@media (max-width: 820px) {
		main { --fit: min(1.15px, 0.28vw); }
		article { width: min(580px, 96vw); padding: 2px 0; }
		.bench { grid-template-columns: 1fr 1.25fr; margin: calc(-52 * var(--pitch)) auto 10px; gap: 5px; }
		.stamp { grid-row: 1; grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between;
			border: 1px solid var(--lunar-edge); flex-wrap: wrap; gap: 4px; }
		.stamp h2 { margin: 0; }
		.plate { font-size: 11px; padding: 2px; }
		.plate[data-node="desk"] { left: min(var(--anchor), 50% - 84px); }
		.plate[data-node="db"] { left: max(var(--anchor), 50% + 84px); }
		.stamp p { font-size: 12px; margin: 1px 0 0; }
		.rows { min-height: 127px; }
		section { min-height: auto; padding: 9px; }

		main, button { font: var(--game-label); }
		footer { display: grid; padding: 10px; }
		nav { justify-content: space-between; }
		h3 { font-size: 15px; }
		h2 { margin-bottom: 5px; }
		.rail { font-size: 12px; }
		.rows .line { padding-inline: 3px; gap: 2px; }
		.line { font-size: 12px; gap: 3px; }
	}
	@media (max-width: 420px) {
		.scene { padding-top: 4px; }
		article { width: 97vw; }
		.stamp h2 { font-size: 12px; }
		section { padding: 7px; }
		.keys { gap: 4px; }
		.keys button { padding-inline: 6px; }
		.bench { margin-top: calc(-46 * var(--pitch)); }
	}
	@media (max-width: 359px) {
		.rail, h2 { font-size: 11px; }
		.rail button { padding: 4px; }
		.stamp h2 { width: 100%; }
		.stamp { justify-content: center; }
		.keys button { padding-inline: 16px; }
		.bench { grid-template-columns: 1fr 1.28fr; }
	}
</style>
