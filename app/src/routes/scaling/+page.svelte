<script lang="ts">
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { PaceClock } from '$lib/game/pace';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import MeasurementResult from '$lib/measure/MeasurementResult.svelte';
	import { MonitorTransitions, type RunRecorder, type RunLog } from '$lib/measure/run';
	import { finishRun } from '$lib/factory/finish-run';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import ScalingFloor from '$lib/factory/ScalingFloor.svelte';
	import { countMetric, goalReading, histogramMetrics, type Scorecard } from '$lib/factory/scorecard';
	import {
		contracts,
		duration,
		hasDatabaseChallenge,
		initialPolicy,
		maxScalingSlots,
		ScalingTrial,
		type Contract,
	} from '$lib/factory/scaling';
	import '../factory.css';

	type Group = 'app' | 'replica';
	type Result = ReturnType<ScalingTrial['snapshot']>;
	let contract = $state<Contract>('feature');
	let policy = $state(initialPolicy('feature'));
	let trial = new ScalingTrial('feature', initialPolicy('feature'));
	let snap = $state.raw(trial.snapshot());
	let previous = $state<Partial<Record<Contract, Result>>>({});
	let attempt = $state.raw<Scorecard | undefined>(undefined);
	let policyOpen = $state(false), monitorOpen = $state(false);
	let trend = $state(false);
	let running = $state(false),
		speed = $state(1);
	let selected = $state<Group>('app'),
		drawing = $state<Group | null>(null);
	const database = $derived(hasDatabaseChallenge(contract));
	const editable = $derived(!running && snap.time === 0);
	const info = $derived(contracts[contract]);
	const group = $derived(policy[selected]);
	function reset() {
		running = false;
		drawing = null;
		trial = new ScalingTrial(contract, $state.snapshot(policy));
		pace.reset();
		snap = trial.snapshot();
		attempt = undefined;
	}
	function replay() {
		if (snap.done) previous[contract] = snap;
		reset();
	}
	function choose(next: Contract) {
		if (snap.done) previous[contract] = snap;
		const sameFloor = hasDatabaseChallenge(contract) === hasDatabaseChallenge(next);
		contract = next;
		if (!sameFloor) policy = initialPolicy(contract);
		if (contract !== 'lease') policy.committed = 0;
		selected = 'app';
		reset();
	}
	function place(which: Group, slots: number) {
		if (snap.done) return;
		const p = policy[which];
		if (!editable) slots = Math.max(slots, p.rows);
		p.columns = 1;
		p.rows = slots;
		p.maximum = slots;
		p.minimum = Math.min(p.maximum, Math.max(1, p.minimum));
		if (editable) reset();
		else {
			trial.expandGroup(which, 1, slots);
			drawing = null;
			snap = trial.snapshot();
		}
	}
	const pace = new PaceClock();
	/**
	 * The trial plays on the shell's loop at one simulated second per real second at 1×: a second's requests exist
	 * as the playhead enters it, so the floor shows them crossing, and the second is settled as the playhead leaves it.
	 */
	const live: LiveModel = {
		active: () => running && !snap.done,
		pace: () => 1,
		traffic: () => trial.traffic,
		busy: () => true,
		now: () => trial.now,
		advance(target) {
			const seconds = trial.time;
			trial.advanceTo(target);
			if (trial.time !== seconds) settle();
			return trial.now;
		},
		changed() {},
	};
	/** Plays to the end of the current second. */
	function tick() { step(); }
	function step(log?: RunLog) {
		if (!trial.snapshot().done) trial.tick();
		pace.reset(trial.now);
		settle(log);
	}
	/** Reads the trial after a second has ended and records the result when it was the last. */
	function settle(log?: RunLog) {
		snap = trial.snapshot();
		if (!snap.done) return;
		running = false;
		if (attempt) return;
		attempt = {
			log, scenario: 'scaling', stage: contract,
			workload: info.name + ' · 60 s · Surges at 12 s and 42 s',
			design: policy.app.minimum + ' kept ready · ' + snap.reserved + ' committed · ' +
				(policy.app.auto ? 'Autoscaling' : 'Manual scaling') + (snap.practice ? ' · Practice' : ''),
			passed: snap.practice ? undefined : snap.passed,
			summary: { goals: [
				goalReading('public', 'Reads within 200 ms', snap.total ? snap.percent : null, 95, '%'),
				goalReading('bill', 'Hosting cost (credits)', snap.cost, info.budget, 'count', true),
				...(database ? [
					goalReading('author', 'Fresh author rereads', trial.authorReads === 1 && trial.stale === 0 ? 1 : 0, 1, 'count'),
				] : []),
			] },
			changes: trial.changes.slice(),
			rows: [
				countMetric('deadline', 'Within 200 ms', snap.onTime, snap.total),
				...histogramMetrics(trial.replyTimings, 'Delivered response'),
				{ id: 'affected', label: 'Over deadline or lost', value: snap.total - snap.onTime },
				{ id: 'bill', label: 'Hosting cost', value: snap.cost + ' / ' + info.budget, unit: 'credits' },
				{ id: 'eligibility', label: 'Result type', value: snap.practice ? 'Practice · Crash injected' : 'Contract' },
				...(database ? [{ id: 'author', label: 'Author reread', value: snap.authorTrace || null }] : []),
			],
		};
		attempt = finishRun(attempt) ?? attempt;
	}
	function* measure(record: RunRecorder) {
		const saved = { trial, snap, attempt, running };
		running = false;
		const monitor = new MonitorTransitions();
		let complete = false, savedDemand = -1;
		try {
			trial = new ScalingTrial(contract, $state.snapshot(policy)); attempt = undefined;
			while (!trial.snapshot().done) {
				trial.tick(); snap = trial.snapshot();
				const events = monitor.read(snap.monitor);
				if (snap.demand !== savedDemand) {
					savedDemand = snap.demand;
					events.push({ at: snap.time - 1, kind: 'traffic', label: snap.demand + ' requests/s entering the service' });
				}
				yield { stage: info.name, elapsed: snap.time, total: duration, events };
			}
			record.log.cases[0].passed = snap.passed;
			step(record.log); trend = true; complete = true;
		} finally { if (!complete) { trial = saved.trial; snap = saved.snap; attempt = saved.attempt; running = saved.running; } }
	}
	function toggle() {
		drawing = null;
		running = !running;
	}
</script>

<svelte:head><title>Front-page feature · Scaling workshop</title></svelte:head>
<div class="game-session" use:pixelDensity>
	<GameShell title={info.name} mode="Scaling workshop" state={running ? 'Simulating' : 'Paused'}
		objective={info.brief} controls="Inspect the deployment to tune its capacity, then measure the crowd."
		time={snap.time + ' / ' + duration + ' s'} bind:running bind:speed speeds={[1, 4, 10]} {live} clock={pace} measureClock={() => trial.now} locked={snap.done} {toggle}
		factoryDock={{ build: editable ? () => { policyOpen = true; } : undefined,
			result: attempt ? () => { trend = true; } : undefined }}
		monitor={snap.monitor} inspectMonitor={() => { monitorOpen = true; }}
		measure={(_opener, recorder) => measure(recorder)}
		onMeasureStart={() => { policyOpen = monitorOpen = trend = false; drawing = null; }}>
		{#snippet runSetup(closeMenu)}
			<label
			>Contract<select
				aria-label="Contract"
				value={contract}
				onchange={(e) => choose(e.currentTarget.value as Contract)}
			>
				{#each Object.entries(contracts) as [id, c]}<option value={id}>{c.name}</option>{/each}
			</select></label>
			<PracticeTraffic roles={['Reader']} send={(_role,count) => { const test = new ScalingTrial(contract, $state.snapshot(policy)); test.tick(count); return [test.onTime + '/' + count + ' readers served within 200 ms']; }} />
			<button class="secondary" onclick={() => { closeMenu(); policyOpen = true; }}>Deployment policy</button>
			<button class="secondary" onclick={() => { closeMenu(); monitorOpen = true; }}>Request monitor</button>
			<button class="secondary" disabled={running || snap.done} onclick={tick}>Step 1s</button>
			<button class="secondary" onclick={replay}>Replay</button>
		{/snippet}
	</GameShell>
	<main class="scaling-board">
		{#key database}<ScalingFloor
					{snap}
					{policy}
					{database}
					{speed}
					{running}
					clock={pace}
					{drawing}
					select={(g) => {
						selected = g;
						policyOpen = true;
						drawing = null;
					}}
					{place}
				/>{/key}

	</main>
</div>

<GameWindow open={policyOpen} inspection title="Deployment policy" titleHelp={selected === 'app'
		? 'Draw a footprint around the server. Empty slots are free. A new server takes 5 seconds to boot.'
		: 'Replicas sync for 7 seconds before serving reads. Later edits take 2 seconds to arrive.'} icon="Workflow" dismiss={() => { policyOpen = false; }}>
	<div class="settings">
			<h2>Deployment policy</h2>
			{#if database}<div class="tabs">
					<button
						class:active={selected === 'app'}
						onclick={() => {
							selected = 'app';
							drawing = null;
						}}>App servers</button
					>
					<button
						class:active={selected === 'replica'}
						onclick={() => {
							selected = 'replica';
							drawing = null;
						}}>Read replicas</button
					>
				</div>{/if}

			<button disabled={snap.done} onclick={() => { drawing = drawing ? null : selected; policyOpen = false; }}
				>{drawing
					? 'Cancel drawing'
					: selected === 'app' && group.maximum === 1
						? 'Make scaling group'
						: 'Draw group footprint'}</button
			>
			{#if drawing}<p>
					Drag down the highlighted column to choose a slot count, or <button
						class="inline"
						onclick={() => place(selected, maxScalingSlots)}>use all six slots</button
					>.
				</p>{/if}
			{#if group.maximum > 0}
				<label
					>Keep ready<input
						type="number"
						min="1"
						max={group.maximum}
						value={group.minimum}
						disabled={!editable}
						onchange={(e) => {
							group.minimum = Math.max(
								1,
								Math.min(group.maximum, Math.round(Number(e.currentTarget.value) || 1)),
							);
							reset();
						}}
					/></label
				>
				<label
					>Maximum copies<input
						type="number"
						min={group.minimum}
						max={group.columns * group.rows}
						value={group.maximum}
						disabled={!editable}
						onchange={(e) => {
							group.maximum = Math.min(
								group.columns * group.rows,
								Math.max(group.minimum, Math.round(Number(e.currentTarget.value) || 1)),
							);
							reset();
						}}
					/></label
				>
				<label
					>Autoscale<input
						type="checkbox"
						checked={group.auto}
						disabled={!editable}
						onchange={(e) => {
							group.auto = e.currentTarget.checked;
							reset();
						}}
					/></label
				>
				{#if group.auto}<small
						>Start a copy after 2s above 85% load. Drain one after 5s below 65% of the remaining
						capacity.</small
					>{/if}
			{/if}
			{#if selected === 'app'}<button
					disabled={snap.done || snap.apps.length >= policy.app.maximum}
					onclick={() => {
						trial.addCopy();
						snap = trial.snapshot();
					}}>Add one copy</button
				>{/if}
			{#if selected === 'app' && snap.time > 0 && !snap.done}
				<button disabled={!snap.canDrainApp} onclick={() => { trial.drainApp(); snap = trial.snapshot(); }}>Drain one copy</button>
				<button disabled={!snap.apps.some(c => c.phase === 'ready')} onclick={() => {trial.crashApp(); snap = trial.snapshot();}}>Inject crash · practice only</button>
				{#if snap.practice}<small>This run is practice because a crash was injected.</small>{/if}
			{/if}
			{#if contract === 'lease'}
				<h3>Hosting terms</h3>
				<label
					>Committed slots<select
						disabled={!editable}
						value={policy.committed}
						onchange={(e) => {
							policy.committed = Number(e.currentTarget.value);
							reset();
						}}
					>
						{#each [0, 1, 2, 3, 4, 5, 6] as n}<option value={n}>{n}</option>{/each}
					</select></label
				>
				<p>
					6 credits per slot for the minute, used or idle. Extra copies cost 1 credit per 5s from boot to
					shutdown.
				</p>
			{/if}
			{#if database}
				<h3>Database routing</h3>
				<label
					>Send to replicas<select
						disabled={!editable}
						value={policy.readRoute}
						onchange={(e) => {
							const value = e.currentTarget.value;
							if (value === 'public' || value === 'primary' || value === 'all') policy.readRoute = value;
							reset();
						}}
					>
						<option value="primary">No reads</option><option value="public">Public reads</option><option
							value="all">All reads</option
						>
					</select></label
				>
				<label
					>Primary size<select
						disabled={!editable}
						value={policy.primaryLevel}
						onchange={(e) => {
							policy.primaryLevel = Number(e.currentTarget.value);
							reset();
						}}
					>
						{#each [1, 2, 3, 4] as n}<option value={n}>Level {n}</option>{/each}
					</select></label
				>
				<small
					>Writes and reads without a ready replica go to the primary. Each storage level or replica
					costs 1 credit per 5s.</small
				>
			{/if}

	</div>
</GameWindow>
<GameWindow open={monitorOpen} title="Request monitor" icon="Activity" dismiss={() => { monitorOpen = false; }}>
	<section class="log" tabindex="-1">
				<h2>Request monitor</h2>
				<small>Longest app queue this second · {snap.appQueue} waiting</small>
				<p>{snap.decision}</p>
				{#if snap.trace}<p>{snap.trace}</p>{/if}
				{#if snap.authorTrace}<p>{snap.authorTrace}</p>{/if}
				{#if database}<small
						>App queue timeouts {snap.appMisses} · Database timeouts {snap.dbMisses}</small
					>{/if}
			</section>
</GameWindow>
<MeasurementResult open={trend} subtitle={info.name} card={attempt} dismiss={() => { trend = false; }} />

<style>
	.scaling-board { position: absolute; inset: 0 0 var(--dock-clearance, 90px); padding: 0; }
	.settings { display: grid; gap: 12px; }
	.settings label { display: grid; gap: 5px; }
	.log { display: grid; gap: 5px; }
</style>
