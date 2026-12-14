<script lang="ts">
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import BenchmarkReadout from '$lib/factory/BenchmarkReadout.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { BenchmarkFrame } from '$lib/factory/scorecard';
	import type { MeasureMarker, MeasureSample, RunEvent } from './run';

	let { measurementDetail, dialog = $bindable(), title, subtitle = 'Live benchmark', frame, events, markers, critical, error,
		paused, inspectingMeasurement = false, togglePause, speed, setSpeed, cancel, finish, speeds }: {
		measurementDetail?: import('svelte').Snippet;
		dialog?: HTMLDialogElement;
		title: string;
		subtitle?: string;
		frame?: MeasureSample & Partial<Pick<BenchmarkFrame, 'goals'>>;
		events: readonly RunEvent[];
		markers: readonly MeasureMarker[];
		critical: boolean;
		error?: string;
		paused: boolean;
		inspectingMeasurement?: boolean;
		togglePause: () => void;
		/** The speed the measurement plays at: one of the level's own speeds, the same ladder as live play. */
		speed: number;
		setSpeed: (speed: number) => void;
		cancel: () => void;
		finish: () => void;
		speeds: readonly number[];
	} = $props();
</script>

<GameWindow bind:dialog title={inspectingMeasurement ? 'Measurement paused' : title}
	subtitle={inspectingMeasurement ? undefined : subtitle} compactHeader={inspectingMeasurement} icon="FastForward" position="corner" tone="live"
	closeLabel="Cancel measurement" dismiss={cancel} dismissOnBackdrop={false} dimBackdrop={false}
	frameBackdrop={!error && !inspectingMeasurement} height={inspectingMeasurement ? undefined : frame?.planned?.length
		? 'min(32rem, 78dvh, calc(100dvh - var(--dock-clearance, 0px) - 16px))'
		: 'min(24rem, 72dvh, calc(100dvh - var(--dock-clearance, 0px) - 16px))'}>
	{#if inspectingMeasurement}
		<p class="inspect-hint">Select a building to inspect its stats.</p>
	{:else}
		{#if error}<p role="alert">{error}</p>{/if}
		{@render measurementDetail?.()}
		{#if frame}<BenchmarkReadout frame={{ ...frame, goals: frame.goals ?? [] }} {markers} />{/if}
	{/if}
	{#snippet footer()}
		<button class="secondary" disabled={!!error} aria-label={paused ? 'Resume measurement' : 'Pause measurement'} onclick={togglePause}>
			<PixelIcon name={paused ? 'Play' : 'Pause'} size={12} /> {paused ? 'Resume' : 'Pause'}</button>
		{#if !inspectingMeasurement}<div class="speeds" role="group" aria-label="Measurement speed">
			{#each speeds as rate (rate)}
				<button class="secondary" aria-label={rate + '× speed'} aria-pressed={speed === rate}
					disabled={!!error} onclick={() => setSpeed(rate)}>{rate}×</button>
			{/each}
		</div>{/if}
		<button class="secondary" disabled={!!error} onclick={finish}>Finish now <PixelIcon name="ChevronRight" size={12} /></button>
	{/snippet}
</GameWindow>

<style>
	button[aria-pressed='true'] { outline: 1px solid currentColor; }
	.inspect-hint { margin: 0; }
	.speeds { display: flex; gap: 4px; }
</style>
