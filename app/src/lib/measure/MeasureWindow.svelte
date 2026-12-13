<script lang="ts">
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import BenchmarkReadout from '$lib/factory/BenchmarkReadout.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { BenchmarkFrame } from '$lib/factory/scorecard';
	import type { MeasureMarker, MeasureSample, RunEvent } from './run';
	import { defaultMeasurePace, measureSpeeds, type Pace } from './playback';

	let { dialog = $bindable(), title, subtitle = 'Live benchmark', frame, events, markers, critical, error,
		pace, changePace, cancel, finish, speeds = measureSpeeds }: {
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
		speeds?: readonly number[];
	} = $props();
	// Resume at the speed the player last chose.
	let resumeSpeed = $state(defaultMeasurePace);
	$effect(() => { if (typeof pace === 'number') resumeSpeed = pace; });
</script>

<GameWindow bind:dialog {title} {subtitle} icon="FastForward" position="corner" tone="live"
	closeLabel="Cancel measurement" dismiss={cancel} dismissOnBackdrop={false} dimBackdrop={false}
	frameBackdrop={!error} height="min(24rem, 72dvh, calc(100dvh - var(--dock-clearance, 0px) - 16px))">
	{#if error}<p role="alert">{error}</p>{/if}
	<!-- The live event log is hidden for now: the progress and goal readout is enough while a run plays. -->
	{#if frame}<BenchmarkReadout frame={{ ...frame, goals: frame.goals ?? [] }} {markers}></BenchmarkReadout>{/if}
	{#snippet footer()}
		<button class="secondary" disabled={!!error} aria-label={pace === 'Paused' ? 'Resume measurement' : 'Pause measurement'}
			onclick={() => changePace(pace === 'Paused' ? resumeSpeed : 'Paused')}>
			<PixelIcon name={pace === 'Paused' ? 'Play' : 'Pause'} size={12} /> {pace === 'Paused' ? 'Resume' : 'Pause'}</button>
		<div class="speeds" role="group" aria-label="Measurement speed">
			{#each speeds as rate (rate)}
				<button class="secondary" aria-label={rate + '× speed'} aria-pressed={pace === rate || (pace === 'Paused' && resumeSpeed === rate)}
					disabled={!!error} onclick={() => changePace(rate)}>{rate}×</button>
			{/each}
		</div>
		<button class="secondary" disabled={!!error} onclick={finish}>Finish now <PixelIcon name="ChevronRight" size={12} /></button>
	{/snippet}
</GameWindow>

<style>
	button[aria-pressed='true'] { outline: 1px solid currentColor; }
	.speeds { display: flex; gap: 4px; }
</style>
