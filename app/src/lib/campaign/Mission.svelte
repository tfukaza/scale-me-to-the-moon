<script lang="ts">
	import { RunRecorder, type RunLog, type MeasureSample, type MeasureMarker } from '../measure/run';
	import { MeasurePlayback, defaultMeasurePace, type Pace } from '../measure/playback';
	import { closeOpenDialogs } from '../measure/windows';
	import MeasureWindow from '../measure/MeasureWindow.svelte';
	import type { RunEvent } from '../measure/run';
	import RunJournal from '../measure/RunJournal.svelte';
	import { newSeed } from '../factory/incidents';
	import { campaignFrames } from './measure';
	import { playResult } from '$lib/audio/cues';
	import ScoreGoalMeter from '../factory/ScoreGoalMeter.svelte';
	import WorkloadVisuals from '../factory/WorkloadVisuals.svelte';
	import type { RunVisual } from '../game/runtime';
	import { goalReading } from '../factory/scorecard';
	import ResultConfetti from '../factory/ResultConfetti.svelte';
	import { onMount, tick } from 'svelte';
	import { checkpointRun, completeSettings, readRunCheckpoint, score, type Mission, type Settings } from './runtime';
	import { gradedKey, read, remove, savedSettings, write } from './progress';
	import { tierDesk } from './availability';
	import GameShell from '$lib/ui/GameShell.svelte';
	import StackMachine from '../factory/StackMachine.svelte';
	import PixelIcon from '../factory/PixelIcon.svelte';
	import { pixelDensity } from '../factory/pixel-density';
	import { stackArt, stackNames } from '../technologies';
	import '../../routes/factory.css';
	import { rememberWorkshopProgress } from './workshop-progress';
	import WorkshopComplete from './WorkshopComplete.svelte';
	import type { ScenarioBrief } from '../factory/scenario-menu';
	let { mission, workshop = false, worksheet = false }: { mission: Mission; workshop?: boolean; worksheet?: boolean } = $props();
	const prefix = $derived((workshop ? 'exercise:' : 'mission:') + mission.id);
	interface Attempt { log?: RunLog; modelVersion?: number; result: ReturnType<typeof score>; label: string; settings: Settings }
	let settings = $state<Settings>({});
	let celebration = $state<'goal' | 'complete'>();
	let completionOpen = $state(false);
	let designForm: HTMLFormElement;
	let editingGoal = $state(false);
	let showInitialBrief = $state(false);
	let ready = $state(false), busy = $state(false), dirty = $state(false);
	let current = $state.raw<Attempt>();
	let previous = $state.raw<Attempt>();
	let previousModelPass = $state(false);
	let best = $state(false);
	let savedMeasurement = $state.raw<ReturnType<typeof readRunCheckpoint>>();
	const machineArt = $derived(stackArt.filter(art => art !== 'postgresql-replica' && mission.stack.includes(stackNames[art])));
	let elapsed = $state(0), duration = $state(0);
	let live = $state.raw<Readonly<Record<string,number>>>({});
	let visuals = $state.raw<readonly RunVisual[]>([]);
	let paused = $state(false);
	let measureDialog = $state<HTMLDialogElement>();
	let sample = $state.raw<MeasureSample>();
	let measureError = $state('');
	let player: MeasurePlayback<MeasureSample> | undefined;
	let pace = $state<Pace>(defaultMeasurePace);
	let recent = $state.raw<RunEvent[]>([]);
	let markers = $state.raw<MeasureMarker[]>([]);
	let alarm = $state(false);
	let activeSeed = $state<number>();
	let saveRun: (() => void) | undefined;
	const shown = (dial: Mission['dials'][number], design: Settings) => !dial.when || design[dial.when.key] === dial.when.value;
	const describe = (design: Settings) => mission.dials.filter(dial => shown(dial, design))
		.map(dial => dial.label + ' · ' + (dial.choiceLabels?.[design[dial.key]] ?? design[dial.key])).join(' / ');
	const measurementVersion = $derived(mission.measurementVersion ?? mission.gradingVersion ?? 1);
	const key = (record: 'passed' | 'measurement') =>
		gradedKey(prefix, record, record === 'measurement' ? measurementVersion : mission.gradingVersion);
	function valid(attempt: Attempt | undefined): attempt is Attempt {
		return typeof attempt?.label === 'string' && typeof attempt.result?.passed === 'boolean' &&
			mission.targets.every(target => Number.isFinite(attempt.result.metrics?.[target.metric]));
	}
	onMount(() => {
		if (workshop) rememberWorkshopProgress(mission);
		settings = savedSettings(mission, prefix + ':settings');
		best = read(key('passed')) === '1';
		for (let version = 1; version < (mission.gradingVersion ?? 1); version++)
			previousModelPass ||= read(gradedKey(prefix, 'passed', version)) === '1';
		const saved = read(key('measurement'));
		if (saved) try {
			const history = JSON.parse(saved);
			const attempt = history.current ?? history;
			if (valid(attempt)) {
				current = { ...attempt, settings: completeSettings(mission, attempt.settings) };
				if (valid(history.previous)) previous = { ...history.previous, settings: completeSettings(mission, history.previous.settings) };
				dirty = mission.dials.some(dial => current?.settings[dial.key] !== settings[dial.key]);
			}
		} catch { /* Keep the saved design if the measurement is unreadable. */ }
		ready = true;
		const savedRun = read(prefix + ':running');
		if (savedRun) {
			savedMeasurement = readRunCheckpoint(mission, savedRun);
			if (!savedMeasurement) remove(prefix + ':running');
		}
		showInitialBrief = !savedMeasurement;
		const persist = () => saveRun?.();
		window.addEventListener('pagehide', persist);
		return () => {
			persist();
			player?.cancel();
			window.removeEventListener('pagehide', persist);
		};
	});
	function run() {
		if (!ready || busy || !measureDialog) return;
		const design = { ...settings };
		const seed = current?.log?.seed ?? newSeed();
		play(design, mission.start(design, seed), seed);
	}
	function resumeMeasurement() {
		if (!savedMeasurement || busy || !measureDialog) return;
		const { settings: design, run: simulation, seed, elapsed: savedTime } = savedMeasurement;
		play(design, simulation, seed ?? 7143, savedTime);
	}
	function play(design: Settings, simulation: ReturnType<Mission['start']>, seed: number, savedTime?: number) {
		closeOpenDialogs();
		savedMeasurement = undefined;
		saveRun = () => write(prefix + ':running', JSON.stringify(checkpointRun(mission, design, simulation, seed)));
		busy = true;
		sample = undefined;
		measureError = '';
		measureDialog?.showModal();
		celebration = undefined;
		editingGoal = false;
		const recorder = new RunRecorder(seed, mission.title);
		const frames = campaignFrames(mission, simulation, savedTime);
		while (savedTime !== undefined && simulation.time < savedTime) {
			const step = frames.next();
			if (step.done) break;
			recorder.record(step.value);
		}
		elapsed = simulation.time;
		duration = simulation.duration;
		live = simulation.snapshot();
		visuals = simulation.visuals() ?? [];
		activeSeed = seed; alarm = false; recent = recorder.recent(); markers = [];
		pace = defaultMeasurePace;
		paused = false;
		player = new MeasurePlayback(frames, recorder, (frame, critical) => {
			sample = frame;
			elapsed = simulation.time;
			live = simulation.snapshot();
			visuals = simulation.visuals() ?? [];
			alarm = critical; recent = recorder.recent();
			markers = recorder.markers(frame);
		}, () => {
			previous = current?.log?.seed === seed ? current : undefined;
			current = { log: recorder.log, modelVersion: measurementVersion, result: score(mission, simulation), settings: design,
				label: describe(design) };
			recorder.log.cases[0].passed = current.result.passed;
			live = current.result.metrics;
			visuals = simulation.visuals() ?? [];
			player = undefined;
			dirty = mission.dials.some(dial => design[dial.key] !== settings[dial.key]);
			write(key('measurement'), JSON.stringify({current, previous}));
			const newlyMet = mission.targets.some(target => meets(target, current) && !meets(target, previous));
			celebration = current.result.passed ? 'complete' : newlyMet ? 'goal' : undefined;
			playResult(current.result.passed);
			if (current.result.passed) {
				completionOpen = workshop && !best;
				best = true;
				write(key('passed'), '1');
			}
			busy = false;
			measureDialog?.close();
			saveRun = undefined;
			remove(prefix + ':running');
		}, error => {
			console.error(error);
			measureError = 'Measurement interrupted. Close this window and retry.';
			player = undefined;
		});
		player.start();
	}
	function meets(target: Mission['targets'][number], attempt?: Attempt) {
		const value = attempt?.result.metrics[target.metric];
		return value !== undefined && (target.maximum ? value <= target.threshold : value >= target.threshold);
	}
	async function nextGoal() {
		editingGoal = true;
		await tick();
		designForm.querySelector('select')?.focus();
	}
	function changePace(next: Pace) {
		pace = next;
		paused = next === 'Paused';
		player?.setPace(next);
		if (paused) saveRun?.();
	}
	function cancelMeasure() {
		player?.cancel();
		player = undefined;
		measureDialog?.close();
		busy = false;
		saveRun = undefined;
		remove(prefix + ':running');
	}

	const format = (value?: number) => value === undefined ? '—' : value.toLocaleString(undefined,{maximumFractionDigits:2});
	const goals = $derived(mission.targets.map(target => ({
		...target,
		label: target.metric.replace(/ \((%|\$\/hr)\)$/, ''),
		unit: target.metric.endsWith('(%)') ? '%' as const : target.metric.endsWith('($/hr)') ? '$/hr' as const : 'count' as const,
	})));
	const nextTarget = $derived(current && goals.some(goal => meets(goal, current))
		? goals.find(goal => !meets(goal, current)) : undefined);
	const targetValue = (goal: typeof goals[number]) =>
		goal.unit === '$/hr' ? '$' + format(goal.threshold) + '/hr' : format(goal.threshold) + (goal.unit === '%' ? '%' : '');
	const scenario: ScenarioBrief = $derived({
		id: mission.id,
		name: mission.title,
		difficulty: mission.tier,
		description: mission.objective,
		stack: mission.stack,
		goals: goals.map(goal => ({
			id: goal.metric,
			label: goal.label,
			detail: (goal.maximum ? 'At most ' : 'At least ') + targetValue(goal),
		})),
	});
	const goalProgress = $derived(current && !dirty && !busy ? {
		passed: goals.filter(goal => meets(goal, current)).map(goal => goal.metric),
		missed: goals.filter(goal => !meets(goal, current)).map(goal => goal.metric),
	} : {});
</script>
<div class="game-session" use:pixelDensity>
	<GameShell title={mission.title} mode={mission.tier} state={busy ? paused ? 'Paused' : 'Measuring' : 'Ready'}
		{scenario} {goalProgress} showScenarioOnStart={showInitialBrief}
		objective="" running={busy && !paused} time={(elapsed / 1000).toFixed(1) + ' s'} speed={1} showSpeed={false}
		onMenuOpen={() => { if (busy) changePace('Paused'); }}
		controls="Measure your design against the success targets. Measure again after a change to compare results on the same workload.">
		{#snippet runSetup()}
			<button class="primary" type="button" disabled={!ready || busy} onclick={run}>Measure</button>
		{/snippet}
	</GameShell>
	<main class="mode-workspace">
		<div class="mode-content exercise">
			{#if celebration}<ResultConfetti small={celebration === 'goal'} />{/if}
			<header class="level-heading">
				<h1>{mission.title}</h1>
				{#if previousModelPass && !best}<p>Previous model passed. Measure this version to qualify.</p>{/if}
			</header>
			<div class="workspace">
				<section class="panel floor" aria-label="Workshop floor">
					<div class="panel-title"><PixelIcon name="Server" /><h2>Workshop floor</h2></div>
					<div class="equipment" aria-hidden="true">
						{#each machineArt as art (art)}
							<StackMachine {art} running={busy && !paused} />
						{:else}
							<img src="/machines/app.png" alt="" />
						{/each}
					</div>
					<WorkloadVisuals items={visuals} paused={paused || !busy} />
				</section>
				<form bind:this={designForm} class="panel design" onsubmit={e => { e.preventDefault(); run(); }}>
					<h2>{editingGoal && nextTarget ? nextTarget.label : 'Design controls'}</h2>
					{#each mission.dials.filter(dial => shown(dial, settings)) as dial (dial.key)}
						<label>{dial.label}
							<select value={settings[dial.key]} aria-label={dial.label} aria-describedby={mission.id + '-' + dial.key + '-help'} disabled={!ready || busy} onchange={e => {
								settings[dial.key] = e.currentTarget.value; dirty = true;
								write(prefix + ':settings', JSON.stringify(settings));
							}}>{#each dial.choices as choice}<option value={choice}>{dial.choiceLabels?.[choice] ?? choice}</option>{/each}</select>
							<small id={mission.id + '-' + dial.key + '-help'}>{dial.help}</small>
						</label>
					{/each}
					{#if savedMeasurement}<button type="button" class="secondary" onclick={resumeMeasurement}>Resume saved measurement</button>{/if}
				</form>
				<section class="panel bench" aria-labelledby={mission.id + '-goals'}>
					<header class="bench-heading">
						<h2 id={mission.id + '-goals'}>{busy ? 'Live results' : current ? 'Results' : 'Success targets'}</h2>
						{#if busy}<span>{elapsed / 1000} / {duration / 1000} s</span>{/if}
					</header>
					{#if busy || current}

						<div class="mission-results">
							{#each goals as { metric, label, threshold, unit, maximum } (metric)}
								{@const last = busy ? current?.log?.seed === activeSeed ? current : undefined : previous}
								<ScoreGoalMeter goal={goalReading(metric, label, (busy ? live : current?.result.metrics)?.[metric] ?? null, threshold, unit, maximum)}
									previous={last && goalReading(metric, label, last.result.metrics[metric] ?? null, threshold, unit, maximum)}
									live={busy} comparisonName="Previous" />
							{/each}
						</div>
					{:else}
						<dl class="targets">
							{#each goals as goal (goal.metric)}
								<div><dt>{goal.label}</dt><dd>{goal.maximum ? 'At most' : 'At least'} <strong>{targetValue(goal)}</strong></dd></div>
							{/each}
						</dl>
					{/if}
				</section>
			</div>
			<section class="report" class:populated={!!current || best} aria-live="polite">
				{#if current}<h2>{current.result.passed ? 'Passed' : 'Goals missed'}</h2>
					{#if current.log && !busy}<RunJournal log={current.log} />{/if}
					{#if !busy && nextTarget && !editingGoal}
						<div class="mission-next"><span>{nextTarget.label} · {nextTarget.maximum ? 'At most' : 'At least'} {targetValue(nextTarget)}</span>
							<button class="primary" onclick={nextGoal}>Next goal</button>
						</div>
					{/if}
					<p>Current measurement · Model {current.modelVersion ?? mission.gradingVersion ?? 1} · {current.label}{dirty ? ' · Design changed since measurement' : ''}</p>
					{#if previous}<p>Previous measurement · {previous.label}</p>{/if}
					{#if mission.observations?.length}
						<table>
							<caption>Other outcomes</caption>
							<thead><tr><th scope="col">Outcome</th>{#if previous}<th scope="col">Previous</th>{/if}<th scope="col">Current</th></tr></thead>
							<tbody>{#each mission.observations as label}<tr>
								<th scope="row">{label}</th>
								{#if previous}<td>{format(previous.result.metrics[label])}</td>{/if}
								<td>{format(current.result.metrics[label])}</td>
							</tr>{/each}</tbody>
						</table>
					{/if}
					{#each current.result.evidence ?? [] as evidence}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll wide evidence tables.) -->
						<div class="evidence-table" role="region" tabindex="0" aria-label={evidence.title}>
							<table>
								<caption>{evidence.title}</caption>
								<thead><tr>{#each evidence.columns as column}<th scope="col">{column}</th>{/each}</tr></thead>
								<tbody>{#each evidence.rows as row}<tr>
									<th scope="row">{row[0]}</th>{#each row.slice(1) as cell}<td>{cell}</td>{/each}
								</tr>{/each}</tbody>
							</table>
						</div>
					{/each}
					<details><summary>Measurement details</summary><dl>{#each Object.entries(current.result.metrics) as [label,value]}<div><dt>{label}</dt><dd>{format(value)}</dd></div>{/each}</dl></details>
				{:else if best}<p>Previously passed</p>{/if}
			</section>
			<footer class="mission-footer">
				{#if mission.resources?.length}
					<section aria-label="Related reading">
						<h2>Related reading</h2>
						<ul>{#each mission.resources as resource}<li><a href={resource.href}>{resource.label}</a></li>{/each}</ul>
					</section>
				{/if}
				<nav aria-label="Explore the campaign">
					<a href={tierDesk(mission.tier)}>{workshop ? 'Back to workshops' : 'Scenarios'}</a>
				</nav>
			</footer>
		</div>
	</main>
</div>
<MeasureWindow bind:dialog={measureDialog} title={mission.title} error={measureError}
	frame={sample && { ...sample, goals: goals.map(item => goalReading(item.metric, item.label,
		live[item.metric] ?? null, item.threshold, item.unit, item.maximum)) }}
	events={recent} {markers} critical={alarm} {pace} {changePace}
	cancel={cancelMeasure} finish={() => player?.finish()} />

{#if workshop}<WorkshopComplete open={completionOpen} title={mission.title} tier={mission.tier}
	summary="Your measured design met all the goals."
	dismiss={() => { completionOpen = false; }} />{/if}

<style>
	.exercise {
		isolation: isolate;
		font: 15px/1.5 var(--body);
	}
	.exercise :global(.result-confetti) { z-index: -1; }
	.mission-next { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
	.level-heading { padding: 10px 0 14px; }
	.level-heading h1 { margin: 0; font-size: clamp(24px, 4vw, 36px); }
	.mission-footer ul { display: flex; flex-wrap: wrap; list-style: none; padding: 0; margin: 0; }
	.workspace { display: grid; grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr); gap: 10px; align-items: start; }
	.floor { grid-row: span 2; padding: 12px; }
	.equipment { min-height: 146px; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px;
		background: repeating-linear-gradient(30deg, transparent 0 25px, #52647038 25px 26px),
			repeating-linear-gradient(150deg, transparent 0 25px, #52647038 25px 26px), #17232d;
	}
	.equipment img { width: 112px; image-rendering: pixelated; }
	.bench, .design { display: grid; align-content: start; gap: 12px; padding: 14px; min-width: 0; }
	.exercise h2 { margin: 0; font-size: 16px; }
	.bench-heading, .targets div { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px 16px; }
	.targets { margin: 0; }
	.targets div { padding-block: 8px; border-top: 1px solid var(--lunar-track); }
	.targets dd { margin: 0; color: var(--lunar-muted); }
	.design label { display: grid; gap: 6px; min-width: 0; }
	.design select { width: 100%; }
	.mission-results { display: grid; gap: 12px; }
	.report.populated { display: grid; gap: 12px; padding-block: 28px; }
	.report details { margin: 0; }
	.report table { width: 100%; border-collapse: collapse; }
	.report :is(th, td) { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--lunar-track); }
	.evidence-table { overflow: auto; }
	.mission-footer {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 24px;
		margin: 28px 0 0;
		padding-top: 16px;
		border-top: 1px solid var(--lunar-track);
		font: 14px/1.5 var(--body);
	}
	.mission-footer h2 { margin-bottom: 4px; color: var(--lunar-muted); font: 600 14px/1.5 var(--body); }
	.mission-footer ul { column-gap: 20px; }
	.mission-footer nav { margin: 0; }
	.mission-footer a { display: inline-block; padding-block: 4px; }
	@media (max-width: 660px) {
		.workspace { grid-template-columns: minmax(0, 1fr); }
		.floor { grid-row: auto; }
		.equipment { min-height: 100px; }
		.equipment :global(.stack-machine) { max-width: 90px; }
	}
</style>
