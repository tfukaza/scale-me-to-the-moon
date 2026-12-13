<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { onMount, onDestroy, tick } from 'svelte';
	import { workshopSeed } from './guided-progress';
	import { rememberWorkshopProgress } from './workshop-progress';
	import { checkpointRun, readRunCheckpoint, score, type Mission, type Settings } from './runtime';
	import { gradedKey, read, remove, savedSettings, write } from './progress';
	import { tierDesk } from './availability';
	import { campaignFrames } from './measure';
	import WorkshopComplete from './WorkshopComplete.svelte';
	import WorkshopFloor from './WorkshopFloor.svelte';
	import { workshopLessons } from './workshop-lessons';
	import WorkshopComparison from './WorkshopComparison.svelte';
	import { cheapestPrimary, evictionPolicies, evictionTraces } from './workshop-comparisons';
	import type { RunVisual } from '../game/runtime';
	import type { RunRecorder, RunLog } from '../measure/run';
	import RunJournal from '../measure/RunJournal.svelte';
	import PracticeTraffic from '../measure/PracticeTraffic.svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import MeasurementResult from '$lib/measure/MeasurementResult.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import WorkshopLessonWindow from './WorkshopLessonWindow.svelte';
	import TutorialPrompt from '../factory/TutorialPrompt.svelte';
	import type { TutorialMessage } from '../factory/tutorial-prompts';
	import WorkloadVisuals from '../factory/WorkloadVisuals.svelte';
	import type MapView from '../factory/Map.svelte';
	import { goalReading, type BenchmarkFrame, type Scorecard, type ScoreGoal } from '../factory/scorecard';
	import { pixelDensity } from '../factory/pixel-density';
	import type { Board, Machine } from '../factory/topology';
	import { stackArt, stackNames } from '../technologies';
	import '../../routes/factory.css';

	let { mission }: { mission: Mission } = $props();
	type Attempt = { label: string; settings: Settings; result: ReturnType<typeof score>; log?: RunLog };
	const sizing = $derived(mission.id === 'primary-capacity');
	const eviction = $derived(mission.id === 'cache-eviction');
	const comparisonLesson = $derived(sizing || eviction);
	const comparisonKey = $derived(sizing ? 'primary' : 'eviction');
	let runs = $state.raw<Record<string, Attempt>>({});
	const results = $derived(Object.fromEntries(Object.entries(runs).map(([key, attempt]) => [key, attempt.result])));
	const winner = $derived(sizing ? cheapestPrimary(results) : undefined);
	const canCompare = $derived(sizing ? !!winner : eviction && evictionPolicies.every(policy => !!runs[policy]));
	const measured = $derived(mission.dials[0]?.choices.flatMap(key => runs[key] ? [runs[key]] : []) ?? []);
	let map = $state<MapView>();
	let consoleView: GameShell;
	let settings = $state<Settings>({});
	const hasLessons = $derived(!!workshopLessons[mission.id]);
	let lessonPaused = $state(false), lessonReset = $state(0);
	let evictionPrediction = $state<Record<string, string>>({});
	let completionPending = $state(false), finished = $state(false), lessonMeasured = $state(false);
	let baseline = $state.raw<Attempt>();
	let latest = $state.raw<Attempt>();
	const latestCard = $derived.by((): Scorecard | undefined => {
		if (!latest) return;
		const { label, result, log } = latest;
		const goals = mission.targets.map(target => goal(target, result.metrics));
		return {
			scenario: mission.id, workload: mission.title, design: label, log,
			passed: goals.length ? result.passed : undefined,
			summary: goals.length || eviction ? { goals } : undefined,
			rows: [...new Set([...mission.targets.map(target => target.metric), ...(mission.observations ?? [])])]
				.map(metric => ({ id: metric, label: metric, value: format(result.metrics[metric]) })),
		};
	});
	let inspector = $state('');
	let trend = $state(false);
	let completionOpen = $state(false);
	let resumePrompt = $state(false);
	let measureOpener: HTMLButtonElement;
	let historyOpen = $state(false);
	let running = $state(false);
	let measuring = $state(false);
	let ready = $state(false);
	let speed = $state(1);
	let elapsed = $state(0);
	let visuals = $state.raw<readonly RunVisual[]>([]);
	let measurementRun = $state.raw<ReturnType<Mission['start']>>();
	let paletteOpen = $state(false);
	const installed = $derived(ready ? mission.start({ ...settings }, workshopSeed) : undefined);
	const physical = $derived.by(() => { elapsed; return (measurementRun ?? practice ?? installed)?.floor(); });
	const wiredLesson = $derived(mission.id === 'three-tier-blog');
	let practice = $state.raw<ReturnType<Mission['start']>>();
	let saved = $state.raw<ReturnType<typeof readRunCheckpoint>>();
	let resume = false;
	let checkpoint: (() => void) | undefined;
	const prefix = $derived('exercise:' + mission.id);
	const measurementKey = $derived(gradedKey(prefix, 'measurement', mission.measurementVersion ?? mission.gradingVersion));
	const settingKey = $derived(prefix + ':settings');
	const equipment: Machine[] = $derived([
		{ id: 'source', kind: 'client', label: 'Workload', x: 140, y: 240, level: 1 },
		...mission.stack.flatMap((label, index): Machine[] => index >= 4 ? [] : [{
			id: 'system-' + index, kind: index === 0 ? eviction ? 'cache' : 'app' : 'primary', label, x: 310 + index % 2 * 210,
			y: 195 + Math.floor(index / 2) * 145 + (index % 2) * 45, level: 1, art: stackArt.find(art => stackNames[art] === label),
		}]),
	]);
	const board: Board = $derived(physical ? {
		...physical.board,
		nodes: physical.board.nodes.map(node => node.y === 0 ? { ...node, x: node.x + 125, y: 220 } : node),
	} : { nodes: equipment, links: [], authorPrimary: false, replicaShare: 0 });
	const scene = { flow: new Map<string, number>(), replyFlow: new Map<string, number>(), queue: () => 0, condition: () => '' };
	const visible = (dial: Mission['dials'][number], design: Settings) => !dial.when || design[dial.when.key] === dial.when.value;
	const machineFor = (dial: Mission['dials'][number]) => {
		const modelOwner = physical?.controlOwners?.get(dial.key);
		if (modelOwner) return modelOwner;
		const domainIds: Record<string, string[]> = {
			intake: ['order', 'workers'],
			broker: ['capacity', 'mode', 'storage', 'deliveries', 'ack', 'order', 'priority'],
			workers: ['workers', 'dedup'],
			log: ['retention', 'path', 'replay'],
			history: ['read', 'write'],
			controller: ['host', 'cloud', 'revision', 'tolerate', 'pool', 'recover', 'auto'],
		};
		const owner = Object.entries(domainIds).find(([id, keys]) =>
			keys.includes(dial.key) && board.nodes.some(node => node.id === id))?.[0];
		if (owner) return owner;
		const words = (dial.key + ' ' + dial.label + ' ' + dial.help).toLowerCase();
		if (wiredLesson && dial.key === 'link') return 'app';
		const nodes = board.nodes.filter(node => node.kind !== 'client');
		if (dial.key === 'ttl' || dial.key === 'entries' || dial.key === 'eviction') return nodes.find(node => node.kind === 'cache')?.id ?? nodes[0]?.id;
		if (dial.key === 'primary') return nodes.find(node => node.kind === 'primary')?.id ?? nodes[0]?.id;
		return nodes.find(node => words.includes(node.label.toLowerCase()))?.id ?? nodes[0]?.id;
	};
	const dirty = $derived(!!latest && mission.dials.some(dial => settings[dial.key] !== latest?.settings[dial.key]));
	const visibleDials = $derived(mission.dials.filter(dial => visible(dial, settings)));
	let tried = $state<string[]>([]);
	const dialToTry = $derived(visibleDials.find(dial => !tried.includes(dial.key)) ?? visibleDials[0]);
	const guide = $derived.by((): TutorialMessage | undefined => {
		if (!ready || running || measuring || trend || resumePrompt || historyOpen || (comparisonLesson ? finished : latest?.result.passed)) return;
		const at = (target: string, text: string) => ({ selector: '[data-teach="' + target + '"]', text });
		if (saved) return at('run-forecast', 'Resume the saved measurement to see how this run finishes.');
		if (!latest || hasLessons && !lessonMeasured) return at('run-forecast', eviction
			? 'Select Measure to replay both request sequences with First in, first out.'
			: 'Measure the starting system to see where it falls short.');
		if (dirty || sizing && winner === settings.primary) return inspector
			? at('close-workshop-inspector', 'Close the inspector, then select Measure to test this design.')
			: at('run-forecast', 'Select Measure to test this design. Find earlier measurements under Menu → Run setup → Run history.');
		const target = mission.targets.find(item => !goal(item, latest?.result.metrics).met);
		const outcome = target ? target.metric + ' was ' + format(latest.result.metrics[target.metric]) +
			'. Aim for ' + (target.maximum ? 'at most ' : 'at least ') + target.threshold + '. ' : '';
		if (wiredLesson && settings.link === 'Disconnected')
			return at(map?.controls.source === 'app' ? 'machine:db' : 'cable:app',
				outcome + 'Connect the web app to the database so writes and reads can make the round trip.');
		if (comparisonLesson) {
			const dial = mission.dials[0];
			const machine = machineFor(dial);
			const next = sizing
				? winner ? 'Choose the cheapest measured size that met the goals, then measure it again.'
					: runs['2'] ? 'Try size 3 or 4 to see what the higher lease buys.' : 'Try size 2 with the same traffic.'
				: 'Set Evict by to Least recently used. Reading Featured again makes it recent. Measure to see which page the cache now evicts.';
			if (inspector && inspector !== machine)
				return at('close-workshop-inspector', 'Close this inspector, then inspect ' + board.nodes.find(node => node.id === machine)?.label + '.');
			return at(inspector === machine ? 'dial:' + dial.key : 'machine:' + machine, outcome + next);
		}
		if (!dialToTry) return;
		const machine = machineFor(dialToTry);
		return inspector === machine
			? at('dial:' + dialToTry.key, outcome + dialToTry.help + ' Try changing ' + dialToTry.label.toLowerCase() + '.')
			: at('machine:' + machine, outcome + 'Inspect ' + board.nodes.find(node => node.id === machine)?.label + ' to adjust ' + dialToTry.label.toLowerCase() + '.');
	});
	const format = (value?: number) => value === undefined ? '—' : value.toLocaleString(undefined, {maximumFractionDigits: 2});
	function goal(target: Mission['targets'][number], metrics?: Readonly<Record<string, number>>): ScoreGoal {
		const value = metrics?.[target.metric];
		return goalReading(target.metric === 'On-time reads (%)' ? 'public' : target.metric, target.metric, Number.isFinite(value) ? value! : null,
			target.threshold, target.metric.endsWith('(%)') ? '%' : target.metric.endsWith('($/hr)') ? '$/hr' : 'count', target.maximum);
	}
	function change(key: string, value: string) {
		settings = { ...settings, [key]: value };
		write(settingKey, JSON.stringify(settings));
		practice = undefined;
		elapsed = 0;
		visuals = [];
	}
	function advance() {
		if (!practice || practice.done) practice = mission.start({ ...settings }, workshopSeed);
		practice.advanceTo(Math.min(practice.duration, practice.time + Math.max(1, Math.round(1000 / practice.interval)) * practice.interval * speed));
		elapsed = practice.time;
		visuals = practice.visuals() ?? [];
		if (practice.done) running = false;
	}
	function saveLessonProgress() {
		let previous: Attempt | undefined;
		try { previous = JSON.parse(read(measurementKey) ?? '{}')?.previous; } catch { /* Preserve the current comparison. */ }
		write(measurementKey, JSON.stringify({
			current: latest, previous, baseline, tried,
			finished, completionPending, lessonMeasured, runs,
		}));
	}
	function closeWindows() {
		inspector = '';
		trend = resumePrompt = historyOpen = false;
		paletteOpen = false;
		map?.resetTool();
	}
	const describe = (design: Settings) => mission.dials.filter(dial => visible(dial, design))
		.map(dial => dial.label + ' · ' + (dial.choiceLabels?.[design[dial.key]] ?? design[dial.key])).join(' / ');
	function* measure(_opener: HTMLButtonElement, record: RunRecorder): Generator<BenchmarkFrame, void> {
		const resumed = resume ? saved : undefined;
		resume = false;
		const design = { ...(resumed?.settings ?? settings) };
		const seed = resumed?.seed ?? latest?.log?.seed ?? workshopSeed;
		const run = resumed?.run ?? mission.start(design, seed);
		const frames = campaignFrames(mission, run, resumed?.elapsed);
		record.log.seed = seed;
		saved = undefined;
		measurementRun = run;
		measuring = true;
		checkpoint = () => write(prefix + ':running', JSON.stringify(checkpointRun(mission, design, run, seed)));
		try {
			for (const sample of frames) {
				if (resumed && run.time <= resumed.elapsed) { record.record(sample); continue; }
				elapsed = run.time;
				visuals = run.visuals() ?? [];
				yield { ...sample, goals: mission.targets.map(target => goal(target, run.snapshot())) };
			}
			const result = score(mission, run);
			if (!eviction) record.log.cases[0].passed = result.passed;
			const previous = latest;
			lessonMeasured = true;
			if (previous) tried = [...new Set([...tried, ...mission.dials.filter(dial =>
				design[dial.key] !== previous.settings[dial.key]).map(dial => dial.key)])];
			latest = { label: describe(design), settings: design, result, log: record.log };
			baseline ??= latest;
			if (comparisonLesson) runs = { ...runs, [design[comparisonKey]]: { ...latest, log: undefined } };
			const passed = sizing ? design.primary === cheapestPrimary(results) :
				eviction ? false : result.passed;
			if (passed && !finished) {
				finished = true;
				completionPending = true;
			}
			write(measurementKey, JSON.stringify({ current: latest, previous, baseline, tried, finished, completionPending, lessonMeasured, runs }));
			if (passed) write(gradedKey(prefix, 'passed', mission.gradingVersion), '1');
			trend = true;
			void tick().then(() => document.querySelector<HTMLElement>('dialog[open] [data-benchmark-result]')?.focus());
		} finally {
			checkpoint = undefined;
			if (!preserveCheckpoint) remove(prefix + ':running');
			measurementRun = undefined;
			measuring = false;
		}
	}
	function persist() {
		checkpoint?.();
	}
	function valid(attempt?: Attempt): attempt is Attempt {
		return !!attempt?.settings && mission.targets.every(target => Number.isFinite(attempt.result?.metrics?.[target.metric]));
	}
	let preserveCheckpoint = false;
	onMount(() => {
		rememberWorkshopProgress(mission);
		settings = savedSettings(mission, settingKey);
		try {
			const history = JSON.parse(read(measurementKey) ?? 'null');
			const current = history?.current ?? history;
			if (valid(current)) latest = current;
			if (valid(history?.baseline ?? history?.previous)) baseline = history.baseline ?? history.previous;
			baseline ??= latest;
			if (comparisonLesson && history?.runs) runs = history.runs;
			finished = history?.finished ?? !!latest?.result.passed;
			lessonMeasured = history?.lessonMeasured ?? !!latest;
			completionPending = finished && history?.completionPending === true;
			completionOpen = completionPending;
			if (Array.isArray(history?.tried)) tried = history.tried.filter((key: unknown) => typeof key === 'string');
		} catch { /* The design can still be used. */ }
		const json = read(prefix + ':running');
		if (json) saved = readRunCheckpoint(mission, json);
		ready = true;
		const timer = setInterval(() => { if (running && !measuring && !lessonPaused) advance(); }, 500);
		window.addEventListener('pagehide', persist);
		return () => { clearInterval(timer); window.removeEventListener('pagehide', persist); };
	});
	onDestroy(() => { preserveCheckpoint = true; persist(); });
</script>

<div class="game-session" use:pixelDensity>
	<GameShell bind:this={consoleView} title={mission.title} mode={mission.tier + ' workshop'}
		state={running ? 'Simulating' : 'Paused'} objective=""
		bind:running bind:speed bind:paletteOpen time={(elapsed / 1000).toFixed(1) + ' s'}
		{measure} measureDisabled={!ready} onMeasureStart={closeWindows} onMenuOpen={closeWindows}
		dismiss={() => {
			if (!inspector && !map?.dismissTool()) return false;
			closeWindows();
			return true;
		}}
		factoryDock={{
			map, workshop: mission,
			result: latest ? () => { closeWindows(); trend = true; } : undefined,
			requestMeasure: saved ? opener => { measureOpener = opener; resumePrompt = true; } : undefined,
		}}
		controls="Inspect the system, change the highlighted setting, and measure it. Open Run history to compare the runs.">
		{#snippet menuActions(closeMenu, confirmAction)}
			{#if latest?.log}<button onclick={() => { closeMenu(); closeWindows(); historyOpen = true; }}>Run history</button>{/if}
			{#if hasLessons}
				<button onclick={async () => {
					if (!(await confirmAction('Restart this workshop from the starting design?'))) return;
					closeMenu(false);
					closeWindows();
					lessonReset++;
					finished = lessonMeasured = completionPending = false;
					evictionPrediction = {};
					latest = baseline = undefined;
					runs = {};
					tried = [];
					saveLessonProgress();
					saved = undefined;
					remove(prefix + ':running');
					remove(settingKey);
					settings = savedSettings(mission, settingKey);
					practice = undefined;
					elapsed = 0;
					visuals = [];
				}}>Restart workshop</button>
			{/if}
		{/snippet}
	</GameShell>
	{#if ready}<WorkshopFloor bind:map floor={{
		board, sim: physical ?? scene, revision: elapsed, paused: !running && !measuring, speed, placing: null,
		editable: wiredLesson && !measuring, wiring: wiredLesson && !measuring, schematic: !wiredLesson, selected: inspector, inspect: node => { inspector = node.id; },
		put: () => {}, connect: (from, to) => {
			if (wiredLesson && from === 'app' && to === 'db') change('link', 'Connected');
		}, disconnect: (from, to) => {
			if (wiredLesson && from === 'app' && to === 'db') change('link', 'Disconnected');
		}, move: () => {}, cancel: () => {}, showQueueFeedback: true,
	}}>
		{#if inspector}<GameWindow open inspection title={board.nodes.find(node => node.id === inspector)?.label ?? 'Machine inspector'} icon="Scan" guide={lessonPaused ? undefined : guide} closeLabel="Close inspector" closeTarget="close-workshop-inspector" dismiss={() => { inspector = ''; }}>
<aside data-window-content class="panel inspector" aria-label="Machine inspector">
			{#each visibleDials.filter(dial => machineFor(dial) === inspector) as dial (dial.key)}
				<section data-section class="policy">
					{#if dial.help}<HelpTip label={dial.label} text={dial.help} />{:else}<span>{dial.label}</span>{/if}
					<select aria-label={dial.label} data-teach={'dial:' + dial.key} value={settings[dial.key]} disabled={!ready || measuring || comparisonLesson && !lessonMeasured}
						onchange={event => change(dial.key, event.currentTarget.value)}>
						{#each dial.choices as choice}<option value={choice}>{dial.choiceLabels?.[choice] ?? choice}</option>{/each}
					</select>
				</section>
			{/each}
			{#if installed?.roles.length && (board.nodes.find(node => node.id === inspector)?.kind === 'client' || inspector === 'intake' || eviction && inspector === 'app')}
				<PracticeTraffic roles={installed.roles} send={(role, count) =>
					mission.start({ ...settings }, workshopSeed).practice(role, count)} />
			{/if}
			<WorkloadVisuals items={visuals} paused={!running} />
		</aside>
</GameWindow>{/if}
	</WorkshopFloor>{:else}<p class="floor-loading" role="status">Loading the floor…</p>{/if}
</div>
<GameWindow open={resumePrompt} title="Resume measurement?" icon="Clock3" size="compact"
	dismiss={() => { resumePrompt = false; }}>
	<p>Resume the saved design and workload, or measure the current design from the beginning.</p>
	{#snippet footer()}
		<button class="secondary" onclick={() => {
			resumePrompt = false;
			consoleView.measureDesign(measureOpener);
		}}>Start fresh</button>
		<button class="primary" onclick={() => {
			resume = true;
			resumePrompt = false;
			consoleView.measureDesign(measureOpener);
		}}>Resume measurement</button>
	{/snippet}
</GameWindow>
<GameWindow open={historyOpen} title="Run history" icon="Clock3" dismiss={() => { historyOpen = false; }}>
	{@render measuredDesigns()}
	{#if latest?.log}<RunJournal log={latest.log} />{/if}
</GameWindow>

<MeasurementResult open={trend} subtitle={mission.title} card={latestCard} celebrate={completionPending} dismiss={() => {
	trend = false;
	completionOpen = completionPending;
}}>
	{#snippet visual()}
		{#if eviction && latest}
			<p>Measured policy · <strong>{latest.settings.eviction}</strong></p>
			{@render evictionComparison()}
		{/if}
	{/snippet}
	{#snippet actions()}
		{#if sizing && canCompare}
			<p>{finished ? 'Size ' + winner + ' is the lowest measured lease that met the deadline and budget.'
				: 'Compare the measured leases, then select and measure the cheapest size that passed.'}</p>
		{/if}
	{/snippet}
	{#snippet notes()}
		{#if measured.some(run => run.result.evidence?.length)}
			<details><summary>Replay steps</summary>
				{@render replayEvidence()}
			</details>
		{/if}
	{/snippet}
</MeasurementResult>
{#if hasLessons}
	<WorkshopLessonWindow id={mission.id}
		ready={ready && !saved && !measuring && !trend && !historyOpen && !resumePrompt} finished={finished || lessonMeasured} reset={lessonReset}
		bind:paused={lessonPaused}
		focus={() => guide?.selector ?? '[data-teach="run-forecast"]'} />
{/if}
<WorkshopComplete open={completionOpen} title={mission.title} tier={mission.tier}
	summary={eviction
		? 'You measured both eviction policies. The better policy changed when the last request changed.'
		: 'Your measured design met the workshop goals.'}
	dismiss={() => { completionPending = completionOpen = false; saveLessonProgress(); }} />
{#if guide && !lessonPaused}<TutorialPrompt message={guide} act={() => {}} reveal />{/if}

{#snippet measuredDesigns()}
	{#if comparisonLesson && measured.length}
		{#if sizing}
			<WorkshopComparison columns={measured.map(run => run.label)}
				rows={[...mission.targets.map(target => target.metric), ...(mission.observations ?? [])].map(label => ({
					label, values: measured.map(run => format(run.result.metrics[label])),
				}))} />
			{#if !canCompare}<p>Measure sizes 1 and 2 and one larger size to compare the deadline and lease.</p>{/if}
		{:else}
			{@render evictionComparison()}
			{@render replayEvidence()}
		{/if}
	{/if}
{/snippet}

{#snippet replayEvidence()}
	{#each measured as run (run.settings.eviction)}
		<h3>{run.settings.eviction}</h3>
		{#each run.result.evidence ?? [] as evidence}
			<details>
				<summary>{evidence.title}</summary>
				<WorkshopComparison columns={evidence.columns.slice(1)}
					rows={evidence.rows.map((row, index) => ({ label: (index + 1) + '. ' + row[0], values: row.slice(1) }))} />
			</details>
		{/each}
	{/each}
{/snippet}

{#snippet evictionComparison()}
	<WorkshopComparison columns={measured.map(run => run.settings.eviction)}
		rows={evictionTraces.map(trace => ({
			label: trace.label + ' · origin fetches',
			values: measured.map(run => 5 - run.result.metrics[trace.metric]),
		}))} />
	{#if finished}
		<p>Least recently used saves one origin fetch when Featured is requested last. First in, first out saves one when Archive is requested last.</p>
	{:else if canCompare}
		<h3>Which page gets evicted when New arrives?</h3>
		<p>Featured was loaded first and read again just before New arrived, in both sequences.</p>
		{#each evictionPolicies as policy}
			<fieldset><legend>{policy}</legend>
				{#each ['Featured', 'Archive'] as page}
					<button class="secondary" aria-pressed={evictionPrediction[policy] === page}
						onclick={() => { evictionPrediction[policy] = page; }}>{page}</button>
				{/each}
				{#if evictionPrediction[policy]}
					<p role="status">{evictionPrediction[policy] === (policy === evictionPolicies[0] ? 'Featured' : 'Archive')
						? 'Matches the replay.' : 'Check the replay steps for the order in which the pages were loaded and read.'}</p>
				{/if}
			</fieldset>
		{/each}
		<button class="primary" disabled={evictionPrediction[evictionPolicies[0]] !== 'Featured' || evictionPrediction[evictionPolicies[1]] !== 'Archive'}
			onclick={() => {
				finished = completionPending = true;
				write(gradedKey(prefix, 'passed', mission.gradingVersion), '1');
				saveLessonProgress();
				trend = false;
				completionOpen = true;
			}}>Finish workshop</button>
	{/if}
{/snippet}

<style>
	.policy { padding-block: 5px; }
	.floor-loading { position: absolute; inset: 40% 0 auto; text-align: center; color: var(--lunar-light); }
	.policy { display: grid; gap: 5px; margin-block: 12px; }
</style>
