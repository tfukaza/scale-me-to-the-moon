<script lang="ts">
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import type { RunRecorder, RunLog } from "$lib/measure/run";
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import { finishRun } from '$lib/factory/finish-run';
	import { measureAccess, accessGoals } from './benchmark';
	import { tick, untrack } from 'svelte';
	import { accessBoard } from './access-board';
	import { accessRuleLabels, accessWinKey, type AccessScenario, type AccessSettings } from './access-scenarios';
	import { accessDecisionLabels, AccessSession } from './access-session';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { PaceClock } from '$lib/game/pace';
	import MapView from './Map.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import WorkloadVisuals from './WorkloadVisuals.svelte';
	import ScenarioScorecard from './ScenarioScorecard.svelte';
	import { pixelDensity } from './pixel-density';
	import { countMetric, readScorecards, type Scorecard } from './scorecard';
	import { scenarioById, type GoalProgress } from './scenario-menu';

	let { scenario }: { scenario: AccessScenario } = $props();
	const definition = untrack(() => scenario);
	const catalogEntry = $derived(scenarioById.get(scenario.id));
	const board = accessBoard(definition);
	const noop = () => {};
	const views = ['Access policy', 'Request traces', 'Records'];
	const initial = new AccessSession(definition);
	let active = $state(''), selected = $state('');
	let rules = $state<AccessSettings>({ ...definition.defaults });
	let session = $state.raw(initial);
	let frame = $state.raw(initial.snapshot());
	const goalProgress: GoalProgress = $derived({
		active: frame.trialPassed ? 'policy' : 'requests',
		passed: [...(frame.trialPassed ? ['requests'] : []), ...(frame.qualification?.passed ? ['policy'] : [])],
		missed: frame.done ? [...(!frame.trialPassed ? ['requests'] : []), ...(!frame.qualification?.passed ? ['policy'] : [])] : [],
	});
	let card = $state.raw<Scorecard>();
	let baseline = $state.raw<Scorecard>();
	let running = $state(false), speed = $state(1), revision = $state(0);
	let receipt = $state<number>();
	let seenReceipt = $state<number>();
	let hasSavedResults = $state(false);
	const scene = $derived.by(() => {
		revision;
		return { flow: session.flow, replyFlow: session.replyFlow, traffic: session.traffic, queue: () => 0, condition: () => '' };
	});
	const actorProfiles = $derived(frame.breakdown?.profiles.map(({ label, latest, offered, correct }) => ({ label,
		detail: latest ? correct + '/' + offered + ' correct · ' + latest.resourceLabel + ' · expected ' +
			accessDecisionLabels[latest.request.expected].toLowerCase() + ' · got ' + accessDecisionLabels[latest.decision].toLowerCase() : 'Awaiting first request',
		status: latest ? latest.correct ? 'good' as const : 'missed' as const : 'waiting' as const,
		portrait: label === 'Guest' ? 'ShopperPortrait' as const : label === 'Ada' ? 'AuthorPortrait' as const : 'MerchantPortrait' as const,
		target: latest && 'receipt:' + latest.request.at })) ?? []);
	$effect(() => {
		if (active === 'Results') hasSavedResults = readScorecards(scenario.id).length > 0;
	});
	function updateRules(changes: Partial<AccessSettings>) {
		Object.assign(rules, changes);
		if (!session.done) session.changePolicy(changes);

	}

	async function inspectReceipt(target: string) {
		receipt = Number(target.split(':')[1]);
		selected = 'edge';
		active = 'Request traces';
		await tick();
		const issue = document.getElementById('access-receipt-' + receipt);
		issue?.scrollIntoView({ block: 'nearest' });
		issue?.querySelector('summary')?.focus({ preventScroll: true });
	}

	function policyLabel(policy: AccessSettings) {
		const labels = ['Reads · ' + accessRuleLabels[policy.read]];
		if (scenario.writeOptions.length) labels.push('Edits · ' + accessRuleLabels[policy.write]);
		if (scenario.cached)
			labels.push(policy.cacheOrder === 'before-cache' ? 'Authorize before cache' : 'Authorize only on cache miss');
		return labels.join(' · ');
	}

	function recordFrame(log?: RunLog) {
		frame = session.snapshot();
		revision++;
		if (!frame.done) return;
		running = false;
		active = 'Request traces';
		baseline = readScorecards(scenario.id)[0] ?? card;
		card = {
			log, scenario: scenario.id,
			version: scenario.id === 'the-night-shift' ? 2 : 1,
			workload: frame.offered + ' scripted requests',
			design: 'Final rules · ' + policyLabel(frame.policy),
			changes: frame.policyChanges.map(({ at, policy }) => ({ at, action: policyLabel(policy) })),
			passed: frame.passed, summary: { goals: accessGoals(session) },
			rows: [
				countMetric('correct', 'Correct requests', frame.correct, frame.offered),
				countMetric('fixed-policy', 'Fixed-policy check', frame.qualification?.correct ?? 0, frame.offered),
				{ id: 'releases', label: 'Protected releases', value: frame.releases },
				{ id: 'wrong-edits', label: 'Unauthorized writes', value: frame.unwantedWrites },
			],
		};
		finishRun(card, frame.trialPassed && !frame.passed ? 'goal' : undefined);
		if (frame.passed) {
			try { localStorage.setItem(accessWinKey(scenario.id), '1'); } catch { /* Saving is optional. */ }
		}
	}
	function restart() {

		session = new AccessSession(scenario, rules);
		pace.reset();
		receipt = undefined;
		recordFrame();
	}
	function run() {
		if (running) {
			running = false;
			return;
		}
		if (frame.done) restart();
		running = true;
	}
	function step() {
		if (frame.done) return;
		running = false;
		session.tick();
		pace.reset(session.time * 1000);
		recordFrame();
	}
	/** One simulated second takes this long at 1×. */
	const secondMs = 700;
	const pace = new PaceClock();
	/**
	 * The session answers a second's requests as the playhead reaches that second, and the floor then plays
	 * them across the second that follows.
	 */
	const live: LiveModel = {
		active: () => running && !session.done,
		pace: () => 1000 / secondMs,
		traffic: () => session.traffic,
		busy: () => true,
		now: () => session.time * 1000,
		advance(target) {
			let stepped = false;
			while (running && !session.done && (session.time + 1) * 1000 <= target) {
				session.tick();
				stepped = true;
			}
			if (stepped) recordFrame();
			return session.done ? session.time * 1000 : target;
		},
		changed() {},
	};
	function* measure(_opener: HTMLButtonElement, recording: RunRecorder) {
		const offset = recording.log.seed % 4;
		const trial = new AccessSession({ ...scenario, requests: scenario.requests.map(r => ({ ...r, at: r.at + offset })) }, rules);
		const practice = session;
		session = trial;
		try {
			for (const sample of measureAccess(trial)) { frame = session.snapshot(); revision++; yield sample; }
		} finally { session = practice; frame = session.snapshot(); revision++; }
		session = trial;
		receipt = undefined;

		recordFrame(recording.log);
		active = 'Results';
	}
	let map = $state<MapView>();
</script>

<div class="game-session" use:pixelDensity>
	<GameShell factoryDock={{ map, result: card ? () => { active = 'Results'; } : undefined }}

		scenario={catalogEntry} {goalProgress}
		title={scenario.name}
		mode={'Scenario ' + scenario.number + ' / ' + scenario.client}
		state={frame.done ? 'Complete' : running ? 'Running' : frame.time ? 'Paused' : 'Planning'}
		objective={catalogEntry?.winCondition ?? scenario.promise} {measure} measureHint="Replay every request with the current policy"
		onMeasureStart={() => { active = ''; selected = ''; receipt = undefined; }}
		bind:running
		bind:speed {live} clock={pace} measureClock={() => session.time * 1000}
		time={frame.time + ' / ' + session.duration + ' s'}
		views={views}
		bind:active
		toggle={run}
		stats={[
			{ label: 'Correct', value: frame.correct + '/' + frame.offered },
			{ label: 'Leaks', value: frame.releases },
			{ label: 'Wrong edits', value: frame.unwantedWrites },
		]}
		controls="Set the rules in Access policy. Run or step through the same requests, then inspect each response and the stored values."
		monitor={frame.monitor}
		monitorMode={scenario.id}
		inspectMonitor={inspectReceipt}
	>
		{#snippet runSetup()}
			<button onclick={step} disabled={frame.done}><PixelIcon name="StepForward" size={14} /> Step 1s</button>
		{/snippet}
	</GameShell>
	<main class="access-workspace">
		<MapView bind:this={map} dockCamera
			{board} sim={scene} {revision} clock={pace} paused={!running} {speed} placing={null}
			editable={false} followSelection={false} schematic
			inspect={(n) => {
				selected = n.id;
				active = n.id === 'store' ? 'Records' : n.id === 'clients' ? 'Request traces' : 'Access policy';
			}}
			{selected} put={noop} connect={noop} move={noop} cancel={noop}
		/>
		{#if frame.done && frame.trialPassed}{#key card}<ResultConfetti small={!frame.passed} />{/key}{/if}
		{#if active}<GameWindow open inspection={active !== 'Results'}
			title={active === 'Results' ? 'Result' : active} titleHelp={active === 'Access policy' ? scenario.description : undefined} subtitle={scenario.name} icon="Scan"
			result={active === 'Results'} dismiss={() => { active = ''; selected = ''; }}>
		<aside class="panel access-panel" aria-label={active} data-window-content>
			<PracticeTraffic roles={session.roles} send={(role,count) => new AccessSession(scenario, rules).testTraffic(role,count)} />
			<div class="access-body">
				{#if frame.breakdown}
					<section class="stalls" aria-label={frame.breakdown.title}>
						<div class="prices">
							{#each frame.resources as resource (resource.id)}
								<b class:changed={running && frame.breakdown.changedResource === resource.id}>{resource.label} · {resource.value}</b>
							{/each}
						</div>
						<WorkloadVisuals items={actorProfiles} paused={!running} inspect={inspectReceipt} />
					</section>
				{/if}
				{#if active === 'Access policy'}

					<label>
						Read rule
						<select aria-label="Read rule" data-teach="rule:read" value={rules.read} onchange={(event) => {
							const rule = scenario.readOptions.find((option) => option === event.currentTarget.value);
							if (rule) updateRules({ read: rule });
						}}>
							{#each scenario.readOptions as rule}
								<option value={rule}>{accessRuleLabels[rule]}</option>
							{/each}
						</select>
					</label>
					{#if scenario.writeOptions.length}
						<label>
							Edit rule
							<select aria-label="Edit rule" data-teach="rule:write" value={rules.write} onchange={(event) => {
								const rule = scenario.writeOptions.find((option) => option === event.currentTarget.value);
								if (rule) updateRules({ write: rule });
							}}>
								{#each scenario.writeOptions as rule}
									<option value={rule}>{accessRuleLabels[rule]}</option>
								{/each}
							</select>
						</label>
					{/if}
					{#if scenario.cached}
						<label>
							Check authorization
							<select aria-label="Check authorization" data-teach="rule:cacheOrder" value={rules.cacheOrder} onchange={(event) => {
								updateRules({ cacheOrder: event.currentTarget.value === 'before-cache' ? 'before-cache' : 'after-miss' });
							}}>
								<option value="before-cache">Before looking in cache</option>
								<option value="after-miss">Only on cache miss</option>
							</select>
						</label>
					{/if}
					{#if frame.done}<p>Rule changes apply to the next replay.</p>
					{:else if frame.time}<p>Changes apply to upcoming requests.</p>{/if}
				{:else if active === 'Request traces'}
					<h2>{frame.passed ? 'Promises met' : frame.trialPassed ? 'Policy check failed' : frame.done ? 'Promises missed' : 'Request traces'}</h2>
					{#if frame.trialPassed && !frame.qualification?.passed}
						<p>The rules in place at the end failed a fresh replay. Choose rules that protect requests throughout the trial.</p>
						<button class="primary" onclick={() => active = 'Access policy'}>Next goal</button>
					{/if}
					{#if frame.done && card}<ScenarioScorecard {card} {baseline} />{/if}
					{#if !frame.traces.length}<p>Run requests to see what each caller gets back.</p>{/if}
					{#each frame.traces as trace (trace.request.at)}
						<details id={'access-receipt-' + trace.request.at} class:wrong={!trace.correct} open={!trace.correct || receipt === trace.request.at}>
							<summary data-teach={'trace:' + trace.request.at} onclick={() => { seenReceipt = trace.request.at; }}>
								<span>{trace.request.actorLabel} · {trace.request.label}</span>
								<strong>{accessDecisionLabels[trace.decision]}</strong>
							</summary>
							<dl>
								<div><dt>Resource</dt><dd>{trace.resourceLabel}</dd></div>
								<div><dt>Path</dt><dd>{trace.checks.join(' → ') || 'Cache hit'}</dd></div>
								<div><dt>Expected</dt><dd>{accessDecisionLabels[trace.request.expected]}</dd></div>
								<div><dt>Payload</dt><dd>{trace.output ?? 'None'}</dd></div>
								{#if trace.request.operation === 'write'}
									<div><dt>Stored value</dt><dd>{trace.before} → {trace.after}</dd></div>
								{/if}
							</dl>
						</details>
					{/each}
					{#if frame.passed}<p>{scenario.lesson}</p>{/if}
				{:else if active === 'Records'}
					<h2>Stored records</h2>
					<dl>
						{#each frame.resources as resource}
							<div><dt>{resource.label}</dt><dd>{resource.value}</dd></div>
						{/each}
					</dl>
				{:else}
				<h2 data-benchmark-result tabindex="-1" data-teach="access-results">{frame.done ? frame.passed ? 'Scenario complete' : 'Benchmark result' : 'Results'}</h2>
					{#if frame.done}
						<p>{frame.qualification?.correct ?? 0} of {frame.offered} requests met the access rules with this policy.</p>


					{/if}
					{#if frame.done && card}
						<ScenarioScorecard {card} {baseline} />
					{:else if hasSavedResults}
						<ScenarioScorecard scenario={scenario.id} />
					{:else}
						<p>Finish a trial to save its scorecard.</p>
					{/if}
				{/if}
			</div>
		</aside>
		</GameWindow>{/if}
	</main>
</div>

<style>
	.access-panel {
		position: absolute;
		inset: var(--hud-gap) var(--hud-gap) auto auto;
		z-index: 3;
		width: min(420px, calc(100% - 2 * var(--hud-gap)));
		max-height: calc(100% - var(--dock-clearance, 112px) - 2 * var(--hud-gap));
		overflow: auto;
		overscroll-behavior: contain;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
		color: var(--ink);
	}
	.access-body { padding: 4px 0; }
	.stalls { display:grid; gap:5px; margin-bottom:12px; }
	.prices { display:flex; flex-wrap:wrap; gap:5px; }
	.prices b { padding:4px; font:11px var(--mono); border:1px solid var(--lunar-rim); }
	.prices .changed { animation: price-change calc(15 * var(--frame-duration)) steps(3); }
	@keyframes price-change { from { background:var(--orange,#a27249); color:var(--base,#151515); } }
	@media (prefers-reduced-motion:reduce) { .prices .changed { animation:none; } }
	h2 { margin: 0 0 8px; font: 600 15px var(--body); }
	p { margin: 0 0 10px; font: 13px/1.5 var(--body); color: var(--muted); }
	label, dl div { display: flex; justify-content: space-between; gap: 10px; align-items: center; }
	label { border-top: 1px solid var(--lunar-edge); padding: 9px 0; font: 13px var(--body); }
	select { max-width: 58%; padding: 5px 8px; padding-inline-end: var(--ui-select-arrow); background-color: var(--lunar-panel); border: 1px solid var(--lunar-rim); color: inherit; }
	details { border-top: 1px solid var(--lunar-edge); padding: 8px 0; }
	details.wrong { border-left: 2px solid #db926e; padding-left: 8px; }
	summary { cursor: pointer; font: 13px/1.4 var(--body); }
	summary strong { display: block; margin-left: 16px; font: 11px/1.45 var(--mono); color: var(--lunar-text); }
	details.wrong summary strong { color: #f0b78e; }
	dl { margin: 4px 0; }
	dl div { padding: 4px 0; }
	dt { font: 12px var(--body); color: var(--muted); }
	dd { margin: 0; text-align: right; font: 11px var(--mono); }
</style>
