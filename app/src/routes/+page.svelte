<script lang="ts">
	import { releaseLabel, sandboxEnabled } from '$lib/release';
	import AudioControls from '$lib/audio/AudioControls.svelte';
	import OrbitalTraffic from '$lib/factory/OrbitalTraffic.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { onMount, tick } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { resumeWorkshopLink } from '$lib/campaign/workshop-progress';
	import { tierSlug } from '$lib/campaign/availability';
	import { continueWorkshop, factoryPasses, readPlayableFactoryRun } from '$lib/factory/workshops';
	import type { Board } from '$lib/factory/topology';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import ScenarioDesk from '$lib/factory/ScenarioDesk.svelte';
	import ScenarioTabs from '$lib/factory/ScenarioTabs.svelte';
	import { difficulties, type Difficulty, type ScenarioSelection } from '$lib/factory/scenario-menu';
	import FullscreenButton from '$lib/factory/FullscreenButton.svelte';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import { mountMoonTools } from '$lib/factory/webmcp/tools';
	import './factory.css';
	const title = 'Scale Me to the Moon';
	const description = 'Build a backend factory and keep it running under pressure.';
	const thumbnailAlt = 'Pixel-art orbital server factory with glowing network cables and the Moon behind it.';
	const thumbnail = $derived(new URL(asset('/web-thumbnail.jpg'), page.url).href);
	let saved = $state<ReturnType<typeof continueWorkshop>>(null);
	let workshop = $state.raw<ReturnType<typeof resumeWorkshopLink>>();
	let run = $state.raw<{ offer: string; board: Board; won?: string[]; previousWins?: string[]; newGradScoreVersion?: number; qualified?: string[] }>();
	let clickWin = $state(false);
	let scenarioLink = $state<HTMLAnchorElement>();
	let deskDialog = $state<HTMLDialogElement>();
	let deskBody = $state<HTMLDivElement>();
	const scenarioPanelId = $props.id();
	let tier = $state<Difficulty>('New Grad');
	let preview = $state.raw<ScenarioSelection>();
	let scroll = 0;
	const deskOpen = $derived(page.url.searchParams.get('desk') === 'contracts');
	const canContinue = $derived(!!workshop || !!saved);

	$effect(() => {
		const rank = page.url.hash.slice(1);
		preview = undefined;
		tier = difficulties.find(item => tierSlug(item) === rank) ?? 'New Grad';
		if (deskOpen) void tick().then(() => deskDialog?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true }));
	});

	async function showPreview(scenario: ScenarioSelection) {
		scroll = deskBody?.scrollTop ?? 0;
		preview = scenario;
		await tick();
		if (deskBody) deskBody.scrollTop = 0;
		deskDialog?.querySelector('h2')?.focus({ preventScroll: true });
	}

	async function closeDesk() {
		if (!preview) {
			await goto('/', { noScroll: true, replaceState: true });
			return;
		}
		const id = preview.id;
		preview = undefined;
		await tick();
		if (deskBody) deskBody.scrollTop = scroll;
		deskBody?.querySelector<HTMLElement>('[data-scenario="' + id + '"]')?.focus({ preventScroll: true });
	}

	onMount(() => {
		try {
			saved = continueWorkshop(localStorage);
			run = readPlayableFactoryRun(localStorage);
			if (localStorage.getItem('moon-last-workshop') === 'campaign') workshop = resumeWorkshopLink();
		} catch {
			/* Storage is optional. */
		}
		try {
			clickWin = JSON.parse(localStorage.getItem('moon-campaign-v3:clickstream') ?? 'null')?.won === true;
		} catch { /* The separate score is optional. */ }
		return mountMoonTools('home', goto);
	});
</script>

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
	<meta name="twitter:image:alt" content={thumbnailAlt} />
</svelte:head>
<main class="title-screen" use:pixelDensity>
	<OrbitalTraffic title />
	<div class="station-plane"><picture class="station"><source media="(max-width: 650px) and (orientation: portrait)" srcset="/station-small.png" /><img src="/factory-floor.png" alt="" /></picture></div>
	<div class="menu">
		<h1>Scale Me<br />to the <em>Moon</em></h1>
		<nav class="main-links" aria-label="Main menu">
			{#if workshop}
				<a class="launch" href={workshop.href}><PixelIcon name="Play" size={18} /><span>Continue<small>{workshop.title}</small></span><PixelIcon name="ChevronRight" size={14} /></a>
			{:else if saved}
				<a class="launch" href={'/' + saved.mode}>
					<PixelIcon name="Play" size={18} /><span>Continue<small>{saved.name}</small></span><PixelIcon name="ChevronRight" size={14} />
				</a>
			{/if}
			<a class:launch={!canContinue} href="/tutorial"><PixelIcon name="BookOpen" size={18} /><span>Play Tutorial</span><PixelIcon name="ChevronRight" size={14} /></a>
			<a bind:this={scenarioLink} href="/?desk=contracts" data-sveltekit-noscroll aria-haspopup="dialog"><PixelIcon name="Boxes" size={18} /><span>Scenarios</span><PixelIcon name="ChevronRight" size={14} /></a>
			{#if sandboxEnabled}
				<a href="/sandbox"><PixelIcon name="Infinity" size={18} /><span>Sandbox</span><PixelIcon name="ChevronRight" size={14} /></a>
			{/if}
		</nav>
		<small class="release-version">{releaseLabel}</small>
	</div>
	<div class="display-control"><AudioControls /><FullscreenButton /></div>
	<div class="scenario-picker">
		<GameWindow bind:dialog={deskDialog} open={deskOpen} title={preview?.name ?? 'Scenarios'}
			subtitle={preview ? [preview.difficulty, preview.client].filter(Boolean).join(' · ') : undefined}
			icon={preview ? 'FileText' : 'Boxes'} size={preview ? 'standard' : 'wide'} fillHeight={!preview}
			closeLabel={preview ? 'Back to scenarios' : 'Close scenarios'} dismiss={closeDesk} bind:body={deskBody}
			onclose={() => scenarioLink?.focus({ preventScroll: true })}
			toolbar={preview ? undefined : scenarioTabs} footer={preview ? scenarioActions : undefined}>
			{#if deskOpen}
				<ScenarioDesk current={run?.offer ?? null} {...factoryPasses(run)} qualified={run?.qualified ?? []}
					{clickWin} {preview} {tier} panelId={scenarioPanelId} pick={showPreview} />
			{/if}
		</GameWindow>
	</div>
</main>

{#snippet scenarioTabs()}
	<ScenarioTabs bind:tier panelId={scenarioPanelId} />
{/snippet}

{#snippet scenarioActions()}
	{#if preview}
		<button class="secondary" onclick={closeDesk}><PixelIcon name="ArrowLeft" size={14} /> Back</button>
		<a class="primary" href={preview.href ?? '/factory?contract=' + preview.id}><PixelIcon name="Play" size={14} /> {run?.offer === preview.id ? 'Resume scenario' : 'Start scenario'}</a>
	{/if}
{/snippet}

<style>
	.release-version { margin-top: 14px; color: #c5beb0; font: 0.8rem var(--mono, monospace); }
	.title-screen {
		position: fixed;
		inset: 0;
		isolation: isolate;
		overflow: auto;
		margin: 0;
		padding: 0;
		max-width: none;
		color: #f0ebd8;
		background: var(--orbital-scene);
		image-rendering:pixelated;
	}
	.station-plane { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
	.station img { display:block; width:100%; height:auto; }
	.station::after {
		content:''; display:block; position:absolute; left:0; top:100%; height:100vh;
		width:100%; background:url('/fiber-tail.png') left top / 100% auto repeat-y;
	}
	.station {
		position: absolute;
		pointer-events: none;
		width: round(nearest, clamp(calc(634 * var(--art-unit,1px)),63vw,1268px),calc(634 * var(--physical-pixel,1px)));
		height: auto;
		right: round(nearest, -1%, var(--physical-pixel,1px));
		bottom: round(nearest, 17%,var(--physical-pixel,1px));
		image-rendering: pixelated;
	}
	.menu {
		position: relative;
		width: fit-content;
		box-sizing: border-box;
		margin-left: clamp(24px, 8vw, 160px);
		min-height: 100%;
		padding: 36px 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
	}
	h1 {
		font: 400 clamp(62px, min(7vw, 13vh), 136px)/0.94 var(--display);
		letter-spacing: -0.057em;
		margin: 0 0 clamp(24px, 5vh, 64px);
	}
	em {
		color: #efb27f;
		font-style: normal;
	}
	.main-links {
		display:grid;
		gap:4px;
		width:min(292px, 84vw);
	}
	.main-links a {
		display:grid;
		grid-template-columns: 22px minmax(0,1fr) auto;
		align-items:center;
		gap:9px;
		min-height:43px;
		padding:6px 12px;
		border:1px solid #57676d;
		border-left:3px solid #7b8b90;
		background:rgb(15 23 29 / 79%);
		color:var(--lunar-light);
		font:clamp(16px, 1.35vw, 19px)/1.2 var(--body);
	}
	.main-links a:hover, .main-links a:focus-visible {
		border-color:var(--lunar-cyan);
		background:rgb(36 51 60 / 96%);
	}
	.main-links a :global(svg) { color:var(--lunar-muted); }
	.main-links a :global(svg:last-child) { justify-self:end; }
	.main-links a.launch {
		min-height:48px;
		margin-bottom:4px;
		color:var(--lunar-cyan);
		border-color:#65929c;
		border-left-color:var(--lunar-cyan);
		background:rgb(35 59 68 / 90%);
	}
	.main-links a.launch :global(svg) { color:var(--lunar-cyan); }
	small {
		display: block;
		margin-top: 4px;
		color: var(--lunar-text);
		font: 11px var(--mono);
	}
	.display-control {
		display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px;
		position: fixed;
		bottom: max(16px, env(safe-area-inset-bottom));
		right: max(18px, env(safe-area-inset-right));
	}
	.display-control :global(button) {
		background: color-mix(in srgb, var(--lunar-inset) 72%, transparent);
		border-color: color-mix(in srgb, var(--lunar-stone) 33%, transparent);
	}
	.scenario-picker :global(dialog::backdrop) { background: rgb(10 12 14 / 30%); }
	@media (max-width: 650px) and (orientation: portrait) {
		.title-screen { background-position: right 5% top 8%, center; }
		.station::after { background-image:url('/fiber-tail-small.png'); }
		.station {
			width: round(nearest,83vw,calc(317 * var(--physical-pixel,1px)));
			top: round(nearest,16%,var(--physical-pixel,1px));
			bottom:auto;
			left: round(nearest,2%,var(--physical-pixel,1px));
			right:auto;
		}
		.menu {
			justify-content: flex-end;
			padding: 40svh 0 max(76px, 9svh);
			margin-left: 8vw;
		}
		h1 {
			font-size: clamp(34px, 13.5vw, 74px);
			margin-bottom: 16px;
			white-space: nowrap;
		}
		.main-links a {
			font-size: 16px;
			padding-block: 7px;
		}
	}
	@media (max-height: 490px) {
		.menu {
			padding: 14px 0;
		}
		h1 {
			font-size: clamp(34px, 12vw, 48px);
			margin-bottom: 12px;
		}
		.main-links a {
			min-height: 34px;
			padding-block: 5px;
		}
	}
</style>
