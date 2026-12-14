<script lang="ts">
	import { onMount } from 'svelte';
	import { mountShellLoop } from '../ui/GameShell.svelte';
	import { PaceClock } from '../game/pace';
	import { editions, credits, recovery } from './profiles';
	import { parts, type ProcessingGraph, type Operation, type Lane } from './kit';
	import { ConstructionRun } from './run';
	import Module from './Module.svelte';
	let { orders = false, start = 0 }: { orders?: boolean; start?: number } = $props();
	const titles = { publish: 'Node.js · publish', consume: 'Celery · delivery', query: 'Node.js · visit' };
	const ends = { publish: 'RabbitMQ', consume: 'PostgreSQL', query: 'Merge · newest 10' };
	const copy = (g: ProcessingGraph): ProcessingGraph => ({
		maxGroup: g.maxGroup,
		minGroup: g.minGroup,
		routes: structuredClone($state.snapshot(g.routes)),
		retry: g.retry,
		tries: g.tries,
		publish: [...g.publish],
		consume: [...g.consume],
		query: [...g.query],
	});
	let level = $state(0),
		floor = $state(false),
		running = $state(false),
		speed = $state(1),
		moves = $state(0),
		attempt = $state(0);
	const goals = $derived(orders ? [credits, recovery] : editions);
	const s = $derived(goals[level]);
	let drag: { lane: Lane; op: Operation } | undefined;
	function drop(row: Lane, i: number) {
		if (!drag || drag.lane !== row) return;
		lane = row;
		slot = i;
		edit(drag.op);
		drag = undefined;
	}
	let graph = $state(copy(editions[0].starter)),
		lane = $state<Lane>('publish'),
		slot = $state(0);
	let history = $state<ProcessingGraph[]>([]);
	let run: ConstructionRun | undefined;
	let snap = $state.raw<ReturnType<ConstructionRun['snapshot']>>();
	let previous = $state('');
	const clock = new PaceClock();
	const ready = $derived(!snap || snap.done);
	const focus = $derived(graph[lane][slot]);
	const stats = $derived(
		!snap
			? []
			: orders
				? [
						['Credited once', snap.settled + '/6'],
						['Duplicates', snap.duplicates],
						['Quarantined', snap.quarantined],
						['Attempts', snap.attempts],
						['Pending', snap.pending],
						['Exhausted valid jobs', snap.lost],
						['Writes', snap.writes],
					]
				: [
						['Timely & current', snap.visits ? snap.percent.toFixed(1) + '%' : '—'],
						['List writes', snap.writes],
						['Lookups', snap.lookups],
						['Missing IDs', snap.missing],
						['Longest visit', snap.longest + ' ms'],
						['Update lag', snap.delay + ' ms'],
						['Pending', snap.pending],
						['Peak queue', snap.peak],
						['Overlapping IDs', snap.duplicates],
					],
	);
	function path(g: ProcessingGraph, row: Lane) {
		const order: number[] = [];
		for (let i = 0; i < 4; i = g.routes?.[row]?.[i] ?? i + 1) order.push(i);
		return order;
	}
	function clear() {
		if (snap?.done)
			previous = stats
				.slice(0, 3)
				.map(([key, v]) => key + ' ' + v)
				.join(' · ');
		snap = undefined;
		run = undefined;
		running = false;
		clock.reset();
	}
	function reset() {
		clear();
		graph = copy(s.starter);
		history = [];
		lane = s.active[0];
		slot = 0;
		moves = 0;
	}
	function remember() {
		history = [...history.slice(-49), copy(graph)];
		moves++;
		clear();
	}
	function wire(to: number) {
		remember();
		const routes = (graph.routes ??= {});
		const line = (routes[lane] ??= [1, 2, 3, 4]);
		line[slot] = to;
		graph = copy(graph);
	}
	function edit(op: Operation | null) {
		if (!ready || op === focus) return;
		remember();
		const old = graph[lane].indexOf(op);
		if (op && old !== -1) graph[lane][old] = focus;
		graph[lane][slot] = op;
	}
	function sample() {
		if (run) {
			snap = run.snapshot();
			if (snap.done) running = false;
		}
	}
	function measure(fast = false) {
		if (ready) {
			clear();
			run = new ConstructionRun(s, copy(graph));
			attempt++;
		}
		if (fast) run?.engine.advanceTo(s.duration);
		running = !fast;
		sample();
	}
	onMount(() => {
		level = start;
		reset();
		return mountShellLoop(
			{
				active: () => running,
				pace: () => 1,
				speed: () => speed,
				busy: () => true,
				traffic: () => undefined,
				advance: (t) => {
					run?.engine.advanceTo(t);
					return run?.engine.now ?? 0;
				},
				changed: sample,
			},
			clock,
		).stop;
	});
</script>

<nav aria-label="Demand">
	{#each goals as e, i}<button
			disabled={!ready}
			class:chosen={level === i}
			onclick={() => {
				clear();
				previous = '';
				level = i;
				attempt = 0;
			}}>{i + 1} · {e.title}</button
		>{/each}
</nav>
<div class="brief">
	<div>
		<h2>{s.title}</h2>
		{s.brief}
	</div>
	<strong
		>{#if orders}6 unique credits · 0 duplicates · 1 quarantined · 12 s{:else}95% current within 200 ms · {Number.isFinite(
				s.targets.writes,
			)
				? '≤ ' + s.targets.writes + ' writes'
				: 'Updates ≤ 500 ms'}{level === 3 ? ' · Updates ≤ 500 ms' : ''} · Drain queue{/if}</strong
	>
</div>
<div class="toolbar">
	<nav>
		<button class:chosen={!floor} onclick={() => (floor = false)}>Worker grid</button><button
			class:chosen={floor}
			onclick={() => (floor = true)}>Factory floor</button
		>
	</nav>
	<nav>
		<button
			disabled={!ready || !history.length}
			onclick={() => {
				graph = history.pop()!;
				moves++;
				clear();
			}}>Undo</button
		><button disabled={!ready} onclick={reset}>Reset</button>
	</nav>
</div>
<div class="layout">
	<section class="board">
		{#if s.active.length > 1}
			<nav class="lane-tabs" aria-label="Machine">
				{#each s.active as row}
					<button
						class:chosen={lane === row}
						onclick={() => {
							lane = row;
							slot = 0;
						}}
					>
						{row === 'consume' ? 'Delivery' : row === 'publish' ? 'Publish' : 'Visit'}
					</button>
				{/each}
			</nav>
		{/if}
		<div class="machines" class:floor>
			{#each s.active as row}
				<article class:focused={lane === row}>
					<h3>{titles[row]}</h3>
					<div class="sockets">
						{#each graph[row] as op, i}
							{@const timestamp = snap?.lastActivity[row + i]}
							{@const lit = timestamp !== undefined && !!snap && snap.at - timestamp < 330}
							<button
								draggable={floor && ready && !!op}
								ondragstart={() => {
									if (op) drag = { lane: row, op };
								}}
								ondragend={() => (drag = undefined)}
								ondragover={(e) => {
									if (floor && drag?.lane === row) e.preventDefault();
								}}
								ondrop={(e) => {
									e.preventDefault();
									drop(row, i);
								}}
								class:skipped={!path(graph, row).includes(i)}
								class:lit
								class:selected={lane === row && slot === i}
								aria-label={titles[row] + ' socket ' + (i + 1) + ' ' + (op ? parts[op].label : 'empty')}
								onclick={() => {
									lane = row;
									slot = i;
								}}
							>
								<small
									>{i + 1} → {(graph.routes?.[row]?.[i] ?? i + 1) === 4
										? 'out'
										: (graph.routes?.[row]?.[i] ?? i + 1) + 1}</small
								>
								{#if op}<Module {op} {lit} phase={(snap?.at ?? 0) / 10} />{parts[op].label}{op === 'small'
										? ' ' + (graph.maxGroup ?? 32)
										: op === 'large'
											? ' ' + (graph.minGroup ?? 32)
											: ''}{:else}<b>+</b>Bypass{/if}
							</button>
						{/each}
					</div>
					<footer>
						{#if floor}
							<span class="wires"
								>IN {#each path(graph, row) as i}
									→ {i + 1}{/each}</span
							>
						{/if}→ {ends[row]}
					</footer>
				</article>
			{/each}
		</div>
		<div class="tray">
			<h3>{titles[lane]} · Socket {slot + 1}</h3>
			<p>{focus ? parts[focus].help : 'Empty sockets pass the record to the next module.'}</p>
			<nav>
				{#each s.palette as op}{#if parts[op].lanes.includes(lane)}
						<button
							draggable={floor && ready}
							ondragstart={() => (drag = { lane, op })}
							ondragend={() => (drag = undefined)}
							title={parts[op].help}
							disabled={!ready}
							class:chosen={op === focus}
							onclick={() => edit(op)}
							>{parts[op].label}{graph[lane].includes(op) && focus !== op ? ' ↔' : ''}</button
						>
					{/if}{/each}<button disabled={!focus || !ready} onclick={() => edit(null)}>Remove</button>
			</nav>
			{#if focus === 'small' || focus === 'large'}
				{@const key = focus === 'small' ? 'maxGroup' : 'minGroup'}
				<nav class="output">
					<span>Destinations per group</span>{#each [8, 32, 512] as n}<button
							disabled={!ready}
							class:chosen={(graph[key] ?? 32) === n}
							onclick={() => {
								remember();
								graph[key] = n;
							}}>{n}</button
						>{/each}
				</nav>
			{/if}
			{#if slot < 3}<nav class="output">
					<span>Send to</span>{#each [1, 2, 3, 4] as to}{#if to > slot}<button
								disabled={!ready}
								class:chosen={(graph.routes?.[lane]?.[slot] ?? slot + 1) === to}
								onclick={() => wire(to)}>{to === 4 ? 'Output' : 'Socket ' + (to + 1)}</button
							>{/if}{/each}
				</nav>{/if}
			{#if orders}
				<nav class="output">
					<span>RabbitMQ · Attempts</span>{#each [1, 2, 3, 6] as n}<button
							class:chosen={graph.tries === n}
							disabled={!ready}
							onclick={() => {
								remember();
								graph.tries = n;
							}}>{n}</button
						>{/each}
				</nav>
				<nav class="output">
					<span>Retry after</span>{#each [0, 1000, 2000, 4000] as n}<button
							class:chosen={graph.retry === n}
							disabled={!ready}
							onclick={() => {
								remember();
								graph.retry = n;
							}}>{n / 1000} s</button
						>{/each}
				</nav>
			{/if}
			<p>
				{floor ? 'Drag modules onto the track or pick a socket and a module.' : 'Pick a socket, then a module.'} ↔ swaps
				two modules. Follow the output arrows. A cable can skip sockets.
			</p>
			<details>
				<summary>Trace one record</summary>
				{#if orders}<p>
						Order #1 · group 1 · 10 points. Order #2 has the same customer. A lost acknowledgement sends a job back
						after the configured delay unless it was already confirmed. The attempt limit includes the first
						delivery.
					</p>
				{:else}<p>
						Author 0 publishes to {s.links[0].length} people. Expand turns the story into one row per person. Enqueue
						sends the current rows to the worker. Each visit starts with a visitor ID. Expand on that path finds the authors
						they follow. Results from both reads merge automatically.
					</p>{/if}
				{#each s.palette as o}<p>{parts[o].label} — {parts[o].help}</p>{/each}
			</details>
		</div>
	</section>
	<aside>
		<h3>Measurement · {snap?.at ?? 0} / {s.duration} ms</h3>
		<progress value={snap?.at ?? 0} max={s.duration}></progress>
		<nav>
			<button class="go" onclick={() => (ready ? measure() : (running = !running))}
				>{ready ? 'Measure' : running ? 'Pause' : 'Resume'}</button
			>
			<button onclick={() => measure(true)}>{ready ? 'Instant' : 'Finish'}</button><button
				onclick={() => (speed = speed === 1 ? 4 : 1)}>{speed}×</button
			>
		</nav>
		<p>{moves} edits · {attempt} runs</p>
		{#if snap}
			{#if snap.done}
				<h3 class:fail={!snap.pass} role="status">{snap.pass ? '✓ Goal met' : '× Goal incomplete'}</h3>
				<p>
					{#if snap.pass}{orders
							? level === 1
								? 'A retry reached the recovered shard before the deadline. How much later could recovery happen?'
								: 'A stable receipt lets delivery repeat without repeating a credit. What if the worker also sent an email?'
							: snap.writes && snap.lookups > snap.visits
								? 'Hybrid fan-out. Compare the work paid at publication with each visitor’s reads.'
								: snap.writes
									? 'Fan-out on write moves work to publication. What happens as the audience grows?'
									: 'Fan-out on read avoids copies. How many readers can share that database?'}{:else if orders}{snap.duplicates
							? 'Compare the keys on both attempts for order 2.'
							: snap.quarantined === 0
								? 'Where did the damaged order end up?'
								: level === 1 && snap.lost
									? 'Compare the last attempt for order 3 with shard recovery at 6 seconds.'
									: 'Track order 1 through the crash. Does a second purchase share its key?'}{:else}{snap.missing
							? 'Compare the expected IDs with the rows returned. Which source is missing?'
							: snap.pending || snap.writes > s.targets.writes
								? 'Check how many jobs a single publication creates.'
								: 'Inspect the last visitor in a burst. How many lookups waited ahead of it?'}{/if}
				</p>
			{/if}
			{#each stats as [name, value]}<div class="stat"><span>{name}</span><strong>{value}</strong></div>{/each}
		{:else}<p>
				Measure the starter. Follow a record through each step, change one module and replay the same demand.
			</p>{/if}
		{#if snap?.ledger.length}
			<h3 class="ledger">PostgreSQL · ledger</h3>
			{#each snap.ledger as entry}
				<div class="stat">
					<span>#{entry.id} · {entry.valid ? 'Group ' + entry.group : 'Damaged'}</span><span
						>{entry.amount} pts {entry.confirmed ? '· ack' : ''}</span
					>
				</div>
			{/each}
		{/if}
		{#if previous}<p>Previous · {previous}</p>{/if}
	</aside>
</div>
{#if snap}<section class="trace">
		<h3>Event log · last 300 events</h3>
		<div role="region" aria-label="Event log">
			{#each snap.log as event}<button
					onclick={() => {
						lane = event.lane;
						slot = Math.max(0, event.slot);
					}}>{event.at} ms · {event.lane} · {event.text}</button
				>{/each}
		</div>
	</section>{/if}

<style>
	.brief,
	.toolbar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 18px;
		margin: 16px 0;
	}
	.brief strong {
		max-width: 370px;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 310px;
		gap: 16px;
	}
	.board,
	aside,
	.trace {
		background: var(--lunar-panel);
		border: 2px solid var(--lunar-edge);
		min-width: 0;
	}
	.machines {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 12px;
		padding: 16px;
		background:
			radial-gradient(#334650 1px, transparent 1px) 0 0/16px 16px,
			var(--lunar-inset);
	}
	article {
		border: 2px solid var(--lunar-edge);
		background: var(--lunar-panel);
		padding: 10px;
	}
	.focused {
		border-color: var(--lunar-rim);
	}
	.sockets {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
	}
	.output {
		align-items: center;
		margin-top: 10px;
		font: var(--game-label);
	}
	.sockets button {
		position: relative;
		height: 96px;
		font-size: 12px;
		padding: 14px 4px 4px;
		overflow-wrap: anywhere;
	}
	.sockets b {
		display: block;
		font-size: 26px;
		color: var(--lunar-rim);
	}
	small {
		position: absolute;
		top: 4px;
		left: 5px;
		color: var(--lunar-muted);
	}
	.sockets .selected {
		border-color: var(--lunar-amber);
		background: #393937;
	}
	.sockets .lit {
		color: var(--lunar-mint);
		border-color: var(--lunar-mint);
	}
	.floor {
		grid-template-columns: 1fr;
	}
	.floor article {
		background: none;
		border: 0;
		padding: 0;
	}
	.floor .sockets {
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 20px;
	}
	.floor button:not(:last-child)::after {
		position: absolute;
		content: '·';
		left: 100%;
		top: 40%;
		width: 24px;
		color: var(--lunar-amber);
	}
	.skipped {
		border-style: dashed !important;
		color: var(--lunar-muted) !important;
		background: var(--lunar-night) !important;
	}
	.wires {
		color: var(--lunar-amber);
		margin-right: 10px;
	}
	footer {
		color: var(--lunar-muted);
		margin-top: 9px;
		font-size: 12px;
	}
	.tray,
	aside,
	.trace {
		padding: 16px;
	}
	.trace {
		margin-top: 14px;
	}
	.trace div {
		max-height: 220px;
		overflow: auto;
	}
	.trace button {
		display: block;
		text-align: left;
		width: 100%;
		border: 0;
		margin-bottom: 2px;
	}
	progress {
		width: 100%;
		accent-color: var(--lunar-mint);
		margin-bottom: 10px;
	}
	.go {
		background: var(--lunar-mint);
		color: var(--lunar-night);
	}
	.ledger {
		margin-top: 16px;
	}
	.stat {
		display: flex;
		justify-content: space-between;
		padding: 5px 0;
		border-bottom: 1px solid var(--lunar-track);
	}
	.fail {
		color: var(--lunar-coral);
	}
	summary {
		cursor: pointer;
		color: var(--lunar-sand);
	}
	@media (max-width: 980px) {
		.layout {
			grid-template-columns: 1fr;
		}
		.brief {
			align-items: start;
			flex-direction: column;
		}
		.brief strong {
			max-width: none;
		}
	}
	.board .lane-tabs {
		display: none;
	}
	@media (max-width: 640px) {
		.board .lane-tabs {
			display: flex;
			padding: 8px;
		}
		.machines:not(.floor) article:not(.focused) {
			display: none;
		}
		.floor .sockets button {
			padding-inline: 0;
		}
		.machines {
			grid-template-columns: 1fr;
			padding: 8px;
		}
		.toolbar {
			flex-wrap: wrap;
		}
		.floor .sockets {
			gap: 8px;
		}
		.floor button:not(:last-child)::after {
			display: none;
		}
		.sockets button {
			font-size: 11px;
		}
		.floor button {
			height: 100px;
		}
		.sockets small {
			top: 0;
			left: 2px;
		}
	}
</style>
