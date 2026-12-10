<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { drills, type Hazard, type Incident } from './incidents';
	let {
		hazard,
		incident,
		time,
		seed,
		reroll,
		skip,
		stress,
	}: {
		hazard: Hazard;
		incident: Incident | null;
		time: number;
		seed: number;
		reroll: () => void;
		skip: (seconds: number) => void;
		stress: () => void;
	} = $props();
	const clock = (s: number) => '00:' + String(s).padStart(2, '0');
	const phase = $derived(
		!incident || time < incident.start
			? 'Forecast'
			: time < incident.end
				? 'Incident active'
				: 'Recovered',
	);
</script>

<section
	class="incident-panel"
	class:active={phase === 'Incident active'}
	aria-label="Incident forecast"
>
	<PixelIcon name="Radio" size={19} />
	<div>
		<div class="micro">{phase.toUpperCase()} · SEED {seed}</div>
		<strong>{drills[hazard].name}</strong>
		<p>
			{incident && time >= incident.start
				? incident.label + ' · ' + clock(incident.start) + '–' + clock(incident.end)
				: drills[hazard].asset +
					' affected for ' +
					drills[hazard].duration +
					's during peak traffic.'}
		</p>
	</div>
	{#if !incident}<div class="actions">
			<button class="secondary" onclick={stress}>Stress test</button><button
				class="secondary"
				onclick={reroll}
			>
				<PixelIcon name="Shuffle" size={13} />New forecast
			</button>
		</div>{:else if time < incident.end}<button
			class="secondary"
			onclick={() => skip((time < incident.start ? incident.start : incident.end) - time)}
		>
			{time < incident.start ? 'Pause at incident' : 'Pause at recovery'}
		</button>{/if}
</section>

<style>
	.incident-panel {
		display: flex;
		align-items: center;
		gap: 12px;
		border: 1px solid #565042;
		border-left: 3px solid #c99b70;
		border-radius: 5px;
		background: var(--lunar-panel);
		padding: 12px 16px;
		margin: 0 0 14px;
		color: #e0b48d;
	}
	.actions {
		display: flex;
		gap: 6px;
		margin-left: auto;
	}
	.incident-panel.active {
		border-color: #d2986e;
		background: #342c27;
	}
	.incident-panel strong {
		font-size: 14px;
		color: var(--ink);
		display: inline-block;
		margin: 4px 8px 0 0;
	}
	.incident-panel p {
		font: 12px var(--body);
		color: #c6c2b9;
		display: inline;
	}
	.incident-panel button {
		margin-left: auto;
		flex-shrink: 0;
	}
	.incident-panel :global(svg) {
		flex-shrink: 0;
	}
	@media (max-width: 600px) {
		.incident-panel {
			padding: 10px;
			gap: 8px;
			flex-wrap: wrap;
		}
		.actions {
			margin-left: 28px;
		}
		.incident-panel > div:not(.actions) {
			flex: 1;
		}
		.incident-panel p {
			display: block;
			line-height: 1.4;
		}
		.incident-panel button {
			font-size: 10px;
			padding: 0 6px;
		}
	}
</style>
