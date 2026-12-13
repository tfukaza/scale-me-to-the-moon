<script lang="ts">
	import type { Snippet } from 'svelte';
	import MeasureWindow from './MeasureWindow.svelte';
	import type { MeasureMarker, RunEvent } from './run';
	import { onDestroy } from 'svelte';
	import { newSeed } from '../factory/incidents';
	import { MeasurePlayback, defaultMeasurePace, type Pace } from './playback';
	import { RunRecorder, type MeasureSample } from './run';
	import { closeOpenDialogs } from './windows';
	let { name, measure, label = 'Measure', onStart, actions }: {
		name: string; label?: string; onStart?: () => void; actions?: Snippet;
		measure: (record: RunRecorder) => Generator<MeasureSample, void>;
	} = $props();
	let dialog = $state<HTMLDialogElement>();
	let frame = $state.raw<MeasureSample>();
	let latest = $state('');
	let recent = $state.raw<RunEvent[]>([]);
	let markers = $state.raw<MeasureMarker[]>([]);
	let critical = $state(false);
	let pace = $state<Pace>(defaultMeasurePace);
	let player: MeasurePlayback<MeasureSample> | undefined;
	function cancel() { player?.cancel(); player = undefined; dialog?.close(); }
	function start() {
		if (!dialog || dialog.open) return;
		const record = new RunRecorder(newSeed(), name);
		pace = defaultMeasurePace;
		frame = undefined;
		latest = '';
		recent = [];
		markers = [];
		onStart?.();
		closeOpenDialogs();
		dialog.showModal();
		player = new MeasurePlayback(measure(record), record, (sample, alarm) => {
			frame = sample; critical = alarm;
			recent = record.recent();
			markers = record.markers(sample);
		}, () => { player = undefined; dialog?.close(); }, error => {
			console.error(error); player = undefined; latest = 'Measurement interrupted. Close and retry.';
		});
		player.start();
	}
	onDestroy(() => player?.cancel());
</script>
<div class="measurement-dock" role="group" aria-label="Measurement controls">
	{@render actions?.()}
	<button class="primary" onclick={start}>{label}</button>
</div>
<MeasureWindow bind:dialog title={name} {frame} events={recent} {markers} {critical} error={latest}
	{pace} changePace={value => { pace = value; player?.setPace(value); }} {cancel} finish={() => player?.finish()} />
<style>
	.measurement-dock {
		position: fixed;
		z-index: 10;
		inset: auto max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) auto;
		display: flex;
		gap: 4px;
	}
	.measurement-dock button { min-height: 42px; background: var(--lunar-cyan); color: var(--lunar-inset); }
</style>
