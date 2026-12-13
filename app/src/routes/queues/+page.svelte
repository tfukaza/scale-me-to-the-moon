<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import type { RunEvent, RunRecorder } from '$lib/measure/run';
	import WorkshopFloor from '$lib/campaign/WorkshopFloor.svelte';
	import { queueFloor } from '$lib/campaign/model-floors';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import type MapView from '$lib/factory/Map.svelte';
	import TutorialPrompt from '$lib/factory/TutorialPrompt.svelte';
	import { finishRun } from '$lib/factory/finish-run';
	import WorkshopComplete from '$lib/campaign/WorkshopComplete.svelte';
	import { onMount } from 'svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { jobTiming, PaceClock } from '$lib/game/pace';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import Plot from '$lib/factory/Plot.svelte';
	import WorkloadVisuals from '$lib/factory/WorkloadVisuals.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import {
		auditStorageLabels, initialQueueDesign, orderPolicyLabels, priorityPolicyLabels,
		queueContracts,
		type AuditDesign, type OrderDesign, type PriorityDesign, type QueueDesign,
		type QueueStage, type UploadDesign,
	} from '$lib/factory/queue-contracts';
	import { QueueTrial, queueJobStatus } from '$lib/factory/queue-trial';
	import MeasurementResult from '$lib/measure/MeasurementResult.svelte';
	import WorkshopComparison from '$lib/campaign/WorkshopComparison.svelte';
	import { workshopSeed } from '$lib/campaign/guided-progress';
	import { readScorecards, type Scorecard, type ScoreRow } from '$lib/factory/scorecard';
	import '../factory.css';

	const stages = Object.keys(queueContracts) as QueueStage[];
	let design = $state<QueueDesign>(initialQueueDesign('upload'));
	const initial = new QueueTrial(initialQueueDesign('upload'));
	let trial = $state.raw(initial);
	let snap = $state.raw(initial.snapshot());
	let running = $state(false);
	let speed = $state(1);
	let selectedId = $state<number>();
	let attempt = $state.raw<Scorecard>();
	let comparison = $state.raw<Scorecard>();
	let completionOpen = $state(false);
	let trafficBaseline: Scorecard | undefined;
	let observation = $state('');
	let map = $state<MapView>();
	let inspector = $state('');
	let trend = $state(false), historyOpen = $state(false);
	let contractsOpen = $state(false);
	let measured = $state(false);
	let measuring = $state(false);
	const contract = $derived(queueContracts[design.stage]);
	const selected = $derived(snap.jobs.find(job => job.id === selectedId) ?? snap.jobs[0]);
	const audit = $derived(design.stage === 'audit');
	const inline = $derived(design.stage === 'upload' && design.mode === 'inline');
	const retainedLog = $derived(design.stage === 'audit' && design.storage !== 'queue');
	const scene = $derived.by(() => { snap; return queueFloor(trial, inline, retainedLog)(); });
	const guide = $derived.by(() => {
		if (measuring || running || inspector || contractsOpen || trend || completionOpen || attempt?.passed) return;
		if (attempt) return {
			selector: '[data-teach="machine:' + (inline ? 'workers' : 'broker') + '"]',
			text: (observation || 'The pipeline missed its goals.') + ' Inspect the pipeline to change its policy before measuring again.',
		};
		return { selector: '[data-teach="run-forecast"]', text: measured
			? 'Measure this design, then compare the new result in Result.'
			: contract.promise + ' Measure the starting pipeline, then inspect the queue or workers to adjust its design.' };
	});
	const reading = (row?: ScoreRow) => row?.value == null ? '—' : String(row.value) + (row.unit ? ' ' + row.unit : '');
	function closeWindows() {
		inspector = '';
		contractsOpen = trend = completionOpen = historyOpen = false;
	}
	const visuals = $derived.by(() => { snap; return trial.visuals(); });

	function reset(next = design, baseline?: Scorecard) {
		running = false;
		design = next;
		trial = new QueueTrial($state.snapshot(next));
		clock.reset();
		snap = trial.snapshot();
		selectedId = undefined;
		attempt = comparison = undefined;
		completionOpen = false;
		trafficBaseline = baseline;
		observation = '';
	}

	const clock = new PaceClock();
	/** The trial plays whole seconds on the shell's loop: each second is played as the playhead enters it. */
	const live: LiveModel = {
		active: () => running && !measuring && !trial.done,
		pace: () => jobTiming.pace,
		traffic: () => undefined,
		busy: () => true,
		now: () => trial.reached,
		advance(target) {
			while (running && !trial.done && trial.reached <= target) tick();
			return trial.reached;
		},
		changed() {},
	};
	function tick() {
		trial.tick();
		snap = trial.snapshot();
		if (snap.done) {
			running = false;
			const result = trial.result();
			const card = trafficBaseline ? { ...result.card, baseline: trafficBaseline } : result.card;
			recordAttempt(card);
			observation = result.observation;
		}
	}

	function recordAttempt(card: Scorecard) {
		comparison = card.baseline ?? readScorecards(card.scenario, card.stage).find(previous =>
			previous.workload === card.workload && previous.log?.seed === card.log?.seed);
		attempt = finishRun(card) ?? card;
		completionOpen = card.passed === true;
	}

	function* measure(_opener: HTMLButtonElement, record: RunRecorder) {
		record.log.seed = workshopSeed;
		const practice = trial;
		const workload = new QueueTrial($state.snapshot(design));
		const seen = new Set<string>();
		let complete = false;
		try {
			measuring = true;
			trial = workload;
			while (!trial.done) {
				trial.tick(); snap = trial.snapshot();
				const events: RunEvent[] = [];
				for (const job of snap.jobs) for (const entry of job.trace) {
					if (entry.at !== snap.time || seen.has(entry.text)) continue;
					seen.add(entry.text);
					const critical = /rejected|dead.letter|lost|crash|expired/i.test(entry.text);
					events.push({ at: entry.at, kind: critical ? 'impact' : 'traffic', critical,
						label: job.label + ' · ' + entry.text, target: String(job.id) });
				}
				yield { stage: contract.name, elapsed: snap.time, total: trial.end, events, goals: [] };
			}
			const result = trial.result();
			record.log.cases[0].passed = result.card.passed;
			const card = { ...result.card, baseline: trafficBaseline, log: record.log };
			recordAttempt(card);
			observation = result.observation;
			complete = true;
			measured = true;
			trend = true;
		} finally { measuring = false; if (!complete) { trial = practice; snap = trial.snapshot(); } }
	}
	function play() {
		running = true;
		if (!snap.started) tick();
	}

	function finish() {
		while (!snap.done) tick();
	}

	onMount(() => {
		const query = new URLSearchParams(location.search);
		if (query.get('stage') === 'receipt') reset(initialQueueDesign('receipt'));
		else if (query.get('profile') === 'sustained') reset({ ...initialQueueDesign('upload'),
			mode: 'buffered', capacity: 16, profile: 'sustained' });
	});
</script>

<svelte:head><title>Queue Workshop · Scale Me to the Moon</title></svelte:head>

<div class="game-session queue-workshop" use:pixelDensity>
	<WorkshopFloor bind:map floor={{
		board: scene.board, sim: scene, revision: snap.time, paused: !running && !measuring, speed, placing: null,
		editable: false, wiring: false, showQueueFeedback: true, selected: inspector,
		inspect: node => { inspector = node.id; }, put: () => {}, connect: () => {}, move: () => {}, cancel: () => {},
	}}>
		{#if inspector}<GameWindow open inspection title={scene.board.nodes.find(node => node.id === inspector)?.label ?? 'Job trace'} icon="Scan" closeLabel="Close inspector" dismiss={() => { inspector = ''; }}>
<aside data-window-content class="panel inspector" aria-label="Pipeline inspector">
			{#if inspector !== 'jobs'}
				<section data-section class="panel design-panel" aria-labelledby="design-heading">
					<h3 id="design-heading">
						{#if design.stage === 'upload' && design.mode === 'buffered'}
							<HelpTip label="Pipeline design" text="Waiting and in-flight jobs both occupy slots." />
						{:else if design.stage === 'receipt'}
							<HelpTip label="Pipeline design" text="Unacknowledged deliveries time out after 4 s. Malformed jobs retry after 2 s and enter the dead-letter queue when they reach the delivery limit." />
						{:else if design.stage === 'order'}
							<HelpTip label="Pipeline design" text="A reservation takes 3 s. Shipping takes 1 s." />
						{:else if design.stage === 'priority'}
							<HelpTip label="Pipeline design" text="When both classes are waiting, weighted priority gives routine work every third dispatch." />
						{:else}Pipeline design{/if}
					</h3>
					<fieldset disabled={snap.started} aria-label="Pipeline settings">
						{#if design.stage === 'upload'}
							{@const settings = design}
							<label>Traffic
								<select value={settings.profile} onchange={(e) => reset({ ...settings, profile: e.currentTarget.value as UploadDesign['profile'] })}>
									<option value="burst">Short burst</option>
									<option value="sustained">Sustained traffic</option>
								</select>
							</label>
							<label>Processing
								<select value={settings.mode} onchange={(e) => reset({ ...settings, mode: e.currentTarget.value as UploadDesign['mode'] })}>
									<option value="inline">Inline</option>
									<option value="buffered">RabbitMQ work queue</option>
								</select>
							</label>
							<label>Workers
								<select value={settings.workers} onchange={(e) => reset({ ...settings, workers: Number(e.currentTarget.value) as UploadDesign['workers'] })}>
									{#each [2, 4, 6] as count}<option value={count}>{count}</option>{/each}
								</select>
							</label>
							{#if settings.mode === 'buffered'}
								<label>Outstanding slots
									<select value={settings.capacity} onchange={(e) => reset({ ...settings, capacity: Number(e.currentTarget.value) as UploadDesign['capacity'] })}>
										<option value={6}>6 slots</option>
										<option value={16}>16 slots</option>
									</select>
								</label>
							{/if}
						{:else if design.stage === 'receipt'}
							{@const settings = design}
							<label>Worker acknowledgement
								<select value={settings.ack} onchange={(e) => reset({ ...settings, ack: e.currentTarget.value === 'commit' ? 'commit' : 'handoff' })}>
									<option value="handoff">On handoff</option>
									<option value="commit">After commit</option>
								</select>
							</label>
							<label class="checkbox">
								<input type="checkbox" checked={settings.idempotent} onchange={(e) => reset({ ...settings, idempotent: e.currentTarget.checked })} />
								Idempotent writes
							</label>
							<label>Maximum deliveries
								<select value={settings.deliveries ?? 3} onchange={(e) => {
									const value = e.currentTarget.value;
									reset({ ...settings, deliveries: value === '1' ? 1 : value === '6' ? 6 : 3 });
								}}><option value={1}>1</option><option value={3}>3</option><option value={6}>6</option></select>
							</label>
						{:else if design.stage === 'order'}
							<label>Ordering
								<select value={design.policy} onchange={(e) => reset({ stage: 'order', policy: e.currentTarget.value as OrderDesign['policy'] })}>
									{#each Object.entries(orderPolicyLabels) as [policy, label]}<option value={policy}>{label}</option>{/each}
								</select>
							</label>
						{:else if design.stage === 'priority'}
							<label>Scheduling
								<select value={design.policy} onchange={(e) => reset({ stage: 'priority', policy: e.currentTarget.value as PriorityDesign['policy'] })}>
									{#each Object.entries(priorityPolicyLabels) as [policy, label]}<option value={policy}>{label}</option>{/each}
								</select>
							</label>
						{:else}
							<label>Message storage
								<select value={design.storage} onchange={(e) => reset({ stage: 'audit', storage: e.currentTarget.value as AuditDesign['storage'] })}>
									{#each Object.entries(auditStorageLabels) as [storage, label]}<option value={storage}>{label}</option>{/each}
								</select>
							</label>
						{/if}
					</fieldset>
					{#if snap.lease !== null}
						<div class="lease"><span>Lease</span><strong>${snap.lease}/hr</strong></div>
					{/if}
				</section>
				{#if snap.done}<button onclick={() => reset()}>Edit pipeline</button>{/if}
				{#if snap.done && design.stage === 'upload'}<button onclick={() => {
					if (design.stage === 'upload') reset({ ...design, profile: design.profile === 'burst' ? 'sustained' : 'burst' }, trial.result().card);
				}}>Try {design.profile === 'burst' ? 'sustained traffic' : 'a short burst'}</button>{/if}
				<section data-section class="panel pipeline-panel" aria-labelledby="pipeline-heading">
					<h3 id="pipeline-heading">Live pipeline</h3>
					<p>{snap.offered} offered · {snap.depth} waiting · {snap.completed} completed</p>
					{#if audit}
						{#each snap.readers as reader}<p>{reader.name} · {reader.active ? reader.total + ' read' : 'Joins at 12 s'}</p>{/each}
					{:else}
						{#each snap.workers as worker, index}
							{#if worker}<button class="worker-job" onclick={() => { selectedId = worker.jobId; inspector = 'jobs'; }}>
								Worker {index + 1} · {worker.label}
							</button>{/if}
						{/each}
					{/if}
					<WorkloadVisuals items={visuals} paused={!running} />
					{#if snap.done && design.stage === 'receipt' && snap.jobs.some(job => job.id === 3 && job.status === 'dead')}
						<button onclick={() => {
							if (!trial.repairMalformed()) return;
							selectedId = 3;
							snap = trial.snapshot();
							running = true;
						}}>Repair and redrive malformed job</button>
					{/if}
					{#if !inline}
						<div class="plots">
							<figure>
								<figcaption>Waiting depth <strong>{snap.depth}</strong></figcaption>
								<div class="trend"><Plot unitLabel="jobs" values={snap.depthHistory} high={Math.max(1, snap.peakDepth)} large /></div>
							</figure>
							<figure>
								<figcaption>Oldest waiting age <strong>{snap.depth ? snap.oldest + ' s' : '—'}</strong></figcaption>
								<div class="trend"><Plot unitLabel="s" values={snap.ageHistory} high={Math.max(1, snap.peakAge)} color="#f1aa72" large /></div>
							</figure>
						</div>
					{/if}
					{#if snap.partitions}
						<table aria-label="Consumer offsets">
							<thead><tr><th>Reader</th><th>P1 offset</th><th>P2 offset</th><th>Lag</th><th>Expired unread</th></tr></thead>
							<tbody>
								{#each snap.readers as reader}
									<tr><th scope="row">{reader.name}</th>
										<td>{reader.active ? reader.offsets?.[0] : '—'}</td>
										<td>{reader.active ? reader.offsets?.[1] : '—'}</td>
										<td>{reader.active ? reader.lag : '—'}</td>
										<td>{reader.active ? reader.expired : '—'}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</section>
			{/if}
				<section class="panel job-trace" aria-labelledby="trace-heading">
					<h3 id="trace-heading">Job trace</h3>
					{#if selected}
						<label>Inspect a job
							<select value={selected.id} onchange={(e) => (selectedId = Number(e.currentTarget.value))}>
								{#each snap.jobs as job (job.id)}
									<option value={job.id}>{job.label} · {queueJobStatus[job.status]}</option>
								{/each}
							</select>
						</label>
						{#if design.stage === 'receipt'}
							<p>Destination write {selected.written ? 'committed' : 'uncommitted'} · {selected.workerAcknowledgedAt === undefined ? 'No worker acknowledgement' : 'Worker acknowledged at ' + selected.workerAcknowledgedAt + ' s'}</p>
						{:else if design.stage === 'upload' && selected.status !== 'rejected'}
							<p>Receipt {selected.acceptedAt === null ? 'pending' : 'at ' + selected.acceptedAt + ' s'} · Upload {selected.completedAt === null ? queueJobStatus[selected.status].toLowerCase() : 'ready at ' + selected.completedAt + ' s'}</p>
						{/if}
						<ol>
							{#each selected.trace as event}
								<li><time>{event.at} s</time><span>{event.text}</span></li>
							{/each}
						</ol>
					{:else}
						<p>Start the run to follow a job through the pipeline.</p>
					{/if}
				</section>
		</aside>
</GameWindow>{/if}
	</WorkshopFloor>

	<GameShell factoryDock={{ map, result: attempt ? () => { closeWindows(); trend = true; } : undefined }} {measure} onMeasureStart={closeWindows}
		title={contract.name}
		mode="Queue Workshop"
		state={snap.done ? 'Complete' : running ? 'Running' : snap.started ? 'Paused' : 'Planning'}
		objective={contract.promise}
		controls="Choose a design before starting. Inspect jobs as they pass through the pipeline. Reset to change your design and compare with the previous scorecard."
		time={snap.time + ' / ' + trial.end + ' s'}
		bind:running bind:speed {live} {clock}
		locked={snap.done}
		toggle={play}
		stats={[
			{ label: 'Offered', value: snap.offered },
			{ label: 'Acknowledged', value: snap.accepted },
		]}
	>
		{#snippet menuActions(closeMenu)}
			{#if attempt}<button class="secondary" onclick={() => { closeMenu(); historyOpen = true; }}>Run history</button>{/if}
			<button onclick={() => { closeMenu(); closeWindows(); contractsOpen = true; }}>Queue contracts</button>
			<a href="/guide/message-queues">Queue guide</a>
		{/snippet}
		{#snippet runSetup()}
			<PracticeTraffic roles={trial.roles} send={(role,count) => new QueueTrial($state.snapshot(design)).testTraffic(role,count)} />
			<button disabled={!snap.started} onclick={() => reset()}>Reset</button>
			{#if !snap.done}
				<button onclick={finish}><PixelIcon name="FastForward" size={14} /> Finish run</button>
			{/if}
		{/snippet}
	</GameShell>
</div>

<GameWindow open={contractsOpen} title="Queue contracts" icon="Boxes" dismiss={() => { contractsOpen = false; }}>
			<nav aria-label="Queue contracts">
				{#each stages as stage}
					<button aria-pressed={design.stage === stage} onclick={() => {
						if (design.stage !== stage) { reset(initialQueueDesign(stage)); measured = false; }
						contractsOpen = false;
					}}>
						{queueContracts[stage].name}
					</button>
				{/each}
			</nav>
	<p>{contract.brief}</p>
	<p>{contract.promise}</p>
</GameWindow>
<MeasurementResult open={trend} subtitle={contract.name} card={attempt} celebrate={completionOpen} dismiss={() => { trend = false; }}>
	{#if observation}<p>{observation}</p>{/if}
</MeasurementResult>
<GameWindow open={historyOpen} title="Run history" subtitle={contract.name} icon="Clock3" dismiss={() => { historyOpen = false; }}>
	{#if attempt}
		<WorkshopComparison columns={comparison ? ['Previous', 'Current'] : ['Current']} rows={attempt.rows.map(row => ({
			label: row.label, values: comparison
				? [reading(comparison.rows.find(previous => previous.id === row.id)), reading(row)] : [reading(row)],
		}))} />
	{/if}
</GameWindow>
{#if guide}<TutorialPrompt message={guide} act={() => {}} />{/if}

<WorkshopComplete open={completionOpen && !trend} title={contract.name}
	summary="Your design met the queue contract."
	dismiss={() => { completionOpen = false; }} />

<style>
	nav { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 14px; }
	nav button[aria-pressed='true'] { border-color: var(--orange); color: var(--orange); }
	.panel :is(section, h3) { margin-block: 10px; }
	fieldset { border: 0; padding: 0; margin: 0; display: grid; gap: 9px; }
	label { display: grid; gap: 4px; }
	.checkbox { display: flex; align-items: center; gap: 6px; }
	select { width: 100%; min-height: 34px; }
	.lease { display: flex; justify-content: space-between; margin-top: 10px; }
	.plots { display: grid; gap: 8px; margin-top: 10px; }
	figure { margin: 0; }
	figcaption { display: flex; justify-content: space-between; gap: 6px; }
	.trend { height: 32px; }
	table { width: 100%; border-collapse: collapse; font-size: 12px; }
	td, th { padding: 4px; text-align: left; border-bottom: 1px solid var(--edge); }
	ol { list-style: none; padding: 0; }
	li { display: grid; grid-template-columns: 42px 1fr; gap: 6px; padding: 4px 0; }
	time { font: 11px var(--mono); }
</style>
