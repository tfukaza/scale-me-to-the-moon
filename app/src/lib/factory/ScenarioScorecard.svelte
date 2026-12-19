<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import RunJournal from '$lib/measure/RunJournal.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import ReadPerformance from './ReadPerformance.svelte';
	import IncidentCapacity from './IncidentCapacity.svelte';
	import ScoreGoalMeter from './ScoreGoalMeter.svelte';
	import { readScorecards, scorecardEvent, scorecardVersion, type RecordedScorecard, type Scorecard, type ScoreRow } from './scorecard';

	let { card, baseline, baselineLabel = 'Baseline', scenario, stage, live = false, resultOnly = false, showStatus = true, actions, notes }: {
		card?: Scorecard;
		baseline?: Scorecard;
		baselineLabel?: string;
		scenario?: string;
		stage?: string;
		live?: boolean;
		resultOnly?: boolean;
		showStatus?: boolean;
		actions?: Snippet;
		notes?: Snippet;
	} = $props();
	let history = $state.raw<RecordedScorecard[]>([]);
	let selected = $state('');
	const mode = $derived(card?.scenario ?? scenario);
	const round = $derived(card?.stage ?? stage);
	const current = $derived(card ?? history[0]);
	const comparable = (other?: Scorecard) => !!other && (!current?.log && !other.log ||
		!!current?.log && current.log.seed === other.log?.seed && current.workload === other.workload && version(current) === version(other));
	const comparisons = $derived(history.filter(run => comparable(run) && run !== current && (!current || !('attempt' in current) || run.attempt !== current.attempt)));
	const initialComparison = $derived(comparable(baseline ?? current?.baseline) ? baseline ?? current?.baseline : undefined);
	const comparison = $derived(resultOnly ? undefined : selected ? comparisons.find(run => String(run.attempt) === selected) : initialComparison);
	const publicGoal = $derived(current?.summary?.goals.find(goal => goal.id === 'public' && goal.unit === '%' && !goal.limit));
	const incidentGoal = $derived(current?.summary?.goals.find(goal => goal.id === 'incident' && goal.unit === '%' && goal.target === publicGoal?.target && !goal.limit));
	const showReadChart = $derived(!!publicGoal && !comparison && !live);
	const comparisonName = $derived(selected ? 'Attempt ' + selected : baselineLabel);
	const format = (row: ScoreRow | undefined) => row?.value == null ? '—' : String(row.value) + (row.unit ? ' ' + row.unit : '');
	const version = (result: Scorecard) => result.version ?? scorecardVersion;
	const status = (result: Scorecard) => result.passed === undefined ? 'Recorded' : result.passed ? 'Passed' : 'Goal incomplete';
	function restore() { history = mode ? readScorecards(mode, round) : []; }
	$effect(() => {
		mode;
		round;
		selected = '';
		restore();
	});
	onMount(() => {
		window.addEventListener(scorecardEvent, restore);
		window.addEventListener('storage', restore);
		return () => {
			window.removeEventListener(scorecardEvent, restore);
			window.removeEventListener('storage', restore);
		};
	});
</script>

{#snippet compare()}
	{#if !resultOnly && comparisons.length}
		<label>Compare with
			<select bind:value={selected}>
				<option value="">{initialComparison ? baselineLabel : 'Choose an attempt'}</option>
				{#each comparisons as run (run.attempt)}<option value={String(run.attempt)}>Attempt {run.attempt} · {status(run)}</option>{/each}
			</select>
		</label>
	{/if}
{/snippet}

{#snippet runDetails(result: Scorecard)}
	<p>{result.workload} · {result.design}</p>
	{#if comparison && (comparison.workload !== result.workload || comparison.design !== result.design || version(comparison) !== version(result))}
		<p class="comparison">{comparison.workload} · {comparison.design} · Scoring v{version(comparison)}</p>
	{/if}
	<table>
		<thead><tr><th scope="col">Metric</th>{#if comparison}<th scope="col">Comparison</th>{/if}<th scope="col">{card ? 'Current' : 'Latest'}</th></tr></thead>
		<tbody>
			{#each result.rows as row (row.id)}
				<tr><th scope="row">{row.label}</th>{#if comparison}<td>{format(comparison.rows.find(item => item.id === row.id))}</td>{/if}<td>{format(row)}</td></tr>
			{/each}
		</tbody>
	</table>
	{#if result.changes?.length}
		<details><summary>Changes during the run</summary>
			<ul>{#each result.changes as change}<li>{change.at} s · {change.action}</li>{/each}</ul>
		</details>
	{/if}
{/snippet}

{#if current}
	<section class="scorecard" class:result-only={resultOnly} aria-label="Scenario scorecard">
		{#if current.log && !resultOnly}<RunJournal log={current.log} />{/if}
		{#if current.summary}
			{#if showStatus}
				<header class="summary-header">
					<strong class:passed={current.passed} class:missed={current.passed === false}>
						<PixelIcon name={current.passed === undefined ? 'FileText' : current.passed ? 'Check' : 'X'} />
						{live ? 'In progress' : status(current)}
					</strong>
				</header>
			{/if}
			{#if showReadChart && publicGoal}
				<ReadPerformance title={publicGoal.label} target={publicGoal.target}
					samples={[{label:'Full surge', percent:publicGoal.actual}, ...(incidentGoal ? [{label:'During incident', percent:incidentGoal.actual}] : [])]} />
			{/if}
			<div class="goal-grid" class:supporting={showReadChart}>
				{#each current.summary.goals as goal (goal.id)}
					{#if !showReadChart || (goal !== publicGoal && goal !== incidentGoal)}<ScoreGoalMeter {goal} previous={comparison?.summary?.goals.find(item => item.id === goal.id)} {comparisonName} />{/if}
				{/each}
			</div>
			{@render actions?.()}
			{#if current.summary.qualification}
				{@const { passed, tested, weakest } = current.summary.qualification}
				<div class="qualification" class:profile={!!weakest?.capacityWindow}>
					<div>
						<span>Incident qualification</span>
						<strong>{tested ? passed + ' / ' + tested + ' cases passed' : 'No cases tested'}</strong>
						{#if tested}<progress aria-label="Incident cases passed" max={tested} value={passed}></progress>
						{:else}<small>Connect a serving path to test it.</small>{/if}
					</div>
					{#if weakest?.capacityWindow}
						<IncidentCapacity window={weakest.capacityWindow} machine={'Weakest case · ' + weakest.machine}
							reading={weakest.incident.actual} readLabel={weakest.capacityWindow.capacity ? 'fresh reads within 200 ms' : 'reads within 200 ms'} />
					{:else if weakest}
						<div>
							<span>Weakest case · {weakest.machine} at {weakest.onset}s</span>
							<ScoreGoalMeter goal={weakest.incident} />
						</div>
					{/if}
				</div>
			{/if}
			{@render compare()}
			{#if comparison && !comparison.summary}<small class="comparison">This attempt’s comparison is in Run details.</small>{/if}
			<!-- Results show only the goals for now; run details, traces and logs stay on the live scorecard. -->
			{#if !resultOnly}<details class="run-details">
				<summary>Run details <small>Scoring v{version(current)}</small></summary>
				{@render runDetails(current)}
				{#if current.summary.qualification?.weakest?.missed.length}
					<strong>Targets missed in the weakest case</strong>
					<ul>{#each current.summary.qualification.weakest.missed as miss}<li>{miss}</li>{/each}</ul>
				{/if}
				{@render notes?.()}
			</details>{/if}
		{:else}
			<header><h2>Scorecard</h2><span>{live ? 'In progress' : status(current)} · Scoring v{version(current)}</span></header>
			{@render compare()}
			{@render runDetails(current)}
			{@render actions?.()}
		{/if}
	</section>
{/if}

<style>
	.scorecard { margin-block: 12px; padding-block: 10px; border-block: 1px solid var(--lunar-rim); font-size: 13px; }
	header, label { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 12px; flex-wrap: wrap; }
	h2 { font: 600 15px var(--body, sans-serif); margin: 0; }
	header span, .comparison { color: var(--lunar-muted); }
	p, details { margin: 8px 0; overflow-wrap: anywhere; }
	select { color: var(--ink, var(--lunar-light)); background-color: var(--lunar-raised); max-width: 100%; min-height: 30px; }
	table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }
	th, td { padding: 5px 3px; border-bottom: 1px solid var(--lunar-edge); overflow-wrap: anywhere; }
	th:first-child { text-align: left; width: 43%; }
	th:not(:first-child), td { text-align: right; }
	td { font-family: var(--mono, monospace); font-variant-numeric: tabular-nums; }
	ul { padding-inline-start: 20px; }
	.summary-header { margin-bottom: 8px; }
	.summary-header strong { display: flex; align-items: center; gap: 6px; font: 600 14px var(--body); }
	.summary-header .passed { color: var(--lunar-mint); }
	.summary-header .missed { color: var(--lunar-coral); }
	.goal-grid { display: grid; gap: 6px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.scorecard:not(.result-only) .goal-grid > :global(:first-child),
	.scorecard:not(.result-only) .goal-grid > :global(:nth-child(4)) { grid-column: 1 / -1; }
	.scorecard:not(.result-only) .goal-grid > :global(:first-child .value strong) { font-size: 20px; }
	.result-only { container-type: inline-size; }
	.result-only .goal-grid { grid-auto-rows: 1fr; grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr)); }
	.qualification { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin: 8px 0; }
	.qualification > div { display: grid; align-content: start; gap: 5px; padding: 8px; border: 1px solid var(--edge); }
	.qualification span, .qualification small { color: var(--lunar-text); font-size: 11px; }
	.qualification strong { font: 600 12px var(--mono); }
	.qualification progress { width: 100%; height: 6px; accent-color: var(--lunar-muted); }
	.qualification :global(.goal-meter) { padding: 0; border: 0; background: none; }
	.scorecard:not(.result-only) .goal-grid.supporting > :global(:first-child) { grid-column:auto; }
	.goal-grid.supporting { margin-top:6px; }
	.qualification.profile { grid-template-columns:minmax(0,1fr); }
	.qualification.profile > div { display:flex; align-items:center; flex-wrap:wrap; }
	.qualification.profile progress { flex:1 1 54px; width:auto; }
	.run-details { margin-bottom: 0; }
	.run-details summary { cursor: pointer; padding: 4px 0; }
	.run-details small { float: right; color: var(--lunar-muted); }
	.scorecard > label { margin-top: 8px; }
	@media (max-width: 370px) {
		.qualification { grid-template-columns: 1fr; }
	}
</style>
