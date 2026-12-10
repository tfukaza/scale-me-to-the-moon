<script lang="ts">
	import GameButton from '$lib/ui/GameButton.svelte';
	import GameConfirm from '$lib/ui/GameConfirm.svelte';
	import MeasurementResult from '$lib/measure/MeasurementResult.svelte';
	import { goalReading, type Scorecard } from '$lib/factory/scorecard';
	import GameShell from '$lib/ui/GameShell.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import ReadDistribution from '$lib/factory/ReadDistribution.svelte';
	import { offers } from '$lib/factory/topology';
	import { scenarioById } from '$lib/factory/scenario-menu';
	import '../../factory.css';

	const scenario = scenarioById.get('archive')!;
	const offer = offers.find(item => item.id === scenario.id)!;
	const previewCard: Scorecard = {
		scenario: scenario.id, workload: 'Archive opening', design: 'One app and one primary', passed: false,
		summary: { goals: [
			goalReading('public', 'Fresh reads within 200 ms', 1.19, 95, '%'),
			goalReading('author', 'Fresh author rereads', 1, 2, 'count'),
			goalReading('lease', 'Peak lease', 32, offer.budget, '$/hr', true),
		] },
		rows: [
			{ id: 'public', label: 'Fresh reads within 200 ms', value: 1.19, unit: '%' },
			{ id: 'author', label: 'Fresh author rereads', value: '1 / 2' },
			{ id: 'lease', label: 'Peak lease', value: 32, unit: '$/hr' },
		],
	};

	let running = $state(false);
	let speed = $state(1);
	let resultOpen = $state(false);
	let inspector = $state(false);
	let confirmation = $state(false);
</script>

<svelte:head>
	<title>Game UI preview · Scale Me to the Moon</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="game-session">
	<GameShell title={scenario.name} mode={scenario.client} {scenario} objective={scenario.winCondition}
		showScenarioOnStart={false} state={running ? 'Simulating' : 'Paused'} time="30 s"
		bind:running bind:speed controls="Use Brief, Result and Menu to inspect the shared windows."
		factoryDock={{ result: () => { resultOpen = true; } }}>
		{#snippet runSetup(closeMenu)}
			<GameButton onclick={() => { closeMenu(); inspector = true; }}>Open inspector</GameButton>
			<GameButton onclick={() => { confirmation = true; }}>Restart run</GameButton>
		{/snippet}
	</GameShell>
</div>

<GameWindow open={inspector} inspection title="Storage inspector" icon="Database" dismiss={() => { inspector = false; }}>
	<ReadDistribution {offer} />
</GameWindow>
<MeasurementResult open={resultOpen} subtitle={scenario.name} card={previewCard}
	dismiss={() => { resultOpen = false; }} />
<GameConfirm message={confirmation ? 'Restore the starting design?' : undefined} confirmLabel="Restart run"
	decide={() => { confirmation = false; }} />
