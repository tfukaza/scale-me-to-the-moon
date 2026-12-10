<script lang="ts">
	import PracticeTraffic from '../measure/PracticeTraffic.svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { pixelDensity } from '../factory/pixel-density';
	import RunJournal from '../measure/RunJournal.svelte';
	import type { RunRecorder, RunLog, MeasureSample } from '../measure/run';
	import ResultConfetti from '$lib/factory/ResultConfetti.svelte';
	import { playCue, playResult } from '$lib/audio/cues';
	import { onMount, untrack } from 'svelte';
	import { stackLabel, publishingArt } from '../factory/stack-art';
	import BoardMap from '../factory/Map.svelte';
	import {
		compatible,
		link,
		hourly,
		machines,
		moveMachine,
		place,
		resizeMachine,
		footprintOccupied,
		deckBounds,
		uninstall,
		type Kind,
		type Machine,
		type Connection,
		type CableRims,
	} from '../factory/topology';
	import { leaseFiber } from '../factory/public-ingress';
	import { validBoard } from '../factory/workshops';
	import { gradedKey, read, write } from '../campaign/progress';
	import WorkloadVisuals from '../factory/WorkloadVisuals.svelte';
	import { tierDesk } from '../campaign/availability';
	import { startingDesign, workshopPrompt, type Drill } from './scenarios';
	import { capacityAfterAppLoss, drillGradingVersion, faultTargets, RedundancyTrial, qualify, qualificationFaults, gradeCases, qualificationVersion, tripAt, finishAt, type Sample } from './trial';
	import { targetFault } from './fault';
	let {
		drill,
		workshop = false,
		passed,
	}: { drill: Drill; workshop?: boolean; passed?: () => void } = $props();
	const key = $derived((workshop ? 'exercise:' : 'mission:') + drill.id);
	const appsOnly = $derived(drill.tier === 'Junior');
	const starterIds = $derived(new Set(startingDesign(drill).board.nodes.map((n) => n.id)));
	let design = $state.raw(untrack(() => startingDesign(drill))),
		revision = $state(0);
	const lease = $derived(hourly(design.board));
	const survivorCapacity = $derived(drill.budget === undefined ? undefined : capacityAfterAppLoss(design));
	let targets = $derived.by(() => {
		revision;
		return faultTargets(design, drill, true);
	});
	let suggested = $derived.by(() => {
		revision;
		const b = design.board,
			bounds = deckBounds(b);
		const yOffset = drill.sites && site === 'Site B' ? 512 : 0;
		for (let x = 464; x < bounds.width + 160; x += 128)
			for (const row of [48, 176, 304]) {
				const y = row + yOffset;
				if (!footprintOccupied(b, { x, y })) return { x, y };
			}
		return { x: bounds.width + 48, y: 176 };
	});
	let target = $state(''),
		selected = $state(''),
		from = $state(''),
		to = $state(''),
		site = $state('Site A');
	let placing = $state<Kind | null>(null),
		map = $state<BoardMap>();
	let running = $state(false),
		measured = $state(false),
		notice = $state('');
	let trial = $state.raw<RedundancyTrial>(),
		suite = $state.raw<ReturnType<typeof qualify>>();
	let graded = $state(false);
	let qualifying = $state(false);
	let log = $state.raw<RunLog>();
	let resultOpen = $state(false), designOpen = $state(false), outageOpen = $state(false), paletteOpen = $state(false);
	let speed = $state(1);

	const nextFault = $derived(suite?.results.find(result => !result.passed));
	const qualificationNotice = $derived(!suite ? '' : suite.passed
		? appsOnly ? 'App faults qualified.' : 'All tested failures passed.'
		: suite.withinBudget === false ? 'Lease exceeds $' + drill.budget + '/hr.' : 'Goals missed. Inspect the first failed case, then change the design.');
	let trace = $state<Sample>(),
		mounted = $state(false);
	const empty = {
		flow: new Map<string, number>(),
		replyFlow: new Map<string, number>(),
		queue: () => 0,
		condition: () => '',
	};
	let current = $derived.by(() => {
		revision;
		return trial && { ...trial.snapshot(), time: trial.time, done: trial.done, events: [...trial.events] };
	});
	let node = $derived.by(() => {
		revision;
		return design.board.nodes.find((n) => n.id === selected);
	});
	let locked = $derived(!!current && !current.done);
	const name = (id: string) => design.board.nodes.find((n) => n.id === id)?.label ?? id;
	function save() {
		if (mounted)
			write(
				key + ':board',
				JSON.stringify({
					design,
					target,
					measured,
					suite, log,
					run: trial && { id: trial.fault.target, start: trial.fault.start, time: trial.time, seed: trial.seed },
				}),
			);
	}
	onMount(() => {
		try {
			const value = JSON.parse(read(key + ':board') ?? 'null');
			if (
				value &&
				validBoard(value.design?.board) &&
				value.design.board.nodes.some((n: Machine) => n.kind === 'primary') &&
				value.design.board.nodes.some((n: Machine) => n.kind === 'app')
			) {
				design = { ...startingDesign(drill), ...value.design };
				target = value.target;
				measured = !!value.measured;
				if (
					value.suite?.version === qualificationVersion(drill) && Array.isArray(value.suite.results) &&
					value.suite.results.every(
						(r: { rate?: number; allRate?: number }) =>
							Number.isFinite(r?.rate) && Number.isFinite(r?.allRate),
					)
				)
					{ suite = value.suite; log = value.log; }
				else if (value.suite) notice = 'Qualify again to test the current fault coverage.';
				const fault = faultTargets(design, drill, true).find((f) => f.target === value.run?.id);
				if (fault) {
					trial = new RedundancyTrial(design, drill, targetFault(fault.target, fault.label, value.run.start ?? fault.start, fault.end - fault.start), value.run.seed ?? 7143);
					while (!trial.done && trial.time < value.run.time) trial.step();
				}
			}
		} catch {
			design = startingDesign(drill);
			suite = undefined;
			trial = undefined;
			measured = false;
			target = '';
		}
		target ||= faultTargets(design, drill)[0]?.target ?? 'app1';
		selected = design.board.nodes.find((n) => n.kind === 'app')!.id;
		mounted = true;
		const timer = setInterval(() => {
			if (running && trial) advance(Math.min(trial.time + speed, finishAt));
		}, 300);
		return () => clearInterval(timer);
	});
	function changed(message: string) {
		design = {
			...design,
			board: {
				...design.board,
				nodes: design.board.nodes.map((n) => ({ ...n })),
				links: [...design.board.links],
			},
		};
		trial = undefined;
		suite = undefined;
		trace = undefined;
		notice = message;
		revision++;
		save();
	}
	function start(id = target, onset = tripAt, seed = 7143) {
		const selected = targets.find((t) => t.target === id);
		if (!selected) return;
		const fault = targetFault(selected.target, selected.label, onset, selected.end - selected.start);
		target = id;
		placing = null;
		trial = new RedundancyTrial(design, drill, fault,seed);
		trace = undefined;
		running = false;
		advance(fault.start + 1);
		notice = '';
		measured = true;
		save();
	}
	function advance(until: number) {
		if (!trial) return;
		while (trial.time < until && !trial.done) trial.step();
		if (trial.done) running = false;
		revision++;
		save();
	}
	function edit() {
		running = false;
		trial = undefined;
		trace = undefined;
		notice = 'Board ready to edit.';
		revision++;
		save();
	}
	function* measure(record: RunRecorder): Generator<MeasureSample, void> {
		const saved = { trial, running };
		qualifying = true; running = false;
		const faults = qualificationFaults(design, drill);
		const results = [];
		const first = record.log.seed % (faults.length || 1);
		let complete = false;
		try {
			for (let n = 0; n < faults.length; n++) {
				const fault = faults[(first + n) % faults.length];
				const test = new RedundancyTrial(design, drill, fault,record.log.seed);
				const name = fault.label + ' · ' + fault.start + ' s';
				if (n === 0) {
					record.log.cases[0].name = name;
					trial = test;
					while (!test.done) {
						const seen = test.journal.length;
						test.step(); revision++;
						yield { stage: 'Serving readers', total: finishAt, elapsed: test.time, events: test.journal.slice(seen) };
					}
				} else test.finish();
				const result = test.snapshot();
				results.push(result);
				const close = { at: finishAt, kind: 'result' as const, label: result.passed ? 'Case passed' : 'Goals missed',
					detail: result.timely + '/' + result.total + ' timely outage reads' };
				if (n === 0) {
					record.log.cases[0].passed = result.passed;
					yield { stage: 'Serving readers', elapsed: finishAt, total: finishAt, events: [close] };
				} else yield { stage: 'Qualifying remaining faults', unit: 'cases', elapsed: n + 1, total: faults.length,
					caseLog: { name, passed: result.passed, events: [...test.journal, close] } };
			}
			log = record.log;
			grade(gradeCases(design, drill, results));
			resultOpen = true;
			complete = true;
		} finally { qualifying = false; if (!complete) { trial = saved.trial; running = saved.running; revision++; } }
	}
	function grade(result: ReturnType<typeof qualify>) {
		placing = null;
		running = false;
		trial = undefined;
		trace = undefined;
		suite = result;
		graded = true;
		playResult(suite.passed);
		measured = true;
		if (suite.passed) {
			write(gradedKey(key, 'passed', drillGradingVersion(drill)), '1');
			write(key + ':qualification-version', String(qualificationVersion(drill)));
			passed?.();
		}
		notice = '';
		revision++;
		save();
	}
	function build(kind: Kind) {
		if (locked) return;
		if (kind === 'client') {
			const fiber = leaseFiber(design.board);
			if (!fiber) {
				notice = 'All three fiber sockets are occupied.';
				return;
			}
			design.sites[fiber.id] = site;
			if (drill.sites) {
				fiber.label += ' · ' + site;
				if (site === 'Site B') fiber.y += 512;
			}
			selected = fiber.id;
			playCue('install');
			changed(fiber.label + ' installed.');
			return;
		}
		placing = kind;
		notice = 'Choose an empty tile or press Enter on the floor.';
		map?.focusPlacement();
	}
	function put(x: number, y: number) {
		if (!placing || locked) return;
		if (drill.sites && site !== (y >= 512 ? 'Site B' : 'Site A')) {
			notice = 'Choose a tile on ' + site + '.';
			return;
		}
		const n = place(design.board, placing, x, y);
		if (!n) return;
		design.sites[n.id] = site;
		if (drill.sites) n.label += ' · ' + site;
		selected = n.id;
		placing = null;
		playCue('install');
		changed(n.label + ' placed. Wire its connections.');
	}
	function connect(a: string, b: string, replace?: Connection, rims?: CableRims) {
		if (locked) return;
		const source = design.board.nodes.find((n) => n.id === a),
			dest = design.board.nodes.find((n) => n.id === b);
		if (!source || !dest || !compatible(source.kind, dest.kind)) {
			notice = 'Choose compatible endpoints in request or replication order.';
			return;
		}
		if (!link(design.board, source, dest, replace, rims)) {
			notice = 'That cable is already installed.';
			return;
		}
		playCue('connect');
		changed(source.label + ' → ' + dest.label + ' connected.');
	}
	function disconnect(a: string, b: string) {
		if (locked) return;
		design.board.links = design.board.links.filter((l) => l[0] !== a || l[1] !== b);
		changed('Cable removed.');
	}
	function removeSelected() {
		if (!node || locked || starterIds.has(node.id)) return;
		const { id, label } = node;
		if (node.kind === 'client') {
			design.board.nodes = design.board.nodes.filter((n) => n.id !== id);
			design.board.links = design.board.links.filter(([a, b]) => a !== id && b !== id);
		} else uninstall(design.board, id);
		delete design.sites[id];
		if (target === id || !faultTargets(design, drill, true).some((t) => t.target === target))
			target = faultTargets(design, drill)[0]?.target ?? 'app1';
		selected = '';
		changed(label + ' removed.');
	}
	function inspect(n: Machine) {
		designOpen = true;
		selected = n.id;
	}
</script>

{#if graded && suite && (suite.passed || suite.results.some(result => result.passed))}
	{#key suite}<ResultConfetti small={!suite.passed} />{/key}
{/if}
<div class="game-session" use:pixelDensity>
	<GameShell title={drill.title} mode={drill.tier} state={running ? 'Simulating' : 'Paused'}
		objective={drill.objective} controls="Build and wire the service. Open Run setup to select a practice failure."
		time={(current?.time ?? 0) + ' s'} bind:running bind:speed bind:paletteOpen notification={notice}
		toggle={() => { if (!trial || trial.done) start(); else running = true; }}
		measure={(_opener, record) => measure(record)} measureDisabled={workshop && !measured}
		onMeasureStart={() => { designOpen = outageOpen = resultOpen = paletteOpen = false; trace = undefined; placing = null; selected = ''; map?.choose('select'); }}
		factoryDock={{ map, connect: !locked && (!workshop || measured),
			build: !locked ? () => { designOpen = true; paletteOpen = true; } : undefined,
			result: suite ? () => { resultOpen = true; } : undefined }}>
		{#snippet runSetup(closeMenu)}
			<button class="secondary" onclick={() => { closeMenu(); designOpen = true; }}>Design controls</button>
			<button class="secondary" onclick={() => { closeMenu(); outageOpen = true; }}>Outage drill</button>
			{#if nextFault}<button class="secondary" onclick={() => {
				if (!nextFault) return;
				closeMenu(false);
				start(nextFault.target, nextFault.start, log?.seed);
				outageOpen = true;
			}}>Replay first missed case</button>{/if}
		{/snippet}
	</GameShell>
	<div class="floor">
	<BoardMap publishingStack
		bind:this={map}
		board={design.board}
		sim={trial ?? empty}
		{revision}
		paused={!running}
		speed={1}
		{placing}
		suggestion={suggested}
		editable={!locked && (!workshop || measured)}
		wiring={!locked && (!workshop || measured)}
		{inspect}
		{put}
		{connect}
		{disconnect}
		{selected}
		followSelection={false}
		dockCamera
		fitBoard
		markedPath={trace?.path ?? []}
		showTrafficKey={false}
		showQueueFeedback={appsOnly}
		move={(id, x, y) => {
			const n = design.board.nodes.find((n) => n.id === id);
			if (n && !locked) {
				if (drill.sites && (design.sites[id] ?? 'Site A') !== (y >= 512 ? 'Site B' : 'Site A')) {
					notice = 'Move this machine within its site.';
					return;
				}
				moveMachine(n, x, y);
				changed('Machine moved.');
			}
		}}
		cancel={() => (placing = null)}
	/>
</div>
</div>
<GameWindow open={designOpen} inspection title="Design controls" icon="Workflow"
	dismiss={() => { designOpen = paletteOpen = false; }}>
{#if workshop}<p>{workshopPrompt(drill, design, measured, !locked, !!suite?.passed)}</p>{/if}
{#if !locked && (!workshop || measured)}
	<section aria-label="Design controls">
		{#if drill.sites}<label
				>Installation site <select bind:value={site}><option>Site A</option><option>Site B</option></select
				></label
			>{/if}
		<div class="actions">
			{#each drill.build as kind}<button onclick={() => { build(kind); designOpen = paletteOpen = false; }}
					>{kind === 'client' ? 'Lease' : 'Place'} {stackLabel(machines[kind].name, publishingArt[kind])}</button
				>{/each}
			{#if node && !starterIds.has(node.id)}<button onclick={removeSelected}>Remove {node.label}</button>{/if}
			{#if placing}<button onclick={() => (placing = null)}>Cancel placement</button>{/if}
			{#if node?.kind === 'app' && (drill.id === 'survivor-capacity' || drill.sites)}
				<button
					disabled={node.level >= 4}
					onclick={() => {
						if (node) {
							resizeMachine(node, 1);
							changed(node.label + ' upgraded.');
						}
					}}>Increase {node.label} capacity · size {node.level}</button
				>
			{/if}
		</div>
		<details>
			<summary>Wire endpoints</summary>
			<div class="actions">
				<label
					>From <select aria-label="Cable source" bind:value={from}
						><option value="">Select source</option>{#each design.board.nodes as n}<option value={n.id}
								>{n.label}</option
							>{/each}</select
					></label
				>
				<label
					>To <select aria-label="Cable destination" bind:value={to}
						><option value="">Select destination</option>{#each design.board.nodes as n}<option value={n.id}
								>{n.label}</option
							>{/each}</select
					></label
				>
				<button disabled={!from || !to} onclick={() => connect(from, to)}>Connect cable</button>
				<button disabled={!from || !to} onclick={() => disconnect(from, to)}>Remove cable</button>
			</div>
		</details>
		{#if drill.probes}<div class="actions">
				{#each [{ k: 'probe', name: 'Probe interval (s)' }, { k: 'misses', name: 'Failures to remove' }, { k: 'successes', name: 'Successes to restore' }] as const as field}
					<label
						>{field.name}<select
							value={design[field.k]}
							onchange={(e) => {
								design[field.k] = Number(e.currentTarget.value);
								changed('Probe policy saved.');
							}}
							>{#each [1, 2, 4] as v}<option value={v}>{v}</option>{/each}</select
						></label
					>
				{/each}
			</div>{/if}
		{#if drill.writes}<div class="actions">
				<label
					><input
						type="checkbox"
						checked={design.promote}
						onchange={(e) => {
							design.promote = e.currentTarget.checked;
							changed('Promotion policy saved.');
						}}
					/> Promote replica on writer loss</label
				>
				<label
					><input
						type="checkbox"
						checked={design.synchronous}
						onchange={(e) => {
							design.synchronous = e.currentTarget.checked;
							changed('Commit policy saved.');
						}}
					/> Await acknowledgement from connected replica</label
				>
			</div>{/if}
	</section>
{/if}
</GameWindow>
<GameWindow open={outageOpen} title="Outage drill" icon="Radio" dismiss={() => { outageOpen = false; }}>
	<div class="actions">
		<PracticeTraffic roles={['Reader','Author']} send={(role,count) => {
			const replies: string[] = [];
			const test = new RedundancyTrial(design,drill,targetFault('', 'Practice',finishAt,1), 7143, {role,count,replies});
			test.finish();
			return replies;
		}} />
		<label
			>Failure target<select aria-label="Failure target" bind:value={target}
				>{#each targets as t}<option value={t.target}>{t.label}</option>{/each}</select
			></label
		>
		<button onclick={() => start()}>Trip target</button>
	</div>
	{#if appsOnly}<p>Equipment lease <strong>${lease}/hr</strong>{#if drill.budget !== undefined} · ${drill.budget}/hr limit · Estimated app capacity after the largest serving app fails <strong>{survivorCapacity} reads/s</strong>{/if}</p>{/if}
	<small
		>90% of reads within 200 ms during each outage and across the run.{appsOnly
			? ' Qualifies serving app faults. The balancer and database are still shared. Select either in practice to test it.' : drill.storageLinks
			? ' Includes serving app-to-database cables and replica power losses.'
			: ' Qualification follows the faults named in this brief. Practice supports other cuts.'}{drill.writes
			? ' Writes must resume within two seconds with zero acknowledged edits lost.'
			: ''}</small
	>
	<p role="status">{notice || qualificationNotice}</p>
	{#if trial && current}
		<p>
			<strong>{qualifying && current.time < current.start ? 'Serving traffic' : current.label}</strong> · {current.time} s · {current.time < current.start ? 'Before outage' : current.time >= current.end
				? 'Recovered'
				: 'Outage active'} · {current.timely}/{current.total} timely outage reads
		</p>
		{#if appsOnly}<WorkloadVisuals paused={!running} items={[{ label: 'Readers · outage',
			portrait: 'ReaderPortrait', detail: current.timely + '/' + current.total + ' within 200 ms · ' + current.lateReads +
				' late · ' + current.rejectedReads + ' queue rejections · ' + current.failedReads + ' other failures',
			status: current.total === 0 ? 'waiting' : current.rate >= 90 ? 'good' : 'missed', target: current.failure ? 'miss' : current.success ? 'done' : undefined }]}
			inspect={target => trace = target === 'miss' ? current?.failure : current?.success} />{/if}
		<div class="actions">
			{#if !current.done}<button onclick={() => (running = !running)}>{running ? 'Pause' : 'Resume'}</button
				><button
					onclick={() => {
						running = false;
						advance(current.end > current.time ? current.end : finishAt);
					}}>{current.time < current.end ? 'Pause at recovery' : 'Finish replay'}</button
				>{/if}
			<button onclick={edit}>Edit design</button>
		</div>
		{#each current.events as e}<small class="event">{e}</small>{/each}
		{#if current.worstQueue}<p>Peak queue · {current.worstQueue} requests</p>{/if}
		{#if drill.writes}<p>
				{current.writes} writes acknowledged during outage · {current.lost} acknowledged edits lost
			</p>{/if}
		<div class="actions">
			{#if current.failure}<button onclick={() => (trace = current?.failure)}>Trace missed request</button
				>{/if}
			{#if current.success}<button onclick={() => (trace = current?.success)}>Trace successful request</button
				>{/if}
		</div>
		{#if trace}<div class="reading" aria-live="polite">
				<strong>{trace.write ? 'Write' : 'Read'} at {trace.second} s · {trace.ms} ms</strong>
				<p>Request · {trace.path.map(name).join(' → ') || 'Public ingress'}</p>
				{#if trace.reply.length}<p>Reply · {trace.reply.map(name).join(' → ')}</p>{/if}
				<p>{trace.detail}</p>
			</div>{/if}
	{/if}
</GameWindow>
<GameWindow open={resultOpen} title="Result" subtitle={drill.title} icon="Activity" result dismiss={() => { resultOpen = false; }}>
{#if suite}
		{#if log}<RunJournal {log} />{/if}
		<h2>{suite.passed ? appsOnly ? 'App faults qualified' : 'Qualified' : 'Goals missed'}</h2>
		{#if !suite.results.length}<p>Wire a serving path before qualifying.</p>{/if}
		{#each suite.results as r}<div class="case">
				<div>
					<strong>{r.label}</strong> · Fault at {r.start} s · {r.passed ? 'Passed' : 'Missed'} · {r.rate.toFixed(1)}% timely during
					outage · {r.allRate.toFixed(1)}% across run
					{#if drill.writes}<small class="event"
							>{r.longestWriteGap} s without writes · {r.lost} acknowledged edits lost</small
						>{/if}
					{#if !r.passed}<small class="event">{r.firstIssue}</small>{/if}
				</div>
			</div>{/each}
{/if}
</GameWindow>

<style>
	.floor {
		position: absolute;
		inset: 0 0 var(--dock-clearance, 90px);
		overflow: hidden;
		border: 1px solid var(--lunar-rim);
	}
	section,
	.reading {
		padding: 12px;
		border: 1px solid var(--lunar-edge);
		margin: 10px 0;
		background: var(--lunar-panel);
	}
	.actions,
	.case {
		display: flex;
		align-items: end;
		gap: 8px;
		flex-wrap: wrap;
	}
	.actions + .actions {
		margin-top: 10px;
	}
	.case {
		justify-content: space-between;
		border-top: 1px solid var(--lunar-edge);
		padding: 8px 0;
	}
	.event {
		display: block;
	}
	.actions label:has(input) {
		display: inline-block;
	}
	p {
		margin: 8px 0;
	}
</style>
