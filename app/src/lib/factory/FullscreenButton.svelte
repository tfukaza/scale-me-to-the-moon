<script lang="ts">
	import { onMount } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	let available = $state(false),
		active = $state(false),
		failed = $state(false);
	onMount(() => {
		available = document.fullscreenEnabled;
		const sync = () => (active = !!document.fullscreenElement);
		sync();
		document.addEventListener('fullscreenchange', sync);
		return () => document.removeEventListener('fullscreenchange', sync);
	});
	async function toggle() {
		try {
			failed = false;
			if (document.fullscreenElement) await document.exitFullscreen();
			else await document.documentElement.requestFullscreen();
		} catch {
			failed = true;
		}
	}
</script>

{#if available}
	<button class="secondary" onclick={toggle}>
		{#if active}<PixelIcon name="Minimize" size={15} /> Exit fullscreen{:else}<PixelIcon name="Maximize" size={15} /> Fullscreen{/if}
	</button>
	{#if failed}<small role="status">Fullscreen is unavailable in this window.</small>{/if}
{/if}
