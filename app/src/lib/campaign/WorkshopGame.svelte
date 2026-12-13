<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import GameShell from '../ui/GameShell.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import WorkshopFloor from './WorkshopFloor.svelte';
	import MeasurementResult from '../measure/MeasurementResult.svelte';
	import { campaignFrames } from './measure';
	import type { RunRecorder } from '../measure/run';
	import { isConnectionReadings, type ConnectionReading } from '../factory/connection-pool';
	import type MapView from '../factory/Map.svelte';
	import MachineBadge from '../factory/MachineBadge.svelte';
	import TutorialPrompt from '../factory/TutorialPrompt.svelte';
	import { measureStep, type WorkshopStep } from './workshop-guide';
	import { currentObjectiveIndex, guidedScripts, notQuite, type GuideContext, type ObjectiveStep, type ScriptedObjective, type StoryPage } from './guided-scripts';
	import ObjectivePanel from './ObjectivePanel.svelte';
	import StoryWindow from './StoryWindow.svelte';
	import {
		footprintOccupied,
		nearestOpenTile,
		type Machine,
		type Connection,
		type CableRims,
	} from '../factory/topology';
	import { goalReading, readScorecards, recordScorecard, type Scorecard } from '../factory/scorecard';
	import { tierDesk } from './availability';
	import { chapterHref, lessonHref, type Chapter } from './chapters';
	import {
		chapterKey, rememberChapter, passedChapterWorkloads, nextChapterWorkload, workloadPassKey,
	} from './chapter-progress';
	import LearningLab from './LearningLab.svelte';
	import { lessons, lessonHandoffs } from './learning-lab';
	import { page } from '$app/state';
	import { goto, replaceState } from '$app/navigation';
	import { read, write, remove } from './progress';
	import { score, type Tier } from './runtime';
	import { PaceClock } from '../game/pace';
	import type { LiveModel } from '../ui/pace-loop';
	import { carryOn, installedMission, installedWorkloadVariant } from './workshop-run';
	import { cacheWriteChoices, starterInstallation } from './workshop-design';
	import { inspectorSettings, setInspectorField, resetSavedSetting, workshopTools } from './inspector-profiles';
	import { isLabWorkload } from './lab-profiles';
	import {
		attach,
		cableDrop,
		cacheModeOf,
		dropOnCable,
		equipment,
		install,
		installSqlite,
		lease,
		portsMatch,
		validInstallation,
		type Installation,
		type Tool,
	} from './equipment';
	import { pixelDensity } from '../factory/pixel-density';
	import '../../routes/factory.css';

	let { chapter, id, tier }: { chapter: Chapter; id: string; tier: Tier } = $props();
	let board = $state<Installation>(untrack(() => starterInstallation(chapter, id)));
	const starterLevels = untrack(() => new Map(board.nodes.map(node => [node.id, node.level])));
	let lessonOpen = $state(false);
	let lessonRead = $state(false);
	let briefSeen = $state(false);
	let guiding = $state(false);
	// Guided levels replace the brief and lesson with story pages and a granular objective list.
	const script = $derived(guidedScripts[id]);
	let storyPages = $state.raw<StoryPage[]>();
	let storyDone: (() => void) | undefined;
	let lookStartedAt = $state(0),
		cameraMoved = $state(false),
		looked = $state(false);
	const guideKey = (part: string) => 'guide:v1:' + id + ':' + part;
	let edited = $state(false);
	let closedAfterEdit = $state(false);
	let ready = $state(false),
		map = $state<MapView>(),
		shell = $state<GameShell>();
	let running = $state(false),
		speed = $state(1),
		paletteOpen = $state(false),
		resultOpen = $state(false);
	let measuring = $state(false),
		revision = $state(0),
		selected = $state(''),
		notice = $state(''),
		placing = $state<Tool | null>(null);
	let moduleOpen = $state(false);
	let inspectorBody = $state<HTMLDivElement>();
	let workOpen = $state(false),
		passed = $state<string[]>([]),
		target = $state('');
	let report = $state.raw<Scorecard>(),
		evidence = $state.raw<ReturnType<typeof score>['evidence']>();
	let practice = $state.raw<ReturnType<ReturnType<typeof installedMission>['start']>>();
	/** The simulated time the floor shows. Read every frame by the renderer, so it is not reactive. */
	const pace = new PaceClock();
	/** Where the playhead stays when an edit replaces the run. Without it the playhead goes to the new run's time. */
	let keepPlayhead: number | undefined;
	$effect(() => {
		const run = practice;
		untrack(() => {
			// A measurement's playhead belongs to the shell's loop.
			if (!measuring) pace.reset(keepPlayhead ?? run?.time ?? 0);
			keepPlayhead = undefined;
		});
	});
	$effect(() => {
		const offered = practice?.speeds;
		if (offered && !offered.includes(speed)) untrack(() => (speed = offered[0]));
	});
	let resumeAt = $state(0),
		activeAt = 0,
		previous = $state.raw<Installation>();
	const current = $derived(board.nodes.find((n) => n.id === selected));
	const settings = $derived(current && inspectorSettings(id, tier, current, board, starterLevels.get(current.id)));
	const destinations = $derived(current ? board.nodes.filter(node =>
		node.id !== current.id && portsMatch(current.tool, node.tool) &&
		// A cable in either direction already joins the pair; a second one back would only form a loop.
		!board.links.some(([from, to]) => (from === current.id && to === node.id) || (from === node.id && to === current.id))) : []);
	function machineName(id: string) {
		const node = board.nodes.find(node => node.id === id);
		if (!node) return id;
		return board.nodes.some(peer => peer.id !== id && peer.label === node.label)
			? node.label + ' · ' + id
			: node.label;
	}
	const variant = $derived(installedWorkloadVariant(id));
	let workloadChoice = $state<string>();
	const graded = $derived(!variant || !workloadChoice || variant.graded === workloadChoice);
	const replayKey = $derived(graded ? '' : ':replay:' + encodeURIComponent(workloadChoice ?? ''));
	const mission = $derived(installedMission(id, board, workloadChoice));
	const measurementVersion = $derived(mission.measurementVersion ?? 1);
	const gradingVersion = $derived(mission.gradingVersion ?? 1);
	const palette = $derived(workshopTools(id, tier));
	const designKey = $derived(chapterKey(chapter) + (chapter.separateBoards ? ':' + id : '') + ':design');
	const runKey = $derived('workload:v1:' + id + ':running' + replayKey);
	const scoreId = $derived('workshop:' + id + replayKey);
	const variantKey = $derived('workload:v1:' + id + ':variant');
	// Lab workloads use the fixed-tool format: curated controls, practice-gated variants and a trade-off summary.
	const lab = $derived(isLabWorkload(id));
	const lessonKey = $derived('lesson:v1:' + id + ':read');
	const step = $derived.by((): WorkshopStep | undefined => {
		if (resumeAt) return measureStep('Select Measure to resume the paused run at ' + resumeAt / 1000 + ' s.');
		if (!guiding) return;
		if (script) return objective && scriptedStep(objective);
		if (lab) {
			if (edited) return closedAfterEdit ? measureStep('Measure this design when you are ready to test the customer promises.') : undefined;
		} else if (edited) return measureStep('When your changes are ready, select Measure to check the customer goals.');
		const handoff = lessonHandoffs[id];
		if (!handoff) return measureStep();
		const text = lab ? 'Inspect the installed controls and choose a design to measure.' : lessons[id]?.transfer ?? 'Set bandwidth and send slots on Public fiber, then server slots and CPU threads on Node.js.';
		const station = board.nodes.find(node => node.tool === handoff.tool || node.tool === handoff.alternative);
		if (!station) return { kind: 'build', tool: handoff.tool, text: 'Open Build to add ' + equipment[handoff.tool].name + '.' };
		return {
			kind: 'inspect', station, text,
			point: handoff.field && inspectorSettings(id, tier, station, board, starterLevels.get(station.id))
				.editable.some(field => field.key === handoff.field) ? 'policy:' + handoff.field : 'connections',
		};
	});
	const inspectorStep = $derived(step?.kind === 'inspect' && step.station.id === selected ? step : undefined);
	// The objective panel already says what to do, so the inspector only outlines the control to change
	// instead of covering its contents with a "Next step" callout.
	$effect(() => {
		const point = inspectorStep?.point, body = inspectorBody;
		if (!point || !body) return;
		const target = body.querySelector<HTMLElement>('[data-guide-point="' + CSS.escape(point) + '"]');
		target?.classList.add('guide-target');
		return () => target?.classList.remove('guide-target');
	});
	const floorPrompt = $derived.by(() => {
		if (!step || lessonOpen || resultOpen || workOpen || measuring || selected || paletteOpen || moduleOpen) return;
		if (placing) return { selector: '[data-guide-point="place"]', text: 'Place ' + equipment[placing].name + ' on the floor.' };
		if (step.kind === 'build') return { selector: '[data-teach="build"]', text: step.text };
		if (step.kind === 'measure') return { selector: '[data-teach="run-forecast"]', text: step.text };
		return { selector: '[data-id="' + CSS.escape(step.station.id) + '"]', text: 'Open ' + step.station.label + '. ' + step.text };
	});
	const guideMetrics = $derived<Readonly<Record<string, number>>>(graded && report && (report.version ?? 1) === gradingVersion
		? Object.fromEntries(report.rows.flatMap(row => typeof row.value === 'number' ? [[row.id, row.value]] : [])) : {});
	// The board behind the latest graded run, so an objective can tell which design that run tested.
	let measuredBoard = $state.raw<Installation>();
	// Stations opened while they had readings to show, for objectives about reading the evidence.
	let inspected = $state.raw<readonly string[]>([]);
	// Answers to the script's choice objectives, by objective id, and the explanation for the latest wrong pick.
	let answers = $state.raw<Readonly<Record<string, number>>>({});
	let choiceFeedback = $state('');
	/** Each database's reading at the busiest second of the last Measure, kept after Simulate resumes. */
	let measuredPeaks = $state.raw<Readonly<Record<string, ConnectionReading>>>({});
	const peaksKey = $derived(scoreId + ':database-peaks');
	const guideContext = $derived<GuideContext>({
		board, looked, passed: graded && report?.passed === true && (report.version ?? 1) === gradingVersion,
		metrics: guideMetrics, measured: Object.keys(guideMetrics).length ? measuredBoard : undefined, inspected, answers,
	});
	const objectiveIndex = $derived(script ? currentObjectiveIndex(script, guideContext) : -1);
	/** "Not quite" pages for a failed run, shown once the result closes. */
	let coaching = $state.raw<StoryPage[]>();
	const doneObjectives = () => script?.objectives.map(o => o.done(guideContext)) ?? [];
	const objective = $derived(script && objectiveIndex >= 0 ? script.objectives[objectiveIndex] : undefined);
	const objectiveSteps = $derived<ObjectiveStep[]>(script?.objectives.map((o, i) => ({
		title: o.title,
		state: objectiveIndex < 0 || i < objectiveIndex ? 'done' : i === objectiveIndex ? 'current' : 'todo',
	})) ?? []);
	function scriptedStep(o: ScriptedObjective): WorkshopStep | undefined {
		const cue = o.cue;
		if (cue.kind === 'look' || cue.kind === 'choice') return;
		if (cue.kind === 'measure') return measureStep(o.detail);
		if (cue.kind === 'build') return { kind: 'build', tool: cue.tool, text: o.detail };
		const station = cue.station(board);
		return station && { kind: 'inspect', station, point: cue.point, text: o.detail };
	}
	function showStory(pages: StoryPage[], after?: () => void) {
		close();
		storyPages = pages;
		storyDone = after;
	}
	function finishStory() {
		const after = storyDone;
		storyPages = storyDone = undefined;
		after?.();
		void revealStep();
	}
	function finishLooking() {
		looked = true;
		write(guideKey('looked'), '1');
	}
	function isAnswers(value: unknown): value is Record<string, number> {
		return typeof value === 'object' && value !== null && !Array.isArray(value)
			&& Object.values(value).every(answer => Number.isInteger(answer));
	}
	/** The player picks option `pick` for choice objective `o`: the right one is kept, a wrong one is explained. */
	function choose(o: ScriptedObjective, pick: number) {
		if (o.cue.kind !== 'choice') return;
		if (pick !== o.cue.answer) {
			choiceFeedback = o.cue.explain[pick] ?? '';
			return;
		}
		choiceFeedback = '';
		notice = o.cue.explain[pick] ?? '';
		answers = { ...answers, [o.id]: pick };
		write(guideKey('answers'), JSON.stringify(answers));
	}
	// Looking around completes once the player has moved the camera and spent a few seconds on the board.
	$effect(() => {
		if (objective?.cue.kind === 'look' && guiding && !storyPages && !lookStartedAt) lookStartedAt = Date.now();
	});
	$effect(() => {
		if (looked || !cameraMoved || !lookStartedAt) return;
		const timer = setTimeout(finishLooking, Math.max(0, lookStartedAt + 4000 - Date.now()));
		return () => clearTimeout(timer);
	});
	// Show an objective's story pages once, when it first becomes current; otherwise point at its control.
	let revealedObjective = '';
	$effect(() => {
		const o = objective;
		if (!o || !guiding || storyPages || measuring || resultOpen) return;
		const pages = coaching;
		if (pages) {
			untrack(() => showStory(pages, () => { coaching = undefined; }));
			revealedObjective = o.id;
		} else if (o.intro && read(guideKey('intro:' + o.id)) !== '1') {
			untrack(() => showStory(o.intro!, () => write(guideKey('intro:' + o.id), '1')));
			revealedObjective = o.id;
		} else if (revealedObjective !== o.id) {
			revealedObjective = o.id;
			// Leave an open inspector alone before Measure: the player may still be adjusting a second setting.
			choiceFeedback = '';
			if (o.cue.kind !== 'look' && o.cue.kind !== 'choice' && !(o.cue.kind === 'measure' && untrack(() => selected))) void untrack(revealStep);
		}
	});
	function openLesson() {
		close();
		if (script) showStory(script.lesson);
		else {
			briefSeen = true;
			lessonOpen = true;
		}
	}
	$effect(() => {
		if (!notice) return;
		const timer = setTimeout(() => { notice = ''; }, 8000);
		return () => clearTimeout(timer);
	});
	const goals = (metrics: Readonly<Record<string, number>>) =>
		mission.targets.map((t) =>
			goalReading(
				t.metric,
				id === 'cache-eviction' && t.metric === 'Cache hits' ? 'Featured-last cache hits' : t.metric,
				Number.isFinite(metrics[t.metric]) ? metrics[t.metric] : null,
				t.threshold,
				t.metric.includes('%') ? '%' : t.metric.includes('$/hr') ? '$/hr' : 'count',
				t.maximum,
			),
		);
	$effect(() => {
		if (!script || !selected || inspected.includes(selected) || !(measuredPeaks[selected] ?? scene.connections(selected))?.database) return;
		inspected = [...inspected, selected];
		write(guideKey('inspected'), inspected.join(','));
	});
	const scene = $derived.by(() => {
		revision;
		const f = practice?.floor();
		return {
			flow: f?.flow ?? new Map<string, number>(),
			replyFlow: f?.replyFlow ?? new Map<string, number>(),
			traffic: f?.traffic,
			clock: pace,
			queue: (n: Machine) => f?.queue(n) ?? 0,
			condition: (key: string) => f?.condition(key) ?? '',
			cache: (key: string) => f?.cache?.(key),
			connections: (key: string) => f?.connections?.(key),
			slots: (key: string) => f?.slots?.(key),
			tracksConnections: !!f?.connections,
			connectionIssue,
			cableNote,
		};
	});
	const clock = $derived.by(() => {
		revision;
		// Slow web levels advance a few simulated ms per real second, so their clock shows milliseconds.
		return (Math.min(pace.playhead, practice?.time ?? 0) / 1000).toFixed((practice?.pace ?? 1) < 0.1 ? 3 : 2) + ' s';
	});
	function cableNote(a: string, b: string) {
		const from = board.nodes.find((n) => n.id === a);
		if (!from || cacheModeOf(from.tool) !== 'cache-aside') return '';
		if (cacheWriteChoices[from.settings.writes as keyof typeof cacheWriteChoices] === 'behind')
			return from.label + ' writes the edits it accepted to the database over this cable. Reads still miss through the app.';
		return from.label + ' does not fetch from a database on its own, so this cable carries no traffic. On a miss, the app queries the database itself.';
	}
	function connectionIssue(a: string, b: string) {
		const from = board.nodes.find((n) => n.id === a),
			to = board.nodes.find((n) => n.id === b);
		if (!from || !to) return 'Missing equipment';
		if (a === b) return 'Choose a different machine.';
		return portsMatch(from.tool, to.tool)
			? ''
			: from.label + ' cannot send its output to ' + to.label + '.';
	}
	async function revealStep() {
		const nextStep = step;
		if (!nextStep) return;
		if (nextStep.kind !== 'inspect') {
			selected = '';
			await tick();
			if (nextStep.kind === 'build') document.querySelector<HTMLElement>('[data-teach="build"]')?.focus();
			else measureButton()?.focus();
			return;
		}
		const station = nextStep.station.id;
		await tick();
		map?.focusNode(station);
		target = '';
		selected = station;
		await tick();
		focusInspectorPoint();
	}
	function focusInspectorPoint() {
		if (!inspectorStep) return;
		inspectorBody?.querySelector<HTMLElement>('[data-guide-point="' + CSS.escape(inspectorStep.point) + '"]')?.focus();
	}
	async function focusAfterBoardAction() {
		await tick();
		if (step?.kind === 'measure') {
			const button = selected ? inspectorBody?.closest('dialog')?.querySelector<HTMLElement>('[data-teach="close-workshop-inspector"]') : measureButton();
			button?.focus();
		} else focusInspectorPoint();
	}
	function measureButton() {
		return document.querySelector<HTMLButtonElement>('[data-teach="run-forecast"]');
	}
	function startGoalFromLesson() {
		write(lessonKey, '1');
		lessonRead = true;
		exitLesson();
		if (!briefSeen) {
			openBrief();
			return;
		}
		startGoal();
	}
	async function closeInspector() {
		const machine = selected;
		closedAfterEdit = edited;
		selected = '';
		target = '';
		await tick();
		if (step?.kind === 'measure') measureButton()?.focus();
		else if (step?.kind === 'inspect') map?.focusNode(step.station.id);
		else if (step?.kind === 'build') document.querySelector<HTMLElement>('[data-teach="build"]')?.focus();
		else if (!selected && machine) map?.focusNode(machine);
	}
	function openBrief() {
		briefSeen = true;
		shell?.openScenario();
	}
	function exitLesson() {
		lessonOpen = false;
		if (page.url.searchParams.has('lesson')) {
			const url = new URL(page.url);
			url.searchParams.delete('lesson');
			replaceState(url, page.state);
		}
	}
	function resetClock() {
		practice = mission.start({}, 7143);
		revision++;
	}
	function changeWorkload(value: string) {
		if (!variant?.choices.includes(value) || measuring) return;
		remove(runKey);
		resumeAt = activeAt = 0;
		workloadChoice = value;
		write(variantKey, value);
		report = readScorecards(scoreId)[0];
		evidence = readEvidence();
		resetClock();
	}
	function readEvidence(): typeof evidence {
		try {
			return JSON.parse(read(scoreId + ':evidence') ?? '[]');
		} catch {
			return [];
		}
	}
	function startGoal() {
		guiding = true;
		if (!lab || step?.kind !== 'inspect') void revealStep();
		else void tick().then(() => { if (step?.kind === 'inspect') map?.focusNode(step.station.id); });
	}
	function retryFromResult() {
		resultOpen = false;
		closedAfterEdit = false;
		edited = false;
		startGoal();
	}
	function edit(action: () => void) {
		if (measuring) return;
		previous = $state.snapshot(board);
		action();
		edited = true;
		closedAfterEdit = false;
		// A fresh measurement sees the complete edit, including the placement or removed cable.
		board = { ...board };
		write(designKey, JSON.stringify(board));
		remove(runKey);
		resumeAt = 0;
		activeAt = 0;
		// Simulate keeps playing through edits: the new design carries on from the moment the floor was showing.
		const next = carryOn(installedMission(id, board, workloadChoice), practice, pace.playhead);
		keepPlayhead = Math.min(pace.playhead, next.time);
		practice = next;
		revision++;
	}
	function put(x: number, y: number, cable?: Connection) {
		const tool = placing;
		if (!tool || footprintOccupied(board, { x, y })) return;
		const addingTeachingStation = step?.kind === 'build' && step.tool === tool;
		edit(() => {
			const node = install(board, tool, x, y);
			if (cable) dropOnCable(board, node, cable);
			selected = node.id;
		});
		if (addingTeachingStation && !lab) edited = false;
		placing = null;
		map?.resetTool();
		if (step?.kind === 'inspect' && step.station.id !== selected) void revealStep();
		else if (guiding) void focusAfterBoardAction();
	}
	function wire(a: string, b: string, replace?: Connection, rims?: CableRims) {
		const from = board.nodes.find((n) => n.id === a),
			to = board.nodes.find((n) => n.id === b);
		if (!from || !to) return;
		const issue = connectionIssue(a, b);
		if (issue) {
			notice = issue;
			return;
		}
		const existing = board.links.find(([x, y]) => x === a && y === b);
		if (existing && existing !== replace) return;
		edit(() => {
			if (replace) board.links = board.links.filter((link) => link !== replace);
			if (attach(board, from, to) && rims) board.links[board.links.length - 1][4] = rims;
		});
		notice = '';
		target = '';
		map?.resetTool();
		if (step?.kind === 'inspect' && step.station.id !== selected) void revealStep();
		else if (guiding) void focusAfterBoardAction();
	}
	async function chooseDestination(value: string) {
		target = value;
		if (inspectorStep?.point === 'connect') {
			await tick();
			focusInspectorPoint();
		}
	}
	function disconnect(a: string, b: string) {
		edit(() => {
			board.links = board.links.filter(([from, to]) => from !== a || to !== b);
		});
	}
	function close() {
		selected = '';
		paletteOpen = resultOpen = workOpen = moduleOpen = false;
		placing = null;
		map?.resetTool();
	}
	function* measure(_opener: HTMLButtonElement, recorder: RunRecorder) {
		const design = $state.snapshot(board),
			contract = installedMission(id, design, workloadChoice);
		const run = contract.start({}, 7143);
		const resume = resumeAt;
		resumeAt = 0;
		measuring = true;
		running = false;
		recorder.log.seed = 7143;
		practice = run;
		coaching = undefined;
		const doneBefore = doneObjectives();
		try {
			// The goal meters are read where the journal samples the run, not on every interval.
			let live = goals(run.snapshot());
			for (const sample of campaignFrames(contract, run, resume || undefined)) {
				activeAt = run.time;
				if (run.time <= resume) {
					recorder.record(sample);
					continue;
				}
				if (sample.metrics) live = goals(sample.metrics);
				yield { ...sample, goals: live };
			}
			const result = score(contract, run);
			recorder.log.cases[0].passed = result.passed;
			report = {
				scenario: scoreId,
				version: contract.gradingVersion ?? 1,
				workload: contract.title,
				design: design.nodes.length + ' installations · $' + lease(design) + '/hr',
				passed: result.passed,
				log: recorder.log,
				summary: { goals: goals(result.metrics) },
				rows: Object.entries(result.metrics).map(([label, value]) => ({
					id: label,
					label: label.endsWith(' (ms)') ? label.slice(0, -5) : label,
					value: Number(value.toFixed(2)),
					unit: label.endsWith(' (ms)') ? 'ms' : undefined,
				})),
			};
			evidence = result.evidence;
			recordScorecard(report);
			const floor = run.floor?.();
			measuredPeaks = Object.fromEntries(design.nodes.flatMap(node => {
				const reading = (node.kind === 'primary' || node.kind === 'replica') ? floor?.connections?.(node.id) : undefined;
				return reading?.database ? [[node.id, reading]] : [];
			}));
			write(peaksKey, JSON.stringify(measuredPeaks));
			if (graded) {
				measuredBoard = design;
				write(guideKey('measured'), JSON.stringify(design));
			}
			if (graded && variant) write('practice:v' + gradingVersion + ':' + id, '1');
			write(scoreId + ':evidence', JSON.stringify(evidence ?? []));
			// A failed run that completed no objective was a real attempt: explain what went wrong.
			if (script && graded && !result.passed && doneObjectives().every((done, i) => done === doneBefore[i] || !done))
				coaching = script.coach?.(guideContext) ?? notQuite(missedGoal?.label);
			if (graded && result.passed) {
				write(workloadPassKey(id), '1');
				passed = [...new Set([...passed, id])];
			}
			activeAt = 0;
			remove(runKey);
			resultOpen = true;
		} finally {
			measuring = false;
		}
	}
	onMount(() => {
		const saved = read(designKey);
		const savedVariant = read(variantKey);
		if (savedVariant && variant?.choices.includes(savedVariant) && (!lab || read('practice:v' + gradingVersion + ':' + id))) workloadChoice = savedVariant;
		try {
			const data = JSON.parse(saved ?? 'null');
			if (validInstallation(data, tier)) board = data;
			else if (saved) notice = 'The saved board could not be restored. This chapter opened its starter board.';
			const pending = JSON.parse(read(runKey) ?? 'null');
			if (pending && pending.version !== measurementVersion) {
				remove(runKey);
				notice = 'This workload changed. Measure your saved installation to start a fresh run.';
			} else if (pending?.design === JSON.stringify(board) && Number.isInteger(pending.time)) {
				const replay = installedMission(id, board, workloadChoice).start({}, 7143);
				if (pending.time > 0 && pending.time < replay.duration && pending.time % replay.interval === 0) {
					resumeAt = pending.time;
				}
			}
			evidence = readEvidence();
		} catch {
			notice = 'This chapter opened its starter board.';
		}
		report = readScorecards(scoreId)[0];
		passed = passedChapterWorkloads(chapter);
		lessonRead = read(lessonKey) === '1';
		try {
			const measuredDesign: unknown = JSON.parse(read(guideKey('measured')) ?? 'null');
			if (validInstallation(measuredDesign, tier)) measuredBoard = measuredDesign;
		} catch { measuredBoard = undefined; }
		inspected = (read(guideKey('inspected')) ?? '').split(',').filter(Boolean);
		try {
			const saved: unknown = JSON.parse(read(guideKey('answers')) ?? '{}');
			answers = isAnswers(saved) ? saved : {};
		} catch { answers = {}; }
		try {
			const peaks: unknown = JSON.parse(read(peaksKey) ?? '{}');
			if (isConnectionReadings(peaks)) measuredPeaks = peaks;
		} catch { measuredPeaks = {}; }
		rememberChapter(chapter, id);
		resetClock();
		if (resumeAt) practice?.advanceTo(resumeAt);
		ready = true;
		// Simulate mode always plays by default. A saved, paused measurement resumes separately through Measure.
		running = true;
		if (script) {
			briefSeen = lessonRead = true;
			looked = read(guideKey('looked')) === '1';
			if (page.url.searchParams.get('lesson') === '1') {
				guiding = true;
				showStory(script.lesson);
			} else if (read(guideKey('opening')) === '1') guiding = true;
			else showStory(script.opening, () => {
				write(guideKey('opening'), '1');
				guiding = true;
			});
		} else if (page.url.searchParams.get('lesson') === '1' && lessons[id]) lessonOpen = true;
		else openBrief();
		function saveBoundary() {
			if (activeAt) write(runKey, JSON.stringify({ version: measurementVersion, design: JSON.stringify(board), time: activeAt }));
		}
		window.addEventListener('pagehide', saveBoundary);
		return () => {
			saveBoundary();
			window.removeEventListener('pagehide', saveBoundary);
		};
	});
	/** The floor between measurements. The shell's loop plays it, and plays a measurement in its place on the same clock. */
	const live: LiveModel = {
		active: () => running && !measuring && !!practice,
		pace: () => practice?.pace ?? 1,
		traffic: () => practice?.floor()?.traffic,
		now: () => practice?.time ?? 0,
		advance(target) {
			let run = practice!;
			// Replay from the start once the floor has shown the end of the run.
			if (run.done && pace.playhead >= run.time) {
				run = practice = mission.start({}, 7143);
				pace.reset(0);
				return 0;
			}
			while (!run.done && run.time < target) run.step();
			return run.time;
		},
		changed: () => revision++,
	};
	const goalIndex = $derived(chapter.workloads.indexOf(id) + 1);
	const goalNumber = $derived('Goal ' + goalIndex + ' of ' + chapter.workloads.length);
	const goalSubtitle = $derived(chapter.workloads.length === 1 ? tier :
		(chapter.title === mission.title ? goalNumber : chapter.title + ' · ' + goalNumber));
	const next = $derived(nextChapterWorkload(chapter, id, passed));
	const complete = $derived(graded && report?.passed === true && !next);
	const resultTitle = $derived(!graded ? 'Practice replay' : complete ? 'Scenario complete' : report?.passed ? 'Goal complete' : 'Goals missed');
	const missedGoal = $derived(report?.summary?.goals.find(goal => goal.met !== true));
	const issueIndex = $derived(evidence?.findIndex(table => !!table.issue) ?? -1);
	const tradeoffs = $derived(lab && report?.passed
		? (mission.observations ?? []).filter(metric => !mission.targets.some(target => target.metric === metric))
			.flatMap(metric => report?.rows.find(row => row.id === metric) ?? []).slice(0, 3)
		: []);
</script>

<div class="game-session" use:pixelDensity>
	<GameShell
		bind:this={shell}
		title={mission.title}
		mode={goalSubtitle}
		state={running ? 'Simulating' : 'Paused'}
		objective={mission.objective}
		time={clock}
		bind:running
		resumeAfterMeasure
		bind:speed
		speeds={practice?.speeds}
		bind:paletteOpen
		notification={notice}
		controls="Place equipment, connect its ports, and inspect a machine to change its policies. Measure to check the customer promises."
		{measure}
		{live}
		clock={pace}
		measureClock={() => practice?.time}
		measureDisabled={!ready}
		onMeasureStart={close}
		onMenuOpen={close}
		onBriefDismiss={() => { guiding = true; }}
		startBuilding={startGoal}
		lease={chapter.id === 'request-path' ? undefined : '$' + lease(board) + '/hr'}
		factoryDock={{
			map,
			workshop: mission,
			learn: script || lessons[id] ? openLesson : undefined,
			lessonTried: lessonRead,
			build: () => {
				selected = '';
				placing = null;
				paletteOpen = !paletteOpen;
			},
			result: report
				? () => {
						resultOpen = true;
					}
				: undefined,
			undo: previous
				? () => {
						const restore = previous!;
						edit(() => {
							board = restore;
						});
						previous = undefined;
					}
				: undefined,
		}}
	>
		{#snippet workloadSettings()}
			{#if variant && (!lab || report || !graded)}
				<label class="policy">
					{variant.label}
					<select aria-label={variant.label} value={workloadChoice ?? variant.graded}
						onchange={(event) => changeWorkload(event.currentTarget.value)}>
						{#each variant.choices as choice (choice)}
							<option value={choice}>{choice}{choice === variant.graded ? ' · Graded goal' : ' · Practice replay'}</option>
						{/each}
					</select>
				</label>
				{#if !graded}<p>Practice uses your current design. Return to the graded workload to complete this goal.</p>{/if}
			{/if}
		{/snippet}
		{#snippet menuActions(closeMenu)}
			<button
				onclick={() => {
					closeMenu();
					workOpen = true;
				}}>Scenario goals</button
			>
		{/snippet}
	</GameShell>
	<WorkshopFloor
		bind:map
		floor={{
			board,
			sim: scene,
			revision,
			paused: !running && !measuring,
			speed,
			placing: placing ? equipment[placing].kind : null,
			placingArt: placing ? equipment[placing].art : undefined,
			placingLabel: placing ? equipment[placing].name : undefined,
			editable: ready && !measuring,
			wiring: !measuring,
			selected,
			inspect: (n) => {
				selected = n.id;
				target = '';
				if (guiding) void tick().then(focusInspectorPoint);
			},
			put,
			connect: wire,
			disconnect,
			move: (key, x, y) =>
				edit(() => {
					const n = board.nodes.find((n) => n.id === key);
					if (n) {
						n.x = x;
						n.y = y;
					}
				}),
			cableDrop: (cable, key) => {
				const tool = key ? board.nodes.find((n) => n.id === key)?.tool : placing;
				return tool ? cableDrop(board, tool, cable, key) : undefined;
			},
			dropOnCable: (key, cable) => {
				const n = board.nodes.find((n) => n.id === key);
				if (n && cableDrop(board, n.tool, cable, key)) edit(() => dropOnCable(board, n, cable));
			},
			cancel: () => {
				placing = null;
			},
			onCameraMove: () => {
				cameraMoved = true;
			},
		}}
	/>
	{#if ready}
		<ObjectivePanel
			heading={chapter.title + ' · ' + goalNumber}
			title={script ? objective?.title ?? 'All objectives complete' : mission.title}
			detail={script ? objective?.detail ?? script.complete : mission.objective}
			steps={objectiveSteps}
			openGoals={() => {
				close();
				workOpen = true;
			}}
		>
			{#snippet action()}
				{#if objective?.cue.kind === 'look'}
					<button class="secondary" onclick={finishLooking}>I’ve had a look</button>
				{:else if objective?.cue.kind === 'choice'}
					{@const current = objective}
					<div class="choices" role="group" aria-label={current.title}>
						{#each current.cue.kind === 'choice' ? current.cue.options : [] as option, i (i)}
							<button class="secondary" onclick={() => choose(current, i)}>{option}</button>
						{/each}
					</div>
					{#if choiceFeedback}<p class="choice-feedback" role="alert">{choiceFeedback}</p>{/if}
				{/if}
			{/snippet}
		</ObjectivePanel>
	{/if}
</div>
{#if storyPages}
	<StoryWindow pages={storyPages} subtitle={chapter.title} finish={finishStory} />
{/if}
{#if floorPrompt}
	<TutorialPrompt message={floorPrompt} act={() => {}} anchored reveal />
{/if}
<GameWindow
	icon="Boxes"
	open={workOpen}
	title={chapter.title}
	subtitle="Scenario goals"
	dismiss={() => {
		workOpen = false;
	}}
>
	<p>{chapter.brief}</p>

	<nav class="work-list" aria-label="Scenario goals">
		{#each chapter.workloads as w}
			{#if lessons[w]}<a
					href={lessonHref(chapterHref(chapter, w))}
					onclick={(e) => {
						if (w === id) {
							e.preventDefault();
							openLesson();
						}
					}}>Lesson · {lessons[w].title}</a
				>{/if}
			<a href={chapterHref(chapter, w)} aria-current={id === w ? 'page' : undefined}
				>{installedMission(w, board).title} {passed.includes(w) ? ' · Complete' : ''}</a
			>
		{/each}
	</nav>
</GameWindow>
<GameWindow
	open={paletteOpen}
	size="compact"
	compactHeader
	title="Build menu"
	floatingGuide
	guide={step?.kind === 'build' ? { selector: '[data-tool="' + step.tool + '"]', text: 'Choose ' + equipment[step.tool].name + ' to place it.' } : undefined}
	icon="Boxes"
	dismiss={() => {
		paletteOpen = false;
	}}
>
	<div class="tool-list">
		{#each palette as tool}
			<button
				data-tool={tool}
				onclick={() => {
					selected = '';
					paletteOpen = false;
					if (tool === 'sqlite') {
						// SQLite is a file inside an app server, not a building on the floor.
						// With one eligible server there is nothing to choose: install it there.
						const hosts = board.nodes.filter((n) => n.tool === 'app');
						const open = hosts.filter((n) => !n.modules?.some((m) => m.art === 'sqlite'));
						if (hosts.length && !open.length) {
							notice = 'SQLite is already installed on every application server.';
							return;
						}
						if (open.length === 1) {
							const host = open[0];
							edit(() => {
								installSqlite(host);
							});
							selected = host.id;
							notice = 'SQLite installed on ' + host.label + '.';
							return;
						}
						moduleOpen = true;
						return;
					}
					placing = tool;
					void tick().then(() => map?.focusPlacement());
				}}
			>
				<MachineBadge kind={equipment[tool].kind} art={equipment[tool].art} />{equipment[tool].name}<small
					>${tool === 'fiber' && board.nodes.some((n) => n.tool === 'fiber') ? 5 : equipment[tool].price}/hr</small
				>
			</button>
		{/each}
	</div>
</GameWindow>
<GameWindow
	open={moduleOpen}
	inspection
	title="Install SQLite"
	icon="Boxes"
	dismiss={() => {
		moduleOpen = false;
	}}
>
	<p>Choose the application that will own the database file.</p>
	{#each board.nodes.filter((n) => n.tool === 'app') as host}
		<button
			disabled={host.modules?.some((m) => m.art === 'sqlite')}
			onclick={() => {
				edit(() => {
					installSqlite(host);
				});
				moduleOpen = false;
				selected = host.id;
			}}>{host.label} · {host.id}</button
		>
	{:else}<p>Place an application server to host the file.</p>{/each}
</GameWindow>
{#if placing}
	<button
		class="place-open secondary"
		data-guide-point="place"
		onclick={() => {
			const point = nearestOpenTile(board, { x: 320, y: 365 });
			if (point) put(point.x, point.y);
			else notice = 'Choose an open tile on the board.';
		}}>Place {equipment[placing].name} on an open tile</button
	>
{/if}
{#if current && settings}
	<GameWindow open inspection bind:body={inspectorBody} title={current.label} icon="Scan" dismiss={closeInspector}
		closeTarget="close-workshop-inspector">
		{#if settings.editable.length}
			<h3>Settings</h3>
			{#each settings.editable as field (field.key)}
				<label class="policy">
					<span>{field.label}</span>
					<select
						data-policy={field.key}
						data-guide-point={'policy:' + field.key}
						aria-label={field.label}
						value={field.value}
						onchange={(event) => {
							const value = event.currentTarget.value;
							const guidedField = inspectorStep?.point === 'policy:' + field.key;
							edit(() => {
								if (current) setInspectorField(current, field, value);
							});
							if (guidedField) void focusAfterBoardAction();
						}}
					>
						{#if field.unavailable}
							<option disabled value={field.value}>{field.value} · unavailable for this workload</option>
						{/if}
						{#each field.choices as choice (choice.value)}
							<option value={choice.value}>{choice.label}</option>
						{/each}
					</select>
					{#if field.unavailable && current.tool === 'queue' && field.key === 'preferred'}
						<small>This workload has no jobs in the saved class.</small>
					{/if}
				</label>
			{/each}
		{/if}
		{#if settings.saved.length}
			<details class="saved-settings">
				<summary>Saved settings</summary>
				{#each settings.saved as setting (setting.key)}
					<div class="saved-setting">
						<span>{setting.label} · {setting.value}</span>
						<button class="secondary" aria-label={'Reset ' + setting.label} onclick={() => {
							edit(() => {
								if (current) resetSavedSetting(current, setting);
							});
						}}>Reset</button>
					</div>
				{/each}
			</details>
		{/if}
		{#if current.tool === 'cache'}
			{@const reading = scene.cache(current.id)}
			{@const lookups = reading ? reading.hits + reading.misses : 0}
			<h3>Cache lookups</h3>
			{#if reading && lookups}
				{@const ratio = reading.hits / lookups}
				<div class="cache-reading" role="img"
					aria-label={Math.round(ratio * 100) + '% hits: ' + reading.hits + ' hits and ' + reading.misses + ' misses in the last few seconds'}>
					<span class="cache-split"><i class="hit" style:width={ratio * 100 + '%'}></i><i class="miss"></i></span>
					<span class="cache-legend"><b class="hit">{reading.hits} hits</b><b class="miss">{reading.misses} misses</b><strong>{Math.round(ratio * 100)}%</strong></span>
				</div>
				<small class="cache-note">Last few seconds of reader traffic. A miss goes on to the database.</small>
			{:else}
				<small class="cache-note">{reading ? 'No lookups yet.' : 'Simulate or Measure to see how often Redis already has the page.'}</small>
			{/if}
			{#if cacheWriteChoices[current.settings.writes as keyof typeof cacheWriteChoices] === 'behind'}
				{@const unwritten = scene.condition(current.id).match(/^(\d+) edits? not yet/)?.[1]}
				<h3>Unwritten edits</h3>
				<small class="cache-note" class:refused={!!unwritten}>{unwritten
					? unwritten + (unwritten === '1' ? ' edit is' : ' edits are') + ' acknowledged but not yet in the database. If Redis goes down now, ' + (unwritten === '1' ? 'it is' : 'they are') + ' lost.'
					: 'Every edit Redis accepted has reached the database.'}</small>
			{/if}
		{/if}
		{#if scene.tracksConnections && (current.tool === 'pool' || current.kind === 'primary' || current.kind === 'replica')}
			{@const reading = scene.connections(current.id)}
			{@const pooler = current.tool === 'pool'}
			<h3>{pooler ? 'Server connections' : 'Database connections'}</h3>
			{#if reading && reading.limit}
				{@const open = Math.min(1, reading.opened / reading.limit)}
				{@const busy = Math.min(open, reading.busy / reading.limit)}
				<div class="connection-reading" role="img"
					aria-label={reading.busy + ' busy and ' + reading.opened + ' open of ' + reading.limit + (pooler ? ' server connections' : ' allowed connections')}>
					<span class="connection-bar" class:full={reading.opened >= reading.limit}>
						<i class="busy" style:width={busy * 100 + '%'}></i><i class="idle" style:width={(open - busy) * 100 + '%'}></i>
					</span>
					<span class="cache-legend">
						<b class="busy">{reading.busy} busy</b><b>{reading.opened} open</b>
						<strong>{reading.opened} / {reading.limit}</strong>
					</span>
				</div>
				{#if reading.refused}
					<small class="cache-note refused">Refused {reading.refused} new {reading.refused === 1 ? 'connection' : 'connections'} in the last few seconds: too many clients.</small>
				{:else}
					<small class="cache-note">{pooler
						? 'Connections PgBouncer holds open to the database. Clients share them and wait in line when all are busy.'
						: 'Connections stay open once a caller opens them. Each busy one is a database process competing for CPU.'}</small>
				{/if}
			{:else}
				<small class="cache-note">Simulate or Measure to see how many connections reach the database.</small>
			{/if}
		{/if}
		{#if current.kind === 'primary' || current.kind === 'replica'}
			{@const peak = measuredPeaks[current.id]}
			{@const live = scene.connections(current.id)}
			{@const showLive = !!live?.database && !(live.database.peak && peak)}
			{#if peak?.database}{@render databaseWork(peak, 'Last Measure · worst moment', true)}{/if}
			{#if showLive && live}{@render databaseWork(live, live.database?.peak ? 'This run · worst moment' : 'Database work right now', !peak?.database)}{/if}
			{#if peak?.database || showLive}
				<small class="cache-note">Low query speed means connections are in each other’s way. Every core busy at full speed, still behind, means too little capacity.</small>
			{/if}
		{/if}
		{#if current.modules?.some((m) => m.art === 'sqlite')}
			<button
				class="secondary"
				onclick={() => {
					edit(() => {
						if (current) current.modules = current.modules?.filter((m) => m.art !== 'sqlite');
					});
				}}>Remove local SQLite file</button
			>
		{/if}
		<h3 data-guide-point="connections" tabindex="-1">Connections</h3>
		{#each board.links.filter(([a, b]) => a === selected || b === selected) as [a, b]}
			<button class="secondary connection" onclick={() => disconnect(a, b)}>Disconnect {machineName(a)} → {machineName(b)}</button>
		{:else}
			<p>No cables attached.</p>
		{/each}
		{#if equipment[current.tool].outputs.length}
			{#if destinations.length}
				<label class="policy">
					Connect output to
					<select data-guide-point="destination" value={target} onchange={event => chooseDestination(event.currentTarget.value)}>
						<option value="">Choose equipment</option>
						{#each destinations as node (node.id)}<option value={node.id}>{node.label} · {node.id}</option>{/each}
					</select>
				</label>
				<button class="secondary" data-guide-point="connect" disabled={!destinations.some(node => node.id === target)}
					onclick={() => wire(selected, target)}>Connect</button>
			{:else}
				<p>{board.links.some(([from]) => from === selected)
					? 'All compatible destinations are connected.'
					: 'Add equipment with a compatible input to connect this output.'}</p>
			{/if}
		{/if}
		<button
			class="secondary"
			data-guide-point="remove"
			onclick={() => {
				const key = selected;
				edit(() => {
					board.nodes = board.nodes.filter((n) => n.id !== key);
					board.links = board.links.filter(([a, b]) => a !== key && b !== key);
				});
				selected = '';
			}}>Remove equipment</button
		>
	</GameWindow>
{/if}
{#snippet databaseWork(reading: ConnectionReading, title: string, guide: boolean)}
	{#if reading.database}
		{@const work = reading.database.activity}
		{@const coresBusy = Math.round(work.coresBusy * reading.database.cores / 100)}
		<h3>{title}</h3>
		<dl class="database-work" data-guide-point={guide ? 'readings' : undefined} tabindex="-1">
			<dt>Busy connections</dt>
			<dd class:warn={reading.busy > reading.database.efficient}>{reading.busy} · runs best up to {reading.database.efficient}</dd>
			<dt>Query speed</dt>
			<dd class:warn={work.speed < 95}>{work.speed}% of full speed</dd>
			<dt>Cores busy</dt>
			<dd class:warn={coresBusy >= reading.database.cores}>{coresBusy} of {reading.database.cores}</dd>
			<dt>Queries</dt>
			<dd class:warn={work.answered < work.asked * 0.95}>{work.answered}/s answered of {work.asked}/s asked</dd>
		</dl>
	{/if}
{/snippet}
{#if lessonOpen && lessons[id]}
	<LearningLab
		{id}
		chapterTitle={chapter.title} chapterId={lab ? chapter.id : undefined}
		playLabel={briefSeen ? 'Start goal' : 'View goal'}
		dismiss={() => {
			exitLesson();
			openBrief();
		}}
		play={startGoalFromLesson}
	/>
{/if}
<MeasurementResult
	open={resultOpen}
	title={resultTitle}
	subtitle={complete ? chapter.title : graded ? mission.title : (workloadChoice ?? mission.title)}
	card={report}
	closeLabel="Close results"
	dismissOnBackdrop={!complete}
	celebrate={graded && report?.passed}
	dismiss={() => {
		resultOpen = false;
		if (complete) void goto(tierDesk(tier));
		else if (graded && report?.passed === false) retryFromResult();
	}}
>
	{#snippet visual()}
		{#if complete && chapter.title !== mission.title}<h3>{mission.title}</h3>{/if}
		{#if lab && complete && chapter.workloads.length > 1}
			<ul aria-label="Completed scenario goals">
				{#each chapter.workloads as workload}
					<li>{installedMission(workload, board).title} · Complete</li>
				{/each}
			</ul>
		{/if}
	{/snippet}
	{#snippet actions()}
		{#if tradeoffs.length}
			<ul aria-label="Measured tradeoffs">{#each tradeoffs as row (row.id)}<li>{row.label} · {row.value}{row.unit ? ' ' + row.unit : ''}</li>{/each}</ul>
		{/if}
		{#if report?.passed === false}
			<section class="result-finding" aria-label="What happened">
				<p>{evidence?.[issueIndex]?.issue ?? missedGoal?.label ?? 'The design did not meet the workload’s goals.'}</p>
				<button class="secondary" onclick={retryFromResult}>Inspect board</button>
			</section>
		{/if}
	{/snippet}
	{#if graded && report?.passed && script?.debrief}
		{@const note = script.debrief(guideContext)}
		{#if note}<p class="debrief"><strong>Worth knowing</strong> {note}</p>{/if}
	{/if}
	{#if graded && report?.passed && next}
		<p>Next goal <strong>{installedMission(next, board).title}</strong></p>
	{/if}
	{#snippet footer()}
		{#if !graded && variant}
			<button class="secondary" onclick={() => { resultOpen = false; }}>Back to board</button>
			<button class="primary" onclick={() => {
				resultOpen = false;
				changeWorkload(variant!.graded);
				openBrief();
			}}>Return to graded workload</button>
		{:else if complete}
			<a class="primary" href={tierDesk(tier)} onclick={() => { resultOpen = false; }}>Back to scenarios</a>
		{:else if report?.passed && next}
			<button class="secondary" onclick={() => { resultOpen = false; }}>Back to board</button>
			<a class="primary" href={chapterHref(chapter, next)} onclick={() => { resultOpen = false; }}>Next goal</a>
		{:else}
			{#if script || lessons[id]}
				<button class="secondary" onclick={openLesson}>Review lesson</button>
			{/if}
			<button class="primary" onclick={() => {
				resultOpen = false;
				if (report?.passed === false) retryFromResult();
			}}>Back to board</button>
		{/if}
	{/snippet}
</MeasurementResult>

<style>
	.choices {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 8px;
	}
	.choices button { text-align: left; }
	.choice-feedback {
		margin: 8px 0 0;
		padding-left: 8px;
		border-left: 2px solid var(--lunar-amber);
	}
	.place-open {
		position: fixed;
		z-index: 4;
		right: var(--hud-gap, 12px);
		bottom: calc(var(--dock-clearance, 72px) + 8px);
	}
	.tool-list {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 6px;
	}
	.tool-list button,
	.work-list a {
		display: flex;
		gap: 8px;
		align-items: center;
		padding: 8px;
		text-align: left;
	}
	.tool-list small {
		margin-left: auto;
	}
	.work-list,
	.policy {
		display: grid;
		gap: 6px;
		margin-block: 10px;
	}
	.connection {
		display: block;
		margin: 4px 0;
	}
	:global(.guide-target) { outline: 2px solid var(--lunar-amber); outline-offset: 2px; }
	.debrief { margin: 0 0 8px; padding: 8px 10px; border-left: 3px solid var(--lunar-cyan); background: var(--lunar-inset); }
	.debrief strong { display: block; color: var(--lunar-cyan); font: 12px/1.3 var(--mono); }
	.cache-reading { display: grid; gap: 6px; margin-bottom: 4px; }
	.cache-split { display: flex; height: 12px; border: 1px solid var(--lunar-edge); background: var(--lunar-inset); }
	.cache-split i { display: block; height: 100%; }
	.cache-split .hit { background: var(--lunar-mint); transition: width 240ms ease-out; }
	.cache-split .miss { flex: 1; background: var(--lunar-coral); }
	.cache-legend { display: flex; gap: 12px; align-items: baseline; font: 12px/1.3 var(--mono); }
	.cache-legend b { font-weight: 400; }
	.cache-legend b.hit { color: var(--lunar-mint); }
	.cache-legend b.miss { color: var(--lunar-coral); }
	.cache-legend strong { margin-left: auto; color: var(--lunar-text); }
	.cache-note { display: block; margin-bottom: 10px; color: var(--lunar-muted); }
	.cache-note.refused { color: var(--lunar-coral); }
	.connection-reading { display: grid; gap: 6px; margin-bottom: 4px; }
	.connection-bar { display: flex; height: 12px; border: 1px solid var(--lunar-edge); background: var(--lunar-inset); }
	.connection-bar.full { border-color: var(--lunar-coral); }
	.database-work { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; margin: 0 0 6px; }
	.database-work dt { color: var(--lunar-muted); }
	.database-work dd { margin: 0; font-family: 'Space Mono', monospace; }
	.database-work dd.warn { color: var(--lunar-coral); }
	.connection-bar i { display: block; height: 100%; transition: width 240ms ease-out; }
	.connection-bar .busy { background: var(--lunar-amber); }
	.connection-bar .idle { background: var(--lunar-cyan); opacity: 0.45; }
	.cache-legend b.busy { color: var(--lunar-amber); }
		.saved-settings, .result-finding {
		margin-block: 12px;
	}
	.saved-setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-block: 6px;
	}
	.result-finding p {
		margin: 0 0 8px;
	}
</style>
