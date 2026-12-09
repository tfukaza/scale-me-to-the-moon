<script lang="ts">
	import { advanceSeconds } from '$lib/factory/clock';
	import { linkVisitor, advertiser } from '$lib/factory/reporting';
	import { onMount } from 'svelte';
	import {
		Activity,
		ArrowLeft,
		ArrowRight,
		Boxes,
		Database,
		FastForward,
		FileText,
		GitBranch,
		Layers3,
		Pause,
		Play,
		Radio,
		RotateCcw,
		Shuffle,
		Wallet,
	} from 'lucide-svelte';
	import {
		Clickstream,
		starterPipeline,
		lease,
		clickBudget,
		clickReward,
		type Pipeline,
	} from '$lib/factory/clickstream';
	import { newSeed } from '$lib/factory/incidents';
	import StressResults from '$lib/factory/StressResults.svelte';
	import { testPipeline, type ForecastResult } from '$lib/factory/stress';
	import Plot from '$lib/factory/Plot.svelte';
	import '../factory.css';
	let config = $state<Pipeline>(starterPipeline()),
		seed = $state(7143),
		sim = $state.raw(new Clickstream(starterPipeline(), 7143)),
		rev = $state(0),
		running = $state(false),
		previous = $state(''),
		speed = $state(1);
	let won = $state(false);
	let batch = $state.raw<ForecastResult[]>([]);
	const snapshot = $derived.by(() => {
		rev;
		return {
			time: sim.time,
			offline: sim.offline,
			done: sim.done,
			queue: sim.queue.length,
			peak: sim.peakBacklog,
			acked: sim.acknowledged,
			counted: sim.counted,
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
	function reset(random = false) {
		batch = [];
		if (snapshot.done)
			previous =
				'Seed ' +
				seed +
				' · ' +
				snapshot.result.fast.toFixed(1) +
				'% redirects · ' +
				snapshot.result.report.toFixed(1) +
				'% counted · $' +
				snapshot.result.cost +
				'/hr';
		if (random) seed = newSeed();
		running = false;
		sim = new Clickstream({ ...config }, seed);
		rev++;
		save();
	}
	function save() {
		try {
			localStorage.setItem('moon-clickstream-v1', JSON.stringify({ config, seed, previous, won }));
		} catch {}
	}
	function advance(seconds: number) {
		if (!snapshot.time) sim = new Clickstream({ ...config }, seed);
		advanceSeconds(sim, seconds);
		if (sim.done) {
			running = false;
			if (sim.result().passed) won = true;
		}
		rev++;
		save();
	}
	onMount(() => {
		try {
			const d = JSON.parse(localStorage.getItem('moon-clickstream-v1') ?? 'null');
			if (d) {
				config = { ...starterPipeline(), ...d.config };
				seed = d.seed ?? 7143;
				previous = d.previous ?? '';
				won = d.won === true;
			} else seed = newSeed();
		} catch {}
		sim = new Clickstream({ ...config }, seed);
		const t = setInterval(() => {
			if (running) advance(speed);
		}, 1000);
		return () => clearInterval(t);
	});
</script>

<svelte:head><title>Clickstream relay · Scale Me to the Moon</title></svelte:head>
<header class="mast">
	<a class="brand" href="/">
		<img src="/machines/mark.png" alt="" /><strong>Scale Me to the Moon</strong>
	</a><a class="secondary" href="/?desk=contracts"><ArrowLeft size={14} /> Contracts</a>
</header>
<main>
	<div class="intro">
		<div>
			<div class="eyebrow">
				<span class="bar"></span> CONTRACT 06 <span class="slash">/</span><span>APOGEE ADS</span>
			</div>
			<h1>Clickstream relay</h1>
			<p>
				Keep short links opening while the sponsor’s reporting store drops offline for ten seconds.
			</p>
		</div>
		<div class="intro-actions">
			<button class="secondary" onclick={() => reset()}>
				<RotateCcw size={14} />Reset trial
			</button><button
				class="primary"
				disabled={snapshot.done}
				onclick={() => (running = !running)}
			>
				{#if running}<Pause size={14} /> Pause{:else}<Play size={14} />{snapshot.time
						? 'Resume'
						: 'Run trial'}{/if}
			</button>
		</div>
	</div>
	<div class="metrics">
		{#each [{ name: linkVisitor.name + ' redirected', value: snapshot.acked, unit: '/ ' + snapshot.arrived, icon: GitBranch }, { name: 'Clicks accounted', value: snapshot.counted, unit: 'events', icon: Database }, { name: 'Buffer depth', value: snapshot.queue, unit: 'events', icon: Layers3 }, { name: 'Infrastructure cost', value: '$' + lease(config), unit: '/ hr', icon: Wallet }] as m}<div
				class="metric"
			>
				<div class="metric-name"><m.icon size={14} color="#e5ad82" />{m.name}</div>
				<div class="mrow"><strong>{m.value}</strong><span>{m.unit}</span></div>
			</div>{/each}
	</div>
	<div class="streamgrid">
		<section class="panel">
			<div class="panel-title">
				<Boxes size={16} />
				<h2>Pipeline settings</h2>
			</div>
			<fieldset disabled={locked}>
				<label>
					Redirect acknowledgment<select
						bind:value={config.mode}
						onchange={() => {
							batch = [];
							queueMicrotask(save);
						}}
					>
						<option value="inline">After counting the click</option><option value="buffered">
							After durable enqueue
						</option>
					</select>
				</label>
				<label>
					Counting workers<select
						bind:value={config.workers}
						onchange={() => {
							batch = [];
							queueMicrotask(save);
						}}
					>
						{#each [1, 2, 3, 4] as n}<option value={n}>{n} · {n * 8} events/s</option>{/each}
					</select>
				</label>
				{#if config.mode === 'buffered'}<label>
						Buffer capacity<select
							bind:value={config.buffer}
							onchange={() => {
								batch = [];
								queueMicrotask(save);
							}}
						>
							{#each [40, 80, 160, 240] as n}<option value={n}>{n} events</option>{/each}
						</select>
					</label>{/if}
				<label class="mirror">
					<input
						type="checkbox"
						bind:checked={config.mirror}
						onchange={() => {
							batch = [];
							queueMicrotask(save);
						}}
					/> Mirror the reporting store (+$14/hr)
				</label>
			</fieldset>
			<p class="method">
				{config.mode === 'inline'
					? 'A redirect waits for its click to be counted.'
					: 'Enqueue acknowledges the redirect. A full buffer rejects new clicks.'} Each worker counts
				eight clicks per second while a store is reachable.
			</p>
		</section>
		<section class="panel">
			<div class="panel-title">
				<Activity size={16} />
				<h2>Click pipeline</h2>
				<span class="nodecount">{clock(snapshot.time)} / 01:00</span>
			</div>
			<div class="flow">
				{#each [{ icon: 'client', name: 'Short links', info: snapshot.acked + ' redirected' }, { icon: config.mode === 'buffered' ? 'cache' : 'app', name: config.mode === 'buffered' ? 'Durable buffer' : 'Inline count', info: config.mode === 'buffered' ? snapshot.queue + ' queued' : config.workers + ' workers' }, { icon: 'primary', name: 'Reporting store', info: snapshot.offline ? (config.mirror ? 'Mirror serving' : 'Offline') : 'Online' }] as item, i}{#if i}<ArrowRight
							size={19}
						/>{/if}
					<div>
						<img src={'/machines/' + item.icon + '.png'} alt="" /><b>{item.name}</b><small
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
						: snapshot.offline
							? 'Sink disconnect active'
							: snapshot.time >= sim.incident.end
								? 'Primary recovered'
								: 'Forecast · sink disconnect'}
				</span><button class="subtle" onclick={() => (speed = speed === 1 ? 4 : 1)}>
					{speed}×
				</button><button
					class="secondary"
					disabled={snapshot.done}
					onclick={() => {
						running = false;
						advance(snapshot.time < sim.incident.start ? sim.incident.start - snapshot.time : 60);
					}}
				>
					<FastForward size={13} />{snapshot.time < sim.incident.start
						? 'Skip to incident'
						: 'Finish trial'}
				</button>
			</div>
			<div class="panel-title">
				<Layers3 size={15} />
				<h2>Buffer depth</h2>
				<span class="nodecount">Peak {snapshot.peak} events</span>
			</div>
			<div class="graph">
				<Plot values={snapshot.history} high={Math.max(20, snapshot.peak)} large />
			</div>
		</section>
	</div>
	<div class="monitor">
		<section class="panel">
			<div class="panel-title">
				<FileText size={16} />
				<h2>
					{snapshot.done
						? snapshot.result.passed
							? 'Contract fulfilled'
							: 'Trial complete'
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
						{snapshot.time ? snapshot.result.fast.toFixed(1) + '%' : '—'} <small>/ 99%</small>
					</strong>
				</div>
				<div>
					<span>{advertiser.name} · counted by 01:00</span><strong>
						{snapshot.time ? snapshot.result.report.toFixed(1) + '%' : '—'} <small>/ 99%</small>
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
				<Radio size={16} />
				<h2>Incident recorder</h2>
			</div>
			<div class="details">
				<div class="micro">FORECAST SEED {seed}</div>
				<p>
					Traffic rises from 4 to 14 clicks/s at 00:15 and falls at 00:45. The reporting store
					disconnects once between 00:19 and 00:31.
				</p>
				{#each snapshot.events as e}<div class="logrow">
						<time>{clock(e.time)}</time><span>{e.message}</span>
					</div>{/each}{#if snapshot.done}<p>
						{snapshot.misses} redirects missed during the outage. {snapshot.queue} accepted events remain
						queued.
					</p>{/if}<button
					class="secondary"
					disabled={running || (!snapshot.done && snapshot.time > 0)}
					onclick={() => (batch = testPipeline(config, seed))}
				>
					Stress test
				</button>
				<button
					class="secondary"
					disabled={running || (!snapshot.done && snapshot.time > 0)}
					onclick={() => reset(true)}
				>
					<Shuffle size={13} />New forecast
				</button>{#if previous}<p>{previous}</p>{/if}
			</div>
		</section>
	</div>
	{#if batch.length}<section class="panel sweep">
			<StressResults
				rows={batch}
				metric="accounted"
				replay={(s) => {
					reset();
					seed = s;
					sim = new Clickstream({ ...config }, s);
					rev++;
					running = true;
					save();
					window.scrollTo(0, 0);
				}}
			/>
		</section>{/if}
</main>

<style>
	.streamgrid {
		display: grid;
		grid-template-columns: minmax(230px, 26%) 1fr;
		gap: 14px;
	}
	.sweep {
		padding: 16px;
		margin-bottom: 18px;
	}
	.sweep :global(p) {
		color: var(--muted);
	}
	.method {
		font-size: 12px;
		line-height: 1.5;
		color: var(--muted);
		padding: 0 16px 14px;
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
		background: #323b3d;
		border: 1px solid #505d5c;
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
		background: #20272b radial-gradient(#434c4c 1px, transparent 1px);
		background-size: 16px 16px;
		color: #aab9af;
	}
	.flow > div {
		display: grid;
		place-items: center;
		gap: 3px;
	}
	.flow img {
		width: min(100px, 17vw);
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
	@media (max-width: 700px) {
		.streamgrid {
			grid-template-columns: 1fr;
		}
		.flow {
			min-height: 145px;
		}
		.flow b {
			font-size: 11px;
		}
		.mast .secondary {
			margin-left: auto;
		}
	}
</style>
