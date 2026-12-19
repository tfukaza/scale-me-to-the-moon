<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import type { RunRecorder, RunLog } from "$lib/measure/run";
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import { finishRun } from '$lib/factory/finish-run';
	import { measureExchange, exchangeGoals } from '$lib/factory/benchmark';
	let gameConsole: GameShell;
	import { onMount } from 'svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { PaceClock } from '$lib/game/pace';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import { readScorecards, type Scorecard } from '$lib/factory/scorecard';
	import MapView from '$lib/factory/Map.svelte';
	import { exchangeArt } from '$lib/factory/link-index';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { newService } from '$lib/factory/service';
	import { exchangeBoard } from '$lib/factory/link-exchange-board';
	import { sampleKey, storageFamilyLabels } from '$lib/factory/link-index';
	import { LinkExchange, layoutCost, exchangeWaves, exchangeWinKey, preset, type Operation, type Trace, type LinkLayout } from '$lib/factory/link-exchange';
	import { scenarioById, type GoalProgress } from '$lib/factory/scenario-menu';
	import '../factory.css';

	const preparing = newService();
	const scenario = scenarioById.get('link-exchange')!;
	const noop = () => {};
	const waveLabel = (i: number) => (i + 1) + ' / 3';
	const percent = (value: number | null) => value === null ? '—' : value.toFixed(1).replace(/\.0$/, '') + '%';
	let sim = $state.raw(new LinkExchange());
	const board = $derived(exchangeBoard('Link service', 'Link database', exchangeArt(sim.layout.family)));
	let draft = $state<LinkLayout>(preset('Key-value'));
	let previous = $state.raw<LinkLayout>(preset('Key-value'));
	let revision = $state(0), ready = $state(false), running = $state(true), speed = $state(1);
	let selected = $state(''), editing = $state(false), operation = $state<Operation>('Redirect');
	let pinned = $state.raw<Trace>();
	let benchmark = $state.raw<ReturnType<LinkExchange['snapshot']>>();
	let benchmarkCard = $state.raw<Scorecard>();
	let finishedCard = $state.raw<Scorecard>();
	let hasHistory = $state(false);
	let historyWave = $state('1');
	const frame = $derived.by(() => { revision; return { ...sim.snapshot(), time: sim.time, done: sim.done }; });
	const goalProgress: GoalProgress = $derived({
		active: String(sim.wave + 1),
		passed: exchangeWaves.slice(0, sim.wave + (frame.passed ? 1 : 0)).map((_, i) => String(i + 1)),
		missed: frame.done && !frame.passed ? [String(sim.wave + 1)] : [],
	});
	const score = $derived.by(() => { revision; return finishedCard ?? (selected === 'compare' && ready ? sim.scorecard() : undefined); });
	const wave = $derived(exchangeWaves[sim.wave]);
	const stats = $derived([
		{ label: 'Redirects', value: percent(frame.redirects), title: 'Correct destination within 200 ms' },
		...(sim.wave ? [{ label: 'Creator pages', value: percent(frame.pages), title: 'Latest ten in order within 200 ms' }] : []),
		{ label: 'Lease', value: '$' + frame.cost, unit: '/hr' },
	]);
	const trace = $derived(pinned ?? frame.last[operation]);
	const machine = $derived(board.nodes.find(n => n.id === selected));
	const partition = $derived(machine?.id.startsWith('p') ? Number(machine.id.slice(1)) : -1);
	const scene = $derived({
		flow: sim.flow, replyFlow: sim.replyFlow,
		queue: (node: { id: string }) => node.id.startsWith('p') ? sim.queue(Number(node.id.slice(1))) : 0,
		condition: (_id: string) => '',
	});
	const hasCreatorKey = $derived(draft.group === 'Creator' || draft.secondary);
	const changes = $derived(Object.keys(draft).some(key => draft[key as keyof LinkLayout] !== sim.layout[key as keyof LinkLayout]));
	function close() {
		if (!selected) return false;
		selected = ''; editing = false; pinned = undefined;
		return true;
	}
	function open(id: string) {
		close(); selected = id;
		if (id === 'compare') {
			running = false;
			const baseline = sim.replay(previous);
			while (baseline.time < sim.time) baseline.tick();
			benchmark = baseline.snapshot();
			benchmarkCard = ready ? baseline.scorecard() : undefined;
		}
	}
	function goLive() {
		sim = sim.replay({ ...draft });
		pace.reset();
		previous = { ...sim.layout };
		ready = running = true;
	}
	function next() {
		const nextWave = sim.next({ ...draft });
		if (!nextWave) return;
		sim = nextWave; previous = { ...sim.layout };
		pace.reset();
		finishedCard = undefined;
		operation = sim.wave ? 'Creator page' : 'Redirect';
		close(); ready = running = true; revision++;
	}
	const pace = new PaceClock();
	/** The wave plays whole seconds on the shell's loop, in real time at 1×: a second is played once the playhead has crossed it. */
	const live: LiveModel = {
		active: () => ready && running && !sim.done,
		pace: () => 1,
		traffic: () => undefined,
		busy: () => true,
		now: () => sim.time * 1000,
		advance(target) {
			while (ready && running && !sim.done && (sim.time + 1) * 1000 <= target) step();
			return sim.done ? sim.time * 1000 : target;
		},
		changed() {},
	};
	function step() {
		if (!ready || !running || sim.done) return;
		sim.tick(); revision++;
		if (sim.done) finishWave();
	}
	function finishWave(log?: RunLog) {
		const result = { log, ...sim.scorecard(), summary: { goals: exchangeGoals(sim) } };
		finishedCard = finishRun(result, result.passed && sim.wave < exchangeWaves.length - 1 ? 'goal' : undefined) ?? result;
		hasHistory = true;
		running = false;
		open('result');
		if (sim.wave === 2 && sim.snapshot().passed) {
			try { localStorage.setItem(exchangeWinKey, '1'); } catch { /* Storage is optional. */ }
		}
	}
	function* measure(_opener: HTMLButtonElement, recording: RunRecorder) {
		const trial = sim.replay({ ...draft }, recording.log.seed);
		const practice = sim;
		sim = trial;
		try {
			for (const sample of measureExchange(trial)) { revision++; yield sample; }
		} finally { sim = practice; revision++; }

		previous = { ...sim.layout };
		sim = trial; revision++;
		ready = true;
		finishWave(recording.log);
	}
	onMount(() => {
		const savedWave = exchangeWaves.findIndex((_, index) => readScorecards('link-exchange', String(index + 1)).length > 0);
		hasHistory = savedWave >= 0;
		if (hasHistory) historyWave = String(savedWave + 1);
	});
	function sample(op: Operation) {
		operation = op; pinned = frame.last[op];

	}
	let map = $state<MapView>();
</script>

<svelte:head><title>The Link Exchange · Scale Me to the Moon</title></svelte:head>
<div class="game-session exchange" use:pixelDensity>
	<GameShell factoryDock={{ map, result: frame.done ? () => open('result') : hasHistory ? () => open('compare') : undefined }} bind:this={gameConsole} title="The Link Exchange" mode="The Link Exchange" state={!ready ? 'Preparing' : frame.done ? 'Finished' : running ? 'Online' : 'Paused'}

		{scenario} {goalProgress}
		monitor={frame.monitor} monitorMode="link-exchange" inspectMonitor={target => {
			const example = sim.evidenceFor(target);
			open(example ? 'store' : 'result');
			if (example) { operation = example.operation; pinned = example; }
		}}
		{measure} measureHint="Run the current wave with the selected database layout"
		objective={wave.request + ' Meet the 200 ms deadline for 95% of each request type.'} bind:running bind:speed {live} clock={pace} time={frame.time + ' s'} {stats} locked={frame.done}
		service={!ready ? preparing : undefined} serviceAction={goLive} dismiss={close}
		controls="Press Ready to open the service. Inspect a request in the database. Edit its layout and replay the wave to try the same traffic again.">
		{#snippet runSetup(closeMenu)}
			<PracticeTraffic roles={sim.roles} send={(role,count) => sim.replay(draft).testTraffic(role,count)} />
			<button data-teach="exchange-store" onclick={() => open('store')}>Database</button>
			{#if frame.done}<button data-teach="exchange-results" onclick={() => open('result')}>Results</button>{/if}
			{#if hasHistory}<button class="secondary" onclick={() => { closeMenu(); open('compare'); }}>Run history</button>{/if}
			{#if frame.passed && sim.wave < 2}<button class="secondary" data-teach="exchange-next"
				onclick={() => { closeMenu(false); next(); }}>Next wave</button>{/if}
		{/snippet}
	</GameShell>
	<main>
		<MapView bind:this={map} dockCamera {board} sim={scene} {revision} paused={!ready || !running} {speed} placing={null} editable={false} followSelection={false} schematic
			inspect={n => open(n.id)} selected={machine?.id ?? ''} put={noop} connect={noop} move={noop} cancel={noop}/>
		{#if frame.done && finishedCard?.passed}{#key finishedCard}<ResultConfetti small={sim.wave < exchangeWaves.length - 1} />{/key}{/if}
		<div class="wave"><PixelIcon name="Radio"/><span>{waveLabel(sim.wave)}</span><strong>{wave.name}</strong></div>
		{#if selected}
			<GameWindow open inspection={!!machine} monitorEvidence={!!machine} result={selected === 'result'} title={machine?.label ?? (selected === 'compare' ? 'Run history' : 'Result')} titleHelp={selected === 'clients' ? 'Visitors follow links. Creators publish and browse their newest links.'
				: selected === 'edge' ? 'The link service sends each request to the database.'
				: partition >= 0 ? 'Requests for this partition share its processing capacity.' : undefined}
				icon="Scan" dismiss={close}>
<aside data-window-content class="drawer" aria-label={machine?.label ?? (selected === 'compare' ? 'Run history' : 'Result')}>
				{#if !machine}<header>

					<h1 data-benchmark-result data-teach="exchange-result" tabindex="-1" data-monitor-evidence>{selected === 'compare' ? 'Result' : frame.passed ? (sim.wave === 2 ? 'Scenario complete' : 'Wave cleared') : 'Wave missed its goal'}</h1>
					<button aria-label="Close panel" onclick={close}><PixelIcon name="X" size={14}/></button>
				</header>{/if}
				{#if selected === 'compare' && benchmark && ready}
					<p>Same traffic at {frame.time} s. Previous layout versus current layout.</p>
					<table><thead><tr><th>Measure</th><th>Before</th><th>Now</th></tr></thead><tbody>
						<tr><th>Redirects</th><td>{percent(benchmark.redirects)}</td><td>{percent(frame.redirects)}</td></tr>
						{#if sim.wave}<tr><th>Creator pages</th><td>{percent(benchmark.pages)}</td><td>{percent(frame.pages)}</td></tr>{/if}
						<tr><th>Publishes</th><td>{percent(benchmark.writes)}</td><td>{percent(frame.writes)}</td></tr>
						<tr><th>Lease / hr</th><td>${benchmark.cost}</td><td>${frame.cost}</td></tr>
					</tbody></table>
					<ScenarioScorecard card={score} baseline={benchmarkCard} live={!frame.done} />
				{:else if selected === 'compare'}
					<label>Saved wave <select bind:value={historyWave}>
						{#each exchangeWaves as waveOption, index}<option value={String(index + 1)}>{waveOption.name}</option>{/each}
					</select></label>
					<ScenarioScorecard scenario="link-exchange" stage={historyWave} />
				{:else if selected === 'result'}
					<p>{wave.name} · Deliver at least 95% of each operation within 200 ms.</p>

					{#if frame.passed && sim.wave === 2}<p class="lease-grade">{frame.economyWin ? 'Lease target met' : 'Bonus target'} · $15/hr or less</p>{/if}
					<ScenarioScorecard card={score} />
					{#if !frame.passed}<p>{frame.slowPage && frame.slowPage.rows > 50 ? 'Creator pages are examining extra rows. Check the grouping and order in the database.' : frame.stalePages ? 'Creator pages are arriving before the latest links reach the lookup. Inspect the partition queues.' : 'Inspect the busiest partition and the last request that used it.'}</p>{/if}
					{#if frame.passed && sim.wave < 2}<p>Open Run setup to advance to the next wave.</p>{/if}

				{:else if selected === 'store' || selected === 'edge' || selected === 'clients'}
					<div class="actions samples">
						<button data-teach="sample-redirect" aria-pressed={operation === 'Redirect'} onclick={() => sample('Redirect')}>Follow a link</button>
						{#if sim.wave}<button aria-pressed={operation === 'Creator page'} onclick={() => sample('Creator page')}>Creator page</button>{/if}
						<button aria-pressed={operation === 'Publish'} onclick={() => sample('Publish')}>Publish</button>
					</div>
					{#if trace}
						<div class="receipt">
							<code>{trace.operation} · {trace.operation === 'Creator page' ? 'creator' : 'code'} = {trace.input}</code>
							{#if trace.operation === 'Publish'}
								<strong>One link published · {trace.storageWrites} storage {trace.storageWrites === 1 ? 'write' : 'writes'}.</strong>
							{:else}
								<strong>Examined {trace.rows} {trace.rows === 1 ? 'record' : 'records'} to return {trace.result.length}.</strong>
							{/if}
							<span>{trace.latency} ms · {trace.partitions.map(i => 'P' + (i + 1)).join(' + ')}{trace.fresh ? '' : ' · Stale'}</span>
							<code>{trace.result.join(' · ') || 'Empty result'}</code>
						</div>
					{:else}<p>{ready ? 'Waiting for a completed request.' : 'Press Ready to trace the first request.'}</p>{/if}
					{#if frame.slowPage}<button class="sample-link" onclick={() => { operation = 'Creator page'; pinned = frame.slowPage; }}>Inspect slowest page · {frame.slowPage.latency} ms</button>{/if}
					{#if selected === 'store'}
						<dl><div><dt>Active layout</dt><dd>{storageFamilyLabels[sim.layout.family]}</dd></div>
							{#if sim.layout.secondary && sim.layout.family === 'Key-value'}<div><dt>Pending lookup writes</dt><dd>{frame.pendingIndex}</dd></div>{/if}
						</dl>
						<div class="partition-strip" aria-label="Partition queues">
							{#each frame.queues as count, i}<button class:busy={count > 4} title={'Partition ' + (i + 1) + ' queued work'} onclick={() => open('p' + i)}>P{i + 1}<strong>{count}</strong></button>{/each}
						</div>
						<button class="edit" data-teach="exchange-edit" aria-expanded={editing} onclick={() => editing = !editing}>Edit layout</button>
						{#if editing}
							<label>Preset<select value={draft.family} onchange={e => draft = preset(e.currentTarget.value === 'Indexed SQL' ? 'Indexed SQL' : 'Key-value')}>
								{#each Object.entries(storageFamilyLabels) as [family, label]}<option value={family}>{label}</option>{/each}</select></label>
							<label>Group by<select data-teach="exchange:group" bind:value={draft.group}><option>Short code</option><option>Creator</option></select></label>
							<div class="lookup-help">
								{#if draft.secondary}
									<HelpTip label="Secondary lookup" text={draft.family === 'Key-value'
										? 'App-maintained lookup. Acknowledge the publish, then update the lookup in the background.'
										: 'Transactional secondary index. Acknowledge after both indexes update.'} />
								{:else}<span>Secondary lookup</span>{/if}
								<select aria-label="Secondary lookup" data-teach="exchange:lookup" bind:value={draft.secondary}><option value={false}>None</option>
								<option value={true}>{draft.group === 'Creator' ? 'By short code' : 'By creator'}</option></select>
							</div>
							{#if hasCreatorKey}<label>Order creator links by<select data-teach="exchange:order" bind:value={draft.order}><option>Creation time</option><option>Short code</option></select></label>{/if}
							{#if sim.wave === 2}
								{#if hasCreatorKey}<label>Creator buckets<select data-teach="exchange:buckets" bind:value={draft.buckets}><option value={1}>1 per creator</option><option value={4}>4 by short code</option></select></label>{/if}
								<label>Capacity<select data-teach="exchange:capacity" bind:value={draft.capacity}><option>Standard</option><option>Expanded</option></select></label>
							{/if}
							<p class="key"><small>Example primary key</small><code>{sampleKey(draft, frame.example)}</code>{#if draft.secondary}<small>Secondary lookup</small><code>{sampleKey({ ...draft, group: draft.group === 'Short code' ? 'Creator' : 'Short code' }, frame.example)}</code>{/if}</p>
							<div class="lease-preview">Lease <strong>${layoutCost(draft)}/hr</strong></div>
							{#if ready}<button class="primary" data-teach="exchange-apply" disabled={!changes} onclick={e => gameConsole.measureDesign(e.currentTarget)}>Measure changes</button>
							{:else}<p class="hint">Your layout takes effect at launch.</p>{/if}
						{/if}
						<p class="database-links"><a href="/scenarios/index-consistency">Replay a redirect immediately after publish</a>
							<a href="/guide/sql-vs-nosql">Database design guide</a></p>
					{/if}
				{:else if partition >= 0}
					<dl><div><dt>Queued operations</dt><dd>{frame.queues[partition]}</dd></div><div><dt>Capacity</dt><dd>{sim.layout.capacity}</dd></div></dl>
					<p>Requests for this partition share its processing capacity.</p>
				{/if}
			</aside>
</GameWindow>
		{/if}
	</main>
</div>

<style>
	.lookup-help { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
	.wave,.drawer { position:absolute; z-index:3; color:var(--ink); background:var(--finish), var(--lunar-raised); border:1px solid var(--lunar-rim); border-bottom:3px solid var(--lunar-inset); }
	.wave { top:var(--hud-gap); left:var(--hud-gap); display:flex; align-items:center; gap:9px; padding:7px 11px; font-size:13px; }
	.wave span,.receipt span,dd,td,.partition-strip button { font-family:var(--mono); }
	.wave span,.hint,small { color:var(--lunar-muted); }
	.drawer { right:var(--hud-gap); top:calc(var(--hud-gap) + 44px); width:min(350px,calc(100% - 2 * var(--hud-gap))); max-height:calc(100% - var(--dock-clearance,112px) - var(--hud-gap) - 52px); overflow:auto; overscroll-behavior:contain; padding:12px; }
	header,.actions,.partition-strip { display:flex; gap:6px; align-items:center; }
	h1 { flex:1; margin:0; font:600 17px var(--body); }
	button,select { color:var(--ink); background-color:var(--lunar-track); border:1px solid var(--lunar-rim); padding:5px 8px; min-height:30px; }
	button[aria-pressed=true],button[aria-expanded=true] { border-color:#dbb588; color:#f0cda7; }
	p,dl { margin:10px 0; font-size:13px; line-height:1.4; }
	dd { margin:0; } dl div,label { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 0; border-bottom:1px solid var(--lunar-edge); }
	label,table { font-size:13px; } select { max-width:58%; padding-inline-end:var(--ui-select-arrow); }
	.actions { flex-wrap:wrap; margin-top:9px; } .receipt,.key { display:grid; gap:5px; padding:9px; background:var(--finish),var(--lunar-panel); margin:8px 0; border-left:2px solid #d5b08a; }
	.receipt code,.receipt span, .key code { font:12px var(--mono); overflow-wrap:anywhere; }
	.receipt strong { font-size:14px; } .sample-link,.hint { font-size:12px; }
	.partition-strip { margin:8px 0; } .partition-strip button { flex:1; display:grid; color:var(--lunar-muted); font-size:11px; }
	.partition-strip strong { color:var(--ink); font-size:15px; } .busy { border-color:#d49569; }
	table { border-collapse:collapse; width:100%; } td,th { text-align:right; padding:5px; border-bottom:1px solid var(--lunar-edge); } th:first-child { text-align:left; }
	.lease-preview { display:flex; justify-content:space-between; margin:7px 0; } .lease-grade { color:#dbbc93; }
	.database-links { display:grid; gap:6px; }
	.database-links a { color:#f2c393; text-underline-offset:3px; }
</style>
