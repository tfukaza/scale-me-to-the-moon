<script lang="ts">
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import type { RunRecorder, RunLog } from "$lib/measure/run";
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import { finishRun } from '$lib/factory/finish-run';
	import { measureField, fieldGoals } from './benchmark';
	let gameConsole: GameShell;
	import { onMount, untrack } from 'svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { PaceClock } from '$lib/game/pace';
	import MapView from './Map.svelte';
	import AuctionClock from './AuctionClock.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import ScenarioScorecard from './ScenarioScorecard.svelte';
	import { pixelDensity } from './pixel-density';
	import { newService } from './service';
	import { exchangeBoard } from './link-exchange-board';
	import { FieldSession } from './field-db/session';
	import { winKey } from './field-db/scenarios';
	import { defaults, expression, field, type DatabaseScenario } from './field-db/rules';
	import type { Row } from '$lib/game/resources/rows';
	import { countMetric, readScorecards, timingMetrics, type Scorecard } from './scorecard';
	import { scenarioById, type GoalProgress } from './scenario-menu';

	let { definition }: { definition: DatabaseScenario } = $props();
	const initial = untrack(() => definition);
	const resumeKey = 'moon-campaign-v3:field:' + initial.id + ':opened-wave-v3';
	const scenario = $derived(scenarioById.get(definition.id));
	const board = exchangeBoard(initial.name + ' service', initial.storeName, initial.engine ?? 'postgresql');
	const preparing = newService();
	const noop = () => {};
	let sim = $state.raw(new FieldSession(initial));
	let draft = $state(defaults(initial));
	let ready = $state(false), running = $state(true), speed = $state(1), revision = $state(0);
	let selected = $state(''), pinned = $state(''), offset = $state(0);
	let historyStage = $state('1'), savedStages = $state<string[]>([]);
	let card = $state.raw<Scorecard>();
	let baseline = $state.raw<Scorecard>();
	const frame = $derived.by(() => { revision; return sim.snapshot(); });
	const goalProgress: GoalProgress = $derived({
		active: String(sim.stage + 1),
		passed: definition.waves.slice(0, sim.stage + (frame.passed ? 1 : 0)).map((_, i) => String(i + 1)),
		missed: frame.done && !frame.passed ? [String(sim.stage + 1)] : [],
	});
	const name = $derived(sim.wave.name);
	const last = $derived(sim.stage === definition.waves.length - 1);
	const machine = $derived(board.nodes.find(n => n.id === selected));
	const scene = $derived({ flow: sim.flow, replyFlow: sim.replyFlow, traffic: sim.traffic, condition: (_: string) => '',
		queue: (node: { id: string }) => node.id.startsWith('p') ? sim.queue(Number(node.id.slice(1))) : 0 });
	const stats = $derived([...frame.stats.map(s => ({ label: s.op, value: s.good + '/' + s.offered, title: 'Correct replies within 200 ms' })),
		{ label: 'Late', value: frame.outcomes.late, title: 'Logical requests with a reply after 200 ms' },
		{ label: 'Incorrect', value: frame.outcomes.incorrect, title: 'Logical requests with an incorrect outcome' }]);
	const incident = $derived(pinned || frame.problem?.incident || frame.receipts[0]?.incident || '');
	const samples = $derived(frame.incidents.get(incident) ?? []);
	const options = $derived(definition.slots);
	const changed = $derived(options.some(s => draft[s.id] !== sim.settings[s.id]));
	const receipts = $derived(samples.slice(offset, offset + 2));
	const slotTips: Record<string, string> = {
		check: 'Choose when to check the rule. Compare what happens when two requests read the same record before either writes.',
		queue: 'The service queue controls which competing requests are serialized. Compare a shared queue with separate queues.',
		closing: 'The closing condition decides whether later bids can still change the result.',
		owner: 'A seat can be reassigned between attempts. Choose which identity checkout must match.',
		expiry: 'A hold may expire before checkout commits. Try a rule that accounts for the deadline.',
		identity: 'The receipt key determines which attempts belong to the same purchase.',
		match: 'Choose which fields must agree when another attempt presents the same receipt key.',
		cursor: 'Several messages can share a timestamp. Choose what the next page uses to resume.',
		group: 'Choose which field puts related rows together when the channel grows.',
		ordered: 'Choose the index order used when retrieving a page from a busy channel.',
	};
	const shownRule = $derived(definition.operations[receipts.at(-1)?.op ?? Object.keys(definition.operations)[0]]);
	const pretty = (row?: Row) => row ? Object.entries(row).map(([k,v]) => k + ' ' + v).join(' · ') : 'Empty';
	function close() { const open = !!selected; selected = ''; return open; }
	function inspect(id = 'store') { selected = id; pinned = ''; offset = 0; }
	function inspectBid(target: string) {
		const receipt = frame.receipts.find(r => r.id === target);
		inspect('store');
		if (receipt) {
			pinned = receipt.incident;
			offset = Math.max(0, frame.incidents.get(pinned)?.findIndex(r => r.id === target) ?? 0);
		}
	}
	function saveOpenedWave() {
		if (definition.id !== 'auction-night') return;
		try { localStorage.setItem(resumeKey, JSON.stringify({ stage: sim.stage, settings: sim.settings })); } catch { /* Storage is optional. */ }
	}
	function inspectHistory() {
		savedStages = definition.waves.map((_, index) => String(index + 1))
			.filter(stage => readScorecards(definition.id, stage).length > 0);
		const currentStage = String(sim.stage + 1);
		historyStage = savedStages.includes(currentStage) ? currentStage : savedStages.at(-1) ?? currentStage;
		inspect('history');
	}
	function replay() {

		sim = sim.replay({ ...draft }); revision++;
		pace.reset();
		saveOpenedWave();
		pinned = ''; offset = 0; ready = running = true;
		if (selected === 'result') selected = 'store';
	}
	function discardDraft() { draft = { ...sim.settings }; }
	function next() {
		if (changed) return;
		const following = sim.next();
		if (!following) return;
		sim = following; draft = { ...following.settings }; revision++;
		pace.reset();
		saveOpenedWave();
		pinned = ''; offset = 0; selected = ''; running = true;
	}

	function recordResults(result: ReturnType<FieldSession['snapshot']>, log?: RunLog) {
		const stage = String(sim.stage + 1);
		const design = options.map(slot => {
			const label = slot.options.find(([value]) => value === sim.settings[slot.id])?.[1];
			return slot.label + ' · ' + label;
		}).join(' / ');
		baseline = readScorecards(definition.id, stage)[0] ?? (card?.stage === stage ? card : undefined);
		card = {
			log, scenario: definition.id,
			version: definition.id === 'auction-night' ? 3 : undefined,
			stage,
			workload: sim.wave.name + ' · ' + result.stats.reduce((sum, row) => sum + row.offered, 0) + ' logical requests',
			design,
			passed: result.passed, summary: { goals: fieldGoals(sim) },
			rows: [
				...result.stats.map(row => countMetric(row.op, row.op + ' correct and within 200 ms', row.good, row.offered)),
				{ id: 'late', label: 'Late replies', value: result.outcomes.late },
				{ id: 'incorrect', label: 'Incorrect outcomes', value: result.outcomes.incorrect },
				{ id: 'unanswered', label: 'Unanswered requests', value: result.outcomes.unanswered },
				{ id: 'record-errors', label: 'Final record discrepancies', value: result.stateErrors },
				...(result.auction ? [{ id: 'bid-checks', label: 'Bid checks at storage', value: result.auction.storageChecks }] : []),
				...timingMetrics(result.latencies, 'Delivered reply time'),
			],
		};
		finishRun(card, card.passed && !last ? 'goal' : undefined);
	}

	function finishWave(log?: RunLog) {
		running = false;
		const result = sim.snapshot();
		recordResults(result, log);
		if (result.passed && last) {
			try { localStorage.setItem(winKey(definition.id), '1'); } catch { /* Storage is optional. */ }
		}
	}

	const pace = new PaceClock();
	/**
	 * The session plays on the shell's loop in real time: one simulated millisecond per real one at 1×, also
	 * between requests, so the auction clock runs evenly. It moves in ten-millisecond rounds and plays every
	 * round the playhead has entered.
	 */
	const live: LiveModel = {
		active: () => ready && running && !sim.done,
		pace: () => 1,
		traffic: () => sim.traffic,
		busy: () => true,
		now: () => sim.time,
		advance(target) {
			if (target > sim.time) {
				sim.tick(target - sim.time);
				if (sim.done) {
					finishWave();
					if (!selected) selected = 'result';
				}
			}
			return sim.time;
		},
		changed() { revision++; },
	};
	function* measure(_opener: HTMLButtonElement, recording: RunRecorder) {
		const trial = sim.replay({ ...draft });
		const practice = sim;
		sim = trial;
		try {
			for (const sample of measureField(trial)) { revision++; yield sample; }
		} finally { sim = practice; revision++; }

		sim = trial; revision++;
		saveOpenedWave();
		ready = true; pinned = ''; offset = 0;
		finishWave(recording.log);
		selected = 'result';
	}

	onMount(() => {
		if (definition.id === 'auction-night') try {
			const opened = JSON.parse(localStorage.getItem(resumeKey) ?? 'null');
			if (opened && Number.isInteger(opened.stage) && opened.stage >= 0 && opened.stage < definition.waves.length) {
				sim = new FieldSession(definition, opened.stage, opened.settings);
				draft = { ...sim.settings };
				pace.reset();
				revision++;
			}
		} catch { /* Start at the first wave when the saved rules cannot be used. */ }
	});
	let map = $state<MapView>();
</script>

<div class="game-session" use:pixelDensity>
	<GameShell factoryDock={{ map, result: card ? () => inspect('result') : savedStages.length ? () => inspectHistory() : undefined }} bind:this={gameConsole} title={definition.name} mode={definition.name} state={!ready ? 'Preparing' : frame.done ? 'Finished' : running ? 'Online' : 'Paused'}

		{scenario} {goalProgress}
		monitor={frame.monitor} monitorMode={definition.id} inspectMonitor={target => {
			if (target === 'result') { inspect('result'); return; }
			inspectBid(target);
		}}
		{measure} measureHint="Run this wave with the selected database rules"
		objective={sim.wave.objective + ' Return correct results and serve 95% of each request type within 200 ms.'} bind:running bind:speed {live} clock={pace} measureClock={() => sim.time} time={(frame.time / 1000).toFixed(1) + ' s'} {stats} locked={frame.done}
		service={!ready ? preparing : undefined} serviceAction={replay} dismiss={close}
		controls="Press Ready to admit customers. Inspect the database to see individual requests and change the rule. Replay sends the same traffic.">
		{#snippet runSetup(closeMenu)}
			<PracticeTraffic roles={sim.roles} send={(role,count) => sim.testTraffic(role,count,draft)} />
			<button data-teach="open-db" onclick={() => inspect()}>Database</button>
			<button class="secondary" onclick={() => { closeMenu(); inspectHistory(); }}>Run history</button>
			{#if frame.passed && !last}<button data-teach="next-db-wave" class="secondary" disabled={changed}
				onclick={() => { closeMenu(false); next(); }}>Next wave</button>{/if}
			{#if changed && !last && frame.passed}<button class="secondary" onclick={discardDraft}>Discard draft</button>{/if}
		{/snippet}
	</GameShell>
	<main>
		<MapView bind:this={map} dockCamera {board} sim={scene} {revision} clock={pace} paused={!ready || !running} {speed} placing={null} editable={false} followSelection={false} schematic
			inspect={n => inspect(n.id)} selected={machine?.id ?? ''} put={noop} connect={noop} move={noop} cancel={noop}/>
		{#if frame.done && card?.passed}{#key card}<ResultConfetti small={!last} />{/key}{/if}
		<div class="wave"><PixelIcon name="Radio"/><span>{sim.stage + 1} / {definition.waves.length}</span>{name}</div>
		{#if frame.auction && sim.stage > 0}
			<div class="auction-clock" class:covered={!!selected}><AuctionClock auction={frame.auction} running={ready && running} inspect={inspectBid} /></div>
		{/if}
		{#if selected}
			<GameWindow open inspection={!!machine} monitorEvidence={!!machine} result={selected === 'result'} title={machine?.label ?? (selected === 'history' ? 'Run history' : 'Result')} icon="Scan" dismiss={close}>
<aside data-window-content aria-label={machine?.label ?? (selected === 'history' ? 'Past results' : 'Wave results')}>
				{#if !machine}<header>
					<PixelIcon name={frame.passed ? 'Check' : 'Activity'} />

					<h1 data-benchmark-result data-teach="db-result" tabindex="-1" data-monitor-evidence>{selected === 'history' ? 'Past results' : frame.passed ? last ? 'Scenario complete' : 'Wave cleared' : 'Wave missed its goal'}</h1>
					<button class="close" aria-label="Close panel" onclick={close}><PixelIcon name="X" size={13}/></button>
				</header>{/if}
				{#if frame.auction && sim.stage > 0}<div class="auction-in-panel"><AuctionClock auction={frame.auction} running={ready && running} inspect={inspectBid} /></div>{/if}
				{#if selected === 'result'}
					<p>{sim.wave.objective}</p>
					{#if card}<ScenarioScorecard {card} {baseline} />{/if}
					{#if frame.finalProblem}<p class="warning">{frame.finalProblem}</p>{/if}
					{#if frame.problem}<p class="warning">{frame.problem.incident} · {frame.problem.correct ? frame.problem.deliveryLatency + ' ms to receive the reply' : 'Expected ' + frame.problem.expected.status + (frame.problem.expected.result ? ' ' + frame.problem.expected.result.join(', ') : '')}</p>{/if}
					{#if frame.passed && !last}<p>Open Run setup to advance to the next wave.</p>{/if}

				{:else if selected === 'history'}
					<label>Wave
						<select aria-label="Results wave" bind:value={historyStage}>
							{#each definition.waves as wave, index}
								<option value={String(index + 1)}>{wave.name}</option>
							{/each}
						</select>
					</label>
					{#if savedStages.includes(historyStage)}
						<ScenarioScorecard scenario={definition.id} stage={historyStage} />
					{:else}
						<p>No saved scorecard for this wave.</p>
					{/if}
					{#if frame.done}<button onclick={() => inspect('result')}>Current result</button>{/if}
				{:else if selected.startsWith('p')}
					<dl><div><dt>Queued operations</dt><dd>{frame.queues[Number(selected.slice(1))]}</dd></div></dl>
				{:else}
					{#if selected === 'store'}
						<div class="rule" data-teach="db-rule">
							<small>{ready ? 'Applied rule for this replay' : 'Starting rule'}</small>
							<code>{shownRule.kind === 'page' ? 'Page by ' + shownRule.group : 'Find by ' + field(shownRule.key, sim.settings)}</code>
							{#if shownRule.kind !== 'page' && shownRule.when}
								{#each shownRule.when.filter(c => !c.when || sim.settings[c.when[0]] === c.when[1]) as c}
									<code>{expression(c.left, sim.settings)} {c.op} {expression(c.right, sim.settings)}</code>
								{/each}
							{/if}
						</div>
						{#each options as slot}
							<label>{slot.label}<select data-teach={'slot:' + slot.id} bind:value={draft[slot.id]}>{#each slot.options as [value, label]}<option {value}>{label}</option>{/each}</select></label>
						{/each}
						{#if ready}<div class="actions">
							<button class="primary" data-teach="apply-db" disabled={!changed} onclick={e => gameConsole.measureDesign(e.currentTarget)}>Measure changes</button>
							{#if changed}<button onclick={discardDraft}>Discard draft</button>{/if}
							{#if frame.passed && !last}<button disabled={changed} onclick={next}>Next goal</button>{/if}
							{#if frame.done}<button onclick={() => inspect('result')}>Wave results</button>{/if}
						</div>{/if}
						{#if changed}<p>The new settings apply {ready ? 'on replay' : 'when you start the wave'}.</p>{/if}
					{/if}
					{#if samples.length}
						<label class="incident">Requests<select value={incident} onchange={e => { pinned = e.currentTarget.value; offset = 0; }}>
							{#each [...frame.incidents.keys()] as group}<option value={group}>{group}</option>{/each}
						</select></label>
						<div class="evidence" data-teach="db-evidence">
							{#each receipts as r}
								<article class:bad={!r.correct || (r.deliveryLatency ?? 0) > 200}>
									<strong>{r.op} · {r.at} ms</strong>
									<code>{pretty(r.input)}</code>
									{#if r.status === 'page'}
										<small>Cursor</small><code>{r.cursor?.join(' / ') ?? 'First page'}</code>
										<small>Opening commit</small><code>{r.watermark}</code>
										<small>Returned · {r.rows} examined</small><code>{r.result?.join(' · ') || 'Empty'}</code>
									{:else}
										<small>Read · {r.readAt} ms</small><code>{pretty(r.read)}</code>
										<small>At commit · {r.commitAt} ms</small><code>{pretty(r.before)}</code>
										{#if r.after !== r.before}<small>Written</small><code>{pretty(r.after)}</code>{/if}
									{/if}
									<b>{r.lost ? 'Reply lost' : r.status}{r.status !== 'page' && r.result ? ' · ' + r.result.join(' · ') : ''}</b>
									<span>{r.latency} ms · {r.partitions.map(p => 'P' + (p + 1)).join(' + ')}</span>
									{#if r.deliveryLatency !== undefined && r.deliveryLatency !== r.latency}
										<small>{r.deliveryLatency} ms from first attempt to delivered reply</small>
									{/if}
									{#if !r.correct}<small class="warning">Expected {r.expected.status} {r.expected.result?.join(' · ') ?? ''}</small>{/if}
								</article>
							{/each}
						</div>
						{#if samples.length > 2}<div class="actions"><button disabled={!offset} onclick={() => offset -= 2}>Earlier</button>
							<span>{offset + 1}–{Math.min(offset + 2, samples.length)} / {samples.length}</span>
							<button disabled={offset + 2 >= samples.length} onclick={() => offset += 2}>Later</button></div>{/if}
					{:else}<p>{ready ? 'Waiting for a reply.' : sim.wave.objective}</p>{/if}
				{/if}
			</aside>
</GameWindow>
		{/if}
	</main>
</div>

<style>
	.wave,aside { position:absolute; z-index:3; color:var(--ink); background:var(--finish),var(--lunar-raised); border:1px solid var(--lunar-rim); border-bottom:3px solid var(--lunar-inset); }
	.wave,header,.actions { display:flex; align-items:center; gap:8px; }
	.wave { top:var(--hud-gap); left:var(--hud-gap); padding:7px 11px; font:600 13px var(--body); }
	.wave span,dd,code,article span,.actions span { font:11px/1.45 var(--mono); }
	.auction-clock { position:absolute; z-index:3; top:calc(var(--hud-gap) + 40px); left:var(--hud-gap); width:min(330px, calc(100% - 2 * var(--hud-gap))); }
	.auction-in-panel { display:none; margin-bottom:8px; }
	aside { top:var(--hud-gap); right:var(--hud-gap); width:min(438px,calc(100% - 2 * var(--hud-gap))); max-height:calc(100% - var(--dock-clearance,112px) - 2 * var(--hud-gap)); overflow:auto; overscroll-behavior:contain; padding:12px; }
	h1 { margin:0; flex:1; font:600 17px var(--body); }
	button,select { color:var(--ink); background-color:var(--lunar-track); border:1px solid var(--lunar-rim); padding:5px 8px; min-height:30px; }
	button:disabled { opacity:.5; } .close { padding:4px; min-width:28px; } header { margin-bottom:10px; }
	label,dl div { display:flex; align-items:center; justify-content:space-between; gap:6px; border-bottom:1px solid var(--lunar-edge); padding:5px 0; font-size:13px; }
	select { max-width:65%; padding-inline-end:var(--ui-select-arrow); } .actions { flex-wrap:wrap; margin:8px 0; }
	.rule,.evidence article { background:var(--finish),var(--lunar-panel); padding:8px; border-left:2px solid var(--lunar-muted); display:grid; gap:3px; }
	.rule code:not(:first-child) { color:#dab997; } .evidence { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px; }
	.incident { margin:8px 0 6px; } .evidence .bad { border-color:#db926e; } small,article span { color:var(--lunar-muted); }
	article small { margin-top:5px; font:500 11px var(--body); } article b { text-transform:capitalize; color:var(--lunar-text); }
	article strong,article b,p { font-size:13px; } code { overflow-wrap:anywhere; } .warning { color:#f0b78e; }
	@media(max-width:850px) { aside { top:calc(var(--hud-gap) + 40px); max-height:calc(100% - var(--dock-clearance,112px) - 2 * var(--hud-gap) - 40px); } }
	@media(max-width:850px) { .auction-clock.covered { display:none; } .auction-in-panel { display:block; } }
</style>
