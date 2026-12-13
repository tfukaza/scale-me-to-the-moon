<script lang="ts">
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import type { RunRecorder, RunLog } from "$lib/measure/run";
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import { finishRun } from '$lib/factory/finish-run';
	import StackMachine from '$lib/factory/StackMachine.svelte';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { jobTiming, PaceClock } from '$lib/game/pace';
	import { linkVisitor, advertiser } from '$lib/factory/reporting';
	import { onMount } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import {
		Clickstream,
		starterPipeline,
		lease,
		clickBudget,
		clickMirrorCost,
		clickReward,
		clickProfiles,
		type ClickProfile,
		type Pipeline,
	} from '$lib/factory/clickstream';
	import { newSeed } from '$lib/factory/incidents';
	import StressResults from '$lib/factory/StressResults.svelte';
	import { measurePipeline, pipelineGoals, type ForecastResult } from '$lib/factory/stress';
	import Plot from '$lib/factory/Plot.svelte';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import { countMetric, timingMetrics, type Scorecard } from '$lib/factory/scorecard';
	import { scenarioById, type GoalProgress } from '$lib/factory/scenario-menu';
	import '../factory.css';
	let panel = $state('Pipeline');
	const scenario = scenarioById.get('clickstream')!;

	let config = $state<Pipeline>(starterPipeline()),
		seed = $state(7143),
		benchmarkSeed = $state(7143),
		sim = $state.raw(new Clickstream(starterPipeline(), 7143)),
		rev = $state(0),
		running = $state(false),
		previous = $state(''),
		speed = $state(1);
	let won = $state(false);
	let profile = $state.raw<ClickProfile | undefined>(undefined);
	let batch = $state.raw<ForecastResult[]>([]);
	const goalProgress: GoalProgress = $derived({
		active: profile?.id ?? batch.find(row => !row.passed)?.profile.id ?? clickProfiles[0].id,
		passed: batch.filter(row => row.passed).map(row => row.profile.id),
		missed: batch.filter(row => !row.passed).map(row => row.profile.id),
	});
	let attempt = $state.raw<Scorecard | undefined>(undefined), suite = $state.raw<Scorecard | undefined>(undefined);
	const snapshot = $derived.by(() => {
		rev;
		return {
			time: sim.time,
			dashboard: sim.dashboard,
			offline: sim.offline,
			done: sim.done,
			queue: sim.backlog,
			writing: sim.lastPrimaryCounts > 0 || sim.lastMirrorCounts > 0,
			peak: sim.peakBacklog,
			onTime: sim.onTime,
			late: sim.lateRedirects,
			missing: sim.missing,
			pending: sim.pendingRedirects,
			counted: sim.countedByClose,
			misses: sim.incidentMisses,
			arrived: sim.arrived,
			events: [...sim.events],
			history: sim.history.map((s) => s.backlog),
			result: sim.result(),
		};
	});
	const clock = (s: number) =>
		String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
	const locked = $derived(running || snapshot.time > 0);
	const designLabel = () => (config.mode === 'inline' ? 'Inline count' : config.buffer + '-event buffer') +
		' · ' + config.workers + ' workers' + (config.mirror ? ' · Reporting mirror' : '');
	function trialCard(): Scorecard {
		const result = sim.result();
		return {
			scenario: 'clickstream', stage: profile?.id ?? 'primary', version: 2,
			workload: (profile?.name ?? 'Primary trial') + ' · Seed ' + seed + ' · Outage ' + sim.incident.start + '–' + sim.incident.end + ' s',
			design: designLabel(), passed: result.passed,
			rows: [
				countMetric('redirect-on-time', 'Redirects within 200 ms', sim.onTime, sim.arrived),
				countMetric('redirect-late', 'Redirects after 200 ms', sim.lateRedirects, sim.arrived),
				countMetric('redirect-missing', 'No redirect received', sim.missing, sim.arrived),
				countMetric('counted', 'Counted by 01:00', sim.countedByClose, sim.arrived),
				{ id: 'counted-after-close', label: 'Settled after 01:00', value: sim.late },
				...timingMetrics(sim.redirectTimes, 'Successful redirect'),
				...timingMetrics(sim.settlementWait, 'Settlement wait'),
				{ id: 'outstanding', label: 'Accepted clicks still outstanding', value: sim.outstanding.size },
				{ id: 'buffer-peak', label: 'Peak durable buffer occupancy', value: sim.peakBacklog },
				{ id: 'lease', label: 'Lease', value: result.cost, unit: '$/hr' },
			],
		};
	}
	function clearSuite() {
		batch = [];
		suite = undefined;
	}
	let gameConsole: GameShell;
	function* stressTest(_opener: HTMLButtonElement, recording: RunRecorder) {
		const practice = sim;
		try {
			batch = yield* measurePipeline({ ...config }, recording.log.seed, trial => { sim = trial; rev++; });
		} finally { sim = practice; rev++; }
		recording.log.cases[0].name = batch[0].profile.name;
		recording.log.cases[0].passed = batch[0].passed;
		benchmarkSeed = recording.log.seed;
		running = false;
		panel = 'Benchmark';
		const passed = batch.filter(row => row.passed).length;
		suite = {
			log: recording.log, scenario: 'clickstream', stage: 'suite', version: 2, workload: 'Eight outage and traffic profiles · Seed ' + benchmarkSeed,
			design: designLabel(), passed: passed === batch.length, summary: { goals: pipelineGoals(config, batch) },
			rows: [
				countMetric('profiles', 'Profiles meeting every promise', passed, batch.length),
				{ id: 'lease', label: 'Lease', value: lease(config), unit: '$/hr' },
				...batch.flatMap(row => [
					countMetric(row.profile.id + '-on-time', row.profile.name + ' · Within 200 ms', row.redirects, row.offered),
					countMetric(row.profile.id + '-late', row.profile.name + ' · Late redirects', row.lateRedirects, row.offered),
					countMetric(row.profile.id + '-missing', row.profile.name + ' · Missing redirects', row.missingRedirects, row.offered),
					countMetric(row.profile.id + '-counted', row.profile.name + ' · Counted by 01:00', row.counted, row.offered),
					{ id: row.profile.id + '-buffer-peak', label: row.profile.name + ' · Peak buffer occupancy', value: row.peakBacklog },
				]),
			],
		};
		if (suite.passed) won = true;
		suite = finishRun(suite) ?? suite;
		save();
	}
	function reset(random = false) {
		clearSuite();
		attempt = undefined;
		if (snapshot.done)
			previous =
				(profile?.name ?? 'Primary trial') + ' · Seed ' +
				seed +
				' · ' +
				snapshot.result.fast.toFixed(1) +
				'% redirects within 200 ms · ' +
				snapshot.result.report.toFixed(1) +
				'% counted · $' +
				snapshot.result.cost +
				'/hr';
		if (random) {
			seed = benchmarkSeed = newSeed();
			profile = undefined;
		}
		running = false;
		sim = new Clickstream({ ...config }, seed, 0, profile);
		playhead.reset();
		rev++;
		save();
	}
	function replayCase(row: ForecastResult) {
		profile = row.profile;
		seed = row.seed;
		attempt = undefined;
		sim = new Clickstream({ ...config }, seed, 0, profile);
		playhead.reset();
		panel = 'Pipeline';
		rev++;
		running = true;
		save();
	}
	function save() {
		try {
			localStorage.setItem('moon-campaign-v3:clickstream', JSON.stringify({ config, seed, benchmarkSeed, previous, won, profile: profile?.id, version: 2 }));
		} catch {}
	}
	const playhead = new PaceClock();
	/** The trial plays whole seconds on the shell's loop: a second is played once the playhead has crossed it. */
	const live: LiveModel = {
		active: () => running && !sim.done,
		pace: () => jobTiming.pace,
		traffic: () => undefined,
		busy: () => true,
		now: () => sim.reached,
		advance(target) {
			const seconds = Math.floor((target - sim.reached) / 1000);
			if (seconds > 0) advance(seconds);
			return sim.done ? sim.reached : target;
		},
		changed() {},
	};
	function advance(seconds: number) {
		if (sim.done) return;
		if (!sim.reached) sim = new Clickstream({ ...config }, seed, 0, profile);
		sim.advanceTo(sim.reached + seconds * 1000);
		if (sim.done) {
			panel = 'Monitor';
			running = false;
			attempt = trialCard();
			attempt = finishRun(attempt) ?? attempt;
		}
		rev++;
		save();
	}
	onMount(() => {
		try {
			const d = JSON.parse(localStorage.getItem('moon-campaign-v3:clickstream') ?? 'null');
			if (d) {
				config = { ...starterPipeline(), ...d.config };
				seed = d.seed ?? 7143;
				benchmarkSeed = d.benchmarkSeed ?? seed;
				previous = d.previous && d.version !== 2 ? 'Previous rules · ' + d.previous : d.previous ?? '';
				won = d.won === true;
				profile = clickProfiles.find(item => item.id === d.profile);
			} else seed = benchmarkSeed = newSeed();
		} catch {}
		sim = new Clickstream({ ...config }, seed, 0, profile);
		playhead.reset();
	});
</script>

<svelte:head><title>Clickstream relay · Scale Me to the Moon</title></svelte:head>
<div use:pixelDensity class="game-session">
	<GameShell factoryDock={{ result: suite ? () => { panel = 'Benchmark'; } : undefined }} bind:this={gameConsole}

		{scenario} {goalProgress}
		monitor={snapshot.dashboard} monitorMode="clickstream" inspectMonitor={() => panel = 'Monitor'}
		mode="Scenario 06 / Apogee Ads"
		title="Clickstream relay"
		state={snapshot.done ? 'Complete' : !running ? snapshot.time ? 'Paused' : 'Planning' : snapshot.time >= 60 ? 'Closing redirects' : 'Running'}
		bind:speed {live} clock={playhead}
		speeds={[1, 4]}
		views={['Pipeline', 'Delivery settings', 'Monitor', 'Benchmark']}
		time={clock(Math.min(snapshot.time, 60))}
		locked={snapshot.done}
		stats={[
			{ label: 'Within 200 ms', value: snapshot.onTime },
			{ label: 'Counted', value: snapshot.counted },
			{ label: 'Buffer', value: snapshot.queue },
		]}
		bind:active={panel}
		objective={scenario.winCondition} measure={stressTest} measureHint="Run all eight one-minute traffic tests"
		bind:running
		dismiss={() => {
			if (panel === 'Pipeline') return false;
			panel = 'Pipeline';
			return true;
		}}
		loss={snapshot.time > 0 && !snapshot.done
			? 'The unfinished trial will be lost. The pipeline design and previous results are saved.'
			: ''}
		controls="Choose acknowledgment, workers and buffer capacity in Delivery settings before running the trial. Open Monitor for the incident recorder and service promises."
	>
		{#snippet runSetup()}
			<PracticeTraffic roles={['Link visitor']} send={(_role,count) => { const test = new Clickstream({ ...config }, seed, 0, profile); test.tick(count); while (!test.done) test.tick(0); return [test.onTime + '/' + count + ' redirected within 200 ms · ' + test.countedByClose + ' counted']; }} /><button data-teach="reset-clicks" onclick={() => reset()}>Reset trial</button>{/snippet}
	</GameShell>
	<main class="mode-workspace">
		{#if suite && batch.some(row => row.passed)}{#key suite}<ResultConfetti small={!suite.passed} />{/key}{/if}
		<div class="mode-content">
			{#if panel === 'Benchmark'}
				<GameWindow open title="Result" icon="Activity" result size="wide" dismiss={() => { panel = 'Pipeline'; }}>
				<section class="panel sweep">
					{#if suite}
						<h2 data-benchmark-result tabindex="-1">{suite.passed ? 'Scenario complete' : 'Benchmark result'}</h2>
						<p>{designLabel()} · ${lease(config)}/hr</p>
						<ScenarioScorecard card={suite} />
						<details><summary>Individual outage tests</summary><StressResults rows={batch} /></details>
					{:else}
						<p>Measure the pipeline to test every outage profile.</p>
						<ScenarioScorecard scenario="clickstream" stage="suite" />
					{/if}
				</section>
			</GameWindow>{/if}
			{#if panel === 'Delivery settings'}
					<GameWindow open title="Delivery settings" titleHelp={(config.mode === 'inline'
							? 'A redirect replies 35 ms after its click is counted.'
							: 'A redirect replies 50 ms after durable acceptance. A full buffer rejects new clicks.')
							+ ' Each worker takes 125 ms to count a click. An unreachable store can interrupt the count.'} icon="Workflow" size="wide" dismiss={() => { panel = 'Pipeline'; }}>
						<section class="panel">
							<div class="panel-title">
								<PixelIcon name="Boxes" size={16} />
								<h2>Pipeline settings</h2>
							</div>
							<fieldset disabled={locked}>
								<label>
									Redirect acknowledgment<select
										data-teach="click:ack"
										bind:value={config.mode}
										onchange={() => {

											clearSuite();
											queueMicrotask(save);
										}}
									>
										<option value="inline">After counting the click</option><option
											value="buffered"
										>
											After durable enqueue
										</option>
									</select>
								</label>
								<label>
									Counting workers<select
										data-teach="click:workers"
										bind:value={config.workers}
										onchange={() => {

											clearSuite();
											queueMicrotask(save);
										}}
									>
										{#each [1, 2, 3, 4] as n}<option value={n}>{n} · {n * 8} events/s</option
											>{/each}
									</select>
								</label>
								{#if config.mode === 'buffered'}<label>
										Buffer capacity<select
											data-teach="click:buffer"
											bind:value={config.buffer}
											onchange={() => {

												clearSuite();
												queueMicrotask(save);
											}}
										>
											{#each [40, 80, 160, 240] as n}<option value={n}>{n} events</option>{/each}
										</select>
									</label>{/if}
								<label class="mirror">
									<input
										type="checkbox"
										data-teach="click:mirror"
										bind:checked={config.mirror}
										onchange={() => {

											clearSuite();
											queueMicrotask(save);
										}}
									/> Mirror the reporting store (+${clickMirrorCost}/hr)
								</label>
							</fieldset>

						</section></GameWindow>{/if}
			<div class="streamgrid stage">
						<section class="panel">
							<div class="panel-title">
								<PixelIcon name="Activity" size={16} />
							<h2>{profile?.name ?? 'Click pipeline'}</h2>
								<span class="nodecount">{clock(Math.min(snapshot.time, 60))} / 01:00</span>
							</div>
							<div class="flow">
								{#each [{ icon: 'client', art: undefined, name: 'Short links', info: snapshot.onTime + ' within 200 ms' }, { icon: config.mode === 'buffered' ? 'cache' : 'app', art: config.mode === 'buffered' ? 'rabbitmq' as const : 'nodejs' as const, name: config.mode === 'buffered' ? 'RabbitMQ buffer' : 'Node.js inline count', info: config.mode === 'buffered' ? snapshot.queue + ' queued' : config.workers + ' workers' }, { icon: 'primary', art: 'clickhouse' as const, name: 'ClickHouse reporting store', info: snapshot.offline ? (config.mirror ? 'Mirror serving' : 'Offline') : 'Online' }] as item, i}{#if i}<PixelIcon name="ArrowRight"
											size={19}
										/>{/if}
									<div>
										<span class="diagram-machine">{#if item.art}<StackMachine art={item.art} {running} active={i === 2 ? snapshot.writing : snapshot.queue > 0 || snapshot.writing} width="calc(136 * var(--art-unit,1px))" />{:else}<img src="/machines/client.png" alt="" />{/if}</span>
										<span class="diagram-badge"><MachineBadge kind={item.icon} art={item.art} /></span><b>{item.name}</b><small
											class:down={i === 2 && snapshot.offline}
										>
											{item.info}
										</small>
									</div>{/each}
							</div>
							<div class="statusline">
								<span>
									{snapshot.done
										? 'Trial complete'
										: snapshot.time >= 60 ? 'Closing redirects' : snapshot.offline
											? 'Sink disconnect active'
											: snapshot.time >= sim.incident.end
												? 'Primary recovered'
												: 'Scheduled store outage'}
								</span><button
									class="secondary"
									disabled={snapshot.done}
									data-teach="click-advance"
									onclick={() => {
										running = false;
										advance(
											snapshot.time < sim.incident.start ? sim.incident.start - snapshot.time : 61 - snapshot.time,
										);
										playhead.reset(sim.reached);
									}}
								>
									<PixelIcon name="FastForward" size={13} />{snapshot.time < sim.incident.start
										? 'Skip to incident'
										: 'Finish trial'}
								</button>
							</div>
							<div class="panel-title">
								<PixelIcon name="Layers3" size={15} />
								<h2>Buffer depth</h2>
								<span class="nodecount">Peak {snapshot.peak} events</span>
							</div>
							<div class="graph">
								<Plot unitLabel="events" values={snapshot.history} high={Math.max(20, snapshot.peak)} large />
							</div>
						</section>

				</div>{#if panel === 'Monitor'}
				<GameWindow open title="Incident recorder" icon="Radio" size="wide" dismiss={() => { panel = 'Pipeline'; }}>

				<div class="metrics">
					{#each [{ name: linkVisitor.name + ' within 200 ms', value: snapshot.onTime, unit: '/ ' + snapshot.arrived, icon: 'GitBranch' as const }, { name: 'Counted by 01:00', value: snapshot.counted, unit: 'events', icon: 'Database' as const }, { name: 'Buffer depth', value: snapshot.queue, unit: 'events', icon: 'Layers3' as const }, { name: 'Infrastructure cost', value: '$' + lease(config), unit: '/ hr', icon: 'Wallet' as const }] as m}<div
							class="metric"
						>
							<div class="metric-name"><PixelIcon name={m.icon} size={14} color="#e5ad82" />{m.name}</div>
							<div class="mrow"><strong>{m.value}</strong><span>{m.unit}</span></div>
						</div>{/each}
				</div>


				<div class="monitor">
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="FileText" size={16} />
							<h2>
								{snapshot.done
									? snapshot.result.passed
										? 'Trial passed'
										: 'Trial missed targets'
									: 'Customer promises'}
							</h2>
						</div>
						<div class="reportrows">
							<div>
								<span>First fulfillment bonus</span><strong>
									${clickReward} <small>{won ? 'earned' : 'available'}</small>
								</strong>
							</div>
							<div>
								<span>Redirects within 200 ms</span><strong>
									{snapshot.time ? snapshot.result.fast.toFixed(2) + '%' : '—'} <small>/ 99%</small>
								</strong>
							</div>
							<div><span>Late redirects</span><strong>{snapshot.late}</strong></div>
							<div><span>Missing redirects</span><strong>{snapshot.missing}</strong></div>
							{#if !snapshot.done}
								<div><span>Redirects pending</span><strong>{snapshot.pending}</strong></div>
							{/if}
							<div>
								<span>{advertiser.name} · counted by 01:00</span><strong>
									{snapshot.time ? snapshot.result.report.toFixed(2) + '%' : '—'}
									<small>/ 99%</small>
								</strong>
							</div>
							<div>
								<span>Hourly budget</span><strong>
									${lease(config)} <small>/ ${clickBudget}</small>
								</strong>
							</div>
						</div>
					</section>
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="Radio" size={16} />
								<h2 data-teach="click-evidence" tabindex="-1" data-monitor-evidence>Incident recorder</h2>
						</div>
						<div class="details">
							<div class="micro">{profile?.name ?? 'Primary trial'} · Seed {seed}</div>
							{#if profile}<p>
								{profile.base} clicks/s outside the surge. From {clock(profile.surge.start)} to
								{clock(profile.surge.end)}, demand is {profile.surge.rate} clicks/s.
								{#if profile.burst}A burst reaches {profile.burst.rate}/s from
									{clock(profile.burst.start)} to {clock(profile.burst.end)}.{/if}
								Store outage {clock(profile.outage[0])}–{clock(profile.outage[1])}.
							</p>{:else}<p>
								Traffic rises from 4 to 14 clicks/s at 00:15 and falls at 00:45. The reporting store
								disconnects once between 00:19 and 00:31.
							</p>{/if}
							{#each snapshot.events as e}<div class="logrow">
									<time>{clock(e.time)}</time><span>{e.message}</span>
								</div>{/each}{#if snapshot.done}<p>
									{snapshot.misses} requests that arrived during the outage missed the 200 ms deadline.
									{snapshot.queue} accepted events remain in the durable buffer.
								</p>{/if}<button
								class="secondary"
								disabled={running || (!snapshot.done && snapshot.time > 0)}
								data-teach="stress-test"
								onclick={e => gameConsole.measureDesign(e.currentTarget)}
							>
								Stress test
							</button>
							<button
								class="secondary"
								disabled={running || (!snapshot.done && snapshot.time > 0)}
								onclick={() => reset(true)}
							>
								<PixelIcon name="Shuffle" size={13} />New workload
							</button>{#if previous}<p>{previous}</p>{/if}
						</div>
					</section>
				</div>
				<ScenarioScorecard card={attempt} scenario="clickstream" stage={profile?.id ?? 'primary'} />
			</GameWindow>{/if}
		</div>
	</main>
</div>

<style>
	.stage .panel {
		border: 0;
		background: transparent;
	}
	.stage .flow {
		min-height: clamp(160px, 40vh, 480px);
	}
	.stage .flow img {
		width: calc(136 * var(--art-unit,1px));
	}

	.streamgrid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
	}
	.sweep {
		padding: 16px;
		margin-bottom: 18px;
	}
	.sweep :global(p) {
		color: var(--muted);
	}
	fieldset {
		border: 0;
		padding: 16px;
		margin: 0;
	}
	fieldset label {
		display: block;
		font-size: 12px;
		margin-bottom: 14px;
	}
	select {
		display: block;
		width: 100%;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-edge);
		color: var(--ink);
		border-radius: 4px;
		padding: 7px;
		margin-top: 6px;
	}
	.mirror input {
		accent-color: var(--orange);
	}
	.flow {
		display: flex;
		align-items: center;
		justify-content: space-evenly;
		gap: 4px;
		min-height: 180px;
		background: var(--lunar-raised) url('/lab-plate.png') repeat;
		background-size: calc(32 * var(--art-unit,1px)) auto;
		image-rendering:pixelated;
		color: var(--lunar-muted);
	}
	.flow > div {
		display: grid;
		place-items: center;
		gap: 3px;
	}
	.flow img {
		width: calc(136 * var(--art-unit,1px));
		image-rendering: pixelated;
	}
	.flow b {
		font-size: 13px;
		color: var(--ink);
	}
	.flow small,
	.statusline {
		font: 10px var(--mono);
	}
	.down {
		color: #efb17d;
	}
	.statusline,
	.details {
		padding: 12px 16px;
	}
	.statusline {
		display: flex;
		align-items: center;
		gap: 8px;
		border-bottom: 1px solid var(--edge);
	}
	.statusline span {
		margin-right: auto;
	}
	.graph {
		height: 64px;
		padding: 8px 16px;
	}
	.details p {
		font-size: 12px;
		color: var(--muted);
		line-height: 1.6;
		margin: 9px 0;
	}
	.reportrows {
		margin: 12px;
	}
	.monitor {
		margin-bottom: 20px;
	}
	.diagram-badge { display:none; }
	@media (max-width: 700px) {
		.diagram-machine { display:none; }
		.diagram-badge { display:grid; place-items:center; height:60px; --art-unit:round(nearest,2px,var(--physical-pixel,1px)); }
		.streamgrid {
			grid-template-columns: 1fr;
		}
		.flow {
			min-height: 145px;
		}
		.flow b {
			font-size: 11px;
		}
	}
</style>
