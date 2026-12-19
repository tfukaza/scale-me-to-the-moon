<script module lang="ts">
	import { startPaceLoop } from './pace-loop';
	/** Compact study floors use the same lifecycle and pace driver as the full shell. */
	export function mountShellLoop(...args: Parameters<typeof startPaceLoop>) {
		return startPaceLoop(...args);
	}
</script>
<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { preparationFor } from '../campaign/workshop-handoffs';
	import MeasureWindow from '../measure/MeasureWindow.svelte';
	import { RunRecorder, type MeasureSample, type MeasureMarker, type RunEvent } from '$lib/measure/run';
	import { MeasurePlayback } from '$lib/measure/playback';
	import { PaceClock } from '$lib/game/pace';
	import type { LiveModel } from './pace-loop';
	import { dismissOpenWindows } from './window-stack';
	import { tierDesk } from '$lib/campaign/availability';
	import { newSeed } from '$lib/factory/incidents';
	import AudioControls from '$lib/audio/AudioControls.svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import Plot from '$lib/factory/Plot.svelte';
	import GameConfirm from './GameConfirm.svelte';
	import GameButton from './GameButton.svelte';
	import GameNotice from './GameNotice.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import CustomerDashboard from '$lib/factory/CustomerDashboard.svelte';
	import type { MonitorSnapshot } from '$lib/factory/monitor';
	import WiringHelp from '$lib/factory/WiringHelp.svelte';
	import FullscreenButton from '$lib/factory/FullscreenButton.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';
	import type { ServiceRecord } from '$lib/factory/service';
	import type { Snippet } from 'svelte';
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import type { GuideMenu } from '$lib/factory/scenario-guide.svelte';
	import MapTools from '$lib/factory/MapTools.svelte';
	import CameraControls from '$lib/factory/CameraControls.svelte';
	import type MapView from '$lib/factory/Map.svelte';
	import type { Mission } from '../campaign/runtime';
	import ScenarioGoals from '$lib/factory/ScenarioGoals.svelte';
	import ScenarioRequirements from '$lib/factory/ScenarioRequirements.svelte';
	import type { GoalProgress, ScenarioBrief } from '$lib/factory/scenario-menu';
	let {
		firstStep, startBuilding, showBuildGuide, lease,
		title,
		mode,
		state: clockState,
		objective,
		running = $bindable(),
		dismiss,
		loss = '',
		controls,
		floorHelp = false,
		teachTools = false, measurementDetail, floorOverlays, workloadSettings,
		menuStatus,
		notification,

		factoryDock,
		paletteOpen = $bindable(false),
		buildButton = $bindable(),

		stats,

		measureDisabled = false,

		onMeasureStart,
		time,
		speed = $bindable(),
		speeds = [1, 2, 4],
		locked = false,
		toggle,

		views,
		active = $bindable(),
		runSetup,
		menuActions,
		onMenuOpen,
		onBriefDismiss,
		service,
		serviceAction,
		serviceDisabled = false,
		monitor, monitorMode, inspectMonitor,
		showSpeed = true, measure, measureHint, measureContext, resumeAfterMeasure = false,
		allowPausedInspection = false, inspectingMeasurement = $bindable(false),
		live, clock = new PaceClock(), pace = 1, measureClock,
		scenario, showScenarioOnStart = true, scenarioGuide, goalProgress = {}, showServiceAction = true,

	}: {
		title: string;
		mode: string;
		state: string;
		objective: string;
		running: boolean;
		dismiss?: () => boolean;
		loss?: string;
		controls: string;
		floorHelp?: boolean;
		teachTools?: boolean;
		floorOverlays?: Snippet;
		measurementDetail?: Snippet;
		allowPausedInspection?: boolean;
		inspectingMeasurement?: boolean;
		workloadSettings?: Snippet;
		menuStatus?: string;
		notification?: string;
		factoryDock?: {
			map?: Pick<MapView, 'dismissCable' | 'resetTool'> & {
				controls: Pick<MapView['controls'], 'active' | 'details' | 'toggleDetails' | 'canZoomOut' | 'canZoomIn' |
					'zoomBy' | 'fitNetwork' | 'placementError' | 'toolHint'>;
			};
			tier?: Mission['tier'];
			workshop?: Mission;
			learn?: () => void;
			lessonTried?: boolean;
			showBuild?: boolean;
			build?: () => void;
			undo?: () => void;
			monitor?: () => void;
			result?: (button: HTMLButtonElement) => void;
			actionLabel?: string;
			requestMeasure?: (button: HTMLButtonElement) => void;
		};
		paletteOpen?: boolean;
		buildButton?: HTMLButtonElement;
		stats?: {
			label: string;
			icon?: Glyph;
			value: string | number;
			title?: string;
			unit?: string;
			trend?: (number | null)[];
			high?: number;
			color?: string;
		}[];
		measureDisabled?: boolean;
		onMeasureStart?: () => void;
		time: string;
		speed: number;
		speeds?: readonly number[];
		locked?: boolean;
		toggle?: () => void;
		views?: string[];
		active?: string;
		service?: ServiceRecord;
		serviceAction?: () => void;
		serviceDisabled?: boolean;
		monitor?: MonitorSnapshot; monitorMode?: string; inspectMonitor?: (target: string) => void;
		onMenuOpen?: () => void;
		onBriefDismiss?: () => void;
		runSetup?: Snippet<[(restoreClock?: boolean) => void]>;
		menuActions?: Snippet<[(restoreClock?: boolean) => void, (message: string, action?: string) => Promise<boolean>]>;
		scenario?: ScenarioBrief;
	firstStep?: string;
		startBuilding?: () => void;
		showBuildGuide?: () => void;
		lease?: string;
		showScenarioOnStart?: boolean;
		scenarioGuide?: GuideMenu;
		goalProgress?: GoalProgress;
		showServiceAction?: boolean;
		showSpeed?: boolean;
		measure?: (opener: HTMLButtonElement, run: RunRecorder) => Generator<MeasureSample, void>;
		/** The page's running floor. The shell's loop plays it at the chosen speed, and a measurement in its place. */
		live?: LiveModel;
		/** The playhead the page's floor draws at. Pages without a floor leave it out. */
		clock?: PaceClock;
		/** Simulated ms played per real ms at 1×, for a page that has no live model to say. */
		pace?: number;
		/** The simulated ms the measured model has reached, on the clock its traffic is recorded in. */
		measureClock?: () => number | undefined;
		resumeAfterMeasure?: boolean;
		measureHint?: string;
		measureContext?: string;
	} = $props();
	const measureHintId = $props.id();
	// Keep the camera and open drawers clear of the docks as text wraps or the device rotates.
	function reserveSpace(element: HTMLElement) {
		const session = element.closest<HTMLElement>('.game-session');
		const resize = new ResizeObserver(() =>
			session?.style.setProperty('--dock-clearance', element.offsetHeight + 'px'),
		);
		resize.observe(element);
		return {
			destroy() {
				resize.disconnect();
			},
		};
	}
	let dialog = $state<HTMLDialogElement>();
	let menuBody = $state<HTMLDivElement>();
	let mounted = $state(false);
	onMount(() => { mounted = true; });
	let dashboardOpen = $state(false);
	let page = $state<'menu' | 'help' | 'leave' | 'setup'>('menu');
	const menuTitle = $derived(page === 'help' ? 'Controls & guide' : page === 'leave' ? 'Leave this run?' : page === 'setup' ? 'Run setup' : 'Game menu');
	const menuIcon = $derived(page === 'help' ? 'BookOpen' : page === 'leave' ? 'LogOut' : 'Pause');
	let wasRunning = false;
	let leaving = false;
	let scenarioButton = $state<HTMLButtonElement>();
	let scenarioDialog = $state<HTMLDialogElement>();
	let briefActionTaken = false;
	function leaveBrief(action: () => void) {
		briefActionTaken = true;
		scenarioDialog?.close();
		action();
	}

	export function openScenario() {
		factoryDock?.map?.dismissCable();
		scenarioDialog?.showModal();
		scenarioDialog?.querySelector('h2')?.focus({ preventScroll: true });
	}
	$effect(() => {
		if (showScenarioOnStart && scenario?.id && scenarioDialog) untrack(openScenario);
	});

	let benchDialog = $state<HTMLDialogElement>();
	let benchFrame = $state.raw<MeasureSample>();
	let player: MeasurePlayback<MeasureSample> | undefined;
	let measurePaused = $state(false);
	/** The speed live play had when the measurement began. A measurement starts at the top of the ladder. */
	let speedBeforeTest: number | undefined;
	/** The newest sample of the measurement, shown the next time the loop reports a change. */
	let latest: { sample: MeasureSample; alarm: boolean } | undefined;
	let measuringNow = $state(false);
	let recent = $state.raw<readonly RunEvent[]>([]);
	let markers = $state.raw<readonly MeasureMarker[]>([]);
	let critical = $state(false);
	let measureError = $state('');
	let clockBeforeTest = false;

	export function measureDesign(opener: HTMLButtonElement) {
		if (!measure || !benchDialog || benchDialog.open) return;
		const menuWasOpen = !!dialog?.open;
		clockBeforeTest = menuWasOpen ? clockAfterMenu() : running;
		skipMenuClockRestore = menuWasOpen;
		dashboardOpen = false;
		const dock = benchDialog.closest('.game-session')?.querySelector('.console');
		for (const tool of dock?.querySelectorAll<HTMLDetailsElement>('details[open]') ?? []) tool.open = false;
		decide(false);
		(onMeasureStart ?? dismiss)?.();
		dismissOpenWindows();
		running = false;
		const recorder = new RunRecorder(newSeed(), title);
		measureError = '';
		recent = [];
		markers = [];
		latest = undefined;
		measurePaused = false;
		measuringNow = true;
		speedBeforeTest = speed;
		speed = measurementDetail ? 1 : speeds[speeds.length - 1];
		const playback = new MeasurePlayback(measure(opener, recorder), recorder, (sample, alarm) => {
			latest = { sample, alarm: alarm || !!latest?.alarm };
		}, () => {
			endMeasurement();
			benchDialog?.close();
			benchFrame = undefined;
			if (resumeAfterMeasure) running = clockBeforeTest;
			void tick().then(() => document.querySelector<HTMLElement>('[data-benchmark-result]')?.focus());
		}, error => {
			console.error(error);
			endMeasurement();
			benchFrame = undefined;
			measureError = 'Measurement interrupted. Close this window and retry.';
			running = clockBeforeTest;
		}, measureClock);
		player = playback;
		benchDialog.showModal();
		const startAt = playback.start();
		// The trial may have ended or failed on its first sample.
		if (player === playback) {
			clock.reset(startAt);
			showMeasurement();
		}
		void tick().then(() => benchDialog?.querySelector<HTMLHeadingElement>('h2')?.focus({ preventScroll: true }));
	}
	/** Shows the newest sample in the measurement window. */
	function showMeasurement() {
		if (!latest || !player) return;
		benchFrame = latest.sample;
		critical = latest.alarm;
		recent = player.recorder.recent();
		markers = player.recorder.markers(latest.sample);
		latest = undefined;
	}
	/** The measurement is over: live play gets its speed back and the playhead returns to the live floor. */
	function endMeasurement() {
		player = undefined;
		latest = undefined;
		measuringNow = false;
		measurePaused = false;
		if (speedBeforeTest !== undefined) speed = speedBeforeTest;
		speedBeforeTest = undefined;
		clock.reset(live?.now() ?? 0);
	}
	function closeMeasurementInspector() {
		if (!inspectingMeasurement) return;
		(onMeasureStart ?? dismiss)?.();
		inspectingMeasurement = false;
	}
	function toggleMeasurementPause() {
		const dialog = benchDialog;
		measurePaused = !measurePaused;
		if (!allowPausedInspection || !dialog) return;
		if (!measurePaused) closeMeasurementInspector();
		inspectingMeasurement = measurePaused;
		dialog.close();
		if (measurePaused) dialog.show();
		else dialog.showModal();
		void tick().then(() => dialog.querySelector<HTMLButtonElement>(
			measurePaused ? '[aria-label="Resume measurement"]' : '[aria-label="Pause measurement"]',
		)?.focus({ preventScroll: true }));
	}
	function finishMeasurement() {
		if (inspectingMeasurement) toggleMeasurementPause();
		measurePaused = false;
		player?.finish();
	}
	function cancelMeasurement() {
		closeMeasurementInspector();
		player?.cancel();
		endMeasurement();
		running = clockBeforeTest;
		benchDialog?.close();
		benchFrame = undefined;
	}
	onDestroy(() => player?.cancel());
	// One loop plays the page: the live floor at the chosen speed, or a measurement in its place on the same clock.
	onMount(() => mountShellLoop({
		active: () => player ? !measurePaused : !!live?.active(),
		pace: () => live?.pace() ?? pace,
		speed: () => speed ?? 1,
		traffic: () => live?.traffic(),
		busy: () => live?.busy?.(),
		present: now => live?.present?.(now),
		advance: target => player ? player.advance(target) : live ? live.advance(target) : target,
		changed() {
			showMeasurement();
			live?.changed?.();
		},
	}, clock).stop);

	async function showPage(next: typeof page) {
		page = next;
		await tick();
		if (menuBody) menuBody.scrollTop = 0;
		dialog?.querySelector<HTMLElement>(next === 'menu' ? '[data-resume]' : next === 'leave' ? '[data-stay]' : 'h2')?.focus({ preventScroll: true });
	}
	function dismissMenu() {
		if (page !== 'menu') {
			void showPage('menu');
		} else dialog?.close();
	}
	function closeForGuide(action: () => void) {
		dialog?.close();
		action();
	}
	let skipMenuClockRestore = false;
	function clockAfterMenu() {
		return wasRunning;
	}
	function closed() {
		if (!skipMenuClockRestore) running = clockAfterMenu();
		skipMenuClockRestore = false;
	}
	async function leaveForMenu() {
		leaving = true;
		try {
			await goto('/');
		} finally {
			leaving = false;
		}
	}
	let confirmMessage = $state<string>();
	let confirmLabel = $state('Confirm');
	let resolveConfirmation: ((answer: boolean) => void) | undefined;

	function decide(accepted: boolean) {
		confirmMessage = undefined;
		resolveConfirmation?.(accepted);
		resolveConfirmation = undefined;
	}
	function confirmAction(message: string, action = 'Restart run') {
		if (resolveConfirmation) return Promise.resolve(false);
		confirmMessage = message;
		confirmLabel = action;
		return new Promise<boolean>(resolve => { resolveConfirmation = resolve; });
	}
	onDestroy(() => decide(false));

	beforeNavigate(navigation => {
		if (leaving || !loss || navigation.to?.url.pathname === navigation.from?.url.pathname) return;
		navigation.cancel();
		const destination = navigation.to?.url;
		if (!destination || navigation.willUnload) return;
		void confirmAction(loss, 'Leave run').then(async accepted => {
			if (!accepted) return;
			leaving = true;
			try { await goto(destination); }
			finally { leaving = false; }
		});
	});

	function closeMenu(restoreClock = true) {
		if (!restoreClock) wasRunning = false;
		dialog?.close();
	}
	function open() {
		factoryDock?.map?.dismissCable();
		onMenuOpen?.();
		page = 'menu';
		wasRunning = running;
		running = false;
		dialog?.showModal();
		void tick().then(() => dialog?.querySelector<HTMLElement>('[data-resume]')?.focus({ preventScroll: true }));
	}
	function keys(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented || dashboardOpen || document.querySelector('dialog:modal')) return;
		const inspector = document.querySelector<HTMLDialogElement>('dialog.inspection[open]');
		if (inspector) {
			e.preventDefault();
			inspector.requestClose();
			return;
		}
		e.preventDefault();
		if (inspectingMeasurement) return;
		if (!factoryDock?.map?.dismissCable() && !dismiss?.()) open();
	}
</script>

<svelte:window onkeydown={keys} />
<GameConfirm message={confirmMessage} {confirmLabel} {decide} />
<section class="console standard-dock measure-dock" use:reserveSpace inert={inspectingMeasurement} aria-label="Simulation console">
	<div class="dock-overlays" data-dock-overlays>
		{@render floorOverlays?.()}
		{#if monitor && inspectMonitor}{#key monitorMode ?? mode}
			<CustomerDashboard snapshot={monitor} mode={monitorMode ?? mode} inspect={inspectMonitor} bind:open={dashboardOpen} />
		{/key}{/if}
		{#if factoryDock?.map?.controls.placementError}
			<GameNotice message={factoryDock.map.controls.placementError} />
		{:else if teachTools && factoryDock?.map?.controls.toolHint}
			<div class="tool-hint" data-dock-overlay role="status">
				{factoryDock.map.controls.toolHint}
				<button type="button" aria-label="Cancel tool" onclick={() => factoryDock?.map?.resetTool()}>
					<PixelIcon name="X" size={14} />
				</button>
			</div>
		{/if}
		<GameNotice message={notification} />
	</div>
	<div class="transport desktop-panel game-keys">
		<button class="menu-key" data-teach="menu" aria-label="Menu" data-hud-tip="Game menu (Esc)" onclick={open}>
			<PixelIcon name="Menu" size={17} />
		</button>
		<div class="timing">
			<span class="clock-state" class:live={running || (measuringNow && !measurePaused)}>{measuringNow ? (measurePaused ? 'Paused' : 'Measuring') : clockState}</span>
			{#if lease}<small class="dock-lease" aria-label={'Hourly lease '+ lease}>{lease}</small>{/if}
		</div>
		<div class="play-keys"><button data-teach="clock" aria-label={running ? 'Pause simulation' : 'Simulate'}
			title={running ? 'Pause simulation' : 'Simulate'} disabled={locked}
			onclick={() => {
				if (running) running = false;
				else if (toggle) toggle();
				else if (service?.phase === 'preparing' && serviceAction && !serviceDisabled) serviceAction();
				else running = true;
			}}>
			<PixelIcon name={running || (measuringNow && !measurePaused) ? 'Pause' : 'Play'} size={14} />
		</button></div>
		<div class="speed-keys" role="group" aria-label="Simulation speed">
			{#each speeds as rate}
				<button aria-label={rate + '× speed'} aria-pressed={speed === rate}
					disabled={!showSpeed} onclick={() => (speed = rate)}>{rate}×</button>
			{/each}
		</div>
	</div>
	<div class="tool-station desktop-panel game-keys"><div class="commands">
		<button bind:this={scenarioButton} aria-label="Brief" data-hud-tip="Brief" aria-haspopup="dialog" onclick={openScenario}>
			<PixelIcon name="Crosshair" size={17} />
		</button>
		<MapTools showBuild={factoryDock?.showBuild ?? true} map={factoryDock?.map} editable={true} bind:paletteOpen bind:buildButton build={factoryDock?.build}
			undo={factoryDock?.undo} canUndo={!!factoryDock?.undo} />
		<div class="camera-station"><CameraControls controls={factoryDock?.map?.controls} /></div>
	</div></div>
	<div class="measure-station" role="group" aria-label="Measurement controls">
		<GameButton aria-haspopup="dialog" data-teach="result" disabled={!factoryDock?.result}
			onclick={event => factoryDock?.result?.(event.currentTarget)}>Result</GameButton>
		<GameButton variant="primary" class="forecast-action" data-teach="run-forecast" aria-label={factoryDock?.actionLabel ?? "Measure"}
			aria-describedby={measureHint ? measureHintId : undefined}
			disabled={!mounted || !measure || measureDisabled}
			onclick={event => (factoryDock?.requestMeasure ?? measureDesign)(event.currentTarget)}>
			<PixelIcon name="FastForward" size={17} /> {factoryDock?.actionLabel ?? "Measure"}
		</GameButton>
		{#if measureHint}<span id={measureHintId} hidden>{measureHint}</span>{/if}
	</div>
</section>
{#if measure}
	<MeasureWindow {measurementDetail} bind:dialog={benchDialog} {title} subtitle={measureContext}
		frame={benchFrame} events={recent} {markers} {critical} error={measureError}
		paused={measurePaused} {inspectingMeasurement} togglePause={toggleMeasurementPause} {speed} {speeds}
		setSpeed={rate => { speed = rate; measurePaused = false; }} cancel={cancelMeasurement} finish={finishMeasurement} />
{/if}
	<GameWindow compactHeader bind:dialog={scenarioDialog} title={scenario?.name ?? factoryDock?.workshop?.title ?? title}
		subtitle={scenario ? [scenario.difficulty, scenario.client].filter(Boolean).join(' · ') : mode}
		icon="Crosshair" closeLabel="Close brief" dismiss={() => scenarioDialog?.close()}
		footer={factoryDock?.workshop ? workshopActions : scenario && (startBuilding || showBuildGuide) ? briefActions : undefined}
		onclose={() => {
			if (!briefActionTaken) {
				scenarioButton?.focus({ preventScroll: true });
				onBriefDismiss?.();
			}
			briefActionTaken = false;
		}}>
		{#if factoryDock?.workshop}
			<p>{factoryDock.workshop.objective}</p>
			{@render workloadSettings?.()}
			{#if factoryDock.workshop.targets.length}
				<h3>Targets</h3>
				<ul>
					{#each factoryDock.workshop.targets as target}
						<li>{target.metric} · {target.maximum ? 'At most' : 'At least'} {target.threshold}</li>
					{/each}
				</ul>
			{/if}
			{#each factoryDock.workshop.resources ?? [] as resource}
				<p><a href={resource.href}>{resource.label}</a></p>
			{/each}
		{:else if scenario}
		{#if firstStep}<p><strong>Next step</strong><br />{firstStep}</p>{/if}
		<ScenarioRequirements {scenario} />
		{#each preparationFor(scenario.id) as resource}<p><a href={resource.href}>{resource.label}</a></p>{/each}
		{#if objective && objective !== scenario.winCondition}
			<section class="scenario-progress">
				<h3>Current objective</h3>
				<p>{objective}</p>
			</section>
		{/if}
		{#if scenario.goals.length}
			<section class="scenario-progress">
				<h3>Goal progress</h3>
				<ScenarioGoals goals={scenario.goals} progress={goalProgress} />
			</section>
		{/if}
		{:else}
			<p>{objective || controls}</p>
		{/if}
	</GameWindow>
{#snippet workshopActions()}
	{#if !factoryDock?.learn}
		<button class="primary" onclick={() => leaveBrief(() => startBuilding?.())}>Start goal</button>
	{:else if factoryDock.lessonTried}
		<button class="secondary" onclick={() => factoryDock?.learn && leaveBrief(factoryDock.learn)}>Review lesson</button>
		<button class="primary" onclick={() => leaveBrief(() => startBuilding?.())}>Start goal</button>
	{:else}
		<button class="secondary" onclick={() => leaveBrief(() => startBuilding?.())}>Start goal</button>
		<button class="primary" onclick={() => factoryDock?.learn && leaveBrief(factoryDock.learn)}>Start lesson</button>
	{/if}
{/snippet}
{#snippet briefActions()}
	{#if startBuilding}<button class="primary" onclick={() => startBuilding && leaveBrief(startBuilding)}>Start building</button>
	{:else if showBuildGuide}<button class="secondary" onclick={() => showBuildGuide && leaveBrief(showBuildGuide)}>Show build guide</button>{/if}
{/snippet}
<GameWindow compactHeader bind:dialog bind:body={menuBody} title={menuTitle}
	subtitle={page === 'menu' ? title + (menuStatus ? ' · ' + menuStatus : '') : undefined} icon={menuIcon}
	size={floorHelp && page === 'help' ? 'standard' : 'compact'}
	tone={page === 'leave' ? 'warning' : 'neutral'}
	closeLabel={page === 'menu' ? 'Close game menu' : 'Back to game menu'}
	dismiss={dismissMenu} onclose={closed}>
	{#if page === 'help'}
		<p class="menu-copy">{controls}</p>
		{#if floorHelp}<WiringHelp />{/if}
	{:else if page === 'leave'}
		<p class="menu-copy">{loss}</p>
	{:else if page === 'setup'}
		<div class="menu-actions">
			{#if views}<label>View
				<select data-teach="workspace-view" aria-label="Workspace view" value={active}
					onchange={event => { active = event.currentTarget.value; closeMenu(); }}>
					{#each views as view}<option value={view}>{view}</option>{/each}
				</select>
			</label>{/if}
			{@render runSetup?.(closeMenu)}
			{@render menuActions?.(closeMenu, confirmAction)}
			{#if stats}<dl class="live-statistics">
				{#each stats as stat}
					<div><dt data-teach={stat.label === 'Uptime' ? 'uptime' : undefined}>
						{#if stat.title && stat.title !== stat.label}<HelpTip label={stat.label} text={stat.title} />{:else}{stat.label}{/if}
					</dt>
						<dd>{stat.value}{stat.unit ?? ''}
							{#if stat.trend}<Plot values={stat.trend} high={stat.high} color={stat.color} />{/if}
						</dd></div>
				{/each}
			</dl>{/if}
		</div>
	{:else}
		<div class="menu-actions">
			<button class="primary resume" data-resume onclick={() => dialog?.close()}><PixelIcon name="Play" size={16} /> Resume <kbd>Esc</kbd></button>
			{#if menuActions || factoryDock?.monitor || monitor || stats || views || runSetup || scenarioGuide || serviceAction}
				<div class="menu-group" role="group" aria-label="Run">
					<h3>Run</h3>

					{#if factoryDock?.monitor}<button class="secondary monitor-toggle" data-teach="monitor"
						onclick={() => closeForGuide(() => factoryDock?.monitor?.())}>Factory monitor</button>{/if}
					{#if monitor}<button class="secondary"
						onclick={() => closeForGuide(() => { dashboardOpen = true; })}>Customer dashboard</button>{/if}
					{#if views || stats || runSetup || menuActions}<button class="secondary" onclick={() => showPage('setup')}>Run setup</button>{/if}
					{#if showServiceAction && serviceAction && service && service.phase !== 'online'}
						<button class="secondary" data-teach="ready" disabled={serviceDisabled || service.phase === 'offline' && service.elapsed === service.shutdownAt}
							onclick={() => { closeMenu(false); serviceAction?.(); }}>{service.phase === 'preparing' ? 'Ready' : 'Restore'}</button>
					{/if}
					{#if scenarioGuide}
						{@const guide = scenarioGuide}
						<button class="secondary" onclick={() => closeForGuide(guide.toggle)}><PixelIcon name="BookOpen" size={15} /> {guide.toggleLabel}</button>
						<button class="secondary" onclick={() => closeForGuide(guide.replay)}><PixelIcon name="RotateCcw" size={15} /> Replay scenario guide</button>
					{/if}
				</div>
			{/if}
			<div class="menu-group" role="group" aria-label="Navigation">
				<a class="secondary" href={tierDesk(scenario?.difficulty ?? factoryDock?.workshop?.tier ?? factoryDock?.tier ?? 'New Grad')}><PixelIcon name="Scenarios" size={15} /> Scenarios</a>
			</div>
			<div class="menu-group options" role="group" aria-label="Game options">
				<h3>Options</h3>
				<button class="secondary" onclick={() => showPage('help')}><PixelIcon name="BookOpen" size={15} /> Controls &amp; guide</button>
				<FullscreenButton />
				<AudioControls />
			</div>
		</div>
	{/if}
	{#snippet footer()}
		{#if page === 'menu'}
			<button class="secondary exit main-menu" onclick={() => (loss ? showPage('leave') : leaveForMenu())}><PixelIcon name="LogOut" size={15} /> Main menu</button>
		{:else if page === 'leave'}
			<button class="secondary exit" onclick={leaveForMenu}><PixelIcon name="LogOut" size={15} /> Leave run</button>
			<button class="primary" data-stay onclick={() => dialog?.close()}>Stay in game</button>
		{:else}
			<button class="secondary" onclick={dismissMenu}><PixelIcon name="ArrowLeft" size={16} /> Back to menu</button>
		{/if}
	{/snippet}
</GameWindow>

<style>
	.live-statistics { display: grid; gap: 6px; margin: 0; }
	.live-statistics div { display: flex; justify-content: space-between; gap: 8px; }
	.live-statistics dd { margin: 0; }
	button[aria-pressed="true"] { outline:1px solid currentColor; }
	.menu-actions { display: grid; gap: 14px; }
	.menu-group { display: grid; gap: 2px; }
	.menu-group h3 { margin-bottom: 4px; color: var(--lunar-sand); font: 12px/1.2 var(--mono); }
	.menu-actions :global(button) {
		margin: 0;
		justify-content: flex-start;
		min-height: 36px;
		height: auto;
		padding: 6px 10px;
		border-radius: 0;
		font-size: 13px;
		line-height: 1.2;
		white-space: normal;
		text-align: left;
	}
	.menu-actions .resume { min-height: 44px; }
	.menu-actions :global(.secondary) { background: transparent; border-color: transparent; }
	.menu-actions :global(.secondary:hover), .menu-actions :global([aria-pressed='true']) {
		background: var(--lunar-raised);
		border-color: var(--lunar-edge);
	}
	.options { padding-top: 12px; border-top: 1px solid var(--lunar-edge); }
	.options :global(.audio-controls) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 4px; }
	.options :global(.audio-controls button) { border-color: var(--lunar-edge); }
	.resume kbd { margin-left: auto; font-size: 11px; padding: 2px 4px; border: 1px solid currentColor; }
	.scenario-progress { margin-top: 16px; }
	.scenario-progress h3 { color: var(--lunar-sand); font: 600 15px/1.25 var(--lunar-pixel); margin: 0 0 7px; }
	.scenario-progress p { margin: 0; }
	.menu-copy { color:var(--lunar-text); margin:0 0 12px; }
	.exit :global(svg) { color:var(--lunar-coral); }
	.main-menu { margin-inline-end: auto; }
	@media (pointer:coarse) { .resume kbd { display:none; } }
	.console {
		--dock-key-height: 38px;
		position: absolute;
		inset: auto 0 0;
		z-index: 5;
		pointer-events: none;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: end;
		gap: 6px;
		padding: 0 max(6px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(6px, env(safe-area-inset-left));
		color: var(--lunar-light);
	}
	.dock-overlays {
		position: absolute;
		inset: auto auto calc(100% + 8px) max(8px, env(safe-area-inset-left));
		display: grid;
		justify-items: start;
		gap: 6px;
		width: max-content;
		max-width: min(520px, calc(100% - 16px));
	}
	.dock-overlays > :global(dialog) { pointer-events: auto; }
	.dock-overlays > :global([data-dock-overlay]) {
		box-sizing: border-box;
		max-width: 100%;
		pointer-events: auto;
	}
	.tool-hint {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 6px 4px 9px;
		border: 1px solid var(--lunar-rim);
		background: var(--lunar-panel);
		color: var(--lunar-sand);
		font: var(--game-label);
	}
	.tool-hint button { flex: none; min-width: 28px; min-height: 28px; }
	.transport, .tool-station {
		pointer-events: auto;
		border: 0;
		background: var(--lunar-panel);
		padding: 0;
	}
	.transport, .commands, .play-keys, .speed-keys, .measure-station {
		display: flex;
		gap: 4px;
		align-items: center;
	}
	.transport { justify-self: start; min-width: 0; flex-wrap: wrap; }
	.tool-station { justify-self: center; max-width: 100%; }
	.commands { flex-wrap: wrap; justify-content: center; }
	.timing { display: grid; }
	.dock-lease { white-space: nowrap; font: 11px var(--mono); color: var(--lunar-ink); }
	.clock-state { font: 14px/1.2 var(--lunar-pixel); color: var(--lunar-amber); white-space: nowrap; }
	.clock-state.live { color: var(--lunar-mint); }
	.transport button, .commands :global(button:not(.camera-keys button)) {
		min-height: var(--dock-key-height);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--lunar-light);
		background: var(--lunar-raised);
		padding: 0 var(--ui-gap);
		font: var(--game-label);
	}
	.menu-key, .commands :global(button[data-hud-tip]:not(.camera-keys button)) { width: var(--dock-key-height); padding: 0; }
	.measure-station { justify-self: end; pointer-events: auto; }
	.measure-station :global(button) { min-height: 42px; padding-inline: 9px; }
	.measure-station :global(.forecast-action) { background: var(--lunar-cyan); color: var(--lunar-inset); }
	.camera-station { --camera-key-width: 34px; --camera-key-height: var(--dock-key-height); padding-inline-start: 0; }
	@media (min-width: 960px) and (pointer: fine) {
		.console { --dock-key-height: var(--ui-tool-size); }
		.camera-station { --camera-key-width: var(--ui-tool-size); }
		.measure-station :global(button), .menu-actions :global(button) {
			min-height: var(--ui-tool-size);
			padding: var(--ui-key-padding);
		}
		.menu-actions { gap: var(--ui-inset); }
	}
	@media (max-width: 800px) {
		.console { grid-template-columns: minmax(0, 1fr) auto; }
		.tool-station { grid-row: 1; grid-column: 1/-1; }
	}
	@media (max-width: 440px) {
		.console { --dock-key-height: 32px; }
		.camera-station { --camera-key-width: 26px; }
		.speed-keys button { min-height: 27px; font-size: 11px; padding: 0 4px; }
		.measure-station :global(button) { padding-inline: 6px; }
		.measure-station :global(button) :global(svg) { display: none; }
	}
</style>
