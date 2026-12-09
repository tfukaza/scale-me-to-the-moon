<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Activity,
		Newspaper,
		ShoppingBag,
		Video,
		Link2,
		Users,
		ArrowLeft,
		Check,
		Clock3,
		FastForward,
		Film,
		GitBranch,
		Infinity as InfinityIcon,
		Layers3,
		Pause,
		Play,
		Plus,
		Radio,
		RotateCcw,
		Server,
		Settings2,
		Trash2,
		Workflow,
		X,
	} from 'lucide-svelte';
	import { Sandbox, waveSeconds } from '$lib/factory/sandbox';
	import Plot from '$lib/factory/Plot.svelte';
	import Operations from '$lib/factory/Operations.svelte';
	let bench: Operations;
	import MapView from '$lib/factory/Map.svelte';
	import { copyBoard, machineArt, machines, type Kind } from '$lib/factory/topology';
	import { advanceSeconds } from '$lib/factory/clock';
	import { linkVisitor, advertiser } from '$lib/factory/reporting';
	import { faultNames, worldDrills } from '$lib/factory/world-events';
	import { services, audienceGoal } from '$lib/factory/app-growth';
	import { newSeed } from '$lib/factory/incidents';
	import type { Policy } from '$lib/factory/video';
	import '../factory.css';
	const apps = [
		{ key: 'feed', icon: Newspaper },
		{ key: 'shop', icon: ShoppingBag },
		{ key: 'video', icon: Video },
		{ key: 'links', icon: Link2 },
	] as const;
	const saveKey = 'moon-endless-world-v1';
	let sim = $state.raw(new Sandbox(7143)),
		revision = $state(0),
		running = $state(false),
		speed = $state(1),
		ready = $state(false);
	let placing = $state<Kind | null>(null),
		selected = $state(''),
		settings = $state(false),
		resetConfirm = $state(false),
		msg = $state(''),
		saveFailed = $state(false);
	let timer: ReturnType<typeof setTimeout>;
	const data = $derived.by(() => {
		revision;
		const s = sim.state;
		return {
			...s,
			product: { ...s.product, live: { ...s.product.live } },
			launched: Object.values(s.product.live).filter(Boolean).length,
			board: copyBoard(s.board),
			total: { ...s.total },
			since: { ...s.since },
			pipeline: { ...s.pipeline },
			trend: [...s.trend],
			recent: [...s.recent],
			log: [...s.log],
			backlog: sim.pendingClicks,
			pending: s.jobs.length,
			capacity: sim.allocation,
			lease: sim.rent,
			phase: sim.phase,
			wave: sim.wave + 1,
			current: sim.current,
			next: sim.next,
			reportingPath: sim.reportingPath,
			event: sim.event,
			failedWire: sim.failedWire,
		};
	});
	const node = $derived(data.board.nodes.find((n) => n.id === selected));
	const clock = (t: number) =>
		String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
	const ratio = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '—');
	function commit() {
		revision++;
		try {
			localStorage.setItem(saveKey, JSON.stringify(sim.state));
			saveFailed = false;
		} catch {
			saveFailed = true;
		}
	}
	function say(text: string) {
		msg = text;
		clearTimeout(timer);
		timer = setTimeout(() => (msg = ''), 2800);
	}
	function advance(n: number) {
		advanceSeconds(sim, n);
		commit();
	}
	function nextWave() {
		advance(waveSeconds - sim.phase);
	}
	function reset() {
		sim = new Sandbox(newSeed());
		running = false;
		placing = null;
		selected = '';
		resetConfirm = false;
		settings = false;
		commit();
	}
	function workers(which: 'count' | 'video', change: number) {
		const s = sim.state;
		if (which === 'video') s.videoSlots = Math.max(0, Math.min(32, s.videoSlots + change));
		else s.pipeline.workers = Math.max(0, Math.min(32, s.pipeline.workers + change));
		commit();
	}
	function build(k: Kind) {
		if (k === 'primary') {
			const db = sim.state.board.nodes.find((n) => n.kind === k);
			if (db) {
				selected = db.id;
				placing = null;
				return;
			}
		}
		placing = placing === k ? null : k;
		selected = '';
	}
	function put(x: number, y: number) {
		if (!placing) return;
		const n = sim.install(placing, x, y);
		placing = null;
		if (n) say(n.label + ' installed.');
		commit();
	}
	function move(id: string, x: number, y: number) {
		const n = sim.state.board.nodes.find((n) => n.id === id);
		if (n) {
			n.x = x;
			n.y = y;
			commit();
		}
	}
	function connect(a: string, b: string) {
		if (sim.connect(a, b)) {
			commit();
			say('Connection installed.');
		} else say('Select a compatible destination with a free connection.');
	}
	function remove(id: string) {
		sim.remove(id);
		selected = '';
		commit();
	}
	function resize(id: string, n: number) {
		const m = sim.state.board.nodes.find((n) => n.id === id);
		if (m) {
			m.level = Math.min(4, Math.max(1, m.level + n));
			commit();
		}
	}
	function toggleChecks(id: string) {
		const m = sim.state.board.nodes.find((n) => n.id === id);
		if (m) {
			m.healthChecks = m.healthChecks === false;
			commit();
		}
	}
	function close() {
		selected = '';
		settings = false;
		resetConfirm = false;
		placing = null;
	}
	onMount(() => {
		try {
			sim = Sandbox.restore(localStorage.getItem(saveKey)) ?? new Sandbox(newSeed());
		} catch {
			sim = new Sandbox(newSeed());
		}
		ready = true;
		commit();
		const tick = setInterval(() => {
			if (running) advance(speed);
		}, 1000);
		return () => {
			clearInterval(tick);
			clearTimeout(timer);
		};
	});
</script>

<svelte:head>
	<title>Everything app sandbox · Scale Me to the Moon</title><meta
		name="description"
		content="Operate all six workloads in one persistent system design sandbox."
	/>
</svelte:head>
<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') close();
	}}
/>
<header class="mast">
	<a class="brand" href="/">
		<img src="/machines/mark.png" alt="" /><strong>Scale Me to the Moon</strong>
	</a><a class="exit" href="/?desk=contracts"><ArrowLeft size={14} /> Contracts</a>
	<div class="saved"><i class="led"></i>{saveFailed ? 'SAVE UNAVAILABLE' : 'LOCAL WORLD'}</div>
</header>
<main>
	<div class="intro">
		<div>
			<div class="eyebrow">
				<span class="bar"></span> FREE PLAY <span class="slash">/</span><span>
					SEED {data.seed}
				</span>
			</div>
			<h1>Everything app</h1>
			<p>
				Launch your app’s services and grow to 10,000 active users. Keep the backend running as
				traffic and failures increase.
			</p>
		</div>
		<div class="intro-actions">
			<button
				class="secondary"
				onclick={() => {
					settings = !settings;
					resetConfirm = false;
				}}
			>
				<Settings2 size={15} />World settings
			</button><button class="primary" disabled={!ready} onclick={() => (running = !running)}>
				{#if running}<Pause size={14} />Pause{:else}<Play size={14} />{data.time
						? 'Resume'
						: 'Start sandbox'}{/if}
			</button>
		</div>
	</div>
	{#if settings}<section class="panel controls" aria-label="World settings">
			<label>
				App name <input
					class="app-name"
					maxlength="28"
					value={data.product.name}
					onchange={(e) => {
						sim.state.product.name = e.currentTarget.value.trim() || 'Moonbase';
						commit();
					}}
				/>
			</label>
			<label>
				Traffic demand <select
					value={data.demand}
					onchange={(e) => {
						sim.state.demand = +e.currentTarget.value;
						commit();
					}}
				>
					<option value=".5">Half</option><option value="1">Standard</option><option value="1.5">
						Heavy
					</option><option value="2">Double</option>
				</select>
			</label><label>
				<input
					type="checkbox"
					checked={data.incidents}
					onchange={(e) => {
						sim.setIncidents(e.currentTarget.checked);
						commit();
					}}
				/> Random incidents
			</label>
			{#each worldDrills(data.board) as drill}
				<button
					class="secondary"
					disabled={!ready || !data.incidents || !!data.event || !drill.available}
					onclick={() => {
						sim.startFault(drill.key);
						running = false;
						settings = false;
						commit();
					}}
				>
					{drill.label}
				</button>
			{/each}
			<a class="secondary" href="/incidents">Incident lab</a>
			{#if resetConfirm}<span>Replace this sandbox save?</span><button
					class="secondary"
					onclick={reset}
				>
					Start fresh
				</button><button class="secondary" onclick={() => (resetConfirm = false)}>
					Keep world
				</button>{:else}<button class="secondary" onclick={() => (resetConfirm = true)}>
					<RotateCcw size={13} />New world
				</button>{/if}<button
				class="close"
				aria-label="Close settings"
				onclick={() => (settings = false)}
			>
				<X size={14} />
			</button>
		</section>{/if}
	<section class="product panel" aria-label="App launch dashboard">
		<div class="product-head">
			<div>
				<div class="micro">YOUR APP · {data.launched}/4 SERVICES LIVE</div>
				<h2>{data.product.name}</h2>
			</div>
			<div class="audience">
				<Users size={16} /><strong>{data.product.users.toLocaleString()}</strong><span>
					active users
				</span>
			</div>
		</div>
		<div class="launch-grid">
			{#each apps as module}<div class="module">
					<module.icon size={19} />
					<div>
						<strong>{services[module.key]}</strong><small>
							{data.product.live[module.key] ? 'Public release' : 'Beta traffic'}
						</small>
					</div>
					{#if data.product.live[module.key]}<span class="live-chip">
							<i class="led"></i> Live
						</span>{:else}<button
							class="secondary"
							disabled={!ready}
							aria-label={'Launch ' + services[module.key]}
							onclick={() => {
								sim.launch(module.key);
								commit();
							}}
						>
							Launch
						</button>{/if}
				</div>{/each}
		</div>
		<div class="growth">
			<progress
				aria-label="Audience goal"
				value={Math.min(data.product.users, audienceGoal)}
				max={audienceGoal}
			></progress><span>
				{data.product.achieved
					? '10,000-user launch milestone reached · Endless growth'
					: (data.product.change >= 0 ? '+' : '') +
						data.product.change.toLocaleString() +
						' users last wave · Goal 10,000'}
			</span>
		</div>
	</section>
	<section class="wave panel">
		<span class="waveicon"><InfinityIcon size={25} /></span>
		<div class="wave-name">
			<div class="micro">WAVE {String(data.wave).padStart(2, '0')} · FEATURED WORKLOAD</div>
			<h2>{data.current.name}</h2>
			<p>{data.current.detail}</p>
		</div>
		<div class="wave-clock">
			<div>
				<span><Clock3 size={12} />{clock(data.phase)} / 01:00</span><span>
					{running ? 'Running' : 'Paused'}
				</span>
			</div>
			<progress max="60" value={data.phase}></progress><small>Up next · {data.next.name}</small>
		</div>
		<div class="wave-buttons">
			{#if !running && !data.event}<button
					class="secondary"
					disabled={!ready}
					onclick={() => advance(1)}
				>
					Step 1s
				</button>{/if}
			<button
				aria-label="Change speed"
				class="secondary"
				onclick={() => (speed = speed === 1 ? 4 : speed === 4 ? 16 : 1)}
			>
				{speed}×
			</button><button class="secondary" disabled={!ready} onclick={nextWave}>
				<FastForward size={14} />Next wave
			</button>
		</div>
	</section>
	{#if data.event}<section class="fault-banner" role="status">
			<Radio size={17} />
			<div>
				<strong>{faultNames[data.event.kind]}</strong><span>
					{data.event.kind === 'storage-restart' || data.event.kind === 'shard-scaleout'
						? sim.condition(data.event.target)
						: data.event.label} · {data.event.end - data.time}s until recovery
					{#if data.event.link}
						· {data.capacity.ingressSlots} public slots · {data.capacity.count} click workers{/if}
				</span>
			</div>
			<button
				class="secondary"
				onclick={() => {
					running = false;
					advance(1);
				}}
			>
				Step 1s
			</button>{#if data.failedWire}<button
					class="secondary"
					onclick={() => {
						const pair = data.event?.link;
						if (pair)
							selected =
								data.board.nodes.find((n) => pair.includes(n.id) && n.kind === 'router')?.id ??
								pair[0];
					}}
				>
					Inspect link
				</button>{/if}
		</section>{/if}
	<div class="yard">
		<section class="panel map-panel">
			<div class="panel-title">
				<Workflow size={16} />
				<h2>Shared factory</h2>
				<span class="nodecount">
					{data.board.nodes.length} nodes · {data.board.links.length} links
				</span>
			</div>
			<div class="palette">
				{#each ['router', 'app', 'balance', 'cache', 'replica', 'primary'] as k}<button
						class:armed={placing === k}
						onclick={() => build(k as Kind)}
					>
						<Plus size={11} />{machines[k as Kind].name}
					</button>{/each}
			</div>
			<MapView
				board={data.board}
				downLink={data.failedWire ? data.failedWire[0] + '>' + data.failedWire[1] : null}
				{sim}
				{revision}
				paused={!running}
				{placing}
				editable={true}
				inspect={(n) => {
					selected = n.id;
					placing = null;
				}}
				{put}
				{connect}
				{move}
				cancel={() => (placing = null)}
			/>
			<div class="mapfoot">
				<span>
					<i class="led" class:orange={!!data.event}></i>{data.event
						? faultNames[data.event.kind] +
							' · ' +
							data.event.label +
							' · recovery in ' +
							(data.event.end - data.time) +
							's'
						: data.incidents
							? 'Network online · Incident monitoring active'
							: 'Network online · Incidents off'}
				</span><span>{clock(data.time)} uptime</span>
			</div>
			{#if node}<aside class="inspector">
					<div class="panel-title">
						<Settings2 size={15} />
						<h2>Inspector</h2>
						<button
							class="close smallclose"
							aria-label="Close inspector"
							onclick={() => (selected = '')}
						>
							<X size={15} />
						</button>
					</div>
					<div class="inspect-body">
						<img src={'/machines/' + machineArt(node.kind) + '.png'} alt="" />
						<h3>{node.label}</h3>
						{#if node.kind === 'primary' || node.kind === 'replica'}<button
								class="secondary"
								onclick={() => node && bench.inspect('pool', node.id)}
							>
								Inspect pool
							</button>{/if}
						<p>{machines[node.kind].desc}</p>
						{#if !['client', 'counter', 'report'].includes(node.kind)}<div class="resize">
								<button
									class="secondary"
									aria-label="Reduce size"
									disabled={node.level <= 1}
									onclick={() => node && resize(node.id, -1)}
								>
									−
								</button><span>Size {node.level}</span><button
									class="secondary"
									aria-label="Increase size"
									disabled={node.level >= 4}
									onclick={() => node && resize(node.id, 1)}
								>
									+
								</button>
							</div>{/if}
						{#each [{ kind: 'client', key: 'externalAuthority' as const, label: 'Independent DNS authority · $5/hr' }, { kind: 'router', key: 'independentTransit' as const, label: 'Independent transit · $7/hr' }, { kind: 'counter', key: 'splitRouting' as const, label: 'Split shard routing into two cells · $6/hr' }] as option}
							{#if node.kind === option.kind}<label class="checkrow">
									<input
										type="checkbox"
										checked={!!node[option.key]}
										onchange={(e) => {
											const target = sim.state.board.nodes.find((n) => n.id === selected);
											if (target) target[option.key] = e.currentTarget.checked;
											commit();
										}}
									/>{option.label}
								</label>{/if}
						{/each}{#if node.kind === 'balance'}<label class="checkrow">
								<input
									type="checkbox"
									checked={node.healthChecks !== false}
									onchange={() => node && toggleChecks(node.id)}
								/>Route around offline servers
							</label>{/if}
						{#if ['cache', 'replica', 'app'].includes(node.kind)}<label class="checkrow">
								<input
									type="checkbox"
									checked={data.board.authorPrimary}
									onchange={(e) => {
										sim.state.board.authorPrimary = e.currentTarget.checked;
										commit();
									}}
								/>Author reads use primary
							</label>{/if}
						{#if node.kind === 'replica'}<label class="range">
								Public replica share · {data.board.replicaShare}%<input
									type="range"
									min="0"
									max="100"
									step="5"
									value={data.board.replicaShare}
									oninput={(e) => {
										sim.state.board.replicaShare = +e.currentTarget.value;
										commit();
									}}
								/>
							</label>{/if}
						<div class="micro connections">CONNECTIONS</div>
						{#each data.board.links.filter((pair) => pair.includes(selected)) as [a, b, wireId]}<div
								class="wire-row"
							>
								<span>
									{a === selected ? '→' : '←'}
									{data.board.nodes.find((n) => n.id === (a === selected ? b : a))?.label}
									{#if data.failedWire?.[0] === a && data.failedWire?.[1] === b}<b
											class="down-label"
										>
											DOWN
										</b>{/if}
								</span>{#if wireId}<button
										class="secondary"
										onclick={() => bench.inspect('wire', wireId!)}
									>
										Inspect link
									</button>{/if}<button
									aria-label="Disconnect"
									onclick={() => {
										sim.disconnect(a, b);
										commit();
									}}
								>
									<X size={12} />
								</button>
							</div>{/each}
						{#if !['client', 'counter', 'report'].includes(node.kind)}<button
								class="remove"
								onclick={() => node && remove(node.id)}
							>
								<Trash2 size={12} />Remove machine
							</button>{/if}
					</div>
				</aside>{/if}
		</section>
		<section class="panel dispatch">
			<div class="panel-title">
				<Server size={16} />
				<h2>Compute allocation</h2>
			</div>
			<div class="dispatch-body">
				<div class="capacity">
					<strong>{data.capacity.total}</strong><span>online worker slots</span>
				</div>
				<div class="capacity-bar">
					{#each [{ n: data.capacity.web, c: '#9dc9a8' }, { n: data.capacity.video, c: '#e6a772' }, { n: data.capacity.count, c: '#9bbbe1' }] as part}{#if part.n}<i
								style:flex-grow={part.n}
								style:background={part.c}
							></i>{/if}{/each}
				</div>
				<div class="alloc">
					<b><i class="dot green"></i>Web requests</b><span>{data.capacity.web} available</span>
				</div>
				{#each [{ key: 'video' as const, label: 'Video renders', value: data.videoSlots, actual: data.capacity.video }, { key: 'count' as const, label: 'Click counting', value: data.pipeline.workers, actual: data.capacity.count }] as group}
					<div class="alloc">
						<b><i class={'dot ' + group.key}></i>{group.label}</b>
						<div class="stepper">
							<button
								aria-label={'Fewer ' + group.label}
								disabled={group.value === 0}
								onclick={() => workers(group.key, -1)}
							>
								−
							</button><span>{group.value}</span><button
								aria-label={'More ' + group.label}
								disabled={group.value === 32}
								onclick={() => workers(group.key, 1)}
							>
								+
							</button>
						</div>
					</div>
					{#if group.actual < group.value}<small class="limited">
							Only {group.actual} slots available
						</small>{/if}{/each}
				<p>
					Each connected app size adds one slot. Counters reserve first, renders second. Web
					requests use the rest.
				</p>
				<div class="lease">
					<span>Factory lease</span><strong>${data.lease}<small> / hr</small></strong>
				</div>
			</div>
		</section>
	</div>
	<div class="services">
		<section class="panel">
			<div class="panel-title">
				<Activity size={16} />
				<h2>Publishing &amp; catalog</h2>
			</div>
			<div class="service-body">
				<div class="reading">
					<strong>{ratio(data.lastServed, data.lastWeb)}</strong><span>served this second</span>
				</div>
				<div class="webplot">
					<Plot values={data.trend} high={Math.max(40, ...data.trend)} large />
				</div>
				<div class="line">
					<span>Served this wave</span><b>{data.since.served} / {data.since.web}</b>
				</div>
				<div class="line">
					<span>Marketplace reads</span><b>{data.since.shopServed} / {data.since.shopReads}</b>
				</div>
				<div class="line">
					<span>Fresh author rereads</span><b>{data.since.fresh} / {data.since.authors}</b>
				</div>
				<p>
					Every eight served reads generate an ad click. Saturated machines miss the read deadline.
				</p>
			</div>
		</section>
		<section class="panel">
			<div class="panel-title">
				<Film size={16} />
				<h2>Render queue</h2>
			</div>
			<div class="service-body">
				<div class="reading"><strong>{data.pending}</strong><span>unfinished jobs</span></div>
				<div class="line">
					<span>Current uploads playable</span><b>
						{data.since.timelyPreviews} / {data.since.uploads}
					</b>
				</div>
				<div class="line">
					<span>Delivered this wave</span><b>{data.since.previews} previews · {data.since.hd} HD</b>
				</div>
				<label>
					Scheduling<select
						value={data.policy}
						onchange={(e) => {
							sim.state.policy = e.currentTarget.value as Policy;
							commit();
						}}
					>
						{#each ['Arrival order', 'Previews first', 'HD first'] as p}<option>{p}</option>{/each}
					</select>
				</label>{#if data.openingChecked}<p>
						At opening · {data.openingPreviews}/8 previews and {data.openingHd}/8 HD.
					</p>{/if}{#if data.total.refused}<p>
						{data.total.refused} uploads could not enter the render queue.
					</p>{/if}
			</div>
		</section>
		<section class="panel">
			<div class="panel-title">
				<GitBranch size={16} />
				<h2>Click accounting</h2>
			</div>
			<div class="service-body">
				<div class="reading">
					<strong>{data.backlog}</strong><span>accepted clicks awaiting count</span>
				</div>
				<div class="line">
					<span>{linkVisitor.name} · redirects on arrival</span><b>
						{ratio(data.since.accepted, data.since.clicks)}
					</b>
				</div>
				<div class="line">
					<span>{advertiser.name} · current wave settled</span><b>
						{data.since.timelyClicks} / {data.since.clicks}
					</b>
				</div>
				<div class="line"><span>Worker destination</span><b>{data.reportingPath}</b></div>
				<div class="line">
					<span>Total delivered this wave</span><b>{data.since.counted} clicks</b>
				</div>
				<label>
					Acknowledge<select
						value={data.pipeline.mode}
						onchange={(e) => {
							sim.state.pipeline.mode = e.currentTarget.value as 'buffered' | 'inline';
							commit();
						}}
					>
						<option value="buffered">After durable enqueue</option><option value="inline">
							After counting
						</option>
					</select>
				</label>
				{#if data.pipeline.mode === 'buffered'}<label>
						Buffer<select
							value={data.pipeline.buffer}
							onchange={(e) => {
								sim.state.pipeline.buffer = +e.currentTarget.value;
								commit();
							}}
						>
							{#each [40, 80, 160, 240] as n}<option value={n}>{n} events</option>{/each}
						</select>
					</label>{/if}<label class="mirror">
					<input
						type="checkbox"
						checked={data.pipeline.mirror}
						onchange={(e) => {
							sim.setMirror(e.currentTarget.checked);
							commit();
						}}
					/>Mirror the reporting store
				</label>
			</div>
		</section>
	</div>
	<Operations
		bind:this={bench}
		{sim}
		{revision}
		{commit}
		step={() => {
			running = false;
			advance(1);
		}}
	/>
	<div class="ledger">
		<section class="panel">
			<div class="panel-title">
				<Layers3 size={16} />
				<h2>Wave history</h2>
			</div>
			<div class="journal">
				{#each data.recent as r}<div class="entry">
						<time>W{r.wave}</time><span>{r.name}</span><small>
							{ratio(r.served, r.reads)} reads · {r.previews} previews · {r.counted} counted · {r.lateDelivered}
							delivered late for W{r.wave}
						</small>
					</div>{:else}<p>
						The first report arrives at 01:00. Unfinished work carries into the next wave.
					</p>{/each}
			</div>
		</section>
		<section class="panel">
			<div class="panel-title">
				<Radio size={16} />
				<h2>Operations log</h2>
			</div>
			<div class="journal">
				{#each data.log as item}<div class="entry">
						<time>{clock(item.time)}</time><span>{item.text}</span>
					</div>{/each}
			</div>
		</section>
	</div>
	<footer>
		<span>
			<i class="led"></i>{saveFailed
				? 'Browser storage unavailable'
				: 'Sandbox saved on this device'}
		</span><span>Factorio meets system design</span>
	</footer>
</main>
{#if msg}<div class="toast" role="status"><Check size={14} />{msg}</div>{/if}

<style>
	.product {
		padding: 14px 16px;
		margin-bottom: 12px;
	}
	.product-head,
	.audience,
	.module,
	.growth,
	.fault-banner {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.product-head {
		justify-content: space-between;
	}
	.product h2 {
		font-size: 20px;
		letter-spacing: -0.6px;
		margin-top: 4px;
	}
	.audience strong {
		font: 600 20px var(--mono);
	}
	.audience span,
	.growth span {
		font-size: 11px;
		color: var(--muted);
	}
	.audience {
		color: #b6d3bb;
	}
	.launch-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		margin-top: 11px;
	}
	.module {
		padding: 9px 10px;
		background: #293032;
		border: 1px solid #3c4846;
		border-radius: 4px;
		color: #bbcfbf;
	}
	.module strong,
	.module small {
		display: block;
	}
	.module strong {
		color: var(--ink);
		font-size: 12px;
	}
	.module small,
	.live-chip {
		font: 9px var(--mono);
		color: var(--muted);
	}
	.module small {
		margin-top: 3px;
	}
	.module button,
	.live-chip {
		margin-left: auto;
	}
	.module button {
		height: 25px;
		padding: 0 8px;
		font-size: 10px;
	}
	.growth {
		margin-top: 9px;
	}
	.growth progress {
		accent-color: #9ebca6;
		width: 100px;
		height: 6px;
	}
	.fault-banner {
		background: #382d29;
		border: 1px solid #805a4e;
		border-left: 3px solid #e59378;
		border-radius: 5px;
		padding: 9px 12px;
		color: #edb0a0;
		margin-bottom: 12px;
	}
	.fault-banner strong,
	.fault-banner span {
		display: block;
	}
	.fault-banner span {
		color: #dbcac2;
		font-size: 12px;
		margin-top: 3px;
	}
	.fault-banner button {
		margin-left: auto;
	}
	.down-label {
		color: #efae9e;
		font: 9px var(--mono);
	}
	.app-name {
		background: var(--base);
		color: var(--ink);
		border: 1px solid var(--edge);
		padding: 5px;
		width: 130px;
	}
	@media (max-width: 760px) {
		.launch-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.module {
			padding: 5px;
		}
		.product {
			padding: 10px;
		}
		.audience {
			flex-wrap: wrap;
			gap: 4px;
		}
		.growth span {
			font-size: 10px;
		}
	}

	.webplot {
		height: 35px;
	}
	.exit {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		color: var(--muted);
		font-size: 13px;
	}
	.exit:hover {
		color: var(--orange);
	}
	.wave,
	.controls,
	.wave-buttons,
	.capacity,
	.alloc,
	.lease,
	.reading,
	.line,
	.entry,
	.service-body label {
		display: flex;
		align-items: center;
	}
	.wave {
		padding: 14px 17px;
		gap: 15px;
		margin-bottom: 15px;
		border-left: 3px solid #d79c6f;
		background: #272d2d;
	}
	.waveicon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: 1px solid #655044;
		color: var(--orange);
		background: #3c342e;
		border-radius: 5px;
	}
	.wave-name {
		flex: 1;
	}
	.wave h2 {
		font-size: 19px;
		letter-spacing: -0.5px;
		margin: 3px 0;
	}
	.wave-name p,
	.dispatch-body p,
	.service-body p,
	.journal p {
		color: var(--muted);
		font-size: 12px;
		line-height: 1.5;
	}
	.wave-clock {
		width: clamp(135px, 21vw, 330px);
	}
	.wave-clock > div {
		display: flex;
		justify-content: space-between;
		font: 10px var(--mono);
		color: #b6c2bb;
	}
	.wave-clock span:first-child {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.wave-clock progress {
		width: 100%;
		height: 6px;
		accent-color: #e9ab76;
	}
	.wave-clock small {
		font-size: 11px;
		color: var(--muted);
	}
	.wave-buttons {
		gap: 6px;
	}
	.controls {
		padding: 12px 15px;
		gap: 18px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	.controls label,
	.controls > span {
		font-size: 12px;
	}
	.controls .close {
		margin-left: auto;
	}
	.yard {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 265px;
		gap: 14px;
	}
	.map-panel {
		height: clamp(385px, 49vh, 550px);
	}
	.palette {
		display: flex;
		gap: 5px;
		padding: 6px 12px;
		background: #21282b;
		border-bottom: 1px solid var(--edge);
		flex-wrap: wrap;
	}
	.palette button {
		display: flex;
		align-items: center;
		gap: 3px;
		border-radius: 3px;
		padding: 4px 7px;
		color: #b7c3bf;
		background: #2a3335;
		font-size: 10px;
		border: 1px solid #414c4b;
	}
	.palette button:hover,
	.palette button.armed {
		border-color: #af8d6b;
		color: #f0c39c;
	}
	.map-panel .mapfoot {
		height: auto;
		min-height: 28px;
		flex-wrap: wrap;
	}
	.inspector {
		top: 44px;
		z-index: 4;
	}
	.dispatch-body,
	.service-body {
		padding: 15px;
	}
	.capacity {
		gap: 8px;
		align-items: baseline;
	}
	.capacity strong,
	.reading strong {
		font: 600 27px var(--mono);
		letter-spacing: -1.5px;
	}
	.capacity span,
	.reading span {
		color: var(--muted);
		font-size: 12px;
	}
	.capacity-bar {
		display: flex;
		gap: 2px;
		height: 6px;
		border-radius: 2px;
		overflow: hidden;
		background: #383e3f;
		margin: 8px 0 15px;
	}
	.alloc,
	.lease,
	.line {
		justify-content: space-between;
		gap: 6px;
	}
	.alloc,
	.line {
		min-height: 34px;
		border-bottom: 1px solid var(--edge);
	}
	.alloc b {
		font-weight: 500;
		display: flex;
		gap: 7px;
		align-items: center;
		font-size: 12px;
	}
	.alloc > span,
	.limited {
		font: 10px var(--mono);
		color: var(--muted);
	}
	.dot {
		width: 6px;
		height: 6px;
		border-radius: 2px;
	}
	.green {
		background: #9dc9a8;
	}
	.video {
		background: #e6a772;
	}
	.count {
		background: #9bbbe1;
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.stepper button {
		background: #323b3e;
		color: var(--ink);
		border: 1px solid #45514f;
		width: 23px;
		height: 23px;
		border-radius: 3px;
	}
	.stepper span {
		min-width: 15px;
		text-align: center;
		font: 12px var(--mono);
	}
	.limited {
		color: var(--orange);
	}
	.dispatch-body p,
	.service-body p {
		margin-top: 13px;
	}
	.lease {
		margin-top: 20px;
		border-top: 1px solid var(--edge);
		padding-top: 12px;
	}
	.lease span,
	.line span {
		font-size: 12px;
		color: var(--muted);
	}
	.lease strong {
		font: 17px var(--mono);
	}
	.lease small {
		font: 10px var(--mono);
		color: var(--muted);
	}
	.services,
	.ledger {
		display: grid;
		gap: 14px;
		margin-top: 14px;
	}
	.services {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.ledger {
		grid-template-columns: 1.1fr 1fr;
	}
	.reading {
		gap: 8px;
		align-items: baseline;
		margin-bottom: 8px;
	}
	.line b {
		font: 11px var(--mono);
	}
	.service-body label {
		margin-top: 9px;
		justify-content: space-between;
		gap: 5px;
		font-size: 12px;
		color: #c4cfcb;
	}
	select {
		border: 1px solid #495450;
		color: var(--ink);
		background: #30393a;
		padding: 5px 7px;
		border-radius: 4px;
		font-size: 11px;
	}
	.service-body .mirror {
		justify-content: start;
	}
	input {
		accent-color: var(--orange);
	}
	.journal {
		padding: 7px 14px;
		max-height: 155px;
		overflow: auto;
	}
	.journal p {
		margin: 6px 0;
	}
	.entry {
		gap: 8px;
		min-height: 28px;
		border-bottom: 1px solid #343d40;
		font-size: 11px;
	}
	.entry:last-child {
		border: 0;
	}
	.entry time,
	.entry small {
		font: 9px var(--mono);
		color: #a2b1ae;
	}
	.entry small {
		margin-left: auto;
	}
	.entry time {
		color: #ddb38d;
	}
	@media (max-width: 900px) {
		.yard {
			grid-template-columns: minmax(0, 1fr) 210px;
		}
		.dispatch-body,
		.service-body {
			padding: 10px;
		}
		.wave {
			gap: 10px;
		}
		.wave-clock {
			width: 145px;
		}
		.reading {
			flex-wrap: wrap;
		}
	}
	@media (max-width: 700px) {
		.exit {
			margin-left: auto;
		}
		.mast .saved {
			display: none;
		}
		.wave {
			flex-wrap: wrap;
			padding: 10px;
		}
		.wave-name {
			min-width: 70%;
		}
		.wave-clock {
			flex: 1;
		}
		.wave-buttons .secondary {
			padding: 0 7px;
		}
		.yard,
		.services,
		.ledger {
			grid-template-columns: 1fr;
			gap: 9px;
		}
		.map-panel {
			height: auto;
		}
		.palette {
			padding: 5px;
			gap: 3px;
		}
		.palette button {
			font-size: 9px;
			padding: 3px 5px;
		}
		.controls {
			gap: 9px;
		}
		.wave-name p {
			font-size: 11px;
		}
		.ledger,
		.services {
			margin-top: 9px;
		}
		.capacity-bar {
			margin: 5px 0;
		}
		.lease {
			margin-top: 10px;
		}
		.wave-icon {
			width: 30px;
		}
		.entry {
			flex-wrap: wrap;
		}
		.dispatch-body {
			padding: 12px 15px;
		}
	}
</style>
