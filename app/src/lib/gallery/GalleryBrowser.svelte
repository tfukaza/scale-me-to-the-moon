<script lang="ts">
	import { dragWindow } from '$lib/ui/kit/drag-window';
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { AnimationFrames, animationFrameMs } from '$lib/ui/animation-frames';
	import { byId, entries, findEntries, groups, neighbors } from '$lib/gallery';
	import type { Entry } from '$lib/gallery/types';
	import Sprite from './Sprite.svelte';

	let group = $state(''),
		query = $state(''),
		active = $state.raw<Entry>(entries[0]);
	let frame = $state(0),
		variant = $state(0),
		running = $state(false),
		narrow = $state(false),
		open = $state(false);
	let drawer: HTMLDialogElement, search: HTMLInputElement, grid: HTMLElement;
	const found = $derived(findEntries(query, group));
	const frames = $derived(active.frames ?? 1);
	const variants = $derived(active.variants ?? []);
	const configuration = $derived(active.configurations?.[variant]);
	const example = $derived(configuration?.play ?? active.play);
	const pose = $derived(active.labels?.[frame] ?? frame + 1 + ' / ' + frames);
	const tabs = ['', ...groups];
	/** Art shrinks to fit a thumbnail but never grows past its natural size. */
	const ZOOM = 1;
	let beat = $state(0);
	/** Labeled poses are alternatives: step through them, never autoplay. */
	const moving = (entry: Entry) => (entry.frames ?? 1) > 1 && !entry.labels;
	const loop = (entry: Entry) => moving(entry) && animate ? beat % (entry.frames ?? 1) : entry.still ?? 0;
	let animate = $state(true);
	/** Gallery frame i is floor frame i. A dropped refresh skips poses, never time. */
	const slots = (clock: AnimationFrames) => Math.max(1, Math.round(clock.elapsedMs / animationFrameMs));

	function setItem(entry: Entry) {
		active = entry;
		const index = entry.variants?.findIndex(
			(name) => query.trim() && name.toLowerCase().includes(query.trim().toLowerCase()),
		);
		variant = index && index > 0 ? index : 0;
		frame = entry.still ?? 0;
		running = animate && moving(entry);
	}
	function configure(index: number) {
		variant = index;
		pointTo(active.configurations?.[index]?.id ?? active.id);
	}
	function pointTo(id: string) {
		const url = new URL(page.url);
		url.hash = id;
		replaceState(url, page.state);
	}
	async function choose(entry: Entry) {
		setItem(entry);
		pointTo(entry.id);
		if (narrow) {
			open = true;
			await tick();
			if (!drawer.open) drawer.showModal();
		}
	}
	async function follow(entry: Entry) {
		if (!found.includes(entry)) {
			group = '';
			query = '';
		}
		await choose(entry);
		await tick();
		grid.querySelector<HTMLElement>('[data-item="' + entry.id + '"]')?.scrollIntoView({ block: 'nearest' });
		(drawer.open ? drawer : grid.parentElement?.querySelector('.gx-details'))?.scrollTo(0, 0);
	}
	function filter() {
		grid.scrollTop = 0;
		if (found.length) setItem(found[0]);
		pointTo('');
	}
	function close() {
		if (open) drawer.close();
		open = false;
		running = false;
		if (narrow) pointTo('');
	}
	function step(direction: number) {
		running = false;
		frame = (frame + direction + frames) % frames;
	}
	function moveTab(event: KeyboardEvent, index: number) {
		const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : -1;
		if (next < 0 || next >= tabs.length) return;
		event.preventDefault();
		group = tabs[next];
		filter();
		(event.currentTarget as HTMLElement).closest('menu')?.querySelectorAll('button')[next]?.focus();
	}
	function key(event: KeyboardEvent) {
		if (event.key === '/' && !open && event.target !== search) {
			event.preventDefault();
			search.focus();
		}
	}
	onMount(() => {
		animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		running = animate && moving(active);
		const small = matchMedia('(max-width: 760px)');
		const resize = () => {
			narrow = small.matches;
			if (!narrow && open) close();
		};
		resize();
		small.addEventListener('change', resize);
		const target = byId.get(page.url.hash.slice(1));
		if (target) {
			setItem(target);
			tick().then(() => {
				grid.querySelector<HTMLElement>('[data-item="' + target.id + '"]')?.scrollIntoView({ block: 'nearest' });
				const preset = target.configurations?.findIndex(c => c?.id === page.url.hash.slice(1));
				if (narrow) choose(target);
				if (preset !== undefined && preset >= 0) configure(preset);
			});
		}
		return () => small.removeEventListener('change', resize);
	});
	$effect(() => {
		if (!animate) return;
		const clock = new AnimationFrames();
		let id = 0;
		const play = (t: number) => {
			if (clock.sample(t) !== undefined) beat += slots(clock);
			id = requestAnimationFrame(play);
		};
		id = requestAnimationFrame(play);
		return () => cancelAnimationFrame(id);
	});
	$effect(() => {
		if (!running || frames <= 1) return;
		const clock = new AnimationFrames();
		let id = 0;
		const play = (t: number) => {
			if (clock.sample(t) !== undefined) frame = (frame + slots(clock)) % frames;
			id = requestAnimationFrame(play);
		};
		id = requestAnimationFrame(play);
		return () => cancelAnimationFrame(id);
	});
</script>

<svelte:window onkeydown={key} />
<div class="gallery-browser">
	<div class="gx-toolbar">
		<div class="gx-find">
			<label for="gallery-search">Find:</label>
			<input
				id="gallery-search"
				type="search"
				placeholder="Machines, parts, files…"
				bind:this={search}
				value={query}
				oninput={(e) => {
					query = e.currentTarget.value;
					filter();
				}}
			/>
		</div>
		<a class="gx-button" href="/gallery/crafting">Crafting tree…</a>
	</div>
	<menu role="tablist" aria-label="Entity type" class="gx-tabs">
		{#each tabs as g, index (g)}
			<li role="tab" aria-selected={group === g}>
				<button
					type="button"
					tabindex={group === g ? 0 : -1}
					onclick={() => {
						group = g;
						filter();
					}}
					onkeydown={(event) => moveTab(event, index)}>{g || 'All'}</button
				>
			</li>
		{/each}
	</menu>
	<div class="window gx-panel" role="tabpanel">
		<section class="sunken-panel gx-shelf" aria-label="Gallery index" bind:this={grid}>
			<div class="gx-rack">
				{#each found as item (item.id)}
					<button
						class="gx-tile"
						data-item={item.id}
						aria-pressed={item === active}
						onclick={() => choose(item)}
					>
						<span class="gx-plate"><Sprite entry={item} frame={loop(item)} maxZoom={ZOOM} /></span>
						<span class="gx-tag">{item.name}</span>
					</button>
				{:else}
					<div class="nothing">
						<p>No matches for “{query}” in {group || 'the gallery'}.</p>
						<button
							onclick={() => {
								query = '';
								group = '';
								filter();
							}}>Show all entities</button
						>
					</div>
				{/each}
			</div>
		</section>
		{#if !narrow && found.length}<div class="gx-details">{@render details()}</div>{/if}
	</div>
	<div class="status-bar">
		<p class="status-bar-field">{group || 'All entities'}</p>
		<p class="status-bar-field" aria-live="polite">{found.length} of {entries.length} objects</p>
	</div>
	<dialog class="window gx-drawer" bind:this={drawer} aria-label="Entity details" onclose={close}
		{@attach dragWindow({ key: 'gallery-details' })}>
		<div class="title-bar">
			<div class="title-bar-text">{active.name}</div>
			<div class="title-bar-controls"><button aria-label="Close" onclick={close}></button></div>
		</div>
		<div class="window-body">{#if narrow && open}{@render details()}{/if}</div>
	</dialog>
</div>

{#snippet details()}
	<fieldset class="gx-inspector">
		<legend>{active.group}{active.family ? ' · ' + active.family : ''}</legend>
		<h3>{active.name}</h3>
		<div class="gx-specimen gx-plate">
			{#key active.id}<Sprite entry={active} {frame} {variant} maxZoom={ZOOM} />{/key}
		</div>
		{#if variants.length > 1}
			<div class="gx-row">
				<button
					aria-label="Previous variant"
					onclick={() => configure((variant + variants.length - 1) % variants.length)}
					><PixelIcon name="ChevronLeft" size={12} /></button
				>
				<select aria-label="Variant" value={variant} onchange={(event) => configure(Number(event.currentTarget.value))}>
					{#each variants as name, i}<option value={i}>{name}</option>{/each}
				</select>
				<button aria-label="Next variant" onclick={() => configure((variant + 1) % variants.length)}
					><PixelIcon name="ChevronRight" size={12} /></button
				>
			</div>
		{/if}
		{#if frames > 1}
			<div class="gx-row">
				{#if !active.labels}
				<button aria-label={running ? 'Pause animation' : 'Play animation'} onclick={() => (running = !running)}
						><PixelIcon name={running ? 'Pause' : 'Play'} size={12} /></button
					>
				{/if}
				<button aria-label="Previous pose" onclick={() => step(-1)}><PixelIcon name="ChevronLeft" size={12} /></button>
				<div class="gx-counter">
					<span>{pose}</span>
					<input
						aria-label="Pose"
						type="range"
						min={0}
						max={frames - 1}
						value={frame}
						oninput={(e) => {
							running = false;
							frame = e.currentTarget.valueAsNumber;
						}}
					/>
				</div>
				<button aria-label="Next pose" onclick={() => step(1)}><PixelIcon name="ChevronRight" size={12} /></button>
			</div>
		{/if}
		<p>{active.description}</p>
		{#if example}<a class="gx-button gx-play" href={example.href}>{example.label} <PixelIcon name="ArrowUpRight" size={12} /></a>{/if}
		{#if neighbors(active)}
			<div class="gx-related" role="group" aria-label="Related entities">
				<span>Related:</span>
				{#each neighbors(active) ?? [] as other}
					<button onclick={() => follow(other)}>{other.name}</button>
				{/each}
			</div>
		{/if}
		<details>
			<summary>Art and source</summary>
			<code>{active.id}</code>
			<code>{configuration?.source ?? active.source}</code>
			{#each active.art as file}<a href={file} target="_blank" rel="noreferrer">{file}</a>{/each}
		</details>
	</fieldset>
{/snippet}

<style>
	.gallery-browser {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr) auto;
		height: 100%;
		min-height: 0;
	}
	.gx-toolbar {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
	}
	.gx-find { display: flex; align-items: center; gap: 6px; flex: 1; }
	.gx-find input { flex: 1; min-width: 0; max-width: 360px; }
	/* An anchor drawn as a 98 push button. */
	.gx-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 23px;
		padding: 0 12px;
		background: silver;
		color: #222;
		text-decoration: none;
		box-shadow: inset -1px -1px #0a0a0a, inset 1px 1px #fff, inset -2px -2px grey, inset 2px 2px #dfdfdf;
	}
	.gx-button:active { box-shadow: inset -1px -1px #fff, inset 1px 1px #0a0a0a, inset -2px -2px #dfdfdf, inset 2px 2px grey; }
	.gx-button:focus-visible { outline: 1px dotted #000; outline-offset: -4px; }

	.gx-tabs { margin: 0 0 -2px; padding-left: 3px; border: 0; align-items: flex-start; flex-wrap: wrap; }
	.gx-tabs [aria-selected='true'] { margin-bottom: -2px; padding-bottom: 4px; }
	.gx-tabs button {
		display: block; margin: 6px 10px; padding: 0;
		border: 0; box-shadow: none; background: transparent; min-width: 0; min-height: 0;
		font: inherit; color: inherit; white-space: nowrap;
	}
	.gx-tabs button:focus { outline: none; }
	.gx-tabs button:focus-visible { outline: 1px dotted currentColor; }

	.gx-panel {
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(280px, 32%, 380px);
		gap: 8px;
		min-height: 0;
		padding: 8px;
	}
	.gx-shelf { height: auto; min-height: 0; overflow: auto; padding: 6px; }
	.gx-rack {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: 6px;
	}
	.gx-tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: 3px;
		text-align: left;
	}
	.gx-tile[aria-pressed='true'] {
		box-shadow: inset -1px -1px #fff, inset 1px 1px #0a0a0a, inset -2px -2px #dfdfdf, inset 2px 2px grey;
	}
	.gx-tile[aria-pressed='true'] .gx-tag { background: navy; color: white; }
	.gx-plate {
		position: relative;
		display: block;
		width: 100%;
		isolation: isolate;
		background: radial-gradient(ellipse at center, #22394a, #132331 80%);
	}
	/* Every thumbnail shares one frame, inset so art never touches the edge. */
	.gx-tile .gx-plate { height: 128px; padding: 8px; }
	.gx-plate :global(canvas) { position: relative; }
	.gx-tag {
		display: block;
		min-height: calc(2lh + 4px);
		margin-top: 3px;
		padding: 2px 4px;
		overflow-wrap: anywhere;
	}
	.gx-details { min-height: 0; overflow: auto; }
	.gx-inspector {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 0;
		min-width: 0;
	}
	.gx-inspector h3 { margin: 0; font-size: 15px; }
	.gx-specimen {
		flex: none;
		height: 260px;
		padding: 12px;
		box-shadow: inset -1px -1px #fff, inset 1px 1px grey, inset -2px -2px #dfdfdf, inset 2px 2px #0a0a0a;
	}
	.gx-row { display: flex; gap: 4px; align-items: center; }
	.gx-row > button { min-width: 28px; width: 28px; padding: 0; display: grid; place-items: center; }
	.gx-row select { flex: 1; min-width: 0; }
	.gx-counter { flex: 1; display: grid; text-align: center; min-width: 0; }
	.gx-counter input { width: 100%; }
	.gx-inspector p { margin: 0; line-height: 1.5; }
	.gx-play { align-self: flex-start; }
	.gx-related { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
	.gx-related button { min-width: 0; padding: 0 8px; }
	code, details a { display: block; overflow-wrap: anywhere; padding: 2px 0; font: 12px/1.4 monospace; }
	.status-bar { margin-top: 6px; }
	.nothing { grid-column: 1 / -1; padding: 24px 8px; }
	.gx-drawer { padding: 3px; width: min(94vw, 480px); max-height: 92dvh; margin: auto; }
	.gx-drawer .window-body { overflow: auto; max-height: calc(92dvh - 40px); }
	@media (max-width: 760px) {
		.gx-panel { grid-template-columns: 1fr; }
	}
</style>
