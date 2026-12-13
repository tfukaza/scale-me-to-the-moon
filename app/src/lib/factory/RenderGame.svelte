<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import type { RunRecorder, RunLog } from "$lib/measure/run";
	import { finishRun } from '$lib/factory/finish-run';
	import { measureOpening, openingGoals } from '$lib/factory/benchmark';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { jobTiming, PaceClock } from '$lib/game/pace';
	import MachineBadge from './MachineBadge.svelte';
	import { onMount, tick as afterUpdate } from 'svelte';
	import { premiereLeaseLimit, premierePassKey, RenderFarm, type Policy, type RenderCheckpoint } from '$lib/factory/video';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import { countMetric, goalReading, readScorecards, recordScorecard, timingMetrics, type Scorecard } from '$lib/factory/scorecard';
	import { scenarioById, type GoalProgress } from '$lib/factory/scenario-menu';
	import '../../routes/factory.css';
	import { guidedProgress, workshopDesk, workshopSeed } from '../campaign/guided-progress';
	import { tierDesk } from '../campaign/availability';
	import type { Mission } from '../campaign/runtime';
	import MeasurementResult from '$lib/measure/MeasurementResult.svelte';
	import WorkshopComplete from '../campaign/WorkshopComplete.svelte';
	import WorkshopLessonWindow from '../campaign/WorkshopLessonWindow.svelte';
	import TutorialPrompt from './TutorialPrompt.svelte';
	import type { TutorialMessage } from './tutorial-prompts';
	import { untrack } from 'svelte';
	import WorkshopFloor from '../campaign/WorkshopFloor.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import type MapView from './Map.svelte';
	import { footprintOccupied, type Board, type Machine } from './topology';
	let { workshop }: { workshop?: Mission } = $props();
	type RenderPhase = 'baseline' | 'add' | 'priority' | 'review' | 'free';
	interface Opening { previews: number; hd: number; lease: number; missedPreviews: number[]; activeHd: number[]; batchFinish?: number }
	let lessonPaused = $state(false), lessonReset = $state(0);
	let phase = $state<RenderPhase>('baseline');
	let completionDismissed = $state(false);
	let measuring = $state(false);
	let history = $state(false);
	let baseline = $state.raw<Opening>();
	let added = $state.raw<Opening>();
	let opening = $state.raw<Opening>();
	let savedBatch = $state.raw<RenderCheckpoint>();
	const progress = untrack(() => guidedProgress<{
		positions?: Record<number, { x: number; y: number }>; slots: WorkerSlot[]; policy: Policy; phase: RenderPhase; completionDismissed?: boolean;
		baseline?: Opening; added?: Opening; opening?: Opening; batch?: RenderCheckpoint; attempt?: Scorecard;
	}>(workshop));
	let speed = $state(1);
	let panel = $state('Render floor');
	const scenario = scenarioById.get('video')!;
	let scenarioComplete = $state(false);
	let completionPending = $state(false);
	const title = $derived(workshop?.title ?? scenario.name);
	const scoreId = $derived(workshop?.id ?? scenario.id);
	type WorkerSlot = 'empty' | 'placed' | 'connected';
	const emptySlots = (): WorkerSlot[] => ['empty', 'empty', 'empty', 'empty'];
	const designKey = 'moon-campaign-v3:video:design';
	const guided = $derived(!!workshop && phase !== 'free');
	const policies: Policy[] = ['Arrival order', 'Previews first', 'HD first'];
	let slots = $state(emptySlots());
	const connectedSlots = $derived(slots.flatMap((slot, index) => slot === 'connected' ? [index] : []));
	const workers = $derived(connectedSlots.length);
	const leasedWorkers = $derived(slots.filter(slot => slot !== 'empty').length);
	let loaded = $state(false);

	let
		policy = $state<Policy>('Arrival order'),
		farm = $state.raw(new RenderFarm(0)),
		rev = $state(0),
		run = $state(false),
		previous = $state(''),
		checkpointSaved = false;
	let attempt = $state.raw<Scorecard | undefined>(undefined);
	const resultCard = $derived.by((): Scorecard | undefined => {
		if (!workshop || !opening) return attempt ?? (loaded ? readScorecards(scoreId, 'opening')[0] : undefined);
		const { previews, hd, lease, batchFinish } = opening;
		const goals = [
			goalReading('previews', 'Previews ready at opening', previews, 8, 'count'),
			goalReading('lease', 'Worker lease', lease, premiereLeaseLimit, '$/hr', true),
		];
		return {
			scenario: scoreId, stage: 'opening', workload: 'Eight films · 6 s opening',
			design: attempt?.design ?? 'Render pool', log: attempt?.log,
			passed: goals.every(goal => goal.met), summary: { goals },
			rows: [
				countMetric('previews', 'Previews ready at opening', previews, 8),
				countMetric('hd', 'HD renditions ready at opening', hd, 8),
				{ id: 'lease', label: 'Worker lease', value: lease, unit: '$/hr' },
				{ id: 'batch', label: 'Projected batch finish', value: batchFinish ?? null, unit: 's' },
			],
		};
	});
	let hasArchivedClose = $state(false);
	let closeSaved = false;
	const snap = $derived.by(() => {
		rev;
		return {
			time: farm.time,
			dashboard: farm.dashboard,
			checkpoint: farm.checkpoint,
			jobs: farm.jobs.map((j) => ({ ...j })),
			...farm.counts,
			done: farm.finished,
			lease: farm.hourlyLease,
		};
	});
	const goalProgress: GoalProgress = $derived({
		active: snap.checkpoint?.previews !== 8 ? 'opening' : snap.lease > premiereLeaseLimit ? 'lease' : 'hd',
		passed: [...(snap.checkpoint?.previews === 8 ? ['opening'] : []),
			...(snap.checkpoint && snap.lease <= premiereLeaseLimit ? ['lease'] : []), ...(snap.hd === 8 ? ['hd'] : [])],
		missed: snap.checkpoint ? [...(snap.checkpoint.previews < 8 ? ['opening'] : []),
			...(snap.lease > premiereLeaseLimit ? ['lease'] : [])] : [],
	});
	$effect(() => {
		if (!loaded) return;
		if (workshop) {
			progress.save({ positions, slots, policy, phase, completionDismissed, baseline, added, opening, batch: savedBatch, attempt });
			return;
		}
		try { localStorage.setItem(designKey, JSON.stringify({ slots, policy, positions, batch: savedBatch, attempt })); } catch { /* Storage is optional. */ }
	});
	function editSlot(index: number, slot: WorkerSlot) {
		slots[index] = slot;
		reset();
	}
	const intake: Machine = { id: 'intake', kind: 'balance', label: 'Upload intake', art: 'rabbitmq', x: 160, y: 220, level: 1 };
	let positions = $state<Record<number, { x: number; y: number }>>({});
	let map = $state<MapView>();
	let paletteOpen = $state(false), placing = $state(false);
	let selected = $state('');
	const board: Board = $derived({
		squareDeck: true,
		deckLength: Math.max(576, ...Object.values(positions).map(point => Math.ceil((point.x + 48) / 32) * 32)),
		nodes: [intake, ...slots.flatMap((slot, index): Machine[] => slot === 'empty' ? [] : [{
			id: 'worker-' + index, kind: 'app', art: 'ffmpeg', label: 'FFmpeg worker ' + (index + 1),
			level: 1, ...(positions[index] ?? { x: 360 + (index % 2) * 135, y: 175 + Math.floor(index / 2) * 150 + (index % 2) * 90 }),
		}])],
		links: connectedSlots.map(index => ['intake', 'worker-' + index, 'render-' + index]),
		authorPrimary: false, replicaShare: 0,
	});
	const scene = $derived.by(() => {
		rev;
		const { flow, replyFlow, traffic, active, waiting } = farm.floorActivity(connectedSlots.map(i => 'worker-' + i));
		return { flow, replyFlow, traffic, queue: (node: Machine) => node.id === 'intake' ? waiting : Number(active.has(node.id)),
			condition: (id: string) => active.get(id) ?? '' };
	});
	const nextSlot = $derived(slots.indexOf('empty'));
	const canBuild = $derived(!run && !measuring && nextSlot >= 0 &&
		(!guided || phase === 'add' && nextSlot === 1 && !added || phase === 'priority'));
	const canWire = $derived(!run && !measuring && (!guided || phase === 'add' && !added || phase === 'priority'));
	function putWorker(x: number, y: number) {
		if (!canBuild || !placing || footprintOccupied(board, { x, y })) return;
		positions[nextSlot] = { x, y };
		editSlot(nextSlot, 'placed');
		placing = false;
	}
	function wireWorker(from: string, to: string) {
		const index = slots.findIndex((slot, i) => slot === 'placed' && to === 'worker-' + i);
		if (!canWire || from !== 'intake' || index < 0) return;
		editSlot(index, 'connected');
		map?.resetTool();
	}
	function closeForMeasure() {
		history = false;
		panel = 'Render floor';
		selected = '';
		paletteOpen = placing = false;
		map?.resetTool();
	}
	function closeTrend() {
		if (phase === 'baseline' && baseline) { phase = 'add'; reset(); }
		else if (phase === 'add' && added) { phase = 'priority'; reset(); }
		panel = 'Render floor';
		if (completionPending) {
			completionPending = false;
			scenarioComplete = true;
		}
	}
	const lastOpening = $derived(workshop ? !!opening : !!attempt || !!previous || hasArchivedClose);
	const canRun = $derived(!guided ||
		phase === 'baseline' && workers === 1 && policy === 'Arrival order' ||
		phase === 'add' && workers === 2 && policy === 'Arrival order' ||
		phase === 'priority' && workers > 0);
	const guide = $derived.by((): TutorialMessage | undefined => {
		if (!guided || phase === 'review' || run || measuring || history || panel === 'Results') return;
		const at = (anchor: string, text: string): TutorialMessage => ({ selector: '[data-teach="' + anchor + '"]', text });
		if (phase === 'add' && slots[1] === 'empty') return placing
			? { selector: '[data-teach="tile"]', text: 'Choose an open tile for the second FFmpeg worker.' }
			: at(paletteOpen ? 'build-ffmpeg' : 'build', 'Build a second FFmpeg worker so two jobs can run at the same time. Each video still takes the same time to encode.');
		if (phase === 'add' && slots[1] === 'placed') return at(map?.controls.source === 'intake' ? 'machine:worker-1' : 'cable:intake', 'Wire the upload intake to the new worker to give it jobs.');
		if (phase === 'priority' && selected === 'intake')
			return at('render-policy', 'Pick a policy to get all eight previews ready within the lease limit. Arrival order takes the oldest job. Previews first gives a free worker a waiting preview first.');
		if (selected) return at('close-workshop-inspector', 'Close the inspector, then select Measure to test this design.');
		return at('run-forecast', phase === 'baseline'
			? 'Measure the batch with one worker. Check what is ready at opening.'
			: 'Choose worker count with Build and scheduling in the intake inspector. Measure all eight films against the opening deadline and lease.');
	});
	const lastOpeningKey = 'moon-campaign-v3:video:opening';
	function openingSummary() {
		if (!farm.checkpoint) return '';
		return farm.workers + ' workers · ' + farm.openingPolicy + ' · ' +
			farm.checkpoint.previews + ' previews, ' + farm.checkpoint.hd + ' HD at 6s';
	}
	function saveOpening(summary: string) {
		if (workshop) return;
		try { localStorage.setItem(lastOpeningKey, summary); } catch { /* Storage is optional. */ }
	}
	function reset() {
		if (farm.checkpoint) {
			previous = openingSummary();
			saveOpening(previous);
		}
		run = false;
		farm = new RenderFarm(workers, policy, 1, leasedWorkers);
		syncClock();
		rev++;
		checkpointSaved = false;
		savedBatch = undefined;
		closeSaved = false;
	}
	function changePolicy(value: string) {
		const next = policies.find(option => option === value);
		if (!next || next === policy) return;
		policy = next;
		if (guided || farm.finished || !farm.time) reset();
	}

	const stepMs = jobTiming.interval;
	const clock = new PaceClock();
	/** Puts the playhead on the farm's own time, after the farm was replaced or skipped ahead. */
	const syncClock = () => clock.reset(farm.time * 1000);
	/** The farm plays quarter-second steps on the shell's loop: a step is played once the playhead has crossed it. */
	const live: LiveModel = {
		active: () => run && !lessonPaused && !measuring && !farm.finished,
		pace: () => jobTiming.pace,
		traffic: () => undefined,
		busy: () => true,
		now: () => farm.time * 1000,
		advance(target) {
			while (run && !lessonPaused && !farm.finished && farm.time * 1000 + stepMs <= target) tick();
			return farm.finished ? farm.time * 1000 : target;
		},
		changed() {},
	};
	function tick() {
		farm.policy = policy;
		farm.step();
		updateBatch();
	}
	function updateBatch(log?: RunLog) {
		rev++;
		if (guided && !log) {
			if (farm.checkpoint) run = false;
			return;
		}
		if (farm.checkpoint) savedBatch = farm.saveBatch();
		if (farm.finished) {
			run = false;
			panel = 'Results';
			if (!closeSaved) {
				closeSaved = true;
				const closed = recordScorecard({
					scenario: scoreId, stage: 'batch close', workload: 'Eight films · six-second opening',
					design: farm.workers + ' workers',
					changes: farm.policyTimeline.map(change => ({ at: change.at, action: change.policy })),
					rows: [
						countMetric('previews', 'Previews ready at batch close', farm.counts.previews, 8),
						countMetric('hd', 'HD renditions ready at batch close', farm.counts.hd, 8),
						{ id: 'finished', label: 'Batch finish time', value: farm.time, unit: 's' },
						{ id: 'lease', label: 'Worker lease', value: farm.hourlyLease, unit: '$/hr' },
					],
				});
				hasArchivedClose ||= !!closed;
			}
		}
		if (farm.checkpoint && !checkpointSaved) {
			checkpointSaved = true;
			run = false;
			panel = 'Results';
			saveOpening(openingSummary());
			if (workshop) {
				opening = { ...farm.checkpoint, lease: farm.hourlyLease, ...farm.openingJobs(), batchFinish: farm.batchFinishAt() };
				if (phase === 'baseline') baseline = opening;
				if (phase === 'add') added = opening;
				if (phase === 'priority' && farm.passedOpening) phase = 'review';
				if (farm.passedOpening) progress.pass();
			} else if (farm.passedOpening) {
				try {
					completionPending = localStorage.getItem(premierePassKey) !== '1';
					localStorage.setItem(premierePassKey, '1');
				} catch { /* Storage is optional. */ }
			}
			const openingSamples = farm.jobs.flatMap(job =>
				job.type === 'Preview' && job.done !== null && job.done <= 6 ? [job.done] : []);
			attempt = {
				log, version: 2, scenario: scoreId, stage: 'opening', workload: 'Eight films · 6 s opening',
				design: farm.workers + ' connected workers · ' + farm.openingPolicy, passed: farm.passedOpening,
				summary: { goals: openingGoals(farm) },
				changes: farm.openingTimeline.map(change => ({ at: change.at, action: change.policy })),
				rows: [
					countMetric('previews', 'Previews by opening', farm.checkpoint.previews, 8),
					countMetric('hd', 'HD renditions by opening', farm.checkpoint.hd, 8),
					...timingMetrics(openingSamples, 'Preview completion at opening', 's'),
					{ id: 'lease', label: 'Worker lease', value: farm.hourlyLease, unit: '$/hr' },
				],
			};
			attempt = finishRun(attempt) ?? attempt;
		}
	}
	function skip() {
		if (snap.done || !workers) return;
		const limit = farm.time < 6 ? 6 : Infinity;
		while (!farm.finished && farm.time < limit) tick();
		run = false;
		syncClock();
	}
	function* measure(_opener: HTMLButtonElement, recording: RunRecorder) {
		history = false;
		if (workshop) recording.log.seed = workshopSeed;
		const trial = new RenderFarm(workers, policy, workshop ? 1 : 1 + recording.log.seed % 90, leasedWorkers);
		const practice = farm;
		farm = trial;
		measuring = true;
		try {
			for (const sample of measureOpening(trial)) { rev++; yield sample; }
		} finally { farm = practice; measuring = false; rev++; }
		reset();
		farm = trial;
		updateBatch(recording.log);
	}
	onMount(() => {
		hasArchivedClose = readScorecards(scoreId, 'batch close').length > 0;
		let restored: RenderFarm | undefined;
		let savedAttempt: Scorecard | undefined;
		if (workshop) {
			const saved = progress.load();
			positions = saved?.positions ?? {};
			slots = saved?.slots ?? ['connected', 'empty', 'empty', 'empty'];
			policy = saved?.policy ?? 'Arrival order';
			phase = saved?.phase ?? 'baseline';
			completionDismissed = saved?.completionDismissed ?? false;
			baseline = saved?.baseline;
			added = saved?.added;
			opening = saved?.opening;
			savedAttempt = saved?.attempt;
			if (saved?.batch) {
				restored = RenderFarm.restoreBatch(saved.batch);
				if (restored && (restored.workers !== workers || restored.hourlyLease !== leasedWorkers * 8)) restored = undefined;
			} else if (phase === 'review' && opening?.previews === 8 && workers > 0) {
				restored = new RenderFarm(workers, policy, 1, leasedWorkers);
				while (!restored.checkpoint) restored.step();
			}
			if (phase === 'baseline' && baseline || phase === 'add' && added) panel = 'Results';
			else if (phase === 'priority') selected = 'intake';
		} else try {
			previous = localStorage.getItem(lastOpeningKey) ?? '';
			const saved = JSON.parse(localStorage.getItem(designKey) ?? 'null');
			if (Array.isArray(saved?.slots) && saved.slots.length === 4 &&
				saved.slots.every((slot: unknown) => slot === 'empty' || slot === 'placed' || slot === 'connected'))
				slots = saved.slots;
			if (policies.includes(saved?.policy)) policy = saved.policy;
			if (saved?.positions) positions = saved.positions;
			savedAttempt = saved?.attempt;
			if (saved?.batch) {
				restored = RenderFarm.restoreBatch(saved.batch);
				if (restored && (restored.workers !== workers || restored.hourlyLease !== leasedWorkers * 8)) restored = undefined;
			}
		} catch { /* Storage is optional. */ }
		reset();
		if (restored) {
			farm = restored;
			syncClock();
			checkpointSaved = true;
			closeSaved = farm.finished;
			savedBatch = farm.saveBatch();
			attempt = savedAttempt;
			rev++;
		}
		attempt ??= savedAttempt;
		loaded = true;
	});
</script>

<svelte:head><title>{title} · Scale Me to the Moon</title></svelte:head>
<div use:pixelDensity class="game-session">
	<GameShell onMeasureStart={closeForMeasure} onMenuOpen={closeForMeasure}
		scenario={workshop ? undefined : scenario} {goalProgress}
		firstStep={!workshop && !workers ? 'Open Build, place an FFmpeg worker, and connect the upload intake to it.' : undefined}
		mode={workshop ? 'New Grad workshop' : scenario.client} {title}
		state={snap.done ? 'Complete' : run ? 'Simulating' : snap.time ? 'Paused' : 'Ready'}
		bind:speed bind:paletteOpen bind:running={run} {live} {clock}
		time={snap.time.toFixed(2) + ' s'} locked={guided || snap.done || !workers}
		objective="" {measure} measureDisabled={!canRun || !loaded}
		measureHint="Fast-forward to the six-second festival opening"
		factoryDock={{
			map, workshop,
			build: canBuild ? () => { selected = ''; map?.dismissTool(); paletteOpen = !paletteOpen; placing = false; } : undefined,
			result: lastOpening ? () => { closeForMeasure(); panel = 'Results'; } : undefined,
		}}
		dismiss={() => {
			if (selected || paletteOpen || placing) { closeForMeasure(); return true; }
			return false;
		}}
		loss={snap.time > 0 && !snap.done && !savedBatch
			? 'The unfinished render batch will be lost. Recorded opening results are saved.' : ''}
		controls="Place workers and connect them to the upload intake. Inspect the intake to set scheduling. Measure checks the six-second opening. Simulate continues the batch."
	>
		{#snippet menuActions(closeMenu, confirmAction)}
			<button onclick={async () => {
				if (!(await confirmAction('Clear this build and start over? Result history will be kept.'))) return;
				closeMenu(false);
				positions = {};
				slots = workshop ? ['connected', 'empty', 'empty', 'empty'] : emptySlots();
				if (workshop) {
					progress.restart();
					lessonReset++;
					phase = 'baseline';
					completionDismissed = false;
					baseline = added = opening = undefined;
				}
				policy = 'Arrival order';
				reset();
				closeForMeasure();
			}}>{workshop ? "Restart workshop" : "Start over"}</button>
			<button class="secondary" onclick={() => { closeMenu(); history = true; }}>Run history</button>
		{/snippet}
	</GameShell>
		<WorkshopFloor bind:map floor={{
			board, sim: scene, revision: rev, paused: !run && !measuring, animatePausedWarnings: true, speed, placing: placing ? 'app' : null,
			placingArt: 'ffmpeg', placingLabel: 'FFmpeg worker', editable: canBuild || canWire, wiring: canWire,
			selected, inspect: node => { paletteOpen = false; selected = node.id; }, put: putWorker, connect: wireWorker,
			disconnect: (_from, to) => {
				const index = slots.findIndex((slot, i) => slot === 'connected' && to === 'worker-' + i);
				if (index >= 0 && (!guided || phase === 'priority') && canWire) editSlot(index, 'placed');
			},
			move: (id, x, y) => {
				const index = slots.findIndex((slot, i) => slot !== 'empty' && id === 'worker-' + i);
				if (index >= 0) positions[index] = { x, y };
			},
			cancel: () => { placing = false; }, showQueueFeedback: true,
			guidedConnection: guided && phase === 'add' && slots[1] === 'placed' ? { from: 'intake', to: 'worker-1' } : undefined,
		}}>
			<GameWindow open={paletteOpen && canBuild} size="compact" compactHeader title="Build menu" icon="Boxes"
				guide={lessonPaused ? undefined : guide} dismiss={() => { paletteOpen = false; }}>
<section aria-label="Equipment">
					<div class="build-list"><HelpTip text="Renders previews and full-resolution videos for the upload intake.">
						{#snippet target(helpId)}<button class="build-item" aria-describedby={helpId} data-teach="build-ffmpeg" aria-label="Build FFmpeg worker" onclick={() => {
						placing = true; paletteOpen = false;
						void afterUpdate().then(() => map?.focusPlacement());
					}}>
						<span class="iconbox" style:--acc="var(--lunar-sand)"><MachineBadge kind="app" art="ffmpeg" /></span>
						<span><strong>FFmpeg worker</strong><small>$8 / hr</small></span>
					</button>{/snippet}</HelpTip></div>
				</section>
</GameWindow>
			{#if selected}
				<GameWindow open inspection title={board.nodes.find(node => node.id === selected)?.label ?? 'Machine inspector'} icon="Scan" guide={lessonPaused ? undefined : guide} closeLabel="Close inspector"  closeTarget="close-workshop-inspector" dismiss={() => { selected = ''; }}>
<aside data-window-content class="panel inspector" aria-label="Machine inspector">
					{#if selected === 'intake'}
						<section data-section class="policy-help">
						<HelpTip label="Scheduling policy" text="A preview takes one worker-second. HD takes four. A worker finishes its current job before taking the next one." />
						<select aria-label="Scheduling policy" data-teach="render-policy" value={policy}
							disabled={run || measuring || guided && phase !== 'priority'}
							onchange={event => changePolicy(event.currentTarget.value)}>
							{#each policies as option}<option>{option}</option>{/each}
						</select>
						</section>
						<p>{scene.queue(intake)} jobs queued · {workers} connected workers · ${snap.lease}/hr</p>
						{#if opening?.activeHd.length}<p>HD work active at opening · films {opening.activeHd.join(', ')}</p>{/if}
						{#if !guided}
							{#if snap.checkpoint && !snap.done && workers}<button onclick={skip}>Finish batch</button>{/if}
							<PracticeTraffic roles={['Film uploader']} send={(_role, count) => farm.testTraffic(count)} />
							<details>
								<summary>Film slate</summary>
								<ul>{#each snap.jobs as job}
									<li>Film {job.upload} · {job.type} · {job.done !== null ? 'Ready' : job.worker !== null ? 'Rendering' : 'Queued'}</li>
								{/each}</ul>
							</details>
						{/if}
					{:else}
						<p>{scene.condition(selected) || (board.links.some(wire => wire[1] === selected) ? 'Connected · Idle' : 'Disconnected')}</p>
						{#if (!guided || phase === 'priority') && canWire}<button onclick={() => {
							const index = slots.findIndex((_slot, i) => selected === 'worker-' + i);
							if (index >= 0) editSlot(index, 'empty');
							selected = '';
						}}>Remove worker</button>{/if}
					{/if}
				</aside>
</GameWindow>
			{/if}
		</WorkshopFloor>
	<GameWindow open={history} title="Run history" icon="Clock3" dismiss={() => { history = false; }}>
		<ScenarioScorecard scenario={scoreId} stage="opening" />
		{#if hasArchivedClose}<ScenarioScorecard scenario={scoreId} stage="batch close" />{/if}
	</GameWindow>
	<MeasurementResult open={panel === 'Results' && lastOpening} card={resultCard}
		subtitle="Festival opening · 6 s" celebrate={phase === 'review' || completionPending} dismiss={closeTrend}>
		{#snippet actions()}
			{#if workshop && opening?.activeHd.length}
				<p>HD running at opening · films {opening.activeHd.join(', ')}.</p>
			{/if}
		{/snippet}
		{#if !workshop && snap.checkpoint}
			{#if !workers}<p><strong>Next step</strong><br />Open Build to place an FFmpeg worker and connect the upload intake to it.</p>{/if}
			<p>{snap.done ? 'Batch finished in ' + snap.time + ' s.' : (16 - snap.previews - snap.hd) + ' jobs outstanding.'}</p>
		{/if}
	</MeasurementResult>
</div>
<GameWindow open={scenarioComplete} title="Scenario complete" subtitle={title} icon="Check" tone="success"
	size="compact" dismiss={() => { scenarioComplete = false; }}>
	<p>All eight previews were ready at opening within the lease limit. You can stay to finish the HD batch.</p>
	{#snippet footer()}
		<a class="primary" href={tierDesk(scenario.difficulty)}>Return to scenarios</a>
	{/snippet}
</GameWindow>

{#if workshop}
	<WorkshopLessonWindow id={workshop.id}
		ready={loaded && !run && !measuring && !history && panel !== 'Results'} finished={phase !== 'baseline' || !!baseline}
		reset={lessonReset} bind:paused={lessonPaused} focus={() => guide?.selector} />
{/if}
{#if guide && !lessonPaused}<TutorialPrompt message={guide} act={() => {}} reveal />{/if}
{#if workshop}<WorkshopComplete open={phase === 'review' && panel !== 'Results' && !completionDismissed} {title}
	summary="All eight previews were ready at opening. Your render comparison is saved."
	dismiss={() => { completionDismissed = true; phase = 'free'; }} />{/if}

<style>
	.policy-help { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
</style>
