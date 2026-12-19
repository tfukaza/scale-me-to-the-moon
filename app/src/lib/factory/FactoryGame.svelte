<script lang="ts">
	import LessonTable from '$lib/ui/LessonTable.svelte';
	import MachineSize from './MachineSize.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { buildReadiness, buildSignature } from './build-readiness';
	import { playCue, resultCue } from '$lib/audio/cues';
	import { finishRun } from '$lib/factory/finish-run';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import ResultConfetti from './ResultConfetti.svelte';
	import RequestPath from './RequestPath.svelte';
	import ReplyControls from '$lib/factory/ReplyControls.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { publishingArt, stackLabel, stackNames } from '$lib/factory/stack-art';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { guidedProgress, workshopDesk, workshopSeed } from '../campaign/guided-progress';
	import { cacheLiveGoals, cacheResultGoals, cacheStaleLimit, cacheTuningComplete, cacheWorkshopPassed, connectedCache, type CachePhase, type CacheRun } from '../campaign/cache-walkthrough';
	import WorkshopComplete from '../campaign/WorkshopComplete.svelte';
	import type { Mission } from '../campaign/runtime';
	import WorthKnowing from '../campaign/WorthKnowing.svelte';
	import { recaps } from '../campaign/recaps';
	import type { TutorialMessage } from './tutorial-prompts';
	import GameShell from '$lib/ui/GameShell.svelte';
	import { PaceClock, webTiming } from '$lib/game/pace';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { read as readCampaign, write as writeCampaign, remove as removeCampaign } from '$lib/campaign/progress';
	import { validBoard, archiveFactoryRun, factoryKey, factoryPasses, readFactoryRun, readPlayableFactoryRun, rememberWorkshop } from '$lib/factory/workshops';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import RoutingInspector from './RoutingInspector.svelte';
	import MapView from '$lib/factory/Map.svelte';
	import Plot from '$lib/factory/Plot.svelte';

	import ScenarioDesk from './ScenarioDesk.svelte';
	import ScenarioTabs from './ScenarioTabs.svelte';
	import { standaloneTierAvailable, tierSlug } from '$lib/campaign/availability';
	import { difficulties, newGradHints, playableOffers, scenarioById, type Difficulty, type GoalProgress, type ScenarioSelection } from './scenario-menu';
	import ScenarioGoals from './ScenarioGoals.svelte';
	import MachineLoad from './MachineLoad.svelte';

	import { MonitorTransitions, RunRecorder, type RunLog } from '../measure/run';
	import { newSeed } from '$lib/factory/incidents';
	import { Factory, forecastFactory, qualifyFactory } from '$lib/factory/engine';
	import ScenarioScorecard from './ScenarioScorecard.svelte';
	import { countMetric, type BenchmarkFrame, goalReading, histogramMetrics, readScorecards, recordScorecard, type Scorecard } from './scorecard';
	import ScoreGoalMeter from './ScoreGoalMeter.svelte';
	import { benchmarkFactory, surgeSummary } from './surge-summary';
	import { surgeAuthorTarget, surgeReadTarget } from './surges';
	import {
		offers,
		wireExplanation,
		identifyInstallations,
		restoreBoardLayout,
		deckBounds,
		moveMachine,
		resizeMachine,
		uninstall,
		starter, publishingStarter,
		place,
		setReplyBlock,
		copyBoard,
		hourly,
		link,
		cableDirection,
		machines,
		type Machine,
		type CableRims, type Connection,
		type Kind,
		type Offer,
		type Board,
	} from '$lib/factory/topology';
	import type { Trace } from '$lib/factory/workload';
	import '../../routes/factory.css';
	import { goto } from '$app/navigation';
	import { audienceWindowSeconds, newService, restoreService, serviceSnapshot, changeService } from './service';
	import AudienceTable from './AudienceTable.svelte';
	import { Tutorial, tutorialBoard, tutorialReadTarget, tutorialReplyDeadlineMs, tutorialSampleSeconds, tutorialWarmupSeconds, type TutorialAudienceCheck } from './tutorial';
	import { startTutorialMeasurement, tutorialFactory, tutorialProfile } from './tutorial-profile';
	import { tutorialControls, tutorialPrompt, type TutorialAction } from './tutorial-prompts';
	import WorkshopLessonWindow from '../campaign/WorkshopLessonWindow.svelte';
	import TutorialPrompt from './TutorialPrompt.svelte';
	import { suggestedCache } from './isometric';
	import { cableDrop, dropOnCable, dropSummary } from './cable-drop';
	import CacheLifetime from './CacheLifetime.svelte';
	import TutorialCacheResults from './TutorialCacheResults.svelte';
	import { cacheLifetimes, defaultCachePolicy, setCacheLifetime } from './cache-policy';
	import { available, choices, command, find, flag, id, mountMoonTools, optional, page } from './webmcp/tools';
	import { cable, deckActions, deckView, machine, replyCable, validRouteEdit, wireDetails } from './webmcp/deck';
	const archiveScoreVersion = 2;
	let { tutorial = false, workshop }: { tutorial?: boolean; workshop?: Mission } = $props();
	const workshopProgress = untrack(() => guidedProgress<{
		board: Board; phase: CachePhase; direct?: CacheRun; small?: CacheRun; cached?: CacheRun;
		shared?: CacheRun; tuning?: Partial<Record<number, CacheRun>>; latest?: CacheRun; examinedSamples?: boolean;
	}>(workshop, 2));
	let lessonReady = $state(false), lessonPaused = $state(false), lessonReset = $state(0);
	let cachePhase = $state<CachePhase>('baseline');
	let cacheDirect = $state.raw<CacheRun>();
	let cacheLong = $state.raw<CacheRun>();
	let cacheSmall = $state.raw<CacheRun>();
	let cacheShared = $state.raw<CacheRun>();
	let cacheTuning = $state.raw<Partial<Record<number, CacheRun>>>({});
	let examinedSamples = $state(false);
	let cacheLatest = $state.raw<CacheRun>();
	const guideActive = $derived(!!workshop && cachePhase !== 'free');
	const lesson = untrack(() => tutorial ? new Tutorial(true, true) : null);
	const lib = [
		{ kind: 'router', color: '#90bfad' },
		{ kind: 'balance', color: '#90bfad' },
		{ kind: 'app', color: '#e5ac7f' },
		{ kind: 'cache', color: '#c4a1cd' },
		{ kind: 'primary', color: '#97b7d5' },
		{ kind: 'replica', color: '#aca1d2' },
	] as const;
	let offer = $state<Offer>(untrack(() => tutorial ? tutorialProfile.offer : workshop ? offers[0] : playableOffers[0])),
		board = $state<Board>(untrack(() => workshop ? publishingStarter(false) : tutorialBoard()));
	const initialFactory = untrack(() => tutorial ? tutorialFactory(board) : new Factory(board, offer, 7143, newService('online')));

	let sim = $state.raw(initialFactory),
		rev = $state(0),
		running = $state(untrack(() => !tutorial)),
		speed = $state(1);
	/** The simulated time the floor shows, read every frame by the renderer. */
	const pace = new PaceClock();
	$effect(() => {
		const current = sim;
		untrack(() => pace.reset(current.now));
	});
	let introPage = $state(0);
	let modal = $state(untrack(() => tutorial ? 'tutorial-brief' : '')),
		selected = $state(''),
		placing = $state<Kind | null>(null),
		toast = $state(''),
		trace = $state<Trace | null>(null);
	let viewedCache = $state(0), viewedAuthor = $state(0);
	let tried = $state<Record<string, number>>({}),
		won = $state<string[]>([]);
	let previousWins = $state<string[]>([]);
	let qualified = $state<string[]>([]);
	let historyStage = $state('Forecast');
	const hasScoreHistory = $derived(modal === 'history' && !!readScorecards(offer.name, historyStage).length);
	let clickWin = $state(false);
	let hasRun = $state(false);
	let preview = $state.raw<ScenarioSelection>();
	const browsing = $derived(modal === 'scenarios' || modal === 'preview');
	const currentScenario = $derived(workshop ? undefined : scenarioById.get(offer.id));
	const newGrad = $derived(!tutorial && currentScenario?.difficulty === 'New Grad');
	const standardDock = $derived(!tutorial);
	let buildGuide = $state(true);
	let buildButton = $state<HTMLButtonElement>();
	const readiness = $derived(newGrad ? buildReadiness(board) : undefined);
	const standaloneFirstStep = $derived.by(() => {
		if (!readiness || browsing) return;
		if (!board.nodes.some(node => node.kind === 'app')) return 'Build a Node.js app server and place it on an open tile.';
		if (!board.nodes.some(node => node.kind === 'primary')) return 'Build a PostgreSQL primary and place it on an open tile.';
		if (!readiness.ingress) return 'Drag from the modem to the app server. On touch, tap its rim, then the app server.';
		if (!readiness.ready) return 'Connect the app server’s rim to the PostgreSQL writer.';
		if (!baseline && !comparison) return 'Select Measure to test your starting design against the production surge.';
	});
	function showConstructionGuide() {
		buildGuide = true;
		void tick().then(() => {
			if (!board.nodes.some(node => node.kind === 'primary') || !board.nodes.some(node => node.kind === 'app')) {
				buildButton?.focus({ preventScroll: true });
			} else if (readiness?.ready) {
				document.querySelector<HTMLElement>('[data-teach="run-forecast"]')?.focus({ preventScroll: true });
			} else {
				const source = board.nodes.find(node => node.kind === (readiness?.ingress ? 'app' : 'client'));
				if (source) map?.focusCableSource(source.id);
			}
		});
	}

	const simple = $derived(tutorial);
	const readGoal = $derived(offer.requireFreshReads ? 'Fresh reads within 200 ms' : 'Reads within 200 ms');
	let seeds = $state<Record<string, number>>({});
	const forecastSeed = $derived(seeds[offer.id] ?? workshopSeed);
	const scoreKey = $derived(offer.hazard ? offer.id + '@' + forecastSeed : offer.id);
	let chart = $state<'rate' | 'latency'>('rate'),
		paletteOpen = $state(false),
		eventFilter = $state('All events'),
		historyOpen = $state(false);
	type Forecast = ReturnType<typeof forecastFactory>;
	type FactoryRun = {
		board: Board; checkpoint?: ReturnType<Factory['checkpoint']>; offer: string;
		tried?: Record<string, number>; won?: string[]; qualified?: string[]; seeds?: Record<string, number>;
		archiveScoreVersion?: number;
		newGradScoreVersion?: number; previousWins?: string[];
		baseline?: Forecast | null; baselineCard?: Scorecard; comparison?: Forecast | null;
	};
	let baseline = $state.raw<Forecast | null>(null);
	let comparison = $state.raw<Forecast | null>(null);
	let coverage = $state.raw<ReturnType<typeof qualifyFactory>>(null);
	let forecastCard = $state.raw<Scorecard | undefined>();
	let tutorialMeasuring = $state(false);
	let baselineCard = $state.raw<Scorecard | undefined>();
	let customerExample = $state.raw<Trace | null>(null);
	const customerPath = $derived(customerExample?.steps.flatMap(step => step.node ? [step.node] : []) ?? []);
	let forecastTrace = $state.raw<Trace | null>(null);
	let forecastTraceHeading: HTMLHeadingElement | undefined = $state();
	let dialogOpener: HTMLElement | undefined;
	let clearedGoal = $state('');
	let completionPending = false;
	let gameConsole: GameShell;
	const measuredPass = $derived(forecastCard?.passed === true);
	const resultPassed = $derived(workshop ? !!cacheLatest && cacheWorkshopPassed(cacheLatest) : measuredPass);
	const brief = $derived(modal === 'preview' ? preview : undefined);
	const scenarioPanelId = $props.id();
	let scenarioTier = $state<Difficulty>('New Grad');
	let workspaceDialog = $state<HTMLDialogElement>();
	let workspaceBody = $state<HTMLDivElement>();
	let pickerScroll = 0;
	let briefReturn: string | undefined;
	const windowSubtitle = $derived(brief ? [brief.difficulty, brief.client].filter(Boolean).join(' · ')
		: modal === 'tutorial-brief' ? 'Tutorial' : modal === 'tutorial-results' ? 'Your first web server'
		: modal === 'history' ? offer.name
		: modal === 'forecast' ? offer.name + ' · 30 s production deploy' : undefined);
	$effect(() => {
		scenarioTier;
		if (workspaceBody && modal === 'scenarios') workspaceBody.scrollTop = 0;
	});
	let forecastType = $state<'baseline' | 'comparison'>('baseline');
	const primaryId = $derived(board.nodes.find((n) => n.kind === 'primary')?.id);
	const workshopCache = $derived(board.nodes.find(node => node.kind === 'cache'));
	const workshopApp = $derived(board.nodes.find(node => node.kind === 'app'));
	const cacheReady = $derived(connectedCache(board));
	const workshopTtl = $derived(workshopCache?.cachePolicy?.ttl ?? defaultCachePolicy.ttl);
	const cacheMeasureAllowed = $derived(!guideActive || cachePhase === 'baseline' ||
		cacheReady && cachePhase !== 'review');
	const cacheWire = $derived.by(() => {
		if (!guideActive || cachePhase === 'baseline' || cachePhase === 'review') return;
		for (const [from, to] of [[workshopCache?.id, primaryId], [workshopApp?.id, workshopCache?.id], [workshopApp?.id, primaryId]]) {
			if (from && to && workshopCache && !board.links.some(link => link[0] === from && link[1] === to && link[3] !== 'block')) return { from, to };
		}
	});
	const cacheGuide = $derived.by((): TutorialMessage | undefined => {
		if (!workshop || modal || measuring || cachePhase === 'review') return;
		const at = (target: string, text: string): TutorialMessage => ({ selector: '[data-teach="' + target + '"]', text });
		if (cachePhase === 'free') return cacheLatest
			? at('result', 'Workshop complete. Open Result to review your results.')
			: at('run-forecast', 'Workshop complete. Choose Measure to try another run.');
		if (cachePhase === 'baseline') return at('run-forecast', 'Measure the starting design. Look for requests waiting at the primary.');
		if (!workshopCache) {
			if (placing === 'cache') return { selector: '[data-teach="tile"]', text: 'Choose an open tile or press Enter to place Redis. Redis keeps popular copies in memory.' };
			return paletteOpen ? at('cache', 'Select Redis from the equipment menu.') : at('build', 'Open Build to add Redis. The primary still handles writes and reads that miss the cache.');
		}
		if (cacheWire) {
			const { from, to } = cacheWire;
			const destination = map?.controls.source === from;
			return {
				...at((destination ? 'machine:' + to : 'cable:' + from), 'Connect ' + board.nodes.find(node => node.id === from)?.label +
					' to ' + board.nodes.find(node => node.id === to)?.label + '. Drag between the machines, or press Enter on the rim and then on the destination.'),
				destination: '[data-id="' + to + '"]',
			};
		}
		if (cachePhase === 'capacity' && !examinedSamples)
			return at('result', 'Open Result and compare the cold miss and hit for the same key.');
		if (cachePhase === 'capacity' && workshopApp?.level === 1)
			return at('machine:' + workshopApp.id, 'Look at the app queue in Result. Inspect Node.js and increase its size, then replay.');
		if (cachePhase === 'author') return board.authorPrimary
			? at('machine:' + workshopApp?.id, 'Inspect Node.js and turn off Author reads use primary.')
			: at('run-forecast', 'Measure the same design. Check whether authors got the version they just saved.');
		if (cachePhase === 'tune' && !board.authorPrimary)
			return at('machine:' + workshopApp?.id, 'Restore Author reads use primary before testing Redis lifetime.');
		if (cachePhase === 'tune') {
			if (workshopTtl === 8 || workshopTtl === 4 && cacheTuning[4])
				return at(selected === workshopCache.id ? 'cache-ttl' : 'machine:' + workshopCache.id,
					'Try a shorter cache lifetime. Find the longest lifetime that meets all three goals.');
			if (workshopTtl === 2 && cacheTuning[2] && !cacheTuning[4])
				return at(selected === workshopCache.id ? 'cache-ttl' : 'machine:' + workshopCache.id,
					'Test the next longer lifetime to confirm the trade-off. Finish with the qualifying setting.');
			return at(selected ? 'close-workshop-inspector' : 'run-forecast',
				'Measure this cache lifetime with the author route restored.');
		}
		return at('run-forecast', 'Measure the installed cache at 8 seconds. Check which machine still has a queue.');
	});

	let monitorOpen = $state(false);
	let map = $state<MapView>();
	function closeFloorTools() {
		selected = '';
		customerExample = null;
		monitorOpen = paletteOpen = false;
		map?.dismissTool();
	}
	function closeForMeasure() {
		modal = '';
		closeFloorTools();
	}
	function closeInspector() {
		const previous = selected;
		selected = '';
		customerExample = null;
		tick().then(() => map?.focusNode(previous));
	}
	async function inspect(n: Machine) {
		if (!inspectionAvailable) return;
		customerExample = null;
		selected = n.id;
		placing = null;
		paletteOpen = monitorOpen = false;
		await tick();
		const target = workshop && n.kind === 'cache' ? '[data-teach="cache-ttl"]' :
			'.inspect-body button, [data-teach="close-workshop-inspector"]';
		document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
	}
	async function inspectCustomer(example: Trace) {
		customerExample = example;
		await tick();
		document.querySelector<HTMLElement>('[data-customer-example]')?.focus();
	}
	const forecastAction = $derived(newGrad && !baseline ? 'baseline' : 'comparison');
	let practiceRole = $state<'read' | 'edit'>('read');
	let measuring = $state.raw<Factory | null>(null);
	let inspectingMeasurement = $state(false);
	/**
	 * The floor between measurements, played by the shell's loop. The engine advances whole seconds (lessons
	 * observe each one); the floor plays its traffic at the pace.
	 */
	const live: LiveModel = {
		active: () => running && !lessonPaused && modal !== 'forecast',
		pace: () => webTiming.pace,
		traffic: () => (measuring ?? sim).traffic,
		now: () => sim.now,
		advance(target) {
			while (sim.now < target) advance(1);
			return sim.now;
		},
		changed: () => {},
	};

	function* watchMeasurement(opener: HTMLButtonElement | undefined, run: RunRecorder): Generator<BenchmarkFrame, void> {
		const type = forecastAction;
		if (workshop || newGrad) run.log.seed = workshop ? workshopSeed : forecastSeed;
		const trial = benchmarkFactory(copyBoard(board), offer, run.log.seed);
		try {
			let step = trial.next();
			while (!step.done) {
				if (step.value.factory) measuring = step.value.factory;
				rev++;
				yield workshop && step.value.factory
					? { ...step.value.frame, goals: cacheLiveGoals(step.value.factory) } : step.value.frame;
				step = trial.next();
			}
			run.log.cases[0].name = step.value.forecast.result.incident?.label ?? offer.name;
			run.log.cases[0].events = step.value.forecast.journal;
			run.log.cases[0].passed = step.value.forecast.result.passed;
			seeds[offer.id] = run.log.seed;
			if (workshop) {
				const result = step.value.forecast;
				const goals = cacheResultGoals(result);
				const passed = cacheWorkshopPassed(result);
				const logCase = run.log.cases[0];
				logCase.name = workshop.title;
				logCase.passed = passed;
				logCase.events = [...result.journal.slice(0, -1), {
					at: result.journal.at(-1)?.at ?? result.result.end, kind: 'result', label: passed ? 'Goals met' : 'Goals missed',
					detail: goals.filter(goal => !goal.met).map(goal => goal.label).join(' · ') || undefined,
					critical: !passed,
				}];
				cacheLatest = result;
				const previousPhase = cachePhase;
				if (cachePhase === 'baseline') {
					cacheDirect = result;
					cachePhase = 'install';
				} else if (cacheReady && workshopTtl === 8 && workshopApp?.level === 1 && cachePhase === 'install' && result.repeatedRead) {
					cacheSmall = result;
					cachePhase = 'capacity';
				} else if (cacheReady && workshopTtl === 8 && workshopApp?.level === 2 && board.authorPrimary && cachePhase === 'capacity' && examinedSamples) {
					cacheLong = result;
					cachePhase = 'author';
				} else if (cacheReady && workshopTtl === 8 && !board.authorPrimary && cachePhase === 'author') {
					cacheShared = result;
					cachePhase = 'tune';
				} else if (cacheReady && board.authorPrimary && cachePhase === 'tune') {
					cacheTuning = { ...cacheTuning, [workshopTtl]: result };
					if (cacheTuningComplete(cacheTuning, workshopTtl)) {
						cachePhase = 'review';
						workshopProgress.pass();
					}
				} else if (cachePhase === 'free' && passed) workshopProgress.pass();
				recordScorecard({ ...cacheMeasurementCard(result), log: run.log });
				if (cachePhase === 'free') playCue(resultCue(passed));
				else if (cachePhase === 'review') playCue('scenario');
				else playCue(previousPhase !== cachePhase || passed ? 'goal' : 'complete');
				dialogOpener = opener;
				forecastTrace = null;
				modal = 'forecast';
				save();
			} else runForecast(type, opener, step.value.forecast, step.value.qualification, run.log);
		} finally {
			measuring = null;
		}
	}
	function tutorialGoalReadings(check: TutorialAudienceCheck | null) {
		return [
			goalReading('readers', 'On-time reads', check?.onTimePercent ?? null, tutorialReadTarget, '%'),
			goalReading('author', 'Fresh author reread', check?.freshAuthorReplies ?? null, tutorialProfile.targets.freshAuthorReads, 'count'),
		];
	}
	let tutorialLog = $state.raw<RunLog>();
	function* watchTutorialMeasurement(opener?: HTMLButtonElement, run?: RunRecorder): Generator<BenchmarkFrame, void> {
		if (!lesson) return;
		const measurement = startTutorialMeasurement(board, lesson, run?.log.seed);
		if (!measurement) return;
		const { factory: test, run: playback } = measurement;
		measuring = test;
		const total = playback.duration / playback.interval;
		tutorialMeasuring = true;
		const start = test.time;
		const monitor = new MonitorTransitions();
		monitor.read(test.monitorSnapshot());
		try {
			for (let elapsed = 1; elapsed <= total; elapsed++) {
				playback.step(); rev++;
				const events = monitor.read(test.monitorSnapshot()).map(e => ({ ...e, at: Math.max(0,e.at - start) }));
				if (elapsed === 1) events.push({ at: 0, kind: 'traffic', label: 'Readers arrive', detail: test.lastRate + ' requests/s' });
				if (test.lastAuthor && test.lastAuthor.start >= (test.time - 1) * 1000)
					events.push({ at: test.time, kind: test.lastAuthor.ok ? 'traffic' : 'impact', label: 'Author rereads the featured post',
						detail: test.lastAuthor.ok ? test.lastAuthor.ms + ' ms' : test.lastAuthor.failure, critical: !test.lastAuthor.ok });
				const check = lesson.snapshot(test).audienceCheck;
				if (check && elapsed === total) events.push({ at: elapsed, kind: 'result', label: check.freshAuthorReplies + ' fresh author rereads · ' + (check.onTimePercent?.toFixed(1) ?? '0') + '% on-time reads' });
				yield {
					stage: elapsed < tutorialWarmupSeconds ? 'Warming up' : 'Sampling replies',
					elapsed, total, events, goals: tutorialGoalReadings(check),
				};
			}
			tutorialLog = run?.log;
			dialogOpener = opener;
			modal = 'tutorial-results';
			playCue(resultCue(tutorialPassed));
		} finally {
			measuring = null; tutorialMeasuring = false;
			if (modal !== 'tutorial-results') {
				lesson.invalidate();
				rev++;
			}
		}
	}
	function runForecast(type: 'baseline' | 'comparison', opener?: HTMLElement,
		forecast = forecastFactory(board, offer, forecastSeed), qualification = qualifyFactory(board, offer, forecastSeed), log?: RunLog) {


		const previouslyPassed = goalProgress.passed ?? [];
		forecastType = type;
		forecastTrace = null;
		if (type === 'baseline') baseline = forecast;
		else comparison = forecast;
		coverage = qualification;
		tried[scoreKey] = forecast.result.score;
		if (coverage ? coverage.qualified : forecast.result.passed) {
			if (!won.includes(offer.id)) {
				completionPending = newGrad;
				won = [...won, offer.id];
			}
			if (coverage && !qualified.includes(offer.id)) qualified = [...qualified, offer.id];
		}
		const card = surgeCard(forecast.result, type === 'baseline' ? 'Baseline forecast' : 'Forecast',
			forecast.cost, type === 'comparison' ? coverage : null, forecast.database?.waiting, forecast.peakAppQueue);
		if (log) card.log = log;
		clearedGoal = !card.passed && goalProgress.active
			? currentScenario?.goals.find(goal => !previouslyPassed.includes(goal.id) && goalProgress.passed?.includes(goal.id))?.label ?? ''
			: '';
		forecastCard = finishRun(card, clearedGoal ? 'goal' : undefined) ?? card;
		if (type === 'baseline') baselineCard = forecastCard;
		dialogOpener = opener;
		modal = 'forecast';
		save();
	}
	function diagnoseBuild(run: CacheRun) {
		const { result, peakAppQueue, database, slowest, staleRead, author } = run;
		const waiting = database?.waiting ?? 0;
		if (result.goals?.lease === false) return { text: 'This design exceeds the lease limit. Remove unused equipment or reduce a machine size, then measure again.' };
		if (run.readiness?.ready === false || !result.metrics?.onTime && slowest?.failure && !waiting && !peakAppQueue)
			return { text: 'Check where the request stopped. The modem, app and PostgreSQL need a working round trip.', trace: slowest };
		if (result.goals?.read === false) {
			if (offer.requireFreshReads && (result.deadlineScore ?? 0) >= surgeReadTarget && staleRead)
				return { text: 'Replies were fast enough, but too many served an older edition. Try a shorter Redis lifetime.', trace: staleRead };
			if (peakAppQueue >= waiting && peakAppQueue > 0)
				return { text: 'Requests are waiting at Node.js. Increase app size or spread the traffic across two apps through NGINX.', trace: slowest };
			if (waiting > 0) return { text: offer.id === 'catalog'
				? 'Requests are waiting at PostgreSQL. Increase the primary size and compare the queue and lease.'
				: 'Requests are waiting at PostgreSQL. Try Redis to reuse copies of the most frequently read pages.', trace: slowest };
		}
		if (result.goals?.author === false)
			return { text: 'Check the author reread. Route it directly to the PostgreSQL writer that accepted the edit.', trace: author };
		return { text: newGradHints[offer.id] ?? 'Inspect a sample request to see where it was delayed.', trace: slowest };
	}

	function cacheMeasurementCard(run: CacheRun): Scorecard {
		return {
			...surgeCard(run.result, 'Workshop measurements', run.cost, null, run.database?.waiting),
			scenario: workshop?.title ?? offer.name,
			passed: cacheWorkshopPassed(run),
			summary: { goals: cacheResultGoals(run) },
		};
	}

	function surgeCard(result: NonNullable<Factory['surges']['last']>, stage: string, cost: number,
		qualification: ReturnType<typeof qualifyFactory> = null, peakWaiting?: number, peakAppQueue?: number): Scorecard {
		const metrics = result.metrics;
		const replies = metrics?.replies;
		const orbital = offer.id === 'relay';
		const outage = metrics?.outage;
		const measuredReads = replies ? metrics?.reads ?? 0 : 0;
		const measuredOutage = outage ? metrics?.incidentReads ?? 0 : 0;
		const equipment = board.nodes.filter(node => node.kind !== 'client').map(node =>
			node.id + ' L' + node.level + (node.cachePolicy ? ' (' + node.cachePolicy.ttl + 's cache)' : '')
			+ (orbital && node.kind === 'balance' ? ' (health checks ' + (node.healthChecks === false ? 'off' : 'on') + ')' : '')).join(' · ');
		const routes = board.links.map(([from, to]) => from + ' → ' + to).join(', ');
		const seed = result.incident?.seed ?? forecastSeed;
		return {
			scenario: offer.name, stage,
			version: offer.id === 'archive' ? archiveScoreVersion : offer.id === 'blog' ? 3 : orbital || newGrad ? 2 : undefined,
			workload: 'Seed ' + seed + ' · 30s peak · ' + offer.mix,
			design: equipment + ' · ' + (routes || 'No cables'), passed: qualification ? qualification.qualified : result.passed,
			summary: surgeSummary(result, offer, cost, qualification),
			changes: stage === 'Live surge' ? result.changes ?? sim.events.filter(e => e.tag === 'BUILD' && e.time >= result.end - 30 && e.time < result.end)
				.map(e => ({ at: e.time, action: e.text })).reverse() : undefined,
			rows: [
				countMetric('public-promise', readGoal, metrics ? (offer.requireFreshReads ? metrics.freshOnTime
					: metrics.onTime - (metrics.onTimeWrongDataset ?? 0)) : 0, metrics?.reads ?? 0),
				countMetric('public-delivered', 'Successful public replies by score close', replies?.delivered ?? 0, measuredReads),
				countMetric('public-late', 'Successful public replies after 200 ms', replies ? replies.delivered - (metrics?.onTime ?? 0) : 0, measuredReads),
				countMetric('public-missing', 'No successful public reply by score close', replies ? measuredReads - replies.delivered : 0, measuredReads),
				orbital
					? countMetric('public-seconds-meeting-target', 'Demand seconds meeting the 95% deadline target', outage?.secondsMeetingTarget ?? 0, outage?.demandSeconds ?? 0)
					: countMetric('public-uptime', 'Observed public uptime by demand second', replies?.replySeconds ?? 0, replies?.demandSeconds ?? 0),
				...(offer.requireFreshReads ? [countMetric('public-latency', 'Public reads within 200 ms', metrics?.onTime ?? 0, metrics?.reads ?? 0)] : []),
				countMetric('author', offer.id === 'catalog' ? 'Merchant rereads with latest edit' : offer.id === 'transit-alerts' ? 'Dispatch rereads with latest update' : 'Author rereads with latest edit',
					metrics?.authors ?? 0, metrics ? surgeAuthorTarget : 0),
				...(result.incident ? [
					countMetric('incident', orbital ? 'Outage reads within 200 ms' : 'Public promise during incident', metrics?.incidentMet ?? 0, metrics?.incidentReads ?? 0),
					...(orbital ? [
						countMetric('outage-late', 'Successful outage replies after 200 ms', outage?.late ?? 0, measuredOutage),
						countMetric('outage-missing', 'Outage reads with no successful reply by score close', outage?.missing ?? 0, measuredOutage),
					] : []),
				] : []),
				{ id: 'stale', label: 'Stale public replies', value: result.staleReads ?? null },
				...(newGrad || workshop ? [
					{ id: 'cache-misses', label: 'Public cache misses', value: metrics?.cacheMisses ?? null },
					{ id: 'peak-waiting', label: 'Peak primary queue', value: peakWaiting ?? null },
					...(offer.id === 'watch-party' ? [{ id: 'peak-app-queue', label: 'Peak app queue', value: peakAppQueue ?? null }] : []),
					{ id: 'wrong-dataset', label: 'Replies from a different dataset', value: metrics?.wrongDataset ?? null },
				] : []),
				{ id: 'peak-lease', label: 'Peak lease', value: metrics?.maxCost ?? cost, unit: '$/hr' },
				{ id: 'accrued-lease', label: 'Lease accrued during peak', value: metrics ? +(metrics.rentSeconds / 3600).toFixed(3) : null, unit: '$' },
				...(qualification ? [countMetric('coverage', 'Active target and onset cases passed', qualification.passed, qualification.tested)] : []),
				...histogramMetrics(metrics?.timing ?? {}, 'Successful public response'),
			],
		};
	}
	function adjustDesign() {
		modal = '';
		const primary = board.nodes.find(node => node.id === primaryId);
		if (offer.id === 'catalog' && primary) void inspect(primary);
		save();
	}
	async function inspectForecastTrace(example: Trace | null) {
		if (!example) return;
		forecastTrace = example;
		await tick();
		forecastTraceHeading?.focus({ preventScroll: true });
		forecastTraceHeading?.parentElement?.scrollIntoView({ block: 'nearest' });
	}
	function showStaleReply(reply: Trace) {
		void inspectForecastTrace(reply);
	}
	function closeMonitor() {
		monitorOpen = false;
		tick().then(() => document.querySelector<HTMLElement>('.monitor-toggle')?.focus());
	}
	async function toggleMonitor() {
		if (monitorOpen) {
			closeMonitor();
			return;
		}
		selected = '';
		paletteOpen = false;
		monitorOpen = true;
		await tick();
		document.querySelector<HTMLElement>('.monitor-drawer .close')?.focus();
	}
	async function inspectMonitor(target: string) {
		const machine = target.startsWith('node:') && board.nodes.find(n => n.id === target.slice(5));
		if (machine) {
			await inspect(machine);
			return;
		}
		selected = '';
		paletteOpen = false;
		monitorOpen = true;
		trace = target === 'trace:stale' ? sim.lastStaleRead : sim.lastDeadlineRead;
		await tick();
		document.querySelector<HTMLElement>('.monitor-drawer .close')?.focus();
	}
	function cancelPlacement() {
		placing = null;

	}
	function dismiss() {
		if (modal) close();
		else if (selected) closeInspector();
		else if (map?.dismissTool()) return true;
		else if (paletteOpen) paletteOpen = false;
		else if (monitorOpen) closeMonitor();
		else return false;
		return true;
	}

	let undo: Board[] = [];
	let undoCount = $state(0),
		toastTimer: ReturnType<typeof setTimeout>;
	const selectedNode = $derived(board.nodes.find((n) => n.id === selected));
	const liveCustomers = $derived.by(() => {
		rev;
		const active = measuring ?? sim;
		return { profiles: active.customerProfiles, stale: active.lastStaleRead, expired: active.lastExpiredRead };
	});

	const metrics = $derived.by(() => {
		rev;
		const active = measuring ?? sim;
		return {
			rate: active.lastRate,
			throughput: active.lastThroughput,
			service: serviceSnapshot(active.service),
			// Both getters use public then author. Keep the cumulative counts
			// and take only the role and promise from the rolling profiles.
			audience: selectedNode?.kind === 'client' ? active.audienceRows.map((row, index) => {
				const { label, promise } = liveCustomers.profiles[index];
				return { ...row, label, promise };
			}) : [],
			p95: active.p95,
			served: active.served,
			deadlineRate: active.lastPublicDeadlineRate,
			cost: hourly(board),
			history: active.history.slice(),
			logs: active.events.slice(),
			traces: active.traces.slice(),
			time: active.time,
			monitor: active.monitorSnapshot(),
			surge: active.surges.status(active.time),
			last: active.surges.last,
			routing: selectedNode ? active.inspectRouting(selectedNode) : null,
			lastCustomer: active.lastCustomer,
			pendingCustomer: active.pendingCustomer,
			practiceReplies: active.practiceReplies.slice(),
			machine: selectedNode && selectedNode.kind !== 'client' ? active.machineSnapshot(selectedNode) : null,
			cache: selectedNode?.kind === 'cache' ? active.cacheSnapshot(selectedNode.id) : null,
		};
	});
	const clock = (t: number) =>
		String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
	const lessonState = $derived.by(() => {
		rev;
		return lesson?.snapshot(sim);
	});
	const task = $derived(lessonState?.task);
	const tutorialCanMeasure = $derived(task?.kind === 'observe' && !lessonState?.reading);
	const lessonStage = $derived(lessonState?.lesson);
	let explainTutorial = $state(false);
	const tutorialPassed = $derived(!!lessonState?.reading);
	const windowTitle = $derived(brief?.name ?? (modal === 'scenarios' ? 'Scenarios'
		: modal === 'tutorial-brief' ? 'Your first web server' : modal === 'tutorial-results' ? (tutorialPassed ? 'Scenario complete' : 'Goal incomplete')
		: modal === 'history' ? 'Scorecard history'
		: measuredPass ? 'Scenario complete' : clearedGoal ? 'Goal complete' : 'Benchmark result'));
	const guidedTutorial = $derived(!!lessonStage && lessonStage !== 'free');
	const tutorialBuilding = $derived(tutorial && (task?.kind === 'build' || task?.kind === 'connect'));
	const inspectionAvailable = $derived(!tutorialBuilding);
	const wiringAvailable = $derived(!tutorial || task?.kind === 'connect' || task?.kind === 'disconnect' || task?.kind === 'reroute');
	const guidedConnection = $derived(task?.kind === 'connect' ? { from: task.from.id, to: task.to.id } :
		undefined);
	const buildItems = $derived(lib.filter(item => canEquip(item.kind)));
	const goalProgress: GoalProgress = $derived.by(() => {
		const passed: string[] = [];
		const missed: string[] = [];
		const result = comparison?.result ?? baseline?.result;
		const results = coverage ? coverage.goals : result?.goals;
		if (results) {
			for (const [id, met] of Object.entries(results)) (met ? passed : missed).push(id);
		} else if (result?.passed) passed.push('read', 'author', 'lease');
		if (coverage) (coverage.qualified ? passed : missed).push('coverage');
		else if (qualified.includes(offer.id)) passed.push('coverage');
		const active = currentScenario?.goals.find(goal => !passed.includes(goal.id))?.id;
		return { active, passed, missed };
	});
	let controlStep = $state(tutorialControls.length);
	const controlPrompt = $derived(board.nodes.length === 1 ? tutorialControls[controlStep] : undefined);
	const prompt = $derived(!modal && !tutorialMeasuring && lessonState ? controlPrompt ?? tutorialPrompt(lessonState, {
		selected, paletteOpen, placing, viewedCache, viewedAuthor, monitorOpen,
		viewingStale: !!trace && trace.id === lessonState.ttlBefore?.staleTrace?.id,
		wiring: !!map?.controls.source,
		source: map?.controls.source ?? '',
		cable: map?.controls.cable ?? '',
	}) : null);

	const windowGuide = $derived(prompt ?? (!lessonPaused ? cacheGuide : undefined));

	function canEquip(kind: Kind) {
		if (tutorial) return task?.kind === 'build' && task.machine === kind;
		if (guideActive) return kind === 'cache' && !workshopCache;
		return !newGrad || kind === 'app' || kind === 'primary' || kind === 'cache' || kind === 'balance';
	}

	function startBuilding() {
		if (!buildItems.length) return;
		controlStep = tutorialControls.length;
		map?.dismissTool();
		selected = '';
		monitorOpen = false;
		paletteOpen = !paletteOpen;
	}
	function lessonAction(action: TutorialAction) {
		if (!lesson) return;
		if (controlPrompt && (action === 'next' || action === 'skip-controls')) {
			showTutorialControl(action === 'next' ? controlStep + 1 : tutorialControls.length);
			return;
		}
		if (action === 'scenarios') {
			void goto('/?desk=contracts#new-grad');
			return;
		}
		if (action === 'open-cache') {
			const current = lesson.snapshot(sim).task;
			if (current?.kind === 'tune-cache') {
				void inspect(current.target).then(() => document.querySelector<HTMLElement>('[data-teach="cache-ttl"]')?.focus());
			}
			return;
		}
		if (action === 'cache-trace' || action === 'author-trace' || action === 'stale-trace') {
			const example = action === 'stale-trace' ? lessonState?.ttlBefore?.staleTrace :
				action === 'cache-trace' ? lessonState?.reading?.cacheTrace : lessonState?.reading?.authorTrace;
			if (!example) return;
			if (action === 'cache-trace') viewedCache = example.id;
			else if (action === 'author-trace') viewedAuthor = example.id;
			selected = '';
			paletteOpen = false;
			monitorOpen = true;
			trace = example;
			void tick().then(() => {
				const drawer = document.querySelector<HTMLElement>('.monitor-drawer');
				const details = drawer?.querySelector<HTMLElement>('.logs');
				if (!drawer || !details) return;
				const overflow = details.getBoundingClientRect().bottom - drawer.getBoundingClientRect().bottom;
				if (overflow > 0) drawer.scrollTop += overflow + 8;
			});
			return;
		}
		lesson.continue();
		rev++;
		const next = lesson.snapshot(sim);
		if (next.lesson === 'complete') {
			writeCampaign('tutorial:passed', '1');
			removeCampaign('tutorial:layout');
			modal = 'tutorial-recap';
			return;
		}
		selected = '';
		paletteOpen = monitorOpen = false;
		trace = null;
		map?.resetTool();
		const nextTask = next.task;
		if (nextTask?.kind === 'build') startBuilding();
		void tick().then(() => {
			if (nextTask?.kind === 'observe' || nextTask?.kind === 'tune-cache') map?.focusNode(nextTask.target.id);
			else if (nextTask?.kind === 'build') document.querySelector<HTMLElement>('[data-teach="' + nextTask.machine + '"]')?.focus({ preventScroll: true });
			else document.querySelector<HTMLElement>('[data-teach="menu"]')?.focus();
		});
	}
	function changeCacheLifetime(seconds: number, node = selectedNode) {
		if (node?.kind !== 'cache' || seconds === (node.cachePolicy?.ttl ?? defaultCachePolicy.ttl)) return;
		if (guidedTutorial) {
			if (!lesson?.tuneCache(sim, node, seconds)) return;
		} else {
			remember();
			setCacheLifetime(node, seconds);
		}
		changed('Cache lifetime updated.');
		return true;
	}
	function blockReplies(installation: string, blocked: boolean) {
		remember();
		setReplyBlock(board, installation, blocked);
		changed(blocked ? 'Return traffic blocked.' : 'Return traffic restored.');
	}
	function changeRouting(node: Machine, field: 'writerId' | 'sourceId' | 'replicationPaused', value: string | boolean) {
		remember();
		if (field === 'replicationPaused') node.replicationPaused = value === true;
		else node[field] = String(value);
		changed('Storage routing updated.');
	}
	function promote(node: Machine) {
		if (!sim.promote(node)) return false;
		changed('Independent writer created from the reader’s applied copy. Select it as the app writer to send writes here.');
		return true;
	}
	function healthChecks(node: Machine, enabled: boolean) {
		node.healthChecks = enabled;

		changed(node.label + ' health checks turned ' + (enabled ? 'on.' : 'off.'));
	}
	function authorRouting(enabled: boolean) {
		remember();
		board.authorPrimary = enabled;
		changed('Author routing updated.');
	}
	function replicaShare(share: number) {
		board.replicaShare = share;
		changed();
	}
	function customerRequest(request: 'read' | 'edit' | 'retry_edit') {
		if (request === 'retry_edit') {
			const last = sim.lastCustomer;
			if (!last || last.kind !== 'edit' || last.ok || !last.idempotencyKey) return false;
			sim.customer('edit', last.headline, last.key, last.idempotencyKey);
		} else if (request === 'edit') {
			sim.customer('edit', undefined, 0, 'edit-' + (sim.arrivals + 1));
		} else sim.customer('read');
		rev++;
		return true;
	}
	function notify(msg: string) {
		toast = msg;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 3500);
	}
	function switchService() {
		const before = sim.service.phase;
		changeService(sim.service);
		if (before !== sim.service.phase) {
			if (sim.service.phase === 'online') playCue('online');
			lesson?.invalidate();
		}
		running = true;
		rev++;
		save();
	}
	function save() {
		if (workshop) {
			workshopProgress.save({ board, phase: cachePhase, direct: cacheDirect, small: cacheSmall, cached: cacheLong,
				shared: cacheShared, tuning: cacheTuning, latest: cacheLatest, examinedSamples });
			return;
		}
		if (tutorial) {
			writeCampaign('tutorial:layout', JSON.stringify({ board, phase: sim.service.phase }));
			return;
		}
		if (!hasRun) return;
		try {
			const data: FactoryRun = {
				board,
				checkpoint: sim.checkpoint(),
				offer: offer.id,
				tried,
				won,
				previousWins,
				newGradScoreVersion: 1,
				qualified,
				archiveScoreVersion,
				seeds,
				baseline,
				baselineCard,
				comparison,
			};
			archiveFactoryRun(localStorage, data);
			localStorage.setItem(factoryKey, JSON.stringify(data));
		} catch {
			/* Storage can be unavailable in private browsing. */
		}
	}
	function remember() {
		undo.push(copyBoard(board));
		if (undo.length > 25) undo.shift();
		undoCount = undo.length;
	}
	function changed(msg?: string) {
		sim.board = board;
		// The engine reads the board when it opens its next second, and it has already run the current one. The
		// floor skips to that second, so an edit shows at once instead of after the rest of a second played slowly.
		if (!measuring) pace.reset(sim.now);
		lesson?.invalidate();
		if (running) sim.surges.sampleCost(sim.time, board);
		rev++;
		if (msg) sim.note('BUILD', msg);
		toast = '';
		save();
	}
	function revert() {
		if (tutorial && !tutorialBuilding) return;
		const b = undo.pop();
		if (!b) return;
		// A layout can move backward while device and wire identities continue forward.
		b.nextLink = Math.max(b.nextLink ?? 0, board.nextLink ?? 0);
		for (const kind of Object.keys(machines) as Kind[])
			(b.nextDevice ??= {})[kind] = Math.max(b.nextDevice?.[kind] ?? 1, board.nextDevice?.[kind] ?? 1);
		board = b;
		undoCount = undo.length;
		selected = '';
		changed('Previous layout restored.');
	}
	function startTutorialSimulation() {
		sim = tutorialFactory(board, forecastSeed, sim.service);
		rev++;
	}
	function equip(k: Kind) {
		if (!canEquip(k)) return;
		paletteOpen = false;
		placing = placing === k ? null : k;
		selected = '';
		if (placing) void tick().then(() => map?.focusPlacement());
	}
	// The tutorial has the player draw every cable, so nothing joins one there on its own.
	const joinsCables = $derived(!tutorial && wiringAvailable);
	function joinOf(cable: Connection, id?: string) {
		if (!joinsCables) return;
		const machine = id ? board.nodes.find((n) => n.id === id) : placing ? { kind: placing } : undefined;
		return machine && cableDrop(board, machine, cable);
	}
	function join(n: Machine, cable: Connection) {
		const drop = joinsCables ? dropOnCable(board, n, cable) : undefined;
		return drop ? n.label + ' now ' + dropSummary(board, drop, cable) + '.' : '';
	}
	function add(x: number, y: number, cable?: Connection) {
		if (!placing) return;
		if (!canEquip(placing)) {
			placing = null;
			return;
		}
		remember();
		const n = place(board, placing, x, y);
		placing = null;
		if (n) {
			playCue('install');
			changed((cable && join(n, cable)) || n.label + ' placed.');
			focusNextConstructionAction();
		}
		return n;
	}
	// The move that carried the machine here is already on the undo stack.
	function settle(id: string, cable: Connection) {
		const n = board.nodes.find((n) => n.id === id);
		const joined = n && join(n, cable);
		if (!joined) return;
		playCue('connect');
		changed(joined);
	}
	function wire(a: string, b: string, replace?: Connection, rims?: CableRims) {
		if (!wiringAvailable) return;
		const first = board.nodes.find((n) => n.id === a),
			second = board.nodes.find((n) => n.id === b);
		if (!first || !second) return;
		const [src, dst] = cableDirection(first, second);
		const mismatch = wireExplanation(board, src.id, dst.id);
		if ((newGrad || workshop) && mismatch) {
			notify(mismatch);
			return;
		}
		if (tutorial) {
			if (task?.kind === 'reroute') {
				if (replace?.[0] !== task.from.id || replace[1] !== task.to.id || src.id !== task.from.id || dst.id !== task.destination.id) return;
			} else if (task?.kind !== 'connect' || replace || src.id !== task.from.id || dst.id !== task.to.id) return;
		}
		if (board.links.some(([x, y, id]) => x === src.id && y === dst.id && (!replace || id !== replace[2]))) {
			notify('These machines are already connected.');
			return;
		}
		remember();
		if (link(board, first, second, replace, rims)) {
			playCue('connect');
			changed(mismatch || src.label + ' connected to ' + dst.label + '.');
			if (mismatch) notify(mismatch);
			focusNextConstructionAction();
			return true;
		}
		undo.pop();
		undoCount = undo.length;
		notify('Select two different devices.');
	}
	function focusNextConstructionAction() {
		void tick().then(() => {
			if (task?.kind === 'build') document.querySelector<HTMLElement>('[data-teach="build"]')?.focus();
			else if (task?.kind === 'observe') {
				map?.resetTool();
				map?.focusNode(task.target.id);
			}
			else {
				const source = (task?.kind === 'connect' ? task.from : undefined);
				if (source) map?.focusCableSource(source.id);
			}
		});
	}
	function unlink(a: string, b: string) {
		remember();
		board.links = board.links.filter(([x, y]) => x !== a || y !== b);
		changed('Connection removed.');
	}
	function move(id: string, x: number, y: number) {
		const n = board.nodes.find((n) => n.id === id);
		if (n) moveMachine(n, x, y, deckBounds(board).y);
	}
	function resize(n: Machine, amount: number) {
		if (!canResize(n)) return;
		remember();
		resizeMachine(n, amount);
		changed(n.label + ' capacity updated.');
	}
	function canResize(node: Machine) {
		return !simple && node.kind !== 'client' && (!guideActive || cachePhase === 'capacity' && examinedSamples && node.kind === 'app' && node.level === 1);
	}
	function remove(n: Machine) {
		if (n.kind === 'client' || guideActive && n.kind !== 'cache') return;
		remember();
		uninstall(board, n.id);
		selected = '';
		changed(n.label + ' removed.');
	}
	function advance(seconds: number) {
		if (lesson) {
			for (let i = 0; i < seconds; i++) lesson.tick(sim);
			rev++;
			return;
		}
		const previous = sim.surges.last;
		for (let i = 0; i < seconds; i++) sim.tick();
		const result = sim.surges.last;
		if (result && result !== previous) recordScorecard(surgeCard(result, 'Live surge', hourly(board)));
		rev++;
		save();
	}
	async function showPreview(scenario: ScenarioSelection) {
		pickerScroll = workspaceBody?.scrollTop ?? 0;
		briefReturn = scenario.id;
		preview = scenario;
		modal = 'preview';
		await tick();
		if (workspaceBody) workspaceBody.scrollTop = 0;
		workspaceDialog?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
	}
	function openWorkspaceDialog(page: 'scenarios' | 'history') {
		dialogOpener = document.querySelector<HTMLElement>('[data-teach="menu"]') ?? undefined;
		if (page === 'history') historyStage = readScorecards(offer.name, 'Forecast').length ? 'Forecast'
			: readScorecards(offer.name, 'Baseline forecast').length ? 'Baseline forecast' : 'Live surge';
		modal = page;
	}
	async function browseNextScenario() {
		scenarioTier = 'New Grad';
		modal = 'scenarios';
		await tick();
		workspaceDialog?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true });
	}
	function startScenario(scenario: ScenarioSelection) {
		if (measuring || !standaloneTierAvailable(scenario.difficulty)) return;
		if (scenario.href) {
			void goto(scenario.href);
			return;
		}
		const next = scenario.offer;
		if (!next) return;
		modal = '';
		if (!hasRun || next.id !== offer.id) {
			save();
			const saved = savedRun(next.id);
			offer = next;
			restoreRun(saved);
		}
		hasRun = true;
		rememberWorkshop('factory');
		save();
		void tick().then(() => gameConsole.openScenario());
	}
	function savedRun(id?: string) {
		try { return readFactoryRun<FactoryRun>(localStorage, id); }
		catch { return undefined; }
	}
	function restoreRun(run?: FactoryRun) {
		const sameOffer = run?.offer === offer.id;
		const currentRules = offer.id !== 'blog' || run?.newGradScoreVersion === 1;
		const checkpoint = currentRules ? run?.checkpoint : undefined;
		if (run) {
			board = run.board;
			restoreBoardLayout(board);
			identifyInstallations(board);
		} else if (scenarioById.get(offer.id)?.difficulty === 'New Grad') {
			board = tutorialBoard();
		} else board = starter('connected');

		baseline = currentRules && sameOffer && run.baseline?.result && Array.isArray(run.baseline.result.missed) ? run.baseline : null;
		baselineCard = baseline && sameOffer && Array.isArray(run.baselineCard?.rows) ? run.baselineCard : undefined;
		comparison = currentRules && sameOffer ? run.comparison ?? null : null;
		coverage = null;
		forecastType = comparison ? 'comparison' : 'baseline';
		forecastCard = comparison
			? readScorecards(offer.name, 'Forecast')[0] ?? surgeCard(comparison.result, 'Forecast', comparison.cost)
			: baselineCard ?? (baseline ? surgeCard(baseline.result, 'Baseline forecast', baseline.cost) : undefined);
		completionPending = false;
		clearedGoal = '';
		trace = forecastTrace = customerExample = null;
		selected = '';
		placing = null;
		paletteOpen = monitorOpen = false;
		undo = [];
		undoCount = 0;
		if (offer.hazard && seeds[offer.id] === undefined) seeds[offer.id] = newSeed();
		const service = checkpoint && !sameOffer ? restoreService(checkpoint.service, true) : newService('online');
		sim = new Factory(board, offer, forecastSeed, service);
		if (checkpoint && sameOffer) sim.restore(checkpoint);
		if (sim.service.phase === 'preparing') changeService(sim.service);
		buildGuide = true;
		running = !!run || scenarioById.get(offer.id)?.difficulty !== 'New Grad';
		rev++;
		if (baseline && !baselineCard)
			baselineCard = { ...surgeCard(baseline.result, 'Baseline forecast', baseline.cost), design: 'Starting design from saved forecast' };
	}

	function close() {
		if (modal === 'tutorial-brief') {
			void goto('/');
			return;
		}
		if (modal === 'tutorial-results' && tutorialPassed) {
			lessonAction('next');
			return;
		}
		if (modal === 'forecast' && completionPending) {
			completionPending = false;
			modal = 'scenario-complete';
			return;
		}
		if (modal === 'preview') {
			modal = 'scenarios';
			void tick().then(() => {
				if (workspaceBody) workspaceBody.scrollTop = pickerScroll;
				workspaceBody?.querySelector<HTMLElement>('[data-scenario="' + briefReturn + '"]')?.focus({ preventScroll: true });
			});
			return;
		}
		if (modal === 'scenarios') {
			hasRun = true;
			rememberWorkshop('factory');
			save();
		}
		modal = '';
	}
	function dismissCacheCompletion() {
		cachePhase = 'free';
		save();
	}
	function startTutorial() {
		modal = '';
		running = true;
		showTutorialControl(board.nodes.length === 1 ? 0 : tutorialControls.length);
	}
	function showTutorialControl(step: number) {
		controlStep = step;
		const guide = tutorialControls[step];
		if (guide) {
			void tick().then(() => document.querySelector<HTMLElement>(guide.selector)?.focus({ preventScroll: true }));
		} else focusNextConstructionAction();
	}
	function restoreDialogFocus() {
		const opener = dialogOpener;
		dialogOpener = undefined;
		if (modal || document.querySelector('dialog[open]')) return;
		const menu = document.querySelector<HTMLElement>('[data-teach="menu"]');
		if (document.activeElement !== document.body && document.activeElement !== menu) return;
		const target = opener?.isConnected ? opener : document.querySelector<HTMLElement>('.forecast-action') ?? menu;
		target?.focus({ preventScroll: true });
	}

	function cacheWorkshopBoard() {
		const layout = publishingStarter(false);
		const app = layout.nodes.find(node => node.kind === 'app');
		if (app) app.level = 1;
		return layout;
	}

	function startCacheWorkshop() {
		workshopProgress.restart();
		restoreRun({ board: cacheWorkshopBoard(), offer: offer.id, newGradScoreVersion: 1 });
		cachePhase = 'baseline';
		modal = '';
		cacheDirect = cacheSmall = cacheLong = cacheShared = cacheLatest = undefined;
		cacheTuning = {};
		examinedSamples = false;
		save();
	}

	function loadWorkshop() {
		try {
			clickWin = JSON.parse(localStorage.getItem('moon-campaign-v3:clickstream') ?? 'null')?.won === true;
		} catch { /* The separate clickstream score is optional. */ }
		const last = savedRun();
		if (last && scenarioById.get(last.offer)?.offer) {
			tried = last.tried ?? {};
			({ won, previousWins } = factoryPasses(last));
			qualified = Array.isArray(last.qualified) ? last.qualified : [];
			if (last.archiveScoreVersion !== archiveScoreVersion)
				qualified = qualified.filter(id => id !== 'archive');
			seeds = last.seeds ?? {};
			try { archiveFactoryRun(localStorage, last); } catch { /* Storage is optional. */ }
		}
		let recent: FactoryRun | undefined;
		try { recent = readPlayableFactoryRun(localStorage, last); } catch { /* Storage is optional. */ }
		const query = new URLSearchParams(window.location.search);
		const requested = playableOffers.find(item => item.id === query.get('contract'));
		offer = requested ?? playableOffers.find(item => item.id === recent?.offer) ?? playableOffers[0];
		restoreRun(recent?.offer === offer.id ? recent : savedRun(offer.id));
		if (query.get('desk') === 'contracts') {
			modal = 'scenarios';
			scenarioTier = difficulties.find(item => tierSlug(item) === window.location.hash.slice(1)) ?? 'New Grad';
		}
		if (requested || query.has('desk') || query.has('guide'))
			window.history.replaceState(window.history.state, '', window.location.pathname);
		hasRun = !!recent || !browsing;
		if (!browsing) {
			rememberWorkshop('factory');
			save();
			void tick().then(() => gameConsole.openScenario());
		}
	}

	function toolClock() {
		return { seconds: sim.time, running, speed, service: serviceSnapshot(sim.service) };
	}
	function toolMetrics() {
		return {
			requestsPerSecond: sim.lastRate, repliesPerSecond: sim.lastThroughput, p95Ms: sim.p95,
			successPercent: sim.served, deadlinePercent: sim.lastPublicDeadlineRate, leasePerHour: hourly(board),
		};
	}
	function toolTask() {
		if (!task) return null;
		switch (task.kind) {
			case 'build': return { kind: task.kind, machine: task.machine, position: task.spot };
			case 'connect':
			case 'disconnect': return { kind: task.kind, from: task.from.id, to: task.to.id };
			case 'reroute': return { kind: task.kind, from: task.from.id, to: task.to.id, destination: task.destination.id };
			case 'observe':
			case 'tune-cache': return { kind: task.kind, id: task.target.id, ...(task.kind === 'tune-cache' && { primary: task.primary.id }) };
			default: return { kind: task.kind };
		}
	}
	function lessonOptions(): (TutorialAction | 'start')[] {
		if (modal === 'tutorial-brief') return ['start'];
		if (modal === 'tutorial-results' && tutorialPassed) return ['next'];
		const actions = [prompt?.action, ...prompt?.extra ?? []].flatMap(item => item ? [item.id] : []);
		if (lessonState?.ttlReady && task?.kind === 'tune-cache' && !actions.includes('next')) actions.push('next');
		return actions;
	}
	function registerGameplayTools() {
		function readyForAction() {
			available(!modal && !measuring && !tutorialMeasuring, 'Finish the current measurement or dialog first.');
		}

		const build = deckActions({
			board: () => board,
			kinds: tutorial ? ['app', 'primary', 'cache', 'balance'] : lib.map(item => item.kind),
			check: action => {
				readyForAction();
				if (action === 'undo') available(undoCount, 'No construction edit is available to undo.');
				if (action === 'remove') available(!simple, 'Machine removal is unavailable during this stage.');
				if (action === 'unwire' || action === 'reroute') {
					const guided = action === 'unwire' ? 'disconnect' : 'reroute';
					available((!tutorial || task?.kind === guided), 'This cable edit is unavailable during this stage.');
				}
			},
			suggestion: kind => task?.kind === 'build' && task.machine === kind ? task.spot : undefined,
			place: (kind, point) => {
				available(canEquip(kind), 'Build the machine required by the current stage.');
				paletteOpen = false;
				selected = '';
				placing = kind;
				return add(point.x, point.y);
			},
			move: (node, point) => {
				remember();
				move(node.id, point.x, point.y);
				rev++;
				save();
			},
			wire,
			unwire: ([from, to]) => {
				if (tutorial) available(task?.kind === 'disconnect' && task.from.id === from && task.to.id === to,
					'Disconnect the cable required by the tutorial.');
				unlink(from, to);
			},
			resize: (node, level) => {
				available(canResize(node), 'Equipment sizing is unavailable for this machine.');
				resize(node, level - node.level);
			},
			remove, undo: revert,
		});
		const clock = command('Pause, resume, or set playback speed.', { running: optional(flag), speed: optional(choices([1, 2, 4])) },
			({ running: next, speed: rate }) => {
				readyForAction();
				if (next !== undefined) running = next;
				if (rate !== undefined) speed = rate;
				return toolClock();
			});
		const ttl = command('Set the cache lifetime in seconds for new entries.', { id, seconds: choices(cacheLifetimes) },
			({ id, seconds }) => {
				readyForAction();
				const node = machine(board, id);
				available(node.kind === 'cache', 'Select a cache.');
				if ((node.cachePolicy?.ttl ?? defaultCachePolicy.ttl) !== seconds) {
					available(changeCacheLifetime(seconds, node), 'The current lesson or contract has not unlocked cache tuning.');
				}
				return { id, seconds };
			});
		const service = command('Set public service online or offline.', { online: flag }, ({ online }) => {
			readyForAction();
			const phase = sim.service.phase;
			if (phase === (online ? 'online' : 'offline')) return toolClock();
			switchService();
			available(phase !== sim.service.phase, 'Advance the simulation clock before restoring service.');
			return toolClock();
		});
		const review = command('Review the selected machine in the live game and advance guided inspection if required.', { id },
			async ({ id }) => {
				readyForAction();
				available(inspectionAvailable, 'Machine inspection is unavailable at this stage.');
				const node = machine(board, id);
				map?.resetTool();
				await inspect(node);
				return { id, stage: lessonStage };
			});
		const sharedPlay = { service, review_machine: review };
		const measure = command('Benchmark this design on the scenario workload.', {}, () => {
			readyForAction();
			const recording = new RunRecorder(newSeed(), offer.name);
			for (const frame of watchMeasurement(undefined, recording)) recording.record(frame);
			return { scorecard: forecastCard, coverage: coverage && { qualified: coverage.qualified, passed: coverage.passed, tested: coverage.tested } };
		});
		const factoryPlay = {
			...sharedPlay,
			contract: command('Select a Factory contract and load its saved run.', { id: choices(playableOffers.map(item => item.id)) }, ({ id }) => {
				startScenario(find(scenarioById.get(id), 'contract', id));
				return { id, stage: null };
			}),
			acknowledge_briefing: command('Acknowledge a scenario introduction for older tool clients.', {}, () => ({ acknowledged: true })),
			dismiss_dialog: command('Close the current Factory dialog and return to the board.', {}, () => {
				available(modal, 'No Factory dialog is open.');
				close();
				return { dialog: modal || null };
			}),
			measure, forecast: measure,
			review_forecast: command('Review the database or inspect evidence in the open forecast.', {
				evidence: choices(['database', 'slowest', 'stale', 'cache_hit', 'author', 'weakest_incident'] as const),
			}, ({ evidence }) => {
				available(modal === 'forecast', 'Measure the design first.');
				if (evidence === 'database') {
					adjustDesign();
					return { stage: null, machine: primaryId };
				}
				const result = forecastType === 'baseline' ? baseline : comparison;
				const example = evidence === 'slowest' ? result?.slowest : evidence === 'stale' ? result?.staleRead ??
					(result?.slowest?.stale ? result.slowest : undefined) :
					evidence === 'cache_hit' ? result?.cacheHit : evidence === 'author' ? result?.author : coverage?.worst?.incidentExample;
				available(example, 'That evidence is unavailable in this forecast.');
				if (evidence === 'stale') showStaleReply(example);
				else forecastTrace = example;
				return example;
			}),
			build_cache: command('Select the cache placement tool.', {}, () => {
				readyForAction();
				available(canEquip('cache'), 'Cache construction is unavailable in this scenario.');
				equip('cache');
			}),
			skip_guide: command('Return to the independent scenario.', {}, () => ({ skipped:true })),
			customer_request: command('Queue a public read, publish an edit, or retry the last failed edit.', {
				request: choices(['read', 'edit', 'retry_edit'] as const),
			}, ({ request }) => {
				readyForAction();
				available(!simple && !sim.pendingCustomer, 'Manual requests are unavailable while guided or while another request is pending.');
				available(customerRequest(request), 'There is no failed edit eligible for retry.');
				return { request, pending: sim.pendingCustomer };
			}),
			promote_replica: command('Promote a replica at its applied version.', { id }, ({ id }) => {
				readyForAction();
				available(!simple && promote(machine(board, id)), 'This replica cannot be promoted at the current stage.');
				return { id };
			}),
		};
		const factoryConfigure = {
			clock, cache_lifetime: ttl,
			health_checks: command('Set load balancer health checks.', { id, enabled: flag }, ({ id, enabled }) => {
				readyForAction();
				const node = machine(board, id);
				available(!simple && node.kind === 'balance', 'Select a load balancer in an advanced contract.');
				healthChecks(node, enabled);
				return { id, enabled };
			}),
			storage_route: command('Set the writer or replication source by machine ID.', {
				id, route: choices(['writerId', 'sourceId'] as const), target: id,
			}, ({ id, route, target }) => {
				readyForAction();
				available(!simple, 'Storage routing is unavailable in this stage.');
				const node = machine(board, id);
				validRouteEdit(node, sim.inspectRouting(node), route, target);
				changeRouting(node, route, target);
				return { id, route, target };
			}),
			replication_paused: command('Pause or resume replication.', { id, paused: flag }, ({ id, paused }) => {
				readyForAction();
				const node = machine(board, id);
				available(!simple && node.kind === 'replica', 'Select a replica in an advanced contract.');
				changeRouting(node, 'replicationPaused', paused);
				return { id, paused };
			}),
			author_primary: command('Set whether author reads use the primary.', { enabled: flag }, ({ enabled }) => {
				readyForAction();
				available(!simple, 'This routing control is available in advanced contracts.');
				authorRouting(enabled);
				return { enabled };
			}),
			replica_share: command('Set the percentage of public reads routed to replicas.', {
				percent: choices(Array.from({ length: 21 }, (_, index) => index * 5)),
			}, ({ percent }) => {
				readyForAction();
				available(!simple && board.nodes.some(node => node.kind === 'replica'), 'Install a replica in an advanced contract first.');
				replicaShare(percent);
				return { percent };
			}),
			block_replies: command('Block or restore return traffic on a cable.', { id, blocked: flag }, ({ id, blocked }) => {
				readyForAction();
				available(!simple, 'Reply controls are unavailable in this stage.');
				replyCable(board, id);
				blockReplies(id, blocked);
				return { id, blocked };
			}),
		};
		return mountMoonTools(tutorial ? 'tutorial' : 'factory', goto, {
			state: () => ({
				scenario: tutorial ? { id: tutorialProfile.id, name: 'Your first web server' } : { id: offer.id, name: offer.name },
				clock: toolClock(), objective: tutorial ? prompt?.text : currentScenario?.winCondition, metrics: toolMetrics(),
				task: toolTask(), lesson: lessonStage, lessonActions: lessonOptions(),
				guide: null, guidance: guidedConnection, goals: tutorial ? undefined : goalProgress,
				dialog: modal || null, scenarioGuideStep: null,
				...(tutorial ? {} : { forecastAction, surge: metrics.surge, incident: sim.incident, pendingCustomer: sim.pendingCustomer }),
				buildKinds: buildItems.map(item => item.kind),
			}),
			inspect: {
				topology: ({ offset, limit }) => deckView(board, offset, limit),
				machine: ({ id: target }) => {
					const node = machine(board, target ?? '');
					return { ...node, load: sim.machineSnapshot(node), routing: sim.inspectRouting(node),
						cache: node.kind === 'cache' ? sim.cacheSnapshot(node.id) : undefined,
						audience: node.kind === 'client' ? sim.audienceRows : undefined };
				},
				cable: ({ id: target }) => {
					const link = cable(board, target ?? '');
					const key = link[0] + '>' + link[1];
					return { ...wireDetails(link), explanation: wireExplanation(board, link[0], link[1]),
						requestsPerSecond: sim.flow.get(key) ?? 0, repliesPerSecond: sim.replyFlow.get(key) ?? 0 };
				},
				traces: ({ id: target, offset, limit }) => target === undefined ? page(sim.traces, offset, limit) :
					find([trace, forecastTrace, sim.lastCustomer, ...sim.traces].find(item => item && String(item.id) === target) ?? undefined, 'request trace', target),
				bulletins: ({ offset, limit }) => {
					const { history, metrics, bulletin } = sim.monitorSnapshot();
					return { metrics, bulletin, history: page(history, offset, limit) };
				},
				...(tutorial ? {
					evidence: () => lessonState,
				} : {
					contracts: ({ id: target, offset, limit }) => target ? find(playableOffers.some(offer => offer.id === target) ? scenarioById.get(target) : undefined, 'Factory contract', target) :
						page(playableOffers.map(item => ({ id: item.id, name: item.name, budget: item.budget, hazard: item.hazard })), offset, limit),
					scorecards: ({ id, offset, limit }) => page((id ? [id] : ['Forecast', 'Baseline forecast', 'Live surge'])
						.flatMap(stage => readScorecards(offer.name, stage)), offset, limit),
					forecast: () => ({ scorecard: forecastCard ?? readScorecards(offer.name, 'Forecast')[0] ?? baselineCard,
						trace: forecastTrace,
						coverage: coverage && { qualified: coverage.qualified, passed: coverage.passed, tested: coverage.tested, goals: coverage.goals } }),
				}),
			},
			build: tutorial ? { place: build.place, move: build.move, wire: build.wire, undo: build.undo } : build,
			configure: tutorial ? { clock, cache_lifetime: ttl } : factoryConfigure,
			play: tutorial ? {
				...sharedPlay,
				measure: command('Measure the tutorial reader and author targets.', {}, () => {
					readyForAction();
					available(tutorialCanMeasure, 'Finish wiring the tutorial service before measuring.');
					const recording = new RunRecorder(newSeed(), 'Tutorial');
					for (const frame of watchTutorialMeasurement(undefined, recording)) recording.record(frame);
					return lesson?.snapshot(sim).audienceCheck;
				}),
				lesson: command('Choose an available tutorial action after reading the current task.', {
					actionId: choices(['start', 'next', 'skip-controls', 'cache-trace', 'author-trace', 'stale-trace', 'open-cache', 'scenarios'] as const),
				}, ({ actionId }) => {
					available(lessonOptions().includes(actionId), 'This tutorial action is not yet available.');
					if (actionId === 'start') startTutorial();
					else lessonAction(actionId);
					return { lesson: lessonStage, task: toolTask() };
				}),
			} : factoryPlay,
			advance: seconds => {
				readyForAction();
				const before = sim.time, previous = sim.surges.last;
				running = false;
				advance(seconds);
				return { elapsed: sim.time - before, clock: toolClock(), metrics: toolMetrics(), task: toolTask(),
					lessonActions: lessonOptions(), ...(previous !== sim.surges.last && { surge: sim.surges.last?.score }) };
			},
		});
	}

	onMount(() => {
		if (tutorial) {
			const stored = readCampaign('tutorial:layout') ??
				(readCampaign('tutorial:passed') !== '1' && readCampaign('exercise:first-server:passed') !== '1'
					? readCampaign('exercise:first-server:layout') : null);
			try {
				const checkpoint = JSON.parse(stored ?? 'null');
				if (validBoard(checkpoint?.board)) {
					board = checkpoint.board;
					if (checkpoint.phase === 'online' || checkpoint.phase === 'offline') sim.service.phase = checkpoint.phase;
				}
			} catch { /* Start the tutorial with an empty floor. */ }
			startTutorialSimulation();
		} else if (workshop) {
			const stored = workshopProgress.load();
			if (stored && validBoard(stored.board)) {
				restoreRun({ board: stored.board, offer: offer.id, newGradScoreVersion: 1 });
				cachePhase = stored.phase;
				cacheDirect = stored.direct;
				cacheSmall = stored.small;
				cacheLong = stored.cached;
				cacheShared = stored.shared;
				cacheTuning = stored.tuning ?? {};
				examinedSamples = stored.examinedSamples ?? false;
				const latest = JSON.stringify(stored.latest);
				cacheLatest = JSON.stringify(stored.direct) === latest ? cacheDirect
					: JSON.stringify(stored.small) === latest ? cacheSmall : JSON.stringify(stored.shared) === latest ? cacheShared
					: JSON.stringify(stored.cached) === latest ? cacheLong : stored.latest;
			} else startCacheWorkshop();
		} else loadWorkshop();
		lessonReady = true;
		const unmountTools = workshop ? () => {} : registerGameplayTools();
		const keys = (e: KeyboardEvent) => {
			if (
				e.code === 'Space' &&
				!modal &&
				!document.querySelector('dialog[open]') &&
				!(
					e.target instanceof HTMLInputElement ||
					e.target instanceof HTMLButtonElement ||
					e.target instanceof HTMLSelectElement
				)
			) {
				e.preventDefault();
				running = !running;
			}
		};
		window.addEventListener('keydown', keys);
		return () => {
			unmountTools();
			clearTimeout(toastTimer);
			window.removeEventListener('keydown', keys);
		};
	});
</script>

<svelte:head>
	<title>{tutorial ? 'Tutorial' : 'Factory workspace'} · Scale Me to the Moon</title><meta
		name="description"
		content="Build a backend factory and test it against real traffic scenarios."
	/>
</svelte:head>
<div use:pixelDensity class="game-session factory-screen">
	<GameShell bind:this={gameConsole} notification={toast} teachTools={tutorial}
		firstStep={standaloneFirstStep}
		startBuilding={newGrad && board.nodes.length === 1 ? () => {
			buildGuide = true;
			if (!paletteOpen) startBuilding();
		} : undefined}
		showBuildGuide={newGrad && standaloneFirstStep ? showConstructionGuide : undefined}
		lease={newGrad ? '$' + metrics.cost + ' / $' + offer.budget + '/hr' : undefined}
		mode={workshop ? 'New Grad workshop' : tutorial ? 'Tutorial' : offer.client}
		title={workshop?.title ?? (tutorial ? 'Your first web server' : offer.name)}
		scenario={tutorial ? undefined : currentScenario}
		bind:paletteOpen bind:buildButton
		factoryDock={{
			map, workshop,
			build: buildItems.length ? startBuilding : undefined,
			undo: undoCount ? revert : undefined, monitor: toggleMonitor,
			result: (workshop ? cacheLatest : forecastCard) ? opener => {
				closeFloorTools();
				dialogOpener = opener;
				modal = 'forecast';
			} : undefined,
		}}
		showScenarioOnStart={false}
		{goalProgress}
		state={!running ? 'Paused' : metrics.service.phase === 'offline' ? 'Offline' : newGrad ? 'Live traffic' : 'Simulating'}
		objective={tutorial ? '' : currentScenario?.winCondition ?? ''}
		measure={tutorial ? watchTutorialMeasurement : watchMeasurement} resumeAfterMeasure
		{live} clock={pace} measureClock={() => measuring?.now}
		measureDisabled={tutorial && !tutorialCanMeasure || !cacheMeasureAllowed}
		measureHint={tutorial ? 'Measure on-time reads and author freshness after wiring the service' : 'Deploy this design to production and measure it against the same 30-second traffic surge'}
		measureContext={workshop ? 'Workshop benchmark' : tutorial ? 'Tutorial measurement' : 'Production deploy'}
		service={metrics.service} serviceAction={switchService}

		monitor={simple ? undefined : metrics.monitor}
		monitorMode={tutorial ? 'tutorial' : 'factory-' + offer.id}
		{inspectMonitor}
		showServiceAction={!tutorial || task?.kind === 'restore'}
		time={clock(metrics.time)}
		bind:speed
		speeds={webTiming.speeds}
		bind:running
		{dismiss}
		onMenuOpen={closeFloorTools}
		onMeasureStart={closeForMeasure}
		allowPausedInspection bind:inspectingMeasurement
		floorHelp={tutorial || !simple}
		controls={tutorial ? 'Pause or resume traffic from the clock controls. Pick a speed from 1× to 256× to set the pace. Use the camera buttons to zoom or fit the floor to the screen.' : 'Traffic runs continuously in the simulation. Choose Measure to deploy your design to production and score it against the scenario workload.'}
		menuStatus={tutorial ? undefined : 'Lease $' + metrics.cost + ' / $' + offer.budget + ' per hour'}
	>
		{#snippet menuActions(closeMenu, confirmAction)}
			{#if workshop}
				<button onclick={async () => { if (await confirmAction('Restart this walkthrough? Your previous results will be kept.')) { closeMenu(); lessonReset++; startCacheWorkshop(); } }}>Restart workshop</button>
				<button onclick={() => { closeMenu(); modal = 'history'; }}>Run history</button>
			{:else}
			{#if newGrad}<button class="secondary" onclick={async () => {
				if (!(await confirmAction('Clear this build and start over? Result history will be kept.'))) return;
				closeMenu();
				restoreRun();
				save();
			}}>Start over</button>{/if}
			{#if !tutorial}<button class="secondary" onclick={() => {
				closeMenu();
				openWorkspaceDialog('history');
			}}><PixelIcon name="Clock3" size={15} /> Run history</button>{/if}
			{/if}
		{/snippet}

		{#snippet floorOverlays()}
			{#if buildGuide && standaloneFirstStep && !modal && !measuring && !paletteOpen
				&& !map?.controls.source}
				<div class="build-guide" data-dock-overlay aria-label="Construction guide">
					<p role="status">{standaloneFirstStep}</p>
					<button class="secondary" onclick={() => { buildGuide = false; }}>Hide guide</button>
				</div>
			{/if}
		{/snippet}
	</GameShell>
	<main class="factory-workspace">
		<div class="construction">
			<GameWindow open={paletteOpen} size="compact" compactHeader title="Build menu" icon="Boxes"
				guide={windowGuide} guideAction={lessonAction} dismiss={() => { paletteOpen = false; }}>
<section aria-label="Equipment">
					<div class="build-list">
						{#each buildItems as item}
							{@const art = publishingArt[item.kind]}
							<HelpTip text={machines[item.kind].desc}>
								{#snippet target(helpId)}<button
									class="build-item"
									aria-describedby={helpId}
									data-teach={item.kind}
									class:armed={placing === item.kind}
									onclick={() => equip(item.kind)}
									aria-label={'Build or configure ' + stackLabel(machines[item.kind].name, art)}
								>
									<span class="iconbox" style:--acc={item.color}>
										<MachineBadge kind={item.kind} {art} />
									</span><span>
										<strong>{machines[item.kind].name}</strong><small>
											{art ? stackNames[art] + ' · ' : ''}${machines[item.kind].price} / hr
										</small>
									</span><PixelIcon name="Plus" class="add-icon" size={13} />
								</button>{/snippet}
							</HelpTip>
						{/each}
					</div>

				</section>
</GameWindow>
			<section class="panel map-panel">
				<MapView publishingStack dockCamera fitBoard={!!workshop || !tutorial && currentScenario?.difficulty === 'New Grad'}
					guideEndpoints={task?.kind === 'disconnect' ? {from: task.from.id, to: task.to.id} : cacheWire}
					guideRemoval={task?.kind === 'disconnect'}
					bind:this={map}
					suggestion={task?.kind === 'build' && placing === task.machine ? task.spot : guideActive && placing === 'cache' ? suggestedCache : undefined}
					{selected}
					highlight={task?.kind === 'connect'
							? (map?.controls.source === task.from.id ? task.to.id : task.from.id)
						: task?.kind === 'reroute'
							? (map?.controls.source ? task.destination.id : task.to.id)
						: task?.kind === 'observe'
							? task.target.id
						: undefined}
					{board}
					sim={measuring ?? sim}
					clock={pace}
					revision={rev}
					paused={inspectingMeasurement || !measuring && !running}
					{speed}
					{placing}
					editable={!inspectingMeasurement}
					wiring={wiringAvailable}
					inspection={inspectionAvailable}
					{guidedConnection}
					showTrafficKey={!tutorialBuilding}
					showQueueFeedback={!!workshop || newGrad}
					markedPath={selectedNode?.kind === 'client' ? customerPath : undefined}
					{inspect}
					put={add}
					connect={wire}
					cablePolicy={{ allowMismatch: !newGrad && !workshop, reject: notify }}
					disconnect={!tutorial || task?.kind === 'disconnect' ? unlink : undefined}
					rerouteOnly={task?.kind === 'reroute'}
					lockedLink={(a,b) => tutorial && ((task?.kind !== 'disconnect' && task?.kind !== 'reroute') || task.from.id !== a || task.to.id !== b)}
					{move}
					beginMove={remember}
					endMove={save}
					cableDrop={joinOf}
					dropOnCable={settle}
					cancel={cancelPlacement}
				/>
				{#if selectedNode}
					{@const workshopCacheInspector = !!workshop && selectedNode.kind === 'cache' && !simple}
					<GameWindow open inspection title={stackLabel(selectedNode.label, selectedNode.art ?? publishingArt[selectedNode.kind])} icon="Scan" closeLabel="Close inspector"
						titleHelp={selectedNode.kind === 'cache' && !simple ? `This cache holds up to ${selectedNode.cachePolicy?.entries ?? defaultCachePolicy.entries} records. Expiry and eviction determine which copies are available.` : undefined}
						guide={inspectingMeasurement ? undefined : windowGuide} guideAction={lessonAction} closeTarget="close-workshop-inspector" dismiss={closeInspector}>
<aside data-window-content class="inspector" data-teach="inspector">
						<div class="inspect-body machine-inspect-body">
							{#snippet currentMachineLoad()}
								{#if metrics.machine}
									<MachineLoad sample={metrics.machine} measured={metrics.service.elapsed > 0 || metrics.machine.incoming > 0} />
								{/if}
							{/snippet}
							{#if inspectingMeasurement}
								{#if selectedNode.kind === 'client'}
									<AudienceTable rows={metrics.audience} />
								{:else}
									{@render currentMachineLoad()}
									{#if metrics.cache}
										<p>Hits {metrics.cache.hits} · Misses {metrics.cache.misses} · Expired {metrics.cache.expired} · Evicted {metrics.cache.evicted}</p>
									{/if}
								{/if}
							{:else}
							{#if workshopCacheInspector}
								<CacheLifetime value={selectedNode.cachePolicy?.ttl ?? defaultCachePolicy.ttl} change={changeCacheLifetime} teach="cache-ttl" disabled={guideActive && cachePhase !== 'tune'} options={guideActive ? [2, 4, 8] : undefined} />
							{/if}
							{#snippet diagnostics()}

							{#if selectedNode.kind === 'cache' && lessonStage === 'ttl' && lessonState}
								<CacheLifetime value={selectedNode.cachePolicy?.ttl ?? defaultCachePolicy.ttl} change={changeCacheLifetime}
									disabled={task?.kind !== 'tune-cache' || !lessonState.ttlBefore} teach="cache-ttl" />
								<TutorialCacheResults before={lessonState.ttlBefore} after={lessonState.ttlAfter} progress={lessonState.ttlProgress}
									{running} ready={lessonState.ttlReady} next={() => lessonAction('next')}
									inspectStale={lessonState.ttlBefore?.staleTrace ? () => lessonAction('stale-trace') : undefined} />
							{/if}
							{#if selectedNode.kind === 'client'}
								{#if !guidedTutorial || tutorialCanMeasure}
									<fieldset><legend>Send test traffic</legend>
										<select aria-label="User type" bind:value={practiceRole}><option value="read">{offer.id === 'catalog' ? 'Shopper' : 'Reader'}</option><option value="edit">{offer.id === 'catalog' ? 'Merchant' : 'Author'}</option></select>
										{#each [1,5] as const as count}<button class="secondary" disabled={metrics.pendingCustomer} onclick={() => {
											sim.customer(practiceRole, undefined, 0, undefined, count); running = true; rev++;
										}}>{count === 1 ? 'Send one user' : 'Send five users'}</button>{/each}
										{#each metrics.practiceReplies as reply}<button class="secondary" onclick={() => inspectCustomer(reply)}>Request {reply.id} · {reply.ok ? reply.ms + ' ms' : 'Failed'}</button>{/each}
									</fieldset>
								{/if}
								{#if customerExample}<section class="customer-example" tabindex="-1" data-customer-example
									aria-label="Selected customer request"><RequestPath trace={customerExample} showReturn /></section>{/if}
								{#if simple}
									<section class="customer-profiles" aria-label="Live customer profiles">
										<header><PixelIcon name="Users" size={13} /> Audience <small>Last {audienceWindowSeconds} s</small></header>
										<div class="profiles">
											{#each liveCustomers.profiles as profile (profile.cohort)}
													{@const portrait = profile.cohort === 'public'
														? offer.id === 'catalog' ? 'ShopperPortrait' : 'ReaderPortrait'
														: offer.id === 'catalog' ? 'MerchantPortrait' : 'AuthorPortrait'}
													<button class="customer-profile" disabled={!profile.trace}
														onclick={() => profile.trace && inspectCustomer(profile.trace)}
														aria-label={'Inspect recent ' + profile.label.toLowerCase() + ' request. ' + profile.promise + '. ' + (profile.offered
															? profile.fulfilled + ' of ' + profile.offered + ' met, ' + profile.pending + ' pending' : 'No sample')}>
														<PixelIcon name={portrait} size={22} />
														<span><strong>{profile.label}</strong><small>{profile.promise}</small></span>
														<b class:affected={profile.satisfaction !== null && profile.satisfaction < 95}>
															{!profile.offered ? 'No sample' : profile.satisfaction === null ? 'Awaiting replies'
																: profile.satisfaction + '% · ' + profile.fulfilled + '/' + profile.offered}
															{#if profile.pending > 0 && profile.satisfaction !== null}<small>{profile.pending} pending</small>{/if}
														</b>
													</button>
											{/each}
										</div>
										{#if !tutorial && offer.id === 'blog' && (liveCustomers.stale || liveCustomers.expired)}
											<div class="reply-cues" class:moving={!!measuring || running}>
												{#if liveCustomers.stale}
													{@const stale = liveCustomers.stale}
													<button onclick={() => inspectCustomer(stale)}><PixelIcon name="Clock3" size={13} />
														Stale reply · Served v{stale.version} · Latest v{stale.expected}</button>
												{/if}
												{#if liveCustomers.expired}
													{@const expired = liveCustomers.expired}
													<button onclick={() => inspectCustomer(expired)}><PixelIcon name="Database" size={13} />
														Expired copy · Origin served v{expired.version}</button>
												{/if}
											</div>
										{/if}
									</section>
								{:else}
									<AudienceTable rows={metrics.audience} />
								{/if}
								{#if !simple}
									<button class="secondary" disabled={metrics.pendingCustomer} onclick={() => customerRequest('read')}>Read featured post</button>
									{#if !guidedTutorial}<button class="secondary" disabled={metrics.pendingCustomer} onclick={() => customerRequest('edit')}>Publish next edition</button>{/if}
									{#if metrics.lastCustomer}
										<RequestPath trace={metrics.lastCustomer} />
										{#if metrics.lastCustomer.kind === 'edit' && !metrics.lastCustomer.ok && metrics.lastCustomer.idempotencyKey}
											<button class="secondary" disabled={metrics.pendingCustomer} onclick={() => customerRequest('retry_edit')}>Retry this edit</button>
										{/if}
									{/if}
								{/if}
							{:else}
								<section data-section>
									{#if !simple}
										<h3><HelpTip label="Capacity & cost" text="Machine size changes request throughput and hourly lease." /></h3>
									{/if}

								{@render currentMachineLoad()}
								<MachineSize level={selectedNode.level} lease={machines[selectedNode.kind].price * selectedNode.level}
									options={canResize(selectedNode) ? (guideActive ? [1, 2] : [1, 2, 3, 4]) : undefined}
									change={(level) => selectedNode && resize(selectedNode, level - selectedNode.level)} />
								</section>
								{#if !simple}
								{#if ['app', 'cache', 'balance', 'replica'].includes(selectedNode.kind) || metrics.routing?.issues.length}
								<section data-section>
									<h3>Request routing</h3>
									{#if metrics.routing}
										<RoutingInspector view={metrics.routing} promote={() => selectedNode && promote(selectedNode)} locked={guidedTutorial} change={(field,value) => selectedNode && changeRouting(selectedNode, field, value)} />
									{/if}
								{#if selectedNode.kind === 'balance'}
									<HelpTip text="Skip apps marked offline. Turn this off to keep sending them traffic.">
										{#snippet target(helpId)}<label class="checkrow">
										<input
											type="checkbox"
											aria-describedby={helpId} checked={selectedNode.healthChecks !== false} data-teach="health-checks"
											onchange={(e) => selectedNode && healthChecks(selectedNode, e.currentTarget.checked)}
										/> Route around offline servers
									</label>{/snippet}
									</HelpTip>
									{/if}
								{#if selectedNode.kind === 'app'}
									<HelpTip text="This service-wide setting sends author rereads to the writer. With it off, they can reuse a cached copy.">
										{#snippet target(helpId)}<label
										class="checkrow"
									>
										<input
											type="checkbox"
											aria-describedby={helpId} checked={board.authorPrimary}
											disabled={guidedTutorial || guideActive && cachePhase !== 'author' && cachePhase !== 'tune'}
											onchange={(e) => authorRouting(e.currentTarget.checked)}
										/> Author reads use primary
									</label>{/snippet}
									</HelpTip>
								{/if}
								{#if selectedNode.kind === 'cache' && !tutorial && (!simple)}
									{#if !workshopCacheInspector}
										<CacheLifetime value={selectedNode.cachePolicy?.ttl ?? defaultCachePolicy.ttl} change={changeCacheLifetime} teach="cache-ttl" />
									{/if}
									{#if metrics.cache}
										<p>Hits {metrics.cache.hits} · Misses {metrics.cache.misses} · Expired {metrics.cache.expired} · Evicted {metrics.cache.evicted}</p>
									{/if}
								{/if}
								{#if selectedNode.kind === 'replica' && !simple}<label class="range">
										Public reads to replicas <b>{board.replicaShare}%</b><input
											type="range"
											min="0"
											max="100"
											step="5"
											value={board.replicaShare}
											oninput={(e) => replicaShare(Number(e.currentTarget.value))}
										/>
									</label>{/if}
								</section>
								{/if}
								<details data-section class="machine-details">
									<summary>Diagnostics &amp; connections</summary>

								<ReplyControls {board} {selected} {sim} revision={rev} change={blockReplies} />
								{#each board.links.filter((v) => v.includes(selected)) as [a, b]}<div
										class="wire-row"
									>
										<span>
											{a === selected ? '→' : '←'}
											{board.nodes.find((n) => n.id === (a === selected ? b : a))?.label}
											{#if wireExplanation(board, a, b)}<small>{wireExplanation(board, a, b)}</small
												>{/if}
										</span>
									</div>{:else}<p>No connections</p>{/each}
								<button
										class="remove"
										disabled={guideActive && selectedNode.kind !== 'cache'}
										onclick={() => selectedNode && remove(selectedNode)}
									>
										<PixelIcon name="Trash2" size={12} /> Remove machine
									</button>
								</details>{/if}
							{/if}
							{/snippet}
							{#if workshopCacheInspector}
								<details class="machine-details"><summary>Redis in Node.js</summary>
									<p>On this floor a wired Redis can fetch from PostgreSQL. If Redis has no storage cable, the app can fetch using its own writer connection.</p>
									<p>The app uses <code>GET key</code> to look for a copy. On a miss it reads PostgreSQL, then stores the copy with <code>SET key value EX seconds</code>.</p>
									<p>After a database commit, production cache-aside code can use <code>DEL key</code> so the next read fetches the new version. This exercise uses expiry to refresh copies.</p>
									<a href="https://redis.io/docs/latest/develop/use-cases/cache-aside/nodejs/">Node.js cache-aside example</a>
								</details>
								<details class="machine-details"><summary>Diagnostics</summary>{@render diagnostics()}</details>
							{:else}
								{@render diagnostics()}
							{/if}
							{/if}
						</div>
					</aside>
</GameWindow>
				{/if}
			</section>
		</div>
		{#if monitorOpen}<GameWindow open inspection title="Factory monitor" icon="Scan" closeLabel="Close monitor" guide={windowGuide} guideAction={lessonAction} dismiss={closeMonitor}>
<aside data-window-content class="monitor-drawer" data-teach="monitor-panel" aria-label="Factory monitor">
				<div class="metrics">
					{#each [{ name: 'Request rate', icon: 'Activity' as const, value: metrics.rate, unit: 'req/s', key: 'rate' as const, color: '#9dcaa9', low: 10, high: Math.max(40, metrics.rate) }, { name: 'Successful read response p95', icon: 'Timer' as const, value: metrics.p95 ?? '—', unit: 'ms', key: 'latency' as const, color: '#e6b581', low: 0, high: Math.max(75, metrics.p95 ?? 0) }, { name: 'Requests completed successfully', icon: 'ShieldCheck' as const, value: metrics.served.toFixed(1), unit: '%', key: 'success' as const, color: '#96b7d2', low: 75, high: 102 }, { name: 'Infrastructure cost', icon: 'Coins' as const, value: '$' + metrics.cost, unit: '/ hr', key: 'cost' as const, color: '#b6a4cb', low: 0, high: offer.budget }] as m}
						<div class="metric">
							<div class="metric-name"><PixelIcon name={m.icon} size={14} color={m.color} />{m.name}</div>
							<div class="mrow">
								<strong>{m.value}</strong><span>{m.unit}</span>
								<div class="spark">
									<Plot
										values={metrics.history.map((h) => h[m.key])}
										color={m.color}
										low={m.low}
										high={m.high}
									/>
								</div>
							</div>
						</div>
					{/each}
				</div>
				<div class="monitor">
					<section class="panel tele">
						<div class="panel-title">
							<div class="tabs">
								<button class:tabon={chart === 'rate'} onclick={() => (chart = 'rate')}>
									Requests
								</button><button
									class:tabon={chart === 'latency'}
									onclick={() => (chart = 'latency')}
								>
									Response time
								</button>
							</div>
						</div>
						<div class="plot-wrap">
							<div class="chart-axis">
								<span>
									{chart === 'rate'
										? Math.max(40, ...metrics.history.map((x) => x.rate))
										: Math.max(80, ...metrics.history.map((x) => x.latency ?? 0))}
								</span><span>0</span>
							</div>
							<div class="chart">
								<Plot
									values={metrics.history.map((h) => h[chart])}
									high={chart === 'rate'
										? Math.max(40, ...metrics.history.map((x) => x.rate))
										: Math.max(80, ...metrics.history.map((x) => x.latency ?? 0))}
									color={chart === 'rate' ? '#9ac7a6' : '#e7af7a'}
									large
								/>
							</div>
						</div>
						<div class="chart-caption">
							<span>{clock(Math.max(0, metrics.time - metrics.history.length))}</span><span>
								{chart === 'rate' ? 'REQUESTS / SEC' : 'SUCCESSFUL READ P95 / MS'}
							</span><span>{clock(metrics.time)}</span>
						</div>
					</section>
					<section class="panel logs" aria-label="Event log">
						{#if trace}
							<button class="secondary" onclick={() => (trace = null)}>← Back to log</button>
							<RequestPath {trace} />
						{:else}
				<div class="actionrow">
					<button
						class="secondary"
						class:current={!historyOpen}
						onclick={() => { historyOpen = false; trace = null; }}
					>
						Events
					</button><button
						class="secondary"
						class:current={historyOpen}
						onclick={() => { historyOpen = true; trace = null; }}
					>
						Request traces
					</button>
					{#if !historyOpen}<select bind:value={eventFilter}>
							<option>All events</option><option>TRAFFIC</option><option>BUILD</option><option>
								AUTHOR
							</option><option>WRITE</option><option>INCIDENT</option><option>RECOVERY</option>
						</select>{/if}
				</div>
				<div class="event-list">
					{#if historyOpen}{#each metrics.traces as t}<button onclick={() => (trace = t)}>
								<time>#{t.id}</time><b>{t.kind}</b><span>
									{t.ms} ms · record v{t.version}
								</span><PixelIcon name="ChevronRight" size={13} />
							</button>{/each}{:else}{#each metrics.logs.filter((e) => eventFilter === 'All events' || e.tag === eventFilter) as e}<div
								class="logrow"
							>
								<time>{clock(e.time)}</time><b>{e.tag}</b><span>{e.text}</span>{#if e.trace}<button
										onclick={() => (trace = e.trace ?? null)}
									>
										Trace
									</button>{/if}
							</div>{:else}<p>No matching events yet.</p>{/each}{/if}
				</div>
						{/if}
					</section>
				</div>
			</aside>
</GameWindow>{/if}
	</main>
</div>

<GameWindow
	bind:dialog={workspaceDialog} bind:body={workspaceBody} open={!!modal && modal !== 'tutorial-recap'} compactHeader={!!brief || modal === 'tutorial-brief'}
	title={standardDock && modal === 'forecast' ? 'Result' : modal === 'scenario-complete' ? 'Scenario complete' : windowTitle} subtitle={workshop?.title ?? windowSubtitle}
	titleTarget={modal === 'forecast' ? 'forecast-summary' : undefined} result={modal === 'forecast' || modal === 'tutorial-results'}
	icon={modal === 'scenarios' ? 'Boxes' : modal === 'tutorial-brief' ? 'BookOpen' : modal === 'history' ? 'Clock3'
		: modal === 'tutorial-results' ? (tutorialPassed ? 'Check' : 'Activity') : modal === 'forecast' ? (resultPassed ? 'Check' : 'Activity') : 'FileText'}
	size={modal === 'scenarios' ? 'wide' : 'standard'} fillHeight={modal === 'scenarios'}
	tone={modal === 'forecast' ? (resultPassed ? 'success' : 'warning') : modal === 'tutorial-results' && tutorialPassed ? 'success' : 'neutral'}
	closeTarget="close-dialog" closeLabel={modal === 'preview' ? 'Back to Scenarios' : modal === 'tutorial-brief' ? 'Back to main menu'
		: modal === 'tutorial-results' && tutorialPassed ? 'Close results' : 'Close'}
	dismiss={close} onclose={restoreDialogFocus}
	dismissOnBackdrop={modal !== 'tutorial-brief' && !(modal === 'tutorial-results' && tutorialPassed)}
	backdropEffect={(modal === 'tutorial-results' && tutorialPassed) || (modal === 'forecast' && (workshop ? cachePhase === 'review' : measuredPass)) ? resultConfetti : undefined}
	toolbar={modal === 'scenarios' || modal === 'history' && !workshop ? windowToolbar : undefined}
	footer={brief || modal === 'forecast' && !standardDock || modal === 'tutorial-brief' || modal === 'tutorial-results' || modal === 'scenario-complete' ? windowActions : undefined}
>
	{#if modal === 'tutorial-brief'}
		<section class="tutorial-brief">
			 {#if introPage === 0}
				<p>You’ve joined Moonrise News, a local paper launching its first website. Your job is to build the part that answers readers when they open a story.</p>
				<p>Tonight’s lead story tells families when to step outside for the eclipse. Rae, the night editor, just spotted a typo in the time.</p>
			{:else if introPage === 1}
				<p>Rae needs to fix the story herself. A fixed page is simple to serve, but every correction would mean asking you to replace the page.</p>
				<p>A <strong>database</strong> lets Rae edit the details in a story’s row while the page layout stays the same.</p>
			{:else if introPage === 2}
				<LessonTable caption="One example story" headers={['Field', 'Value']}
					rows={[['story_id', '42'], ['title', 'Tonight’s eclipse'], ['start_time', '9:15 pm']]} />
				<p>A unique story number, the <strong>primary key</strong>, tells the database which row to change. She changes 9:15 to 9:45 and saves story 42. That’s a <strong>write</strong>.</p>
				<p>Opening story 42 again is a <strong>read</strong>. Rae should see 9:45 right away. Engineers call that <strong>read-your-writes</strong>.</p>
			{:else if introPage === 3}
				<p>How does 9:45 reach a family at home? Their request for story 42 enters through the <strong>modem</strong>. The <strong>app server</strong> looks up 42 in the <strong>primary database</strong> where Rae saved her edit, then sends the page back.</p>
				<p>That lookup takes time. We call the whole wait from request to reply <strong>latency</strong>. We’ll measure it in milliseconds (ms).</p>
			{:else}
			<section>
				<h3>Targets</h3>
				<p>During a {tutorialSampleSeconds}-second traffic sample, meet both targets.</p>
				<ul>
					<li><strong>Readers.</strong> At least {tutorialReadTarget}% of reads get a successful reply within {tutorialReplyDeadlineMs} ms.</li>
					<li><strong>Authors.</strong> At least one author gets their latest saved edit within {tutorialReplyDeadlineMs} ms.</li>
				</ul>
				<p>Once the board is wired, use <strong>Measure</strong>. Can a fast reply still show the wrong time?</p>
			</section>
			{/if}
		</section>
	{:else if modal === 'tutorial-results'}
		<div class="tutorial-results">
			{#each tutorialGoalReadings(lessonState?.audienceCheck ?? null) as goal (goal.id)}
				<ScoreGoalMeter {goal} />
			{/each}
		</div>
	{:else if modal === 'scenario-complete'}
		<p>{offer.client} accepted your design. You met the production goals within the lease limit.</p>
	{:else if browsing}
		<ScenarioDesk preview={brief}
			tier={scenarioTier} panelId={scenarioPanelId} pick={showPreview} />
	{:else if modal === 'history'}
		{#if workshop}<ScenarioScorecard scenario={workshop.title} stage="Workshop measurements" />
		{:else if hasScoreHistory}<ScenarioScorecard scenario={offer.name} stage={historyStage} />
			{#if currentScenario}<details class="forecast-more"><summary>Scenario goals</summary><ScenarioGoals goals={currentScenario.goals} progress={goalProgress} /></details>{/if}
		{:else}<p>No scorecards for this result type yet.</p>{/if}
	{:else if workshop && modal === 'forecast' && cacheLatest}
		{#if cacheLatest === cacheDirect}
			<p>Look at both queues. Redis can save repeated trips to PostgreSQL. Start by adding the cache, then test whether the app can keep up.</p>
		{:else if cacheLatest === cacheSmall}
			<p>Redis removed database work, but requests are still waiting at Node.js. Compare the matched request samples below, then increase app size.</p>
		{:else if cacheLatest === cacheShared}
			<p>Public traffic kept using Redis. Compare the author score with the run that sent author rereads to PostgreSQL.</p>
		{:else if cacheLatest === cacheLong}
			<p>The larger app drained its queue. Look at the stale reply below, then compare author rereads with primary routing turned off.</p>
		{:else if cacheWorkshopPassed(cacheLatest)}
			<p>The design met all three goals.</p>
		{:else}
			<p>A passing run serves 95% on time, delivers both fresh author rereads, and returns at most {cacheStaleLimit} stale copies.</p>
		{/if}
		<ScenarioScorecard card={cacheMeasurementCard(cacheLatest)} resultOnly />
		{#if cacheSmall?.coldRead && cacheSmall.repeatedRead}
			<details class="machine-details" ontoggle={event => { if (event.currentTarget.open) { examinedSamples = true; save(); } }}>
				<summary>Cold miss and repeat hit</summary>
				<RequestPath trace={cacheSmall.coldRead} />
				<RequestPath trace={cacheSmall.repeatedRead} />
			</details>
		{/if}
		{#if cacheLong?.cacheHit && cacheLong.staleRead}
			<details class="machine-details">
				<summary>Sample replies</summary>
				<details>
					<summary data-teach="cache-hit-sample">Cache hit</summary>
					<RequestPath trace={cacheLong.cacheHit} />
				</details>
				<details>
					<summary data-teach="cache-stale-sample">Stale reply</summary>
					<RequestPath trace={cacheLong.staleRead} />
				</details>
			</details>
		{/if}
		<h3>Compare the same surge</h3>
		<div class="workshop-runs">
		<table>
			<thead><tr><th>Design</th><th>App queue</th><th>DB queue</th><th>On time</th><th>Fresh authors</th><th>Stale</th><th>Cache misses</th><th>Lease</th></tr></thead>
			<tbody>{#each [
				{ label: 'Direct reads', run: cacheDirect },
				{ label: 'Redis · size-1 app', run: cacheSmall },
				{ label: 'Redis · size-2 app', run: cacheLong },
				{ label: 'Shared author route', run: cacheShared },
				...Object.entries(cacheTuning).map(([ttl, run]) => ({ label: ttl + ' s TTL', run })),
			] as { label, run } (label)}{#if run}
				<tr><th scope="row">{label}</th><td>{run.peakAppQueue}</td><td>{run.database?.waiting ?? '—'}</td>
					<td>{run.result.deadlineScore?.toFixed(1) ?? '—'}%</td><td>{run.result.metrics?.authors ?? '—'}/2</td>
					<td>{run.result.staleReads ?? 0}</td><td>{run.result.metrics?.cacheMisses ?? 0}</td><td>${run.cost}/hr</td></tr>
			{/if}{/each}</tbody>
		</table>
		</div>

	{:else if modal === 'forecast' && forecastCard && (forecastType === 'baseline' ? baseline : comparison)}
		{@const forecast = (forecastType === 'baseline' ? baseline : comparison)!}
		{@const weakest = forecastType === 'comparison' ? coverage?.worst : null}
		{@const weakestRead = weakest?.incidentExample ?? null}
		{#if clearedGoal}
			<p class="goal-handoff"><strong>{clearedGoal} ✓</strong>Next goal · {currentScenario?.goals.find(goal => goal.id === goalProgress.active)?.label}</p>
		{/if}
		{#if newGrad && forecast.design && forecast.design !== buildSignature(board)}
			<p role="status">The floor has changed since this result. Measure again to score the current design.</p>
		{/if}
		{#if newGrad && !measuredPass}
			{@const issue = diagnoseBuild(forecast)}
			<p><strong>Next step</strong><br />{issue.text}</p>
			{#if issue.trace}<button class="secondary" onclick={() => inspectForecastTrace(issue.trace)}>Inspect request</button>{/if}
		{/if}
		<div class="forecast-scorecard">
			<ScenarioScorecard card={forecastCard} resultOnly>
			{#snippet actions()}
				{#if measuredPass}
					<p class="forecast-reward"><PixelIcon name="Coins" /> {offer.client} accepted the design · ${offer.reward} first-win reward</p>
				{/if}
				{#if offer.id === 'watch-party' && forecast.result.metrics?.reads}
					<p>Earlier editions are allowed. {forecast.result.staleReads ?? 0} of {forecast.result.metrics.reads} public requests returned a stale reply.</p>
				{/if}

				<details class="forecast-more"><summary>Inspect sample requests</summary><div class="actionrow">
					{#if forecast.slowest}
						<button class="secondary" data-teach="slow-read" onclick={() => inspectForecastTrace(forecast.slowest)}>
							<PixelIcon name="Scan" size={14} /> {forecast.slowest.ok ? 'Inspect slow read' : 'Inspect failed read'}
						</button>
					{/if}
					{#if weakestRead}
						<button class="secondary" data-teach="weakest-read" onclick={() => inspectForecastTrace(weakestRead)}>Inspect weakest case read</button>
					{/if}
					{#if forecast.staleRead}
						{@const staleReply = forecast.staleRead}
						<button class="secondary" data-teach="stale-read" onclick={() => showStaleReply(staleReply)}>Inspect stale read</button>
					{/if}
					{#if forecast.cacheHit}<button class="secondary" onclick={() => inspectForecastTrace(forecast.cacheHit)}>Inspect cache hit</button>{/if}
					{#if forecast.author}<button class="secondary" onclick={() => inspectForecastTrace(forecast.author)}>Inspect author reread</button>{/if}
				</div>
				</details>
				{#if forecastTrace}
					<div class="forecast-request">
						<h3 data-teach="forecast-trace" tabindex="-1" bind:this={forecastTraceHeading}>{forecastTrace === weakestRead ? 'Weakest case read' : 'Request details'}</h3>
						<RequestPath trace={forecastTrace} />
					</div>
				{/if}
			{/snippet}
			{#snippet notes()}

				{#if forecast.result.missed.length && !weakest}<ul>{#each forecast.result.missed as miss}<li>{miss}</li>{/each}</ul>{/if}
				{#if weakest?.result.incident}
					{@const metrics = weakest.result.metrics}
					<p>Weakest case across the surge · {weakest.result.score.toFixed(1)}% met the public promise.</p>
					{#if offer.id === 'relay' && metrics?.outage}
						<p>During the outage · {metrics.incidentMet}/{metrics.incidentReads} within 200 ms · {metrics.outage.late} late · {metrics.outage.missing} without a successful reply</p>
					{/if}
				{/if}
				{#if currentScenario}<ScenarioGoals goals={currentScenario.goals} progress={goalProgress} />{/if}
			{/snippet}
			</ScenarioScorecard>
		</div>
	{/if}
</GameWindow>

{#snippet windowToolbar()}
	{#if modal === 'scenarios'}
		<ScenarioTabs bind:tier={scenarioTier} panelId={scenarioPanelId} />
	{:else}
		<label class="history-filter">Show <select bind:value={historyStage}>
			<option value="Forecast">Measurements</option>
			<option value="Baseline forecast">First measurements</option>
			<option value="Live surge">Simulation surges</option>
		</select></label>
	{/if}
{/snippet}

{#snippet windowActions()}
	{#if modal === 'tutorial-brief'}
		{#if introPage}<button class="secondary" onclick={() => introPage--}>Back</button>{/if}
		{#if introPage < 4}<button class="primary" onclick={() => introPage++}>Next</button>
		{:else}<button class="primary" onclick={startTutorial}>Start scenario</button>{/if}
	{:else if modal === 'tutorial-results'}
		{#if tutorialPassed}
			<button class="primary" onclick={() => lessonAction('next')}>Continue <PixelIcon name="ChevronRight" size={14} /></button>
		{:else}
			<button onclick={() => { close(); explainTutorial = true; }}>Explain result</button>
			<button class="primary" onclick={close}>Continue</button>
		{/if}
	{:else if brief}
		{#if modal === 'preview'}<button class="secondary" onclick={close}><PixelIcon name="ArrowLeft" size={14} /> Back</button>{/if}
		<button class="primary" onclick={() => brief && startScenario(brief)}><PixelIcon name="Play" size={14} /> {hasRun && brief.id === offer.id ? 'Resume scenario' : 'Start scenario'}</button>

	{:else if modal === 'scenario-complete'}
		<button class="primary" onclick={browseNextScenario}>Back to Scenarios</button>
	{:else if modal === 'forecast'}
		{#if measuredPass}
			<button class="secondary" onclick={close}>Return to factory</button>
			<button class="primary" onclick={browseNextScenario}>Back to Scenarios</button>
		{:else}
			<button class="primary" data-teach="review-database" onclick={adjustDesign}>Adjust design</button>
		{/if}
	{/if}
{/snippet}

{#snippet resultConfetti()}
	{#key forecastCard}<ResultConfetti small={!!workshop} />{/key}
{/snippet}

{#if workshop}
	<WorkshopLessonWindow id={workshop.id}
		ready={lessonReady && !modal && !measuring}
		finished={cachePhase !== 'baseline'} reset={lessonReset}
		bind:paused={lessonPaused} focus={() => cacheGuide?.selector} />
{/if}
{#if cacheGuide && !lessonPaused}<TutorialPrompt message={cacheGuide} act={() => {}} reveal />{/if}

{#if workshop}<WorkshopComplete open={cachePhase === 'review' && !modal} title={workshop.title}
	summary="All three goals passed. You found the longest qualifying lifetime, and used the primary to keep author rereads current. The viral blog scores public speed. Transit Alerts scores speed and freshness together."
	dismiss={dismissCacheCompletion} />{/if}

{#if explainTutorial}
	<GameWindow open icon="BookOpen" title="What happened" subtitle="Your first web server" dismiss={() => explainTutorial=false}>
		<p>Compare each reading with its target marker. Trace the reader request and the author's saved edit through the connected machines.</p>
		<button onclick={() => explainTutorial=false}>Back to board</button>
	</GameWindow>
{/if}
{#if modal === 'tutorial-recap'}
	<WorthKnowing subtitle="Your first web server" paragraphs={recaps['first-server']}
		href="/?desk=contracts#new-grad" dismiss={() => void goto('/?desk=contracts#new-grad')} />
{/if}
{#if prompt}<TutorialPrompt message={prompt} act={lessonAction} />{/if}

<style>
	.machine-inspect-body { padding: 0; }
	.machine-inspect-body [data-section] { margin: 0; padding-block: 6px; }
	.machine-inspect-body h3 { margin: 0 0 5px; font-size: 13px; }
	.machine-inspect-body .checkrow,
	.machine-inspect-body .range { margin: 4px 0; }
	.machine-inspect-body [data-section] > summary { padding: 0; }
	.build-guide { padding: 6px 8px; display: flex; align-items: center; gap: 8px;
		font: var(--game-label);
		background: var(--lunar-panel); border: 1px solid var(--lunar-edge); }
	.workshop-runs { overflow-x: auto; }
	.workshop-runs th, .workshop-runs td { padding: 5px; text-align: left; }
	.build-guide p { margin: 0; }
	.build-guide button { flex: none; }
	.logs { padding: 8px; }
	.tutorial-brief { display: grid; gap: 14px; max-width: 62ch; }
	.tutorial-brief strong { color: var(--lunar-amber); }
	.tutorial-brief h3 { margin-bottom: 5px; color: var(--lunar-sand); font: 600 15px/1.25 var(--mono); }
	.tutorial-brief ul { margin: 7px 0; padding-inline-start: 19px; }
	.tutorial-brief li + li { margin-top: 4px; }
	.tutorial-results { display: grid; gap: 8px; margin-top: 12px; }

	.history-filter { display:flex; align-items:center; gap:8px; min-width:0; color:var(--lunar-muted); }
	.history-filter select { min-height:34px; color:var(--lunar-light); font:14px var(--body); }
	.history-filter select { padding-inline:7px var(--ui-select-arrow); border:1px solid var(--lunar-edge); background-color:var(--lunar-raised); }
	.goal-handoff { display: grid; gap: 4px; margin-bottom: 12px; }
	.goal-handoff strong { color: var(--lunar-mint); }
	.forecast-scorecard :global(.scorecard) { margin-top:0; padding-top:0; border-top:0; }
	.forecast-more summary { padding-block: 4px; cursor: pointer; }
	.forecast-more .actionrow { margin-block: 4px 8px; }
	.forecast-request { margin-block: 10px; scroll-margin-block: 14px; }
	.forecast-request h3 { margin-block: 0 6px; }
	.customer-profiles { display: grid; gap: 4px; font: 11px var(--body); }
	.customer-profiles header { display: flex; align-items: center; gap: 5px; font: 10px var(--mono); }
	.customer-profiles header small { margin-left: auto; color: var(--lunar-muted); }
	.profiles { display: grid; gap: 4px; }
	.customer-profile, .reply-cues button {
		display: flex; align-items: center; gap: 6px; text-align: left; min-height: 32px;
		background: var(--lunar-inset); border: 1px solid var(--lunar-edge); color: inherit;
	}
	.customer-profile :global(svg) { flex-shrink: 0; color: var(--lunar-cyan); }
	.customer-profile span { display: grid; flex: 1; gap: 1px; }
	.customer-profile small { color: var(--lunar-muted); }
	.customer-profile b { font: 10px var(--mono); white-space: nowrap; }
	.customer-profile b small { display: block; text-align: right; }
	.customer-profile b.affected, .reply-cues button { color: #f4bd9f; }
	.customer-profile:disabled { opacity: 1; cursor: default; }
	.reply-cues { display: grid; gap: 4px; }
	.reply-cues button { min-height: 28px; font-size: 10px; }
	.reply-cues.moving button { animation: reply-arrived calc(13 * var(--frame-duration)) steps(13); }
	@keyframes reply-arrived { from { border-color: #f4bd9f; } }
	@media (prefers-reduced-motion: reduce) { .reply-cues.moving button { animation: none; } }
	.customer-example { margin-bottom: 8px; scroll-margin: 8px; }
	@media (max-width: 500px) {
		.customer-profile { min-height: 28px; }
	}
	.forecast-reward { display: flex; align-items: center; gap: 6px; color: var(--lunar-text); margin: 6px 0; }

	.machine-details {
		margin-top: 10px;
	}
	.machine-details summary {
		cursor: pointer;
		padding: 7px 0;
	}
	.factory-workspace,
	.factory-workspace .construction,
	.factory-workspace .map-panel {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 0;
		max-width: none;
		margin: 0;
		padding: 0;
	}
	.factory-workspace .construction,
	.factory-workspace .map-panel {
		display: block;
		border: 0;
		border-radius: 0;
		background: transparent;
	}
	.monitor-drawer,
	.construction .inspector {
		position: absolute;
		z-index: 4;
		border: 1px solid var(--lunar-edge);
		background: var(--finish), var(--lunar-panel);
		border-radius: 1px;
		overflow: auto;
	}
	.monitor-drawer,
	.construction .inspector {
		right: var(--hud-gap);
		top: var(--hud-gap);
		bottom: auto;
		width: 265px;
		max-height: calc(100% - var(--dock-clearance, 95px) - 28px);
	}
	.monitor-drawer {
		width: min(580px, 94vw);
		padding: 0 12px 12px;
	}
	.monitor-drawer .metrics {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		margin: 10px 0;
	}
	.monitor-drawer .monitor {
		grid-template-columns: 1fr;
	}
	@media (max-width: 650px) {
		.construction .inspector,
		.monitor-drawer {
			inset: auto 8px calc(var(--dock-clearance, 95px) + 6px);
			width: auto;
			max-height: min(40dvh, 350px);
			z-index: 6;
		}
	}
</style>
