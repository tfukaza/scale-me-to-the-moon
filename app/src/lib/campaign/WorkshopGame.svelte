<script lang="ts">
	import { LiveAttempt } from './live-attempt';
	import { LinkMigration, limits } from './migration-profile';
	import type { LiveCommand } from '../game/resources/migration';
	import { liveHelp } from './growth-scripts';
	import { playCue, resultCue } from '$lib/audio/cues';
	import { onMount, tick, untrack } from 'svelte';
	import GameShell from '../ui/GameShell.svelte';
	import LessonText from '../ui/LessonText.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import UploadReadout from './UploadReadout.svelte';
	import WorkshopFloor from './WorkshopFloor.svelte';
	import MeasurementResult from '../measure/MeasurementResult.svelte';
	import { brokerIssue } from './job-network';
	import { campaignFrames } from './measure';
	import type { RunRecorder } from '../measure/run';
	import type { ConnectionReading } from '../factory/connection-pool';
	import type MapView from '../factory/Map.svelte';
	import MachineBadge from '../factory/MachineBadge.svelte';
	import TutorialPrompt from '../factory/TutorialPrompt.svelte';
	import { measureStep, placementFor, wireStep, type WorkshopStep } from './workshop-guide';
	import { currentObjectiveIndex, guidedScripts, notQuite, type GuideContext, type ObjectiveStep, type ScriptedObjective, type StoryPage } from './guided-scripts';
	import ObjectivePanel from './ObjectivePanel.svelte';
	import { tutorialLabel, tutorialScorecard } from './tutorial-labels';
	import { aiById } from './ai-design';
	import { campaignScripts } from './campaign-scripts';
	import StoryWindow from './StoryWindow.svelte';
	import {
		footprintOccupied,
		growDeckFor, nearestOpenTile,
		type Machine,
		type Connection,
		type CableRims,
	} from '../factory/topology';
	import { goalReading, readScorecards, recordScorecard, type Scorecard } from '../factory/scorecard';
	import { tierDesk } from './availability';
	import { chapterHref, lessonHref, type Chapter } from './chapters';
	import {
		chapterKey, rememberChapter, passedChapterWorkloads, nextChapterWorkload, workloadPassKey, playthrough, restartCompleted,
	} from './chapter-progress';
	import LearningLab from './LearningLab.svelte';
	import { lessons, lessonHandoffs } from './learning-lab';
	import { page } from '$app/state';
	import WorthKnowing from '../campaign/WorthKnowing.svelte';
	import { recaps } from '../campaign/recaps';
	import { replaceState } from '$app/navigation';

	import { score, type Tier } from './runtime';
	import { PaceClock } from '../game/pace';
	import type { LiveModel } from '../ui/pace-loop';
	import { carryOn, installedMission, installedWorkloadVariant } from './workshop-run';
	import { restoreFeeds } from './feeds-design';
	import { restoreLinks } from './links-design';
	import { restoreStorage } from './storage-migration';
	import { cacheWriteChoices, InstalledGraph, starterInstallation, constructionStart, buildFromScratch } from './workshop-design';
	import { initializeSettings, inspectorSettings, setInspectorField, resetSavedSetting, workshopTools } from './inspector-profiles';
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
	let progress = $state.raw(untrack(() => playthrough(chapter)));
	const read = (key: string) => progress.read(key);
	const write = (key: string, value: string) => progress.write(key, value);
	const remove = (key: string) => progress.remove(key);
	function currentScores() {
		return readScorecards(scoreId).filter(card => card.playthrough === progress.generation
			&& ((!uploads && chapter.id !== 'fulfillment' && !['edge-cdn','short-links','sharding','viral-link','celebrity','marketplace'].includes(chapter.id)) || card.version === gradingVersion));
	}
	let board = $state<Installation>(untrack(() => constructionStart(chapter, id)));
	const starterLevels = untrack(() => new Map(board.nodes.map(node => [node.id, node.level])));
	let lessonOpen = $state(false);
	let lessonRead = $state(false);
	let briefSeen = $state(false);
	let guiding = $state(false);
	// Guided levels replace the brief and lesson with story pages and a granular objective list.
	const campaign = $derived.by(() => {
		const script = campaignScripts[id];
		if (!script || !buildFromScratch(chapter) || chapter.id === 'growing-pains') return script;
		const note = 'Build your own service from Public fiber. Your design carries forward.' +
			(script.independentOnly ? '' : ' The walkthrough uses a separate example. Return to your board to earn credit.');
		return { ...script, opening: script.opening.map((page, i) => i ? page :
			{ ...page, paragraphs: [note, ...page.paragraphs] }) };
	});
	let experiment = $state.raw<Installation>();
 let walkthrough = $state(false);
	const script = $derived(campaign ? (walkthrough ? campaign : undefined) : guidedScripts[id]);
	const hasWorkedExample = $derived((campaign ?? script)?.lesson.some(page => page.example) ?? false);
	const useLabels = $derived(hasWorkedExample || !!campaign || !!script);
	const labelFor = (label: string) => useLabels ? tutorialLabel(label, id) : label;
	let storyPages = $state.raw<StoryPage[]>();
	let storyDone: (() => void) | undefined;
	let lookStartedAt = $state(0),
		cameraMoved = $state(false),
		looked = $state(false);
	const guideKey = (part: string) => (['viral-link','sharding','celebrity','marketplace','indexes'].includes(chapter.id)?'guide:v4:':'guide:v1:') + id + ':' + (['on-call','midnight-drop','fulfillment','edge-cdn','short-links','sharding'].includes(chapter.id) ? 'v3:' : '') + part;
	let edited = $state(false);
	let closedAfterEdit = $state(false);
	let ready = $state(false),
		map = $state<MapView>(),
		shell = $state<GameShell>();
	let running = $state(false),
		speed = $state(1),
		paletteOpen = $state(false),
		resultOpen = $state(false);
	let inspectingMeasurement = $state(false);
	let measuring = $state(false),
		revision = $state(0),
		selected = $state(''),
		notice = $state(''),
		placing = $state<Tool | null>(null);
	let moduleOpen = $state(false);
	let inspectorBody = $state<HTMLDivElement>();
	let workOpen = $state(false),
		passed = $state<string[]>([]);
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
	const orders = $derived(chapter.id === 'fulfillment');
	const fixedLink = (a: string, b: string) => isLive || orders && !board.nodes.some(n => n.tool === 'db' && (n.id === a || n.id === b));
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
	const designKey = $derived(chapterKey(chapter) + (chapter.separateBoards && id !== 'idempotent-writes' ? ':' + id : '') +
		(['midnight-drop','on-call','edge-cdn'].includes(chapter.id) ? ':v3' : '') + ':design');
	const runKey = $derived('workload:v1:' + id + ':running' + replayKey);
	const scoreId = $derived('workshop:' + id + replayKey);
	const variantKey = $derived('workload:v1:' + id + ':variant');
	// Lab goals have practice-gated variants and a trade-off summary.
	const lab = $derived(isLabWorkload(id));

	const uploads = $derived(chapter.id === 'upload-intake');
	const lastUpload = $derived.by(()=> {
		if(!uploads || !report) return;
		return currentScores()[1];
	});
	let liveUpload = $state.raw<typeof evidence>();
	const currentUpload = $derived.by(() => {
		revision;
		return uploads && current?.tool === 'app' && !measuring ? practice?.evidence() : undefined;
	});
	const lessonKey = $derived((uploads ? 'lesson:v2:' : 'lesson:v1:') + id + ':read');
	const step = $derived.by((): WorkshopStep | undefined => {
		if (isLive) {
			if (campaign || !attempt) return;
			if (status?.phase === 'Add PostgreSQL') return {kind:'build',tool:'db',spot:{x:512,y:416},text:'Build one PostgreSQL server to hold the incoming records.'};
			if (status?.phase === 'Connect PostgreSQL') return {kind:'wire',from:'app1',to:attempt.spare,remove:false,text:'Wire Node.js to the empty server so it can copy links.'};
			return;
		}
		if (resumeAt) return measureStep('Select Measure to resume the paused run at ' + resumeAt / 1000 + ' s.');
		if (!guiding || (campaign && !walkthrough)) return;
		if (script) return objective && scriptedStep(objective);
		if (uploads && id !== 'buffer-admission') {
			const db=board.nodes.find(n=>n.tool==='db');
			if(!db) return {kind:'build',tool:'db',near:'app',text:'Add PostgreSQL for the shared jobs table.'};
			for(const station of board.nodes) {
				if(station.tool!=='app' && station.tool!=='worker') continue;
				if(!board.links.some(([,to])=>to===station.id)) continue;
				if(!board.links.some(([a,b])=>a===station.id && b===db.id))
					return {kind:'wire',from:station.id,to:db.id,remove:false,text:station.tool==='app'?'Connect to PostgreSQL so GET can read job status.':'Connect to PostgreSQL so the worker can update job status.'};
			}
			if(id==='upload-status' && !board.nodes.find(n=>n.tool==='fiber')?.settings['uploadIntake/poll/Polling interval']){
				const station=board.nodes.find(n=>n.tool==='fiber');
				if(station) return {kind:'inspect',station,point:'policy:uploadIntake/poll/Polling interval',text:'Compare dashboard polling intervals against Node.js capacity.'};
			}
		}
		if (lab) {
			if (edited) return closedAfterEdit ? measureStep('Measure this design when you are ready to test the customer promises.') : undefined;
		} else if (edited) return measureStep('When your changes are ready, select Measure to check the targets.');
		const handoff = lessonHandoffs[id];
		if (!handoff) return measureStep();
		const text = uploads ? (id==='upload-status' ? 'Inspect the polling interval and backoff.' : lessons[id].transfer) : lab ? 'Inspect the installed controls and choose a design to measure.' : lessons[id]?.transfer ?? 'Set bandwidth and send slots on Public fiber, then server slots and CPU threads on Node.js.';
		const station = board.nodes.find(node => node.tool === handoff.tool || node.tool === handoff.alternative);
		if (!station) return { kind: 'build', tool: handoff.tool, text: 'Open Build to add ' + equipment[handoff.tool].name + '.' };
		return {
			kind: 'inspect', station, text,
			point: handoff.field && inspectorSettings(id, tier, station, board, starterLevels.get(station.id))
				.editable.some(field => field.key === handoff.field) ? 'policy:' + handoff.field : 'connections',
		};
	});
	const placementHint = $derived(step?.kind === 'build' && placing === step.tool ? placementFor(board, step) : undefined);
	const wireHint = $derived(step?.kind === 'wire' && !selected && !storyPages && !resultOpen && !measuring ? step : undefined);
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
		if (!step || storyPages || lessonOpen || resultOpen || workOpen || measuring || selected || paletteOpen || moduleOpen) return;
		if (placing && placementHint) return;
		if (placing) return { selector: '[data-guide-point="place"]', text: 'Place ' + equipment[placing].name + ' on the floor.' };
		// The objective panel explains why. Point to the immediate action here, then
		// show the full instruction inside the inspector when it covers the panel.
		if (step.kind === 'build') return { selector: '[data-teach="build"]', text: script ? 'Build · ' + equipment[step.tool].name : step.text };
		if (step.kind === 'measure') return { selector: '[data-teach="run-forecast"]', text: script && !resumeAt ? 'Select Measure.' : step.text };
		if (step.kind === 'wire') return;
		const open = 'Open ' + step.station.label + '.';
		return { selector: '[data-id="' + CSS.escape(step.station.id) + '"]', text: script ? open : open + ' ' + step.text };
	});
	const guideMetrics = $derived<Readonly<Record<string, number>>>(graded && report && (report.version ?? 1) === gradingVersion
		? Object.fromEntries(report.rows.flatMap(row => typeof row.value === 'number' ? [[row.id, row.value]] : [])) : {});
	// The board behind the latest graded run, so an objective can tell which design that run tested.
	let measuredBoard = $state.raw<Installation>();
	// Answers to the script's choice objectives, by objective id, and the explanation for the latest wrong pick.
	let answers = $state.raw<Readonly<Record<string, number>>>({});
	let choiceFeedback = $state('');
	const guideContext = $derived<GuideContext>({
		board, looked, passed: graded && report?.passed === true && (report.version ?? 1) === gradingVersion,
		metrics: guideMetrics, measured: Object.keys(guideMetrics).length ? measuredBoard : undefined, answers,
	});
	const finding = $derived((campaign ?? script)?.finding?.(guideContext));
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
		if (cue.kind === 'build') return { ...cue, text: o.detail };
		if ('from' in cue) return wireStep(board, cue, o.detail);
		const station = cue.station(board);
		return station && { kind: 'inspect', station, point: cue.point, text: o.detail };
	}
	let reviewing = $state(false);
	function showStory(pages: StoryPage[], after?: () => void, review = false) {
		reviewing = review && hasWorkedExample;
		close();
		storyPages = pages;
		storyDone = after;
	}
	function chooseCampaignPath(guided: boolean) {
		if (buildFromScratch(chapter) && !isLive) {
			if (guided && !experiment) {
				experiment = $state.snapshot(board);
				board = starterInstallation(chapter, id);
				practice = installedMission(id, board).start({});
			} else if (!guided && experiment) {
				board = experiment;
				experiment = undefined;
				previous = undefined;
				deferred = false;
				measuredBoard = undefined;
				selected = '';
				report = undefined;
				evidence = undefined;
				practice = installedMission(id, board).start({});
			}
		}
		write(guideKey('opening'), guided ? 'guided' : 'independent');
		walkthrough = guided;
		guiding = true;
	}
	function skipCampaign() {
		storyPages = storyDone = undefined;
		chooseCampaignPath(false);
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
		if (isLive || !guiding || storyPages || measuring || resultOpen || explaining || recapOpen || deferred) return;
		if (!o) {
			if (campaign && walkthrough) {
				const pages = campaign.handoff;
				untrack(() => {
					chooseCampaignPath(false);
					if (!guideContext.passed) showStory(pages);
				});
			}
			return;
		}
		if (o.intro && read(guideKey('intro:' + o.id)) !== '1') {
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
		if (attempt) running = false;
		if (campaign) showStory(campaign.lesson, undefined, true);
		else if (script) showStory(script.lesson, undefined, true);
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
				id === 'cache-eviction' && t.metric === 'Cache hits' ? 'Featured-last cache hits' : labelFor(t.metric),
				Number.isFinite(metrics[t.metric]) ? metrics[t.metric] : null,
				t.threshold,
				t.metric.includes('%') ? '%' : t.metric.includes('$/hr') ? '$/hr' : 'count',
				t.maximum,
			),
		);
	const scene = $derived.by(() => {
		revision;
		const f = practice?.floor();
		return {
			flow: f?.flow ?? new Map<string, number>(),
			replyFlow: f?.replyFlow ?? new Map<string, number>(),
			traffic: f?.traffic,
			clock: pace,
			queue: (n: Machine) => f?.queue(n) ?? 0,
			readLine: f?.readLine,
			recentRefusal: f?.recentRefusal,
			condition: (key: string) => f?.workLabels?.get(key) ?? f?.condition(key) ?? '',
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
		const issue = brokerIssue(id, from, to);
		if (issue) return issue;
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
			else if (nextStep.kind === 'wire') map?.focusWire(nextStep.from, nextStep.remove);
			else measureButton()?.focus();
			return;
		}
		const station = nextStep.station.id;
		await tick();
		// A result or cable change can open a teaching page during this tick.
		if (storyPages || resultOpen || step?.kind !== 'inspect' || step.station.id !== station) return;
		map?.focusNode(station);
		if (campaign) return;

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

		await tick();
		if (inspectingMeasurement && machine) map?.focusNode(machine);
		else if (step?.kind === 'measure') measureButton()?.focus();
		else if (step?.kind === 'inspect') map?.focusNode(step.station.id);
		else if (step?.kind === 'wire') map?.focusWire(step.from, step.remove);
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
	function saveReport(contract: typeof mission, design: Installation, result: ReturnType<typeof score>, log?: Scorecard['log']) {
		report = {
			scenario: scoreId,
			playthrough: progress.generation,
			version: contract.gradingVersion ?? 1,
			workload: contract.title,
			design: design.nodes.length + ' installations · $' + (result.metrics['Lease ($/hr)'] ?? lease(design)) + '/hr',
			passed: result.passed,
			log,
			summary: { goals: goals(result.metrics) },
			rows: Object.entries(result.metrics).map(([label, value]) => ({
				id: label,
				label: label.endsWith(' (ms)') ? label.slice(0, -5) : labelFor(label),
				value: Number(value.toFixed(2)),
				unit: label.endsWith(' (ms)') ? 'ms' : undefined,
			})),
		};
		evidence = result.evidence;
		if(experiment){measuredBoard=design;return;}
		recordScorecard(report);
		if (graded) {
			measuredBoard = design;
			write(guideKey('measured'), JSON.stringify(design));
		}
		if (graded && variant) write('practice:v' + gradingVersion + ':' + id, '1');
		write(scoreId + ':evidence', JSON.stringify(evidence ?? []));
	}
	const isLive = $derived(mission.mode === 'live');
	let attempt = $state.raw<LiveAttempt>();
	let wonAttempt = $state.raw<LiveAttempt>();
	const preview = $derived(!attempt && !wonAttempt && isLive && practice?.live instanceof LinkMigration ? practice.live : undefined);
	const journalKey = $derived(runKey + ':live');
	const status = $derived.by(() => {
		revision;
		return attempt?.migration.status();
	});
	function mountAttempt(next: LiveAttempt) {
		attempt = next;
		practice = next.run;
		board = structuredClone(next.board);
		previous = undefined;
		running = false;
		revision++;
	}
	function endAttempt(finish = false) {
		if (!attempt) return;
		close();
		const {checkpoint, run, board: design} = attempt;
		running = false;
		if (finish) {
			const result = score(mission, run);
			saveReport(mission, design, result);
			if (result.passed) {
				wonAttempt = attempt;
				write(workloadPassKey(id), '1');
				passed = [...new Set([...passed,id])];
				if (campaign) chooseCampaignPath(false);
			}
			resultOpen = true;
			playCue(resultCue(result.passed));
		}
		attempt = undefined;
		remove(journalKey);
		if (wonAttempt) return;
		board = checkpoint;
		resetClock();
	}
	function toggleReady() {
		if (attempt) return endAttempt();
		if (wonAttempt) {
			board = wonAttempt.checkpoint;
			wonAttempt = undefined;
			resetClock();
			return;
		}
		close();
		mountAttempt(new LiveAttempt(id, $state.snapshot(board)));
		running = !!campaign;
	}
	function command(c: LiveCommand) {
		if (!attempt || !attempt.command(c)) return;
		if (c.type === 'build' || c.type === 'wire') {
			board = structuredClone(attempt.board);
			playCue(c.type === 'build' ? 'install' : 'connect');
			placing = null;
			map?.resetTool();
		}
		if (!campaign) running = false;
		revision++;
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
		const latest = currentScores()[0];
		report = useLabels && latest ? tutorialScorecard(latest, id) : latest;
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
		if (measuring || attempt || wonAttempt) return;
		deferred = false;
		previous = $state.snapshot(board);
		action();
		edited = true;
		closedAfterEdit = false;
		// A fresh measurement sees the complete edit, including the placement or removed cable.
		board = { ...board };
		if(!experiment)write(designKey, JSON.stringify(board));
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
		if (isLive) {
			if (attempt && tool==='db') command({type:'build',id:attempt.spare,x,y});
			return;
		}
		const addingTeachingStation = step?.kind === 'build' && step.tool === tool;
		edit(() => {
			growDeckFor(board, x);
			const node = install(board, tool, x, y);
			if (buildFromScratch(chapter)) initializeSettings(id, tier, node, board);
			playCue('install');
			if (cable && !orders) dropOnCable(board, node, cable);
			selected = addingTeachingStation ? '' : node.id;
		});
		if (addingTeachingStation && !lab) edited = false;
		placing = null;
		map?.resetTool();
		if (step?.kind === 'inspect' && step.station.id !== selected) void revealStep();
		else if (guiding) void focusAfterBoardAction();
	}
	function wiringIssue(a: string, b: string, replace?: Connection) {
		if (isLive && (!attempt || replace || a!=='app1' || b!==attempt.spare)) return 'Only the new database needs a cable from Node.js.';
		if (orders && (board.nodes.find(n => n.id === a)?.tool !== 'app' || board.nodes.find(n => n.id === b)?.tool !== 'db'
			|| (replace && fixedLink(replace[0], replace[1])))) {
			return 'The depot supplies the task route. Connect Node.js to storage for durable progress.';
		}
		return connectionIssue(a, b);
	}
	function wire(a: string, b: string, replace?: Connection, rims?: CableRims) {
		const from = board.nodes.find((n) => n.id === a),
			to = board.nodes.find((n) => n.id === b);
		if (!from || !to) return;
		const issue = wiringIssue(a, b, replace);
		if (issue) {
			notice = issue;
			return;
		}
		if (isLive) return command({type:'wire',id:b});
		const existing = board.links.find(([x, y]) => x === a && y === b);
		if (existing && existing !== replace) return;
		edit(() => {
			if (replace) board.links = board.links.filter((link) => link !== replace);
			if (attach(board, from, to)) {
				if (rims) board.links[board.links.length - 1][4] = rims;
				playCue('connect');
			}
		});
		notice = '';

		map?.resetTool();
		if (step?.kind === 'inspect' && step.station.id !== selected) void revealStep();
		else if (guiding) void focusAfterBoardAction();
	}
	function disconnect(a: string, b: string) {
		if (fixedLink(a,b)) return;
		edit(() => {
			board.links = board.links.filter(([from, to]) => from !== a || to !== b);
		});
		if (!campaign && script?.guideInspector && step?.kind === 'inspect' && step.station.id !== selected) void revealStep();
		else if (script?.guideInspector) void focusAfterBoardAction();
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
		const liveFloor = practice;
		resumeAt = 0;
		measuring = true;
		running = false;
		recorder.log.seed = 7143;
		practice = run;
		coaching = undefined;
		deferred = false;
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
				if (uploads || orders) liveUpload=run.evidence();
				yield { ...sample, goals: live };
			}
			const result = score(contract, run);
			recorder.log.cases[0].passed = result.passed;
			saveReport(contract, design, result, recorder.log);
			// A failed run that completed no objective was a real attempt: explain what went wrong.
			if (!campaign && script && graded && !result.passed && doneObjectives().every((done, i) => done === doneBefore[i] || !done))
				coaching = script.coach?.(guideContext) ?? notQuite(missedGoal?.label);
			if (!experiment && graded && result.passed) {
				if (campaign) chooseCampaignPath(false);
				write(workloadPassKey(id), '1');
				passed = [...new Set([...passed, id])];
			}
			activeAt = 0;
			remove(runKey);
			resultOpen = true;
			playCue(!graded ? 'complete' : result.passed && !complete ? 'goal' : resultCue(result.passed));
		} finally {
			measuring = false;
			practice = liveFloor;
			liveUpload = undefined;
			revision++;
		}
	}
	onMount(() => {
		if (page.url.searchParams.get('restart') === '1') {
			const url = new URL(page.url);
			// On a direct visit SvelteKit finishes initializing the router after mount.
			const restartHref = url.href;
			url.searchParams.delete('restart');
			void tick().then(() => {
				if (page.url.href === restartHref) replaceState(url, page.state);
			});
			if (id === chapter.workloads[0]) {
				restartCompleted(chapter);
				progress = playthrough(chapter);
			}
		}
		const saved = read(designKey) ?? (chapter.id==='receipts' ? read(chapterKey(chapter)+':'+id+':design') : null);
		const savedVariant = read(variantKey) ?? (id === 'order-recovery' ? 'Healthy' : undefined);
		if (savedVariant && variant?.choices.includes(savedVariant) && (!lab || read('practice:v' + gradingVersion + ':' + id))) workloadChoice = savedVariant;
		try {
			const data = JSON.parse(saved ?? 'null');
			if (validInstallation(data, tier)) board = restoreFeeds(chapter.id, restoreLinks(chapter.id, restoreStorage(chapter.id, data)));
			else if (saved) notice = 'The saved board could not be restored. This scenario opened its starter board.';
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
			notice = 'This scenario opened its starter board.';
		}
		const latest = currentScores()[0];
		report = useLabels && latest ? tutorialScorecard(latest, id) : latest;
		passed = passedChapterWorkloads(chapter);
		lessonRead = read(lessonKey) === '1';
		try {
			const measuredDesign: unknown = JSON.parse(read(guideKey('measured')) ?? 'null');
			if (validInstallation(measuredDesign, tier)) measuredBoard = restoreStorage(chapter.id, measuredDesign);
		} catch { measuredBoard = undefined; }
		try {
			const saved: unknown = JSON.parse(read(guideKey('answers')) ?? '{}');
			answers = isAnswers(saved) ? saved : {};
		} catch { answers = {}; }
		rememberChapter(chapter, id);
		resetClock();
		if (resumeAt) practice?.advanceTo(resumeAt);
		ready = true;
		// Simulate mode always plays by default. A saved, paused measurement resumes separately through Measure.
		running = !isLive;
		const savedAttempt = isLive && read(journalKey);
		if (savedAttempt) {
			try { mountAttempt(LiveAttempt.restore(id,savedAttempt)); }
			catch { remove(journalKey); }
		}
		if (campaign) {
			briefSeen = lessonRead = true;
			looked = read(guideKey('looked')) === '1';
			const path = read(guideKey('opening'));
			if (page.url.searchParams.get('lesson') === '1') {
				guiding = true;
				walkthrough = !buildFromScratch(chapter) && path === 'guided' && !guideContext.passed;
				showStory(campaign.lesson, undefined, true);
			} else if (path || guideContext.passed) {
				guiding = true;
				walkthrough = !buildFromScratch(chapter) && path === 'guided' && !guideContext.passed;
			} else showStory(campaign.opening, () => chooseCampaignPath(!campaign?.independentOnly));
		} else if (script) {
			briefSeen = lessonRead = true;
			looked = read(guideKey('looked')) === '1';
			if (page.url.searchParams.get('lesson') === '1') {
				guiding = true;
				showStory(script.lesson, undefined, true);
			} else if (read(guideKey('opening')) === '1') guiding = true;
			else showStory(script.opening, () => {
				write(guideKey('opening'), '1');
				guiding = true;
			});
		} else if (page.url.searchParams.get('lesson') === '1' && lessons[id]) lessonOpen = true;
		else openBrief();
		function saveBoundary() {
			if (attempt) write(journalKey,attempt.save());
			if (activeAt && !experiment) write(runKey, JSON.stringify({ version: measurementVersion, design: JSON.stringify(board), time: activeAt }));
		}
		window.addEventListener('pagehide', saveBoundary);
		return () => {
			saveBoundary();
			window.removeEventListener('pagehide', saveBoundary);
		};
	});
	/** The floor between measurements. The shell's loop plays it, and plays a measurement in its place on the same clock. */
	const live: LiveModel = {
		active: () => running && !measuring && !!practice && (!isLive || !!attempt),
		busy: () => attempt ? true : undefined,
		pace: () => practice?.pace ?? 1,
		traffic: () => practice?.floor()?.traffic,
		now: () => practice?.time ?? 0,
		advance(target) {
			let run = practice!;
			if (attempt) {
				const phase = attempt.migration.phase;
				while (!run.done && run.time < target) {
					run.step();
					if (!campaign && phase !== attempt.migration.phase) { running = false; break; }
				}
				if (run.done) endAttempt(true);
				return run.time;
			}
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
	const goalSubtitle = $derived(chapter.workloads.length === 1 ? tier + ' · ' + goalNumber :
		(chapter.title === mission.title ? goalNumber : chapter.title + ' · ' + goalNumber));
	const next = $derived(nextChapterWorkload(chapter, id, passed));
	const complete = $derived(!experiment && graded && report?.passed === true && !next);
	let recapOpen = $state(false);
	let explaining = $state(false);
	let deferred = $state(false);
	function explainResult() {
		resultOpen = false;
		explaining = true;
	}
	function returnToBoard() {
		resultOpen = explaining = false;
		deferred = graded && report?.passed === false;
		if (deferred) {
			guiding = true;
			if (campaign && walkthrough && !objective) chooseCampaignPath(false);
		}
	}
	const goalNote = $derived(graded && report?.passed
		? (campaign ?? script)?.debrief?.({ ...guideContext, board: measuredBoard ?? board }) : undefined);
	const goalRecap = $derived(script?.explainSuccess && goalNote ? goalNote.split('\n\n') : undefined);
	const takeaways = $derived(goalRecap && script?.takeaways?.length ? script.takeaways : undefined);
	const scenarioRecap = $derived(complete ? recaps[chapter.id] : undefined);
	function closeResults() {
		if (experiment) {
			resultOpen = false;
			return;
		}
		if (!graded || !report?.passed) {
			returnToBoard();
			return;
		}
		resultOpen = false;
		if ((goalNote && !goalRecap) || aiById.has(id) || (!complete && !goalRecap)) explaining = true;
		else recapOpen = true;
	}
	const resultTitle = $derived(experiment ? 'Practice' : !graded ? 'Practice' : complete ? 'Scenario complete' : report?.passed ? 'Goal complete' : 'Goal incomplete');
	const missedGoal = $derived(report?.summary?.goals.find(goal => goal.met !== true));
	const issueIndex = $derived(evidence?.findIndex(table => !!table.issue) ?? -1);
	const tradeoffs = $derived(lab && report && (report.passed || chapter.id === 'blog-data' || chapter.id === 'byline')
		? (mission.observations ?? []).filter(metric => !mission.targets.some(target => target.metric === metric))
			.flatMap(metric => report?.rows.find(row => row.id === metric) ?? []).slice(0, 3)
		: []);
</script>

{#snippet orderTable(tables: typeof evidence)}
	{#each tables ?? [] as table}
		<table class="order-progress">
			<caption>{table.title}</caption>
			<thead><tr>{#each table.columns as col}<th>{col}</th>{/each}</tr></thead>
			<tbody>{#each table.rows as row}<tr>{#each row as value}<td class:warn={value === 'Missing'}>{value}</td>{/each}</tr>{/each}</tbody>
		</table>
	{/each}
{/snippet}
{#snippet orderMeter()}{@render orderTable(liveUpload)}{/snippet}
{#snippet uploadMeter()}
	<UploadReadout tables={liveUpload} {id} live />
{/snippet}
<div class="game-session" class:order-run={orders && measuring} use:pixelDensity>
	<GameShell
		bind:this={shell}
		title={mission.title}
		mode={goalSubtitle}
		state={running ? 'Simulating' : 'Paused'}
		objective={mission.objective}
		time={clock}
		bind:running
		resumeAfterMeasure
		allowPausedInspection bind:inspectingMeasurement
		bind:speed
		speeds={practice?.speeds}
		bind:paletteOpen
		notification={notice}
		controls={isLive ? 'Choose routing before Ready. Pause to plan, build and connect. Abandon restores the starting board.' : 'Place equipment, connect its ports, and inspect a machine to change its policies. Measure to check the customer promises.'}
		{measure}
		{live}
		clock={pace}
		measureContext={orders && variant ? (graded ? variant.graded + ' · Graded goal' : workloadChoice + ' · Practice') : undefined}
		measurementDetail={uploads ? uploadMeter : orders ? orderMeter : undefined}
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
			requestMeasure: isLive ? toggleReady : undefined,
			actionLabel: isLive ? (attempt ? 'Abandon' : wonAttempt ? 'Reset' : 'Ready') : undefined,
			learn: script || lessons[id] ? openLesson : undefined,
			lessonTried: lessonRead,
			build: () => {
				if (isLive && status?.phase !== 'Add PostgreSQL') {
					notice = attempt ? 'The new server is installed.' : 'Select Ready before expanding the cluster.';
					return;
				}
				selected = '';
				placing = null;
				paletteOpen = !paletteOpen;
			},
			result: report && !attempt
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
							<option value={choice}>{choice}{choice === variant.graded ? ' · Graded goal' : ' · Practice'}</option>
						{/each}
					</select>
				</label>
				{#if !graded}<p>Practice uses your current design. Return to the graded goal to earn credit.</p>{/if}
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
			paused: inspectingMeasurement || !running && !measuring,
			inspection: !measuring || inspectingMeasurement,
			speed,
			placing: placing ? equipment[placing].kind : null,
			placingArt: placing ? equipment[placing].art : undefined,
			placingLabel: placing ? equipment[placing].name : undefined,
			editable: ready && !measuring,
			wiring: !measuring,
			selected,
			inspect: (n) => {
				selected = n.id;

				if (guiding) void tick().then(focusInspectorPoint);
			},
			put,
			connect: wire,
			lockedLink: fixedLink,
			guideEndpoints: wireHint,
			guideRemoval: wireHint?.remove,
			suggestion: placementHint,
			cablePolicy: { issue: wiringIssue, reject: reason => { notice = reason; } },
			disconnect,
			move: (key, x, y) =>
				!isLive && edit(() => {
					const n = board.nodes.find((n) => n.id === key);
					if (n) {
						n.x = x;
						n.y = y;
					}
				}),
			cableDrop: (cable, key) => {
				if (isLive) return;
				if (!key && step?.kind === 'build' && step.tool === placing) return;
				const tool = key ? board.nodes.find((n) => n.id === key)?.tool : placing;
				return tool ? cableDrop(board, tool, cable, key) : undefined;
			},
			dropOnCable: (key, cable) => {
				const n = board.nodes.find((n) => n.id === key);
				if (!isLive && n && cableDrop(board, n.tool, cable, key)) edit(() => dropOnCable(board, n, cable));
			},
			cancel: () => {
				placing = null;
			},
			onCameraMove: () => {
				cameraMoved = true;
			},
		}}
	/>
	{#if ready && isLive}
		<ObjectivePanel heading={chapter.title + ' · ' + goalNumber} title={status?.phase ?? mission.title}
			detail={wonAttempt ? 'Migration complete. Reset to rehearse again.' : status ? (campaign && !walkthrough ? mission.objective : status.following && status.phase==='Catch up writes' ? 'The new server is following edits. Let the pending writes finish before verification.' : liveHelp[status.phase]) :
				(campaign ? (walkthrough ? 'Try Hash ring on Node.js. Compare the forecast with the limits, then choose your own map before Ready.' : 'Choose routing on Node.js, then select Ready. Pause anytime to plan.') : 'Select Ready. The clock pauses while you learn each step.')}
			openGoals={() => workOpen = true}>
			{#snippet action()}
				{#if preview && campaign}
					<p>{preview.strategyLabel} · {preview.layout.moves.length} moves (limit {limits.moved}) · spread {preview.layout.spread} (limit {limits.spread})</p>
					<button class="secondary" onclick={()=>selected='app1'}>Open Node.js</button>
				{/if}
				{#if status && attempt}
					<div class="migration">
						<span>{(status.time/1000).toFixed(1)} / {attempt.run.duration/1000} s · Rush at {attempt.migration.input.surge/1000} s</span>
						<div class="clock-track"><progress max={attempt.run.duration} value={status.time}></progress><i style:left={100*attempt.migration.input.surge/attempt.run.duration+'%'}></i></div>
						<span>{status.copied}/{status.total} copied · {status.pending} pending · {status.time ? status.metrics['On time (%)'].toFixed(1)+'% on time' : 'Waiting for traffic'}</span>
						<button class="secondary" onclick={()=>running=!running}>{running?'Pause run':'Resume run'}</button>
						{#if status.phase==='Ready to copy'}
							<button class="secondary" onclick={()=>command({type:'copy'})}>Copy steadily</button>
							<button class="secondary" onclick={()=>command({type:'fast'})}>Fast copy</button>
						{:else if status.phase==='Catch up writes' && !status.following}
							<button class="secondary" onclick={()=>command({type:'catch'})}>Catch up writes</button>
						{:else if status.phase==='Verify records'}
							<button class="secondary" onclick={()=>command({type:'verify'})}>Verify records</button>
						{/if}
						{#if ['Copying','Catch up writes','Verify records','Verified'].includes(status.phase)}
							<button class="secondary" onclick={()=>command({type:'switch'})}>Switch traffic</button>
						{/if}
					</div>
				{/if}
				{#if walkthrough}<button class="secondary" onclick={skipCampaign}>End walkthrough</button>{/if}
			{/snippet}
		</ObjectivePanel>
	{:else if ready}
		<ObjectivePanel
			heading={chapter.title + ' · ' + goalNumber}
			title={script ? objective?.title ?? (campaign ? 'Your design' : 'All steps complete') : mission.title}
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
				{#if graded && report?.passed === false}<button class="secondary" onclick={explainResult}>Explain result</button>{/if}
				{#if !graded && variant}<button class="secondary" onclick={() => changeWorkload(variant.graded)}>Return to graded goal</button>{/if}
				{#if campaign && walkthrough}
					<button class="secondary" onclick={skipCampaign}>End walkthrough</button>
				{:else if campaign}
					<button class="secondary" onclick={openLesson}>Review lesson</button>
				{/if}
			{/snippet}
		</ObjectivePanel>
	{/if}
</div>
{#if storyPages}
	<StoryWindow independent={storyPages === campaign?.opening && !campaign?.independentOnly ? skipCampaign : undefined} {reviewing} pages={storyPages} subtitle={chapter.title} finish={finishStory} />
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
		{#each chapter.workloads as w, index}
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
				>Goal {index + 1} · {installedMission(w, board).title} {passed.includes(w) ? ' · Complete' : ''}</a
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
		{#if !palette.length}<p>The depot supplies the equipment. Open Node.js to change how work is assigned.</p>{/if}
		{#each palette.filter(t=>!isLive || t==='db') as tool}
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
								if (installSqlite(host)) playCue('install');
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
					if (installSqlite(host)) playCue('install');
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
			const point = placementHint ?? nearestOpenTile(board, { x: 320, y: 365 });
			if (point) put(point.x, point.y);
			else notice = 'Choose an open tile on the board.';
		}}>Place {equipment[placing].name} on an open tile</button
	>
{/if}
{#if current && settings}
	<GameWindow open inspection bind:body={inspectorBody} title={chapter.id === 'night' && current.tool === 'app' ? current.label + ' · ' + current.id : current.label} icon="Scan" dismiss={closeInspector}
		closeTarget="close-workshop-inspector" floatingGuide
		guide={!measuring && (campaign && walkthrough || script?.guideInspector) && !storyPages ? inspectorStep
			? { selector: '[data-guide-point="' + inspectorStep.point + '"]', text: inspectorStep.text }
			: step?.kind === 'measure' || step?.kind === 'inspect' || step?.kind === 'wire' || script?.guideInspector && step?.kind === 'build'
				? { selector: '[data-teach="close-workshop-inspector"]', text: 'Close this window to continue on the board.' }
				: undefined : undefined}>
		{#if id === 'the-night-shift-policy' && current.tool === 'app'}
			{@const service = new InstalledGraph(board).receiver('app')}
			{#if !service}
				<p>Connect a Node.js app to the public route so the report can reach it.</p>
			{:else if current.id === service.id}
				<p>The overnight report uses this app’s read and write permissions.</p>
			{:else}
				<p>The overnight report uses the permissions on {service.label} ({service.id}), serving {service.settings.endpoint ?? '/api/feed'}.</p>
			{/if}
		{:else if uploads && current.tool==='app'}
			{@const tables = measuring ? liveUpload : currentUpload}
			<p>POST /uploads and GET /jobs share this API. Requests that would wait over 100 ms get a 503.</p>
			<UploadReadout {tables} {id} live />
		{:else if uploads && current.tool==='db'}
			<p>Node.js creates and reads the job row. Celery writes Running and Completed. Connect both to this database.</p>
		{/if}
		{#if !measuring && !attempt && !wonAttempt && settings.editable.length}
			<h3>Settings</h3>
			{#each settings.editable as field (field.key)}
				{#if uploads && field.key==='queue/mode/Processing'}
					<fieldset class="ack-options">
						<legend>Ack timing</legend>
						{#each ['Before handoff','Buffered','Inline'] as choice}
							<label>
								<input type="radio" name="ack" checked={field.value===choice}
									data-guide-point={(objective?.cue.kind === 'inspect' && objective.cue.choice ? objective.cue.choice : field.value) === choice ? 'policy:' + field.key : undefined}
									onchange={()=>edit(()=>{if(current) setInspectorField(current,field,choice)})} />
								<span>{field.choices.find(o=>o.value===choice)?.label}
									<small>{choice==='Inline'?'Wait for the preview and return the result.':choice==='Buffered'?'Return 202 and a job ID once the file is stored and the job queued.':'Return an ID while the client is still sending the file.'}</small>
								</span>
							</label>
						{/each}
					</fieldset>
				{:else}
				<label class="policy">
					<span>{labelFor(field.label)}</span>
					<select
						data-policy={field.key}
						data-guide-point={'policy:' + field.key}
						aria-label={labelFor(field.label)}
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
							<option value={choice.value}>{labelFor(choice.label)}</option>
						{/each}
					</select>
					{#if uploads && field.help}<small>{field.help}</small>{/if}
					{#if uploads && field.key==='$level'}<small>Each level adds 88 requests per second and $8/hr.</small>{/if}
					{#if field.unavailable && current.tool === 'queue' && field.key === 'preferred'}
						<small>This workload has no jobs in the saved class.</small>
					{/if}
				</label>
				{/if}
			{/each}
		{/if}
		{#if !measuring && settings.saved.length}
			<details class="saved-settings">
				<summary>Saved settings</summary>
				{#each settings.saved as setting (setting.key)}
					<div class="saved-setting">
						<span>{labelFor(setting.label)} · {labelFor(setting.value)}</span>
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
			{@const live = scene.connections(current.id)}
			{#if live?.database}
				{@render databaseWork(live)}
				<small class="cache-note">Low query speed means connections are in each other’s way. Every core busy at full speed, still behind, means too little capacity.</small>
			{/if}
		{/if}
		{#if measuring}
			<p>Queue · {scene.queue(current)} waiting</p>
		{:else}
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
			<div class="connection">{machineName(a)} → {machineName(b)}
				{#if fixedLink(a,b)} · Installed{/if}
				{#if connectionIssue(a,b) || cableNote(a,b)}<small>{connectionIssue(a,b) || cableNote(a,b)}</small>{/if}
			</div>
		{:else}
			<p>No cables attached.</p>
		{/each}
		<button
			class="secondary"
			disabled={isLive || orders && current.tool !== "db"} data-guide-point="remove"
			onclick={() => {
				const key = selected;
				edit(() => {
					board.nodes = board.nodes.filter((n) => n.id !== key);
					board.links = board.links.filter(([a, b]) => a !== key && b !== key);
				});
				selected = '';
			}}>Remove equipment</button
		>
		{/if}
	</GameWindow>
{/if}
{#snippet databaseWork(reading: ConnectionReading)}
	{#if reading.database}
		{@const work = reading.database.activity}
		{@const coresBusy = Math.round(work.coresBusy * reading.database.cores / 100)}
		<h3>Database work right now</h3>
		<dl class="database-work">
			<dt>Busy connections</dt>
			<dd class:warn={reading.busy > reading.database.efficient}>{reading.busy} · runs best up to {reading.database.efficient}</dd>
			<dt>Query speed</dt>
			<dd class:warn={work.speed < 95}>{work.speed}% of full speed</dd>
			<dt>Cores busy</dt>
			<dd class:warn={coresBusy >= reading.database.cores}>{coresBusy} of {reading.database.cores}</dd>
			<dt>Queries</dt>
			<dd class:warn={work.answered < work.asked * 0.95}>{work.answered}/s completed of {work.asked}/s received</dd>
		</dl>
	{/if}
{/snippet}
{#if lessonOpen && lessons[id]}
	<LearningLab {progress}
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
	dismissOnBackdrop={false}
	dismiss={returnToBoard}
>
	{#if aiById.has(id)}
		<details><summary>Inspect request trace</summary>{@render orderTable(evidence)}</details>
	{/if}
	{#if orders || ['indexes','unexpected-query','hash-ring','growing-pains','short-links','sharding','viral-link','celebrity'].includes(chapter.id)}{@render orderTable(evidence)}{/if}
	{#if uploads}<UploadReadout tables={evidence} {id} card={report} previous={lastUpload} />{/if}
	{#if (id === 'oncall-alert' || id === 'oncall-sale') && report}
		<h3>PostgreSQL during the rush</h3>
		<dl class="database-work">
			{#each report.rows.filter(row => row.id.startsWith('Database ') && row.id.includes(' at peak')) as row (row.id)}
				<dt>{row.label}</dt><dd>{row.value}</dd>
			{/each}
		</dl>
	{/if}
	{#snippet visual()}
		{#if complete && chapter.title !== mission.title && !(lab && chapter.workloads.length > 1)}<h3>{mission.title}</h3>{/if}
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
	{/snippet}
	{#snippet footer()}
		{#if graded && report?.passed === false}
			<button class="secondary" onclick={explainResult}>Explain result</button>
		{/if}
		<button class="primary" onclick={closeResults}>Continue</button>
	{/snippet}
</MeasurementResult>
{#if explaining}
	<GameWindow open title={report?.passed ? 'Design review' : 'What happened'} subtitle={mission.title}
		icon="BookOpen" dismiss={returnToBoard} dismissOnBackdrop={false}>
		{#if report?.passed === false}
			<section class="result-finding" aria-label="What happened">
				{#if isLive}<p>{evidence?.[0]?.issue ?? missedGoal?.label} Your starting board has been restored.</p>
				{:else if finding}
					<p>{finding}</p>
				{:else if hasWorkedExample && !evidence?.[issueIndex]?.issue && objective}
					<p>Next step · {objective.title}</p>
				{:else}
					<p>{evidence?.[issueIndex]?.issue ?? missedGoal?.label ?? 'The design did not meet the targets.'}</p>
				{/if}
				{#each coaching ?? [] as page}
					{#each page.paragraphs as text}<p><LessonText {text} /></p>{/each}
				{/each}
			</section>
		{/if}
		{#if goalNote && !goalRecap}<p class="debrief"><strong>Why it worked</strong> {goalNote}</p>{/if}
	{#if aiById.has(id)}
		{@const interview = aiById.get(id)!}
		<h3>Defend your design</h3>
		<p>{interview.question}</p>
		<details>
			<summary>Interview self-review</summary>
			<p>Give yourself one point for each question you can answer aloud. Aim for eight.</p>
			<ol>
				<li>Which customer promise is nonnegotiable?</li>
				<li>How much capacity does peak demand require?</li>
				<li>What does the API return and which keys do you store?</li>
				<li>How does one failed request recover?</li>
				<li>How would you test the model against labeled outcomes?</li>
				<li>Where do you enforce permissions?</li>
				<li>What does each successful request cost?</li>
				<li>Which alternative would you defend if demand changed?</li>
			</ol>
		</details>
		<details>
			<summary>Show a reference design</summary>
			<p>{interview.reference}</p>
			<p>{interview.stress ? interview.summary : interview.context}</p>
			{#if interview.alternative !== interview.summary}<p>{interview.alternative}</p>{/if}
		</details>
	{/if}
		{#if report?.passed && next}<p>Next goal · {installedMission(next, board).title}</p>{/if}
		{#snippet footer()}
			<button class="secondary" onclick={returnToBoard}>Back to board</button>
			{#if !report?.passed}
				<button class="primary" onclick={() => { explaining = deferred = false; retryFromResult(); }}>Inspect board</button>
			{:else if goalRecap || complete}
				<button class="primary" onclick={() => { explaining = false; recapOpen = true; }}>Continue</button>
			{:else if next}
				<a class="primary" href={chapterHref(chapter, next)}>Next goal</a>
			{/if}
		{/snippet}
	</GameWindow>
{/if}
{#if recapOpen}
	<WorthKnowing subtitle={goalRecap ? mission.title : chapter.title} paragraphs={goalRecap ?? scenarioRecap ?? [mission.objective]}
		additionalPages={goalRecap && scenarioRecap ? [...(takeaways ?? []), { subtitle: chapter.title, paragraphs: scenarioRecap }] : takeaways}
		next={!!next} href={next ? chapterHref(chapter, next) : tierDesk(tier)}
		dismiss={() => { recapOpen = false; }} />
{/if}

<style>
	/* Keep both Celery job numbers in view beside the live order table. */
	@media (min-width: 960px) and (max-width: 1400px) {
		.order-run :global(.game-window[data-position='corner'][data-tone='live']) {
			--window-width: clamp(300px, 50vw - 220px, 460px);
			--window-gutter: 12px;
		}
		.order-run :global(.game-window[data-tone='live'] h2) { font-size: 16px; }
	}
	.migration {display:flex;flex-wrap:wrap;gap:6px;}
	.clock-track {position:relative;width:100%}
	.clock-track i {position:absolute;top:0;bottom:0;border-left:3px solid var(--lunar-amber)}
	.migration span,.migration progress {width:100%;}
	.order-progress { width: 100%; font: var(--game-label); text-align: center; border-collapse: collapse; }
	.order-progress :is(th,td) { padding: 3px; border-bottom: 1px solid var(--lunar-edge); overflow-wrap: anywhere; }
	.ack-options {border:1px solid var(--lunar-edge);padding:6px;min-width:0}
	.ack-options label {display:flex;align-items:flex-start;gap:6px;cursor:pointer;padding:6px}
	.ack-options input {width:16px;height:16px;flex:none;accent-color:var(--lunar-mint)}
	.ack-options small {display:block;line-height:1.5;margin-top:4px}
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
	.cache-split .hit { background: var(--lunar-mint); transition: width var(--meter-transition); }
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
	.connection-bar i { display: block; height: 100%; transition: width var(--meter-transition); }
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
