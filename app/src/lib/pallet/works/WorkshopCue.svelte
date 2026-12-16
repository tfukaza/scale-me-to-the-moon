<script lang="ts">
	import type { Cue } from './tutorial';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';

	let { cue, ready }: { cue: Cue; ready: boolean } = $props();
	let strip: HTMLDivElement;
	let control = $state<HTMLElement>();
	let direction = $state('');
	// Keep the mark on the real button, including through a resize or a
	// camera move. The hint can bring an off-screen control into view.
	$effect(() => {
		const button = ready && cue.target ? strip.closest('main')?.querySelector<HTMLElement>(cue.target) : null;
		control = button ?? undefined;
		direction = '';
		if (!button) return;
		button.setAttribute('data-cue', '');
		const observer = new IntersectionObserver(
			([entry]) => {
				direction = entry.intersectionRatio >= 0.65 ? '' : entry.boundingClientRect.y < 0 ? '↑' : '↓';
			},
			{ threshold: 0.65 },
		);
		observer.observe(button);
		return () => {
			observer.disconnect();
			button.removeAttribute('data-cue');
		};
	});
	function locate() {
		control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		control?.focus({ preventScroll: true });
	}
</script>

<div bind:this={strip} class="prompt" aria-live="polite">
	{#if control}
		<button onclick={locate} title="Focus the highlighted control">
			<PixelIcon name="Crosshair" size={16} />{cue.text}
			{#if direction}<b aria-label="Show control">{direction}</b>{/if}
		</button>
	{:else}
		<span>{cue.text}</span>
	{/if}
</div>

<style>
	.prompt {
		border-top: 1px solid var(--lunar-rim);
		margin-top: 3px;
	}
	.prompt button,
	.prompt span {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--lunar-mint);
		background: transparent;
		padding: 6px 2px 2px;
		width: 100%;
		font: var(--game-reading);
		line-height: 1.4;
		text-align: left;
		border: none;
	}
	.prompt button {
		cursor: pointer;
	}
	.prompt b {
		font-size: 20px;
		color: var(--lunar-light);
		margin-left: auto;
	}
	.prompt button:hover,
	.prompt button:focus-visible {
		color: var(--lunar-light);
	}
	.prompt :global(svg) {
		flex: none;
	}
	:global(main.flight button[data-cue]) {
		outline: 2px dashed var(--lunar-mint);
		outline-offset: 1px;
	}
	:global(main.flight button[data-cue]:focus-visible) {
		outline: 3px solid var(--lunar-light);
	}
	@media (max-width: 740px) {
		.prompt button,
		.prompt span {
			font-size: 13px;
		}
	}
</style>
