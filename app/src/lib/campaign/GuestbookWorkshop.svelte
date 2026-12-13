<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import GameButton from '$lib/ui/GameButton.svelte';
	import WorkshopLessonWindow from './WorkshopLessonWindow.svelte';
	import TutorialPrompt from '../factory/TutorialPrompt.svelte';
	import type { TutorialMessage } from '../factory/tutorial-prompts';
	import { countMetric, goalReading, recordScorecard, type BenchmarkFrame, type Scorecard } from '../factory/scorecard';
	import ScenarioScorecard from '../factory/ScenarioScorecard.svelte';
	import { guidedProgress, workshopDesk } from './guided-progress';
	import { GuestbookWorkshop, type GuestbookStorage } from './guestbook-workshop';
	import type { Mission } from './runtime';
	import WorkshopComplete from './WorkshopComplete.svelte';
	import WorkshopFloor from './WorkshopFloor.svelte';
	import MeasurementResult from '$lib/measure/MeasurementResult.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import type MapView from '../factory/Map.svelte';
	import type { Board, Machine } from '../factory/topology';
	import type { RunRecorder } from '../measure/run';
	import { pixelDensity } from '../factory/pixel-density';
	import { stackNames } from '../technologies';
	import '../../routes/factory.css';

	let { mission }: { mission: Mission } = $props();
	type Reading = ReturnType<GuestbookWorkshop['snapshot']>;
	const progress = untrack(() => guidedProgress<{
		storage: GuestbookStorage; signed: boolean; verified: boolean; remote?: Reading; closed?: Reading; measuredRemote?: boolean; measuredLocal?: Reading; free: boolean; completionPending?: boolean; mostRecent?: Reading;
	}>(mission, 2));
	let storage = $state<GuestbookStorage>('remote');
	let service = new GuestbookWorkshop('remote');
	let reading = $state.raw(service.snapshot());
	let remote = $state.raw<Reading>();
	let closed = $state.raw<Reading>();
	let inspector = $state('');
	let diagnosis = $state('');
	let running = $state(false);
	let paletteOpen = $state(false);
	let history = $state(false);
	let lessonPaused = $state(false), lessonReset = $state(0);
	let completionPending = $state(false);
	let free = $state(false);
	let loaded = $state(false);
	let map = $state<MapView>();
	let trial = $state.raw<GuestbookWorkshop>();
	let measuredRemote = $state(false);
	let measuredLocal = $state.raw<Reading>();
	let trend = $state(false);
	let completionOpen = $state(false);
	let speed = $state(1);
	let revision = $state(0);
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout>;
	const activeService = $derived.by(() => { revision; return (trial ?? service).service; });
	let mostRecent = $state.raw<Reading>();
	const latestReading = $derived(mostRecent ?? measuredLocal ?? remote);
	const board: Board = $derived.by(() => {
		revision;
		return {
			...activeService.board,
			squareDeck: true,
			nodes: activeService.board.nodes.map(node => ({
				...node, x: node.x + 64, y: node.y + 180,
				art: node.id === 'db' ? 'postgresql' : node.id === 'app' ? 'nodejs' : undefined,
			})),
		};
	});
	const visitorId = $derived(board.nodes.find(node => node.kind === 'client')?.id ?? '');
	const appModules = $derived(board.nodes.find(node => node.id === 'app')?.modules ?? []);
	const scene = $derived({
		flow: activeService.flow, replyFlow: activeService.replyFlow,
		queue: (node: Machine) => activeService.queue(node.id),
		condition: () => '',
	});
	function notify(message: string) {
		toast = message;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => { toast = ''; }, 3500);
	}
	function closeWindows() {
		inspector = '';
		history = trend = false;
	}
	function receiptGoals(sample: Reading) {
		return [
			goalReading('write', 'Write acknowledgements', Number(sample.signed), 1, 'count'),
			goalReading('read', 'Matching readbacks', Number(sample.verified), 1, 'count'),
			goalReading('servers', 'Separate database servers', sample.servers, 0, 'count', true),
		];
	}
	function guestbookCard(sample: Reading): Scorecard {
		return {
			scenario: mission.id, stage: 'Guestbook checks', workload: 'Sign and read back the visitor signature',
			design: sample.servers ? 'Baseline · Separate database server' : 'SQLite inside the web app',
			passed: sample.passed, summary: { goals: receiptGoals(sample) },
			rows: [
				countMetric('acknowledgement', 'Write acknowledgements', Number(sample.signed), 1),
				countMetric('readback', 'Matching readbacks', Number(sample.verified), 1),
				{ id: 'database', label: 'Separate database servers', value: sample.servers },
				{ id: 'signature', label: 'Signature read back', value: sample.read?.record ?? null },
				{ id: 'path', label: 'Read round trip', value: sample.read?.hops.join(' → ') ?? null },
			],
		};
	}

	function* measure(_opener: HTMLButtonElement, recorder: RunRecorder): Generator<BenchmarkFrame, void> {
		const replay = new GuestbookWorkshop(storage);
		recorder.log.seed = 7143;
		const total = 2;
		trial = replay;
		try {
			replay.sign();
			for (let elapsed = 0; elapsed <= total * 1000; elapsed += 100) {
				if (elapsed === 1000) replay.readBack();
				const sample = replay.snapshot();
				const events = elapsed === 0 ? [{ at: 0, kind: 'traffic' as const, label: 'Visitor signs the guestbook' }]
					: elapsed === 1000 ? [{ at: 1, kind: 'traffic' as const, label: 'Visitor reads back the signature' }]
					: elapsed === 2000 ? [{ at: 2, kind: 'result' as const, label: sample.verified ? 'Matching signature delivered' : 'Readback missed' }] : [];
				revision++;
				yield { elapsed: elapsed / 1000, total, stage: 'Guestbook round trips', stepSeconds: 0.1, events,
					goals: receiptGoals(sample) };
				if (elapsed < total * 1000) replay.advance(100);
			}
			const result = replay.snapshot();
			mostRecent = result;
			recorder.log.cases[0].passed = result.passed;
			if (storage === 'remote') { remote = result; measuredRemote = true; }
			else measuredLocal = result;
			if (result.passed && measuredRemote && closed?.write?.status === 503) {
				completionPending = !free;
				progress.pass();
				free = true;
			}
			recordScorecard({ ...guestbookCard(result), log: recorder.log });
			persist();
			trend = true;
		} finally { trial = undefined; revision++; }
	}

	const guide = $derived.by((): TutorialMessage | undefined => {
		if (!loaded || trial || reading.pending || history || trend || free) return;
		const at = (anchor: string, text: string): TutorialMessage => ({ selector: '[data-teach="' + anchor + '"]', text });
		if (storage === 'closed') {
			if (closed) return inspector === 'visitor'
				? at('close-visitor', 'Close this inspector, then inspect the web app to open its database file.')
				: at(inspector !== 'app' ? 'machine:app' : diagnosis === 'SQLite file is closed' ? 'open-sqlite' : 'sqlite-diagnosis',
					'The app returned HTTP 503. Compare the failed write with the storage status in the web app.');
			return at(inspector === 'visitor' ? 'sign-guestbook' : 'machine:' + visitorId, 'Try signing with no SQLite file open. Check the reply before opening the file.');
		}
		if (!reading.signed) return at(inspector === 'visitor' ? 'sign-guestbook' : 'machine:' + visitorId, storage === 'remote'
			? 'Sign the guestbook. Watch the web app send the write to its separate database and return an acknowledgement.'
			: 'Sign again with SQLite. The app writes to its own file and returns an acknowledgement.');
		if (!reading.verified) return at(inspector === 'visitor' ? 'read-guestbook' : 'machine:' + visitorId, 'Read back the signature. The acknowledgement tells you the write finished. The read shows which record came back.');
		if (storage === 'local' || !measuredRemote) return inspector === 'visitor'
			? at('close-visitor', 'Close the inspector, then select Measure to replay the two requests.')
			: at('run-forecast', 'Measure the same sign and readback. Result shows the delivered replies and the number of separate database servers.');
		return inspector === 'app'
			? at('local-sqlite', 'Switch to SQLite to store signatures in a file on this server. The file starts closed. Try signing once to see how the app reports a failed write.')
			: at('machine:app', 'Both requests crossed the database cable. Inspect the web app to change where it stores signatures.');
	});

	function persist() {
		progress.save({ storage, signed: reading.signed, verified: reading.verified, remote, closed, measuredRemote, measuredLocal, free, completionPending, mostRecent });
	}
	function begin(kind: 'sign' | 'readBack') {
		if (reading.pending) return;
		if (kind === 'sign') service.sign();
		else service.readBack();
		reading = service.snapshot();
		running = reading.pending;
	}
	async function changeStorage(next: GuestbookStorage) {
		if (storage === 'closed' && next === 'local') {
			if (!service.openFile()) return;
		} else {
			service = new GuestbookWorkshop(next);
		}
		storage = next;
		revision++;
		reading = service.snapshot();
		inspector = '';
		persist();
		await tick();
		map?.focusNode(visitorId);
	}
	async function showInspector() {
		inspector = 'app';
		await tick();
		document.querySelector<HTMLElement>(storage === 'closed' ? '[data-teach="open-sqlite"]' : '[data-teach="local-sqlite"]')?.focus({ preventScroll: true });
	}
	async function finishRequest() {
		running = false;
		if (storage === 'closed' && reading.write?.status === 503) {
			closed = reading;
			if (inspector !== 'visitor') notify('HTTP 503 · SQLite file is closed.');
			persist();
			await tick();
			if (inspector === 'visitor') document.querySelector<HTMLElement>('[data-teach="close-visitor"]')?.focus();
			else map?.focusNode('app');
			return;
		}
		if (inspector !== 'visitor') notify(requestOutcome);
		persist();
		await tick();
		const next = reading.verified && inspector === 'visitor' ? 'close-visitor' : reading.verified ? 'run-forecast' : 'read-guestbook';
		document.querySelector<HTMLElement>('[data-teach="' + next + '"]')?.focus({ preventScroll: true });
	}
	onMount(() => {
		const saved = progress.load();
		if (saved) {
			storage = saved.storage === 'local' || saved.storage === 'closed' ? saved.storage : 'remote';
			closed = saved.closed;
			service = new GuestbookWorkshop(storage, saved.signed, saved.verified);
			reading = service.snapshot();
			remote = saved.remote;
			mostRecent = saved.mostRecent;
			measuredRemote = saved.measuredRemote ?? !!saved.remote;
			measuredLocal = saved.measuredLocal ?? (saved.free && reading.passed ? reading : undefined);
			free = saved.free;
			completionPending = saved.completionPending ?? false;
			completionOpen = completionPending;
			revision++;
		}
		loaded = true;
		const timer = setInterval(() => {
			if (!running || !reading.pending || lessonPaused) return;
			service.advance(12 * speed);
			revision++;
			reading = service.snapshot();
			if (!reading.pending) void finishRequest();
		}, 110);
		return () => { clearInterval(timer); clearTimeout(toastTimer); };
	});

	const receipts = $derived([
		{ label: 'Write receipt', reply: reading.write },
		{ label: 'Read receipt', reply: reading.read },
	]);
	const requestOutcome = $derived(reading.pending ? 'Request in progress.' :
		reading.verified ? 'Signature matched.' :
		reading.read ? 'The read did not return a matching signature.' :
		reading.signed ? 'Signature saved.' :
		reading.write?.status === 503 && storage === 'closed' ? 'Signature could not be saved. The SQLite file is closed.' :
		reading.write ? 'Signature could not be saved.' : '');

</script>

<svelte:head><title>{mission.title} · Scale Me to the Moon</title></svelte:head>
<div class="game-session" use:pixelDensity>
	<GameShell title={mission.title} mode="New Grad workshop"
		state={running ? 'Simulating' : reading.pending ? 'Paused' : 'Ready'}
		objective="" bind:running time={(activeService.time / 1000).toFixed(1) + ' s'}
		bind:speed bind:paletteOpen locked={!reading.pending}
		{measure} measureDisabled={!loaded || !reading.verified || reading.pending}
		onMeasureStart={closeWindows} onMenuOpen={closeWindows} notification={toast}
		dismiss={() => {
			if (!inspector) return false;
			const node = inspector === 'visitor' ? visitorId : inspector;
			inspector = '';
			map?.focusNode(node);
			return true;
		}}
		factoryDock={{ map, workshop: mission,
			result: measuredRemote || measuredLocal ? () => { closeWindows(); trend = true; } : undefined }}
		controls="Inspect the visitor to send a request and follow it through the guestbook. Inspect the app to change storage.">
		{#snippet menuActions(closeMenu, confirmAction)}
			<button onclick={async () => {
				if (!(await confirmAction('Restart this walkthrough? Your previous results will be kept.'))) return;
				closeMenu(); closeWindows(); progress.restart();
				lessonReset++;
				completionPending = false;
				remote = closed = measuredLocal = mostRecent = undefined; measuredRemote = free = false;
				diagnosis = '';
				void changeStorage('remote');
			}}>Restart workshop</button>
			<button onclick={() => { closeMenu(); closeWindows(); history = true; }}>Run history</button>
		{/snippet}
	</GameShell>

	<WorkshopFloor bind:map floor={{
		board, sim: scene, revision, paused: !running && !trial, speed, placing: null,
		editable: false, wiring: false, selected: inspector === 'visitor' ? visitorId : inspector,
		inspect: node => {
			if (node.id === 'app') void showInspector();
			else if (node.id === visitorId) inspector = 'visitor';
		},
		put: () => {}, connect: () => {}, move: () => {}, cancel: () => {},
	}}>
		{#if inspector === 'visitor'}
			<GameWindow open inspection title="Guestbook visitor" icon="Scan" dimBackdrop={false} guide={lessonPaused ? undefined : guide} closeLabel="Close visitor" closeTarget="close-visitor" dismiss={() => { inspector = ''; map?.focusNode(visitorId); }}>
<aside data-window-content class="panel inspector" aria-label="Guestbook visitor">
				<div class="visitor-actions">
					<GameButton variant={reading.signed ? 'secondary' : 'primary'} data-teach="sign-guestbook"
						disabled={!loaded || reading.pending} onclick={() => begin('sign')}>Sign guestbook</GameButton>
					<GameButton variant={reading.signed && !reading.verified ? 'primary' : 'secondary'} data-teach="read-guestbook"
						disabled={reading.pending || !reading.signed} onclick={() => begin('readBack')}>Read back signature</GameButton>
				</div>
				<div role="status" class="request-outcome">{requestOutcome}</div>
				{#if reading.write || reading.read}
					<details>
						<summary>Request details</summary>
						<dl>
							{#each receipts as { label, reply } (label)}
								{#if reply}
									<dt>{label}</dt>
									<dd>{reply.pending ? 'In flight' : reply.status ? 'HTTP ' + reply.status : 'No response'}
										{#if reply.record} · {reply.record}{/if}
										{#if reply.hops.length}<br /><small>{reply.hops.join(' → ')}</small>{/if}
									</dd>
								{/if}
							{/each}
						</dl>
					</details>
				{/if}
			</aside>
</GameWindow>
		{:else if inspector === 'app'}
			<GameWindow open inspection title="Web app storage" titleHelp={storage === 'remote' ? 'The app sends queries to a separate database server.' : 'SQLite reads and writes a database file inside the web app.'} icon="Scan" guide={lessonPaused ? undefined : guide} closeLabel="Close inspector" dismiss={() => { inspector = ''; map?.focusNode('app'); }}>
<aside data-window-content class="panel inspector" aria-label="Web app storage">

				{#each appModules as module (module.id)}
					<p><strong>{stackNames[module.art]}</strong> · {module.status}</p>
				{/each}
				{#if storage === 'remote'}
					<p>The SQLite comparison starts with a fresh guestbook.</p>
					<button data-teach="local-sqlite" disabled={reading.pending || !measuredRemote && !free} onclick={() => changeStorage(free ? 'local' : 'closed')}>Switch to SQLite</button>
				{:else if storage === 'closed'}
					{#if closed && !free}
						<fieldset data-teach="sqlite-diagnosis"><legend>What stopped the write?</legend>
							{#each ['SQLite file is closed', 'The visitor sent a read request'] as option}
								<button class="secondary" aria-pressed={diagnosis === option} onclick={() => { diagnosis = option; }}>{option}</button>
							{/each}
							{#if diagnosis}<p role="status">{diagnosis === 'SQLite file is closed'
								? 'The app received a write, but could not open its local storage. Open the file and retry.'
								: 'The failed request was a write. Look at the app’s SQLite file status.'}</p>{/if}
						</fieldset>
					{/if}
					<button data-teach="open-sqlite" disabled={reading.pending || !closed || !free && diagnosis !== 'SQLite file is closed'} onclick={() => changeStorage('local')}>Open SQLite file</button>
				{:else if free}
					<button disabled={reading.pending} onclick={() => changeStorage('remote')}>Use separate database</button>
				{/if}

			</aside>
</GameWindow>
		{/if}
	</WorkshopFloor>
</div>
<GameWindow open={history} title="Run history" icon="Clock3" dismiss={() => { history = false; }}>
	<ScenarioScorecard scenario={mission.id} stage="Guestbook checks" />
</GameWindow>
<MeasurementResult open={trend} subtitle={latestReading?.servers ? 'Baseline · Separate database server' : mission.title} card={latestReading ? guestbookCard(latestReading) : undefined}
	celebrate={completionPending} dismiss={() => { trend = false; completionOpen = completionPending; }} />
<WorkshopLessonWindow id={mission.id}
	ready={loaded && !trial && !reading.pending && !history && !trend} finished={free || reading.signed || measuredRemote || storage !== 'remote'}
	reset={lessonReset} bind:paused={lessonPaused} focus={() => guide?.selector} />
<WorkshopComplete open={completionOpen} title={mission.title} tier={mission.tier}
	summary="The visitor received a matching signature without a separate database server."
	dismiss={() => { completionPending = completionOpen = false; persist(); }} />
{#if guide && !lessonPaused}<TutorialPrompt message={guide} act={() => {}} reveal />{/if}


<style>
	.visitor-actions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
		gap: 8px;
	}
	.visitor-actions :global(button) { min-height: 44px; }
	.request-outcome { margin-block: 12px; font-weight: 600; }
	.request-outcome:empty { margin: 0; }
	dl { margin-block: 8px 0; }
	dt { font-weight: 600; }
	dd { margin: 0 0 10px; overflow-wrap: anywhere; }
</style>
