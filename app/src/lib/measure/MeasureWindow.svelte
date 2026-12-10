<script lang="ts">
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import BenchmarkReadout from '$lib/factory/BenchmarkReadout.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import LiveTimeline from './LiveTimeline.svelte';
	import type { BenchmarkFrame } from '$lib/factory/scorecard';
	import type { MeasureMarker, MeasureSample, RunEvent } from './run';
	import type { Pace } from './playback';

	let { dialog = $bindable(), title, subtitle = 'Live benchmark', frame, events, markers, critical, error,
		pace, changePace, cancel, finish }: {
		dialog?: HTMLDialogElement;
		title: string;
		subtitle?: string;
		frame?: MeasureSample & Partial<Pick<BenchmarkFrame, 'goals'>>;
		events: readonly RunEvent[];
		markers: readonly MeasureMarker[];
		critical: boolean;
		error?: string;
		pace: Pace;
		changePace: (pace: Pace) => void;
		cancel: () => void;
		finish: () => void;
	} = $props();
</script>

<GameWindow bind:dialog {title} {subtitle} icon="FastForward" position="corner" tone="live"
	closeLabel="Cancel measurement" dismiss={cancel} dismissOnBackdrop={false} dimBackdrop={false}
	frameBackdrop={!error} height="min(24rem, 72dvh)">
	{#if error}<p role="alert">{error}</p>{/if}
	{#if frame}<BenchmarkReadout frame={{ ...frame, goals: frame.goals ?? [] }} {markers}>
		<LiveTimeline {events} {critical} clockOffset={frame.unit ? 0 : (frame.clockAt ?? frame.elapsed) - frame.elapsed} />
	</BenchmarkReadout>{/if}
	{#snippet footer()}
		{#each ['Paused', '1×', 'Fast'] as const as choice}
			<button class="secondary" aria-pressed={pace === choice} disabled={!!error}
				onclick={() => changePace(choice)}>{choice === 'Paused' ? 'Pause' : choice}</button>
		{/each}
		<button class="secondary" disabled={!!error} onclick={finish}>Finish now <PixelIcon name="ChevronRight" size={12} /></button>
	{/snippet}
</GameWindow>

<style>
	button[aria-pressed='true'] { outline: 1px solid currentColor; }
</style>
