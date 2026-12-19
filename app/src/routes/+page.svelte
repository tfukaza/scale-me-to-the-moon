<script lang="ts">
	import { hasCampaign } from '$lib/pallet/works/save-slot';
	import { releaseLabel } from '$lib/release';
	import AudioControls from '$lib/audio/AudioControls.svelte';
	import OrbitalTraffic from '$lib/factory/OrbitalTraffic.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { onMount, tick } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { resumeWorkshopLink } from '$lib/campaign/workshop-progress';
	import { chapterLocation } from '$lib/campaign/chapters';
	import { availableDifficulties, tierSlug } from '$lib/campaign/availability';
	import { continueWorkshop, readPlayableFactoryRun } from '$lib/factory/workshops';
	import type { Board } from '$lib/factory/topology';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import ScenarioDesk from '$lib/factory/ScenarioDesk.svelte';
	import ScenarioTabs from '$lib/factory/ScenarioTabs.svelte';
	import type { Difficulty } from '$lib/factory/scenario-menu';
	import FullscreenButton from '$lib/factory/FullscreenButton.svelte';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import { mountMoonTools } from '$lib/factory/webmcp/tools';
	import './factory.css';
	const title = 'Scale Me to the Moon';
	let grid = $state({ unit: 1, wordmark: 832, floor: 900, compact: false });
	const wordmark = $derived(`/wordmark-${grid.wordmark}.png`);
	const description = 'Build a backend factory and keep it running under pressure.';
	const thumbnailAlt = 'Scale Me to the Moon wordmark beneath a pixel-art Moon in a starfield.';
	const thumbnail = $derived(new URL(asset('/web-thumbnail.jpg'), page.url).href);
	let saved = $state<ReturnType<typeof continueWorkshop>>(null);
	let workshop = $state.raw<ReturnType<typeof resumeWorkshopLink>>();
	let run = $state.raw<{ offer: string; board: Board; won?: string[]; previousWins?: string[]; newGradScoreVersion?: number; qualified?: string[] }>();
	function titleFloor(layer: HTMLElement) {
		const controller = new AbortController();
		void import('$lib/factory/title-floor').then(({ drawTitleFloor }) => {
			if (!controller.signal.aborted) return drawTitleFloor(layer, controller.signal, () => grid);
		});
		return { destroy: () => controller.abort() };
	}

	let launchLink = $state<HTMLAnchorElement>();
	let deskDialog = $state<HTMLDialogElement>();
	const scenarioPanelId = $props.id();
	let tier = $state<Difficulty>('New Grad');
	const deskOpen = $derived(page.url.searchParams.get('desk') === 'contracts');
	const campaignsOpen = $derived(page.url.searchParams.get('window') === 'campaigns');
	const galleryOpen = $derived(page.url.searchParams.get('window') === 'gallery');
	let galleryLink = $state<HTMLAnchorElement>();
	let campaignLink = $state<HTMLAnchorElement>();
	let resumeCampaign = $state(false);

	$effect(() => {
		const rank = page.url.hash.slice(1);
		tier = availableDifficulties.find(item => tierSlug(item) === rank) ?? 'New Grad';
		if (deskOpen) void tick().then(() => deskDialog?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true }));
	});

	async function closeDesk() {
		await goto('/', { noScroll: true, replaceState: true });
	}

	onMount(() => {
		try {
			resumeCampaign = hasCampaign(localStorage, 'scenarios');
			saved = continueWorkshop(localStorage);
			run = readPlayableFactoryRun(localStorage);
			if (localStorage.getItem('moon-last-workshop') === 'campaign') workshop = resumeWorkshopLink();
		} catch {
			/* Storage is optional. */
		}

		return mountMoonTools('home', goto);
	});
</script>

<svelte:window onkeydown={(event) => {
	if (event.key === 'Enter' && event.target === document.body && !deskOpen && !campaignsOpen && !galleryOpen && !event.defaultPrevented &&
		!event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
		event.preventDefault();
		(launchLink ?? campaignLink)?.click();
	}
}} />

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content={thumbnail} />
	<meta property="og:image:type" content="image/jpeg" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={thumbnailAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:image" content={thumbnail} />
	<meta name="twitter:image:alt" content={thumbnailAlt} />
</svelte:head>
<main class="title-screen" use:pixelDensity={(next) => grid = next}>
	<OrbitalTraffic title />
	<div class="menu">
		<h1 style:--pixels={grid.wordmark} style:--lettering={`url("${wordmark}")`}>
			<img src={wordmark} alt={title} />
		</h1>
		<div class="station" style:--pixels={grid.floor} aria-hidden="true"><div class="scene" use:titleFloor></div></div>
		<div class="actions">
			<nav class="main-links" aria-label="Main menu">
				{#if workshop}
					<a class="launch" bind:this={launchLink} href={workshop.href} title={workshop.title}><PixelIcon name="Play" size={18} /><span>{workshop.href.endsWith('?restart=1') ? 'Restart scenario' : 'Continue'}</span></a>
				{:else if saved}
					<a class="launch" bind:this={launchLink} title={saved.name} href={saved.mode === 'factory' && run ? chapterLocation(run.offer)?.href ?? '/factory' : '/' + saved.mode}>
						<PixelIcon name="Play" size={18} /><span>Continue</span>
					</a>
				{:else if resumeCampaign}
					<a class="launch" bind:this={launchLink} href="/campaign"><PixelIcon name="Play" size={18} /><span>Continue</span></a>
				{/if}
				{#if workshop || saved || resumeCampaign}
					<a bind:this={campaignLink} href="/?window=campaigns" data-sveltekit-noscroll aria-haspopup="dialog"><PixelIcon name="Layers3" size={18} /><span>Campaign</span></a>
				{:else}
					<a class="launch" bind:this={campaignLink} href="/?window=campaigns" data-sveltekit-noscroll aria-haspopup="dialog"><PixelIcon name="Play" size={18} /><span>Campaign</span></a>
				{/if}
				<a bind:this={galleryLink} href="/?window=gallery" data-sveltekit-noscroll aria-haspopup="dialog"><PixelIcon name="Scan" size={18} /><span>Gallery</span></a>
			</nav>
			<div class="display-control"><AudioControls /><FullscreenButton /></div>
		</div>
		<small class="release-version">{releaseLabel}</small>
	</div>
	<div class="scenario-picker">
		<GameWindow open={galleryOpen} title="Gallery" icon="Scan" size="large" height="min(720px, 84dvh)" closeLabel="Close gallery"
			dismiss={closeDesk} onclose={() => galleryLink?.focus({ preventScroll: true })}>
			{#if galleryOpen}
				{#await import('$lib/gallery/GalleryBrowser.svelte') then { default: GalleryBrowser }}
					<GalleryBrowser />
				{/await}
			{/if}
		</GameWindow>
		<GameWindow open={campaignsOpen} title="Campaigns" icon="Layers3" size="wide" height="min(560px, 86svh)" closeLabel="Close campaigns"
			dismiss={closeDesk} onclose={() => campaignLink?.focus({ preventScroll: true })}>
			{#if campaignsOpen}
				{#await import('$lib/pallet/works/CampaignBrowser.svelte') then { default: CampaignBrowser }}
					<CampaignBrowser />
				{/await}
			{/if}
		</GameWindow>
		<GameWindow bind:dialog={deskDialog} open={deskOpen} title="Standalone scenarios"
			icon="Boxes" size="wide" fillHeight closeLabel="Close scenarios" dismiss={closeDesk}
			toolbar={scenarioTabs}>
			{#if deskOpen}
				<ScenarioDesk {tier} panelId={scenarioPanelId} />
			{/if}
		</GameWindow>
	</div>
</main>

{#snippet scenarioTabs()}
	<ScenarioTabs bind:tier panelId={scenarioPanelId} />
{/snippet}

<style>
	.title-screen {
		position: fixed;
		inset: 0;
		isolation: isolate;
		overflow: auto;
		margin: 0;
		padding: 0;
		max-width: none;
		color: var(--lunar-text);
		background: var(--orbital-scene);
		image-rendering: pixelated;
	}
	.menu {
		position: relative;
		container-type: size;
		display: flex;
		justify-content: center;
		height: 100%;
		min-height: 320px;
		overflow: hidden;
	}
	h1, .station {
		--unit: var(--art-unit, 1px);
		--center: round(nearest, 50cqw - 50%, var(--unit));
		position: absolute;
		width: calc(var(--pixels) * var(--unit));
		top: 0;
		left: 0;
		/* Compositing the snapped translation preserves fractional CSS
		   coordinates that layout would round to a whole CSS pixel. */
		will-change: transform;
	}
	h1 {
		--title-center: 39cqh;
		transform: translate(var(--center), round(nearest, var(--title-center) - 50%, var(--unit)));
		margin: 0;
		z-index: 1;
		pointer-events: none;
	}
	h1 img { display: block; width: 100%; }
	@media (prefers-reduced-motion: no-preference) {
		h1::before, h1::after {
			content: '';
			position: absolute;
			animation: scene-cycle 9s steps(calc(9 * var(--animation-fps))) infinite;
		}
		h1::before {
			inset: 0;
			mask: var(--lettering) center / 100% 100% no-repeat;
			/* Sweep from 12% to 33% of the cycle, fading at either edge. */
			--sweep: clamp(0, (var(--scene-phase) - .12) / .21, 1);
			--light: clamp(0, min((var(--scene-phase) - .12) / .03, (.33 - var(--scene-phase)) / .04), 1);
			opacity: calc(.94 * var(--light));
			background: linear-gradient(110deg, transparent 42%, #fff7db66 47%, white 49% 50%,
				transparent 50% 51%, #ecfaffbf 51% 52%, transparent 56%) 100% 0 / 240% 100%;
			background-position-x: calc(100% * (1 - var(--sweep)));
		}
		h1::after {
			--ray: calc(15 * var(--unit));
			width: var(--ray);
			height: var(--ray);
			top: round(nearest, 50% - var(--ray) / 2, var(--unit));
			right: round(nearest, 3.3% - var(--ray) / 2, var(--unit));
			background: #fffbe6;
			clip-path: polygon(47% 0, 53% 0, 53% 33%, 67% 33%, 67% 47%, 100% 47%,
				100% 53%, 67% 53%, 67% 67%, 53% 67%, 53% 100%, 47% 100%, 47% 67%,
				33% 67%, 33% 53%, 0 53%, 0 47%, 33% 47%, 33% 33%, 47% 33%);
			/* The star brightens from 28% to 30%, then fades by 34%. */
			--rise: clamp(0, (.30 - var(--scene-phase)) / .02, 1);
			--fall: clamp(0, (.34 - var(--scene-phase)) / .04, 1);
			opacity: calc(var(--fall) * var(--fall) - var(--rise) * var(--rise));
		}
	}
	.station {
		transform: translate(var(--center), round(up, 100cqh - 100%, var(--unit)));
		pointer-events: none;
	}
	.station :global(canvas) { display: block; width: 100%; }
	.actions { display: contents; }
	.main-links {
		position: absolute;
		top: 57%;
		transform: translateY(-50%);
		display: grid;
		justify-items: start;
	}
	.main-links:has(a:nth-child(3)) { top: 54%; }
	.main-links a {
		display: flex;
		align-items: center;
		gap: 12px;
		padding-inline: 8px;
		min-height: clamp(40px, 6svh, 56px);
		color: var(--lunar-cyan);
		font: clamp(19px, 2.7svh, 26px)/1.2 var(--body);
		text-decoration: none;
	}
	.main-links a.launch { color: var(--lunar-sand); }
	.main-links a:is(:hover, :focus-visible) {
		color: var(--lunar-sand);
		text-decoration: underline;
		text-underline-offset: 4px;
	}
	.release-version {
		position: absolute;
		top: max(24px, env(safe-area-inset-top));
		left: 20px;
		color: var(--lunar-muted);
		font: 0.8rem var(--mono, monospace);
	}
	.display-control {
		display: flex;
		align-items: center;
		position: absolute;
		top: max(16px, env(safe-area-inset-top));
		right: max(18px, env(safe-area-inset-right));
	}
	.display-control :global(button.secondary) {
		background: transparent;
		border: none;
		color: var(--lunar-cyan);
	}
	.display-control :global(button.secondary:hover) { color: var(--lunar-sand); }
	.scenario-picker :global(dialog::backdrop) { background: color-mix(in srgb, var(--lunar-night) 30%, transparent); }
	@media (max-width: 720px) and (orientation: portrait) {
		.menu { min-height: 560px; }
		h1 { --title-center: 36cqh; }
		.actions {
			display: grid;
			position: absolute;
			top: 59%;
			transform: translateY(-50%);
			justify-items: center;
			gap: 14px;
			width: 100%;
		}
		.display-control, .main-links { position: static; transform: none; }
		.actions:has(a:nth-child(3)) { top: 55%; }
		.main-links a { min-height: 44px; }
		.release-version { top: auto; bottom: 8px; right: 8px; left: auto; }
	}
	@media (max-height: 680px) and (orientation: portrait) {
		.actions { top: 56%; gap: 6px; }
		.main-links a { min-height: 5.8svh; font-size: 17px; }
	}
	@media (max-width: 420px) {
		.display-control :global(button.secondary) { padding-inline: 4px; font-size: 13px; gap: 3px; }
	}
	@media (max-width: 840px) and (orientation: landscape) {
		.display-control, .display-control :global(.audio-controls) {
			flex-direction: column;
			align-items: end;
			gap: 0;
		}
		.display-control :global(button.secondary) {
			font-size: 13px;
			background: color-mix(in srgb, var(--lunar-night) 85%, transparent);
		}
	}
	@media (max-height: 600px) and (orientation: landscape) {
		.display-control { top: max(8px, env(safe-area-inset-top)); right: 8px; }
		.main-links a { min-height: clamp(26px, 7svh, 38px); font-size: 16px; }
	}
</style>
