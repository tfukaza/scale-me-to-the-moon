<script lang="ts">
	import { page } from '$app/state';
	import { onNavigate } from '$app/navigation';
	import { holdBoardDuringNavigation } from '$lib/ui/board-transition';
	import { animationFps } from '$lib/ui/animation-frames';
	import { mountMixer, setMusicTrack } from '$lib/audio/mixer';
	import { playCue } from '$lib/audio/cues';
	import '$lib/ui/lunar.css';
	let { children } = $props();
	onNavigate(holdBoardDuringNavigation);
	$effect(() => {
		document.documentElement.style.setProperty('--animation-fps', String(animationFps));
	});
	const gamePage = $derived(!/^\/(guide|preview)(\/|$)/.test(page.url.pathname));
	// The menu and its gallery play the title score; every level, drill and sandbox plays the scenario score.
	const scenarioPage = $derived(!/^\/(gallery(\/|$)|$)/.test(page.url.pathname));
	$effect(() => setMusicTrack(scenarioPage ? 'scenario' : 'title'));
	$effect(() => {
		if (!gamePage) return;
		const teardown = mountMixer();
		function select(event: MouseEvent) {
			const target = event.target;
			if (!(target instanceof Element) || target.closest('[data-audio-controls]')) return;
			if (target.closest('button:enabled, a[href], summary')) playCue('select');
		}
		window.addEventListener('click', select);
		return () => { window.removeEventListener('click', select); teardown(); };
	});
</script>

<svelte:head>
	<link rel="preload" href="/fonts/SuperPixelBitmap-Regular.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="icon" href="/machines/mark.png" />
</svelte:head>

{@render children()}
