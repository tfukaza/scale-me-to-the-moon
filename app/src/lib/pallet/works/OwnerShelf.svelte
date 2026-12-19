<script lang="ts">
	import type { MigrationTrace } from './migration-trace';

	let { trace, row, destination, time, left, top, seek }: {
		trace: MigrationTrace;
		row: { key: string; from: number; to?: number };
		destination: boolean;
		time: number;
		left: number;
		top: number;
		seek: (time: number) => void;
	} = $props();

	const disk = $derived(destination ? trace.board.fractions.length : row.from);
	const key = $derived(row.key);
	// Sample the exact same inspection and shelves as the map. The
	// delivered revision can differ from the one on the shelf by now.
	const reading = $derived.by(() => { void time; return trace.reading; });
	const visit = $derived.by(() => { void time; return trace.current; });
	const version = $derived(destination ? reading?.destination : reading?.source);
	const serving = $derived(reading?.switched === destination);
	const activity = $derived(visit?.key === key && visit.owner === disk &&
		visit.arrived <= time && time <= visit.delivered ? visit : undefined);
	const missed = $derived(activity && time === activity.delivered && activity.mark.slip?.complete === false);
	const transferred = $derived(destination && trace.copies.find(t => t.end === time));
	const edited = $derived(!destination && trace.edits.some(e => e.owner === disk && e.commit === time));

	// Each stop is an actual commit on this shelf. In particular the start
	// of a snapshot read does not imply that it has reached the new disk.
	const first = $derived(destination
		? trace.copies[0]?.end
		: trace.edits.find(edit => edit.owner === disk)?.commit);
	const action = $derived(destination ? 'Copy' : 'Edit');
	function advance() {
		if (first === undefined) return;
		const next = destination
			? trace.copies.find(copy => copy.end > time)?.end
			: trace.edits.find(edit => edit.owner === disk && edit.commit > time)?.commit;
		seek(next ?? first);
	}
</script>

<button class="shelf-trace" class:destination class:serving class:behind={destination && reading && (version ?? -1) < (reading.source ?? -1)} class:missed class:reading={!!activity}
	data-owner={destination ? 'new' : 'old'}
	style:--x={left + 'px'} style:top={top + 22 + 'px'} disabled={first === undefined}
	title={first === undefined ? undefined : 'Next ' + action.toLowerCase() + ' of ' + key + ' on disk ' + (disk + 1)}
	onclick={advance}>
	<span>D{disk + 1} · {key}{#if reading}{' · '}<strong>{version === undefined ? 'empty' : 'v' + version}</strong>{/if}</span>
	<span>
		{#if !reading}
			{row.from === row.to ? (destination ? 'No move' : 'Stays here') : (destination ? 'Planned' : 'Current')}
		{:else if activity}
			{time < activity.start ? 'Queued' : time < activity.end ? 'Reading'
				: activity.actual === undefined ? 'Missing' : 'Sent v' + activity.actual}
		{:else if transferred}
			{transferred.snapshot ? 'Snapshot' : 'Replay'}
		{:else if edited}
			Saved
		{:else if serving}
			Serving
		{:else}
			{destination ? 'Standby' : 'Previous'}
		{/if}
		{#if first !== undefined}<span class="step">{action} ↗</span>{/if}
	</span>
</button>

<style>
	button {
		position: absolute;
		z-index: 1;
		transform: translateX(-50%);
		left: clamp(56px, var(--x), 50% - 60px);
		width: 112px;
		height: 44px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		gap: 3px;
		box-sizing: border-box;
		border: 1px solid var(--lunar-rim);
		background: #14202a;
		color: var(--lunar-light);
		font: var(--game-label);
		font-size: 11px;
		padding: 1px;
		white-space: nowrap;
		touch-action: manipulation;
	}
	button.destination { left: clamp(50% + 60px, var(--x), 100% - 56px); }
	button:enabled { cursor: pointer; }
	button:disabled { opacity: 1; }
	button > span + span { color: var(--lunar-muted); }
	.step { color: var(--lunar-sand); border-left: 1px solid var(--lunar-rim); padding-left: 4px; }
	.serving { border-color: var(--lunar-mint); }
	.serving strong, .serving > span + span { color: var(--lunar-mint); }
	.reading { background: #1f3c44; }
	.behind { border-color: #ffc174; }
	.behind strong, .behind > span + span { color: #ffc174; }
	.missed { border-color: var(--lunar-coral); }
	.missed strong, .missed > span + span { color: var(--lunar-coral); }
	button:hover:enabled, button:focus-visible { border-color: var(--lunar-light); }
</style>
