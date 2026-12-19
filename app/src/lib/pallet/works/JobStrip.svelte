<script lang="ts">
	import type { JobStep, JobTrack } from './job-trace';

	let { track, step, time, seek, close, running, paused, watch }: {
		track: JobTrack;
		step?: JobStep;
		watch: () => void;
		running: boolean;
		paused: boolean;
		time: number;
		seek: (at: number) => void;
		close: () => void;
	} = $props();

	const back = $derived(step && time > step.at ? step.at : step?.previous);
	const next = $derived(step ? step.next : track.steps[0]?.at);
</script>

<div class="track">
	<div class="readout" class:blocked={step?.event.failed}>
		{track.log.request.address} · {step?.event.text ?? 'Awaiting submission'}
	</div>
	<div class="steps">
		<button class="watch" onclick={watch}>{running ? 'Pause' : paused ? 'Resume' : 'Watch'}</button>
		<button aria-label="Back" title="Previous step" disabled={back === undefined} onclick={() => seek(back!)}>‹</button>
		<button aria-label="Next step" title="Next step" disabled={next === undefined} onclick={() => seek(next!)}>›</button>
		{#if track.hasPolls}
			<button disabled={step?.nextReply === undefined} onclick={() => seek(step!.nextReply!)}
				title="Follow observer {track.observer + 1} to the next status reply">Next GET</button>
		{/if}
		<button aria-label="Stop following job" onclick={close}>×</button>
	</div>
</div>

<style>
	.track { width: 100%; display: grid; gap: 4px; }
	.readout { font: var(--game-label); color: var(--lunar-light); }
	@media (max-width: 665px) {
		.readout { min-height: 32px; line-height: 16px; display: flex; align-items: center; }
	}
	.readout.blocked { color: var(--lunar-coral); }
	.steps { display: flex; gap: 4px; }
	.watch { color: var(--lunar-mint); border-color: currentColor; }
	button {
		flex: 1 1 auto;
		padding: 4px;
		min-height: 35px;
		color: var(--lunar-light);
		font: var(--game-label);
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
		cursor: pointer;
	}
	button:disabled { opacity: 0.45; cursor: default; }
	button:enabled:is(:hover, :focus-visible) { border-color: var(--lunar-mint); }
	button:last-child { flex: 0 0 35px; }
</style>
