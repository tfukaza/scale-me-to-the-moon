<script lang="ts">
	import { identifyInstallations } from '$lib/factory/topology';
	import { advanceSeconds } from '$lib/factory/clock';
	import { onMount } from 'svelte';
	import {
		Infinity as InfinityIcon,
		Activity,
		ArrowRight,
		ArrowUpRight,
		BookOpen,
		Boxes,
		Cable,
		ChartNoAxesCombined,
		Check,
		ChevronRight,
		Clock3,
		Coins,
		Database,
		FastForward,
		FileText,
		Layers3,
		Maximize2,
		MemoryStick,
		MousePointer2,
		Network,
		Pause,
		Play,
		Plus,
		Server,
		ShieldCheck,
		SlidersHorizontal,
		Terminal,
		Timer,
		Trash2,
		Undo2,
		Workflow,
		X,
	} from 'lucide-svelte';
	import MapView from '$lib/factory/Map.svelte';
	import Plot from '$lib/factory/Plot.svelte';
	import StressResults from '$lib/factory/StressResults.svelte';
	import { clickReward } from '$lib/factory/clickstream';
	import { testFactory, type ForecastResult } from '$lib/factory/stress';
	import IncidentPanel from '$lib/factory/IncidentPanel.svelte';
	import { drills, newSeed } from '$lib/factory/incidents';
	import { Factory } from '$lib/factory/engine';
	import {
		offers,
		starter,
		place,
		copyBoard,
		hourly,
		link,
		machines,
		type Machine,
		type Kind,
		type Offer,
		type Board,
	} from '$lib/factory/topology';
	import type { Trace } from '$lib/factory/workload';
	import './factory.css';
	const lib = [
		{ kind: 'router', icon: Network, color: '#90bfad' },
		{ kind: 'balance', icon: Network, color: '#90bfad' },
		{ kind: 'app', icon: Server, color: '#e5ac7f' },
		{ kind: 'cache', icon: MemoryStick, color: '#c4a1cd' },
		{ kind: 'primary', icon: Database, color: '#97b7d5' },
		{ kind: 'replica', icon: Layers3, color: '#aca1d2' },
	] as const;
	let offer = $state<Offer>(offers[0]),
		board = $state<Board>(starter());
	let live = $state.raw(new Factory(copyBoard(starter()), offers[0]));
	let sim = $state.raw<Factory>(new Factory(starter(), offers[0])),
		rev = $state(0),
		paused = $state(false),
		speed = $state(1);
	let modal = $state(''),
		selected = $state(''),
		placing = $state<Kind | null>(null),
		toast = $state(''),
		trace = $state<Trace | null>(null);
	let tried = $state<Record<string, number>>({}),
		won = $state<string[]>([]),
		last = $state<number | null>(null);
	let clickWin = $state(false);
	let batch = $state.raw<ForecastResult[]>([]);
	function stress() {
		batch = testFactory(board, offer, forecastSeed);
		modal = 'stress';
	}
	function replaySeed(seed: number) {
		seeds[offer.id] = seed;
		save();
		startTrial();
	}
	let seeds = $state<Record<string, number>>({});
	const forecastSeed = $derived(seeds[offer.id] ?? 7143);
	const scoreKey = $derived(offer.hazard ? offer.id + '@' + forecastSeed : offer.id);
	function reroll() {
		seeds[offer.id] = newSeed();
		save();
	}
	let draft = $state('');
	let chart = $state<'rate' | 'latency'>('rate'),
		fullscreen = $state(false),
		eventFilter = $state('All events'),
		historyOpen = $state(false);
	let liveUndo: Board[] = [];
	let branchEdited = $state(false);
	let undo: Board[] = [];
	let undoCount = $state(0),
		toastTimer: ReturnType<typeof setTimeout>;
	const selectedNode = $derived(board.nodes.find((n) => n.id === selected));
	const trial = $derived(sim.trial);
	const metrics = $derived.by(() => {
		rev;
		return {
			rate: sim.lastRate,
			p95: sim.p95,
			served: sim.served,
			cost: hourly(board),
			history: sim.history.slice(),
			logs: sim.events.slice(),
			traces: sim.traces.slice(),
			time: sim.time,
			result: sim.result(),
			queue: selectedNode ? sim.queue(selectedNode) : 0,
			customer: sim.lastCustomer,
			pending: sim.pendingCustomer,
		};
	});
	const clock = (t: number) =>
		String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
	function notify(msg: string) {
		toast = msg;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 3500);
	}
	function save() {
		try {
			localStorage.setItem(
				'moon-factory-v2',
				JSON.stringify({ board: live.board, offer: offer.id, tried, won, seeds }),
			);
		} catch {
			/* Storage can be unavailable in private browsing. */
		}
	}
	function remember() {
		undo.push(copyBoard(board));
		if (undo.length > 25) undo.shift();
		undoCount = undo.length;
	}
	function changed(msg?: string) {
		if (trial) {
			sim.board = board;
			branchEdited = true;
		} else live.board = board;
		rev++;
		save();
		if (msg) {
			sim.note('BUILD', msg);
			notify(msg);
		}
	}
	function revert() {
		const b = undo.pop();
		if (!b) return;
		board = b;
		undoCount = undo.length;
		selected = '';
		changed('Previous layout restored.');
	}
	function warm() {
		live = new Factory(board, offer);
		for (let i = 0; i < 22; i++) live.tick();
		sim = live;
		rev++;
	}
	function equip(k: Kind) {
		if (!sim.active) return;
		const db = board.nodes.find((n) => n.kind === 'primary');
		if (k === 'primary' && db) {
			selected = db.id;
			placing = null;
			return;
		}
		placing = placing === k ? null : k;
		selected = '';
	}
	function add(x: number, y: number) {
		if (!placing || !sim.active) return;
		remember();
		const n = place(board, placing, x, y);
		placing = null;
		if (n) changed(n.label + ' placed and wired.');
	}
	function wire(a: string, b: string) {
		if (!sim.active) return;
		const src = board.nodes.find((n) => n.id === a),
			dst = board.nodes.find((n) => n.id === b);
		if (!src || !dst) return;
		if (board.links.some(([x, y]) => x === a && y === b)) {
			notify('These machines are already connected.');
			return;
		}
		remember();
		if (link(board, src, dst)) changed(src.label + ' connected to ' + dst.label + '.');
		else {
			undo.pop();
			undoCount = undo.length;
			notify('These input and output types are incompatible.');
		}
	}
	function unlink(a: string, b: string) {
		remember();
		board.links = board.links.filter(([x, y]) => x !== a || y !== b);
		changed('Connection removed.');
	}
	function move(id: string, x: number, y: number) {
		const n = board.nodes.find((n) => n.id === id);
		if (n) {
			n.x = x;
			n.y = y;
			save();
		}
	}
	function resize(n: Machine, amount: number) {
		if (!sim.active) return;
		remember();
		n.level = Math.max(1, Math.min(4, n.level + amount));
		changed(n.label + ' capacity updated.');
	}
	function remove(n: Machine) {
		remember();
		board.nodes = board.nodes.filter((m) => m.id !== n.id);
		board.links = board.links.filter(([a, b]) => a !== n.id && b !== n.id);
		selected = '';
		changed(n.label + ' removed.');
	}
	function startTrial() {
		if (!trial) {
			liveUndo = undo;
			undo = [];
			undoCount = 0;
			board = copyBoard(live.board);
		}
		branchEdited = false;
		modal = '';
		placing = null;
		selected = '';
		last = tried[scoreKey] ?? null;
		sim = new Factory(board, offer, true, forecastSeed);
		paused = false;
		rev++;
		sim.note('FORECAST', 'Peak demand begins at 00:15.');
	}
	function finish() {
		if (branchEdited) {
			modal = 'report';
			return;
		}
		const r = sim.result();
		tried[scoreKey] = r.score;
		if (r.passed && !won.includes(offer.id)) won = [...won, offer.id];
		save();
		modal = 'report';
	}
	function advance(n: number) {
		advanceSeconds(sim, n);
		rev++;
		if (sim.trial && !sim.active && modal !== 'report') finish();
	}
	function back(apply = false) {
		if (apply) {
			liveUndo.push(copyBoard(live.board));
			live.board = copyBoard(board);
			live.note('BUILD', 'Trial design deployed to the live service.');
		}
		board = live.board;
		undo = liveUndo;
		undoCount = undo.length;
		branchEdited = false;
		sim = live;
		paused = false;
		selected = '';
		placing = null;
		modal = '';
		rev++;
		save();
	}
	function useOffer(o: Offer) {
		if (trial) back();
		offer = o;
		if (o.hazard && seeds[o.id] === undefined) seeds[o.id] = newSeed();
		modal = '';
		selected = '';
		placing = null;
		warm();
		save();
		notify(o.name + ' workload loaded.');
	}
	function openTrace(t: Trace | null) {
		if (t) {
			trace = t;
			modal = 'trace';
		}
	}
	function close() {
		if (modal === 'report') back();
		else if (modal === 'trace' && trial && !sim.active) modal = 'report';
		else modal = '';
	}
	function focusDialog(node: HTMLElement) {
		const previous = document.activeElement;
		node.querySelector('button')?.focus();
		function trap(e: KeyboardEvent) {
			if (e.key !== 'Tab') return;
			const items = node.querySelectorAll<HTMLElement>(
				'button:enabled,a[href],input:enabled,select:enabled',
			);
			if (!items.length) return;
			if (e.shiftKey && document.activeElement === items[0]) {
				e.preventDefault();
				items[items.length - 1].focus();
			}
			if (!e.shiftKey && document.activeElement === items[items.length - 1]) {
				e.preventDefault();
				items[0].focus();
			}
		}
		node.addEventListener('keydown', trap);
		return {
			destroy() {
				node.removeEventListener('keydown', trap);
				if (previous instanceof HTMLElement) previous.focus();
			},
		};
	}
	function showGuide() {
		modal = 'guide';
	}
	function customer(kind: Trace['kind']) {
		sim.customer(kind, kind === 'edit' ? draft : undefined);
		paused = false;
		advance(1);
		if (kind === 'edit') draft = '';
	}
	onMount(() => {
		try {
			clickWin = JSON.parse(localStorage.getItem('moon-clickstream-v1') ?? 'null')?.won === true;
			const data = JSON.parse(localStorage.getItem('moon-factory-v2') ?? 'null');
			if (
				data?.board?.nodes?.some((n: Machine) => n.kind === 'client') &&
				Array.isArray(data.board.links)
			) {
				board = data.board;
				identifyInstallations(board);
				offer = offers.find((o) => o.id === data.offer) ?? offers[0];
				tried = data.tried ?? {};
				won = data.won ?? [];
				seeds = data.seeds ?? {};
			}
		} catch {
			/* Start a new workshop for an unreadable save. */
		}
		const query = new URLSearchParams(window.location.search);
		const requested = offers.find((o) => o.id === query.get('contract'));
		if (requested) offer = requested;
		if (offer.hazard && seeds[offer.id] === undefined) seeds[offer.id] = newSeed();
		if (query.get('desk') === 'contracts') modal = 'contracts';
		if (requested || query.has('desk'))
			window.history.replaceState(null, '', window.location.pathname);
		warm();
		save();
		const timer = setInterval(() => {
			if (!paused && sim.active) advance(speed);
		}, 1000);
		const keys = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				if (modal) close();
				else if (selected) selected = '';
				else if (placing) placing = null;
				else fullscreen = false;
			}
			if (
				e.code === 'Space' &&
				!modal &&
				!(
					e.target instanceof HTMLInputElement ||
					e.target instanceof HTMLButtonElement ||
					e.target instanceof HTMLSelectElement
				)
			) {
				e.preventDefault();
				paused = !paused;
			}
		};
		window.addEventListener('keydown', keys);
		return () => {
			clearInterval(timer);
			clearTimeout(toastTimer);
			window.removeEventListener('keydown', keys);
		};
	});
</script>

<svelte:head>
	<title>Scale Me to the Moon · Factory workspace</title><meta
		name="description"
		content="Build a backend factory and test it against real traffic contracts."
	/>
</svelte:head>
<header class="mast" inert={!!modal}>
	<a class="brand" href="/" aria-label="Scale Me to the Moon home">
		<img src="/machines/mark.png" alt="" /><strong>Scale Me to the Moon</strong>
	</a>
	<div class="nav">
		<button
			class:active={modal !== 'contracts' && modal !== 'guide'}
			onclick={() => {
				if (modal) close();
			}}
		>
			<Workflow size={15} /> Workspace
		</button><button class:active={modal === 'contracts'} onclick={() => (modal = 'contracts')}>
			<FileText size={15} /> Contracts
		</button><a class="sandbox-nav" href="/sandbox"><InfinityIcon size={16} /> Sandbox</a><button
			class:active={modal === 'guide'}
			onclick={showGuide}
		>
			<BookOpen size={15} /> Field guide
		</button>
	</div>
	<div class="saved"><span class="led"></span> SYSTEM ONLINE</div>
</header>
<main inert={!!modal}>
	<div class="intro">
		<div>
			<div class="eyebrow">
				<span class="bar"></span> CONTRACT {offer.number}<span class="slash">/</span><span>
					{offer.client.toUpperCase()}
				</span>
			</div>
			<h1>{offer.name}</h1>
			<p>{offer.description}</p>
		</div>
		<div class="intro-actions">
			<button class="secondary" onclick={() => (modal = 'brief')}>
				<FileText size={15} /> Contract brief
			</button><button
				class="primary"
				onclick={() => (trial ? (sim.active ? advance(60) : (modal = 'report')) : startTrial())}
			>
				{#if trial}<FastForward size={15} />{sim.active
						? 'Finish trial'
						: 'Trial report'}{:else}<Play size={14} fill="currentColor" /> Run trial{/if}
			</button>
		</div>
	</div>
	{#if offer.hazard}<IncidentPanel
			hazard={offer.hazard}
			incident={sim.incident}
			time={metrics.time}
			seed={forecastSeed}
			{reroll}
			{stress}
			skip={(n) => {
				paused = true;
				advance(n);
			}}
		/>{/if}
	<div class="metrics">
		{#each [{ name: 'Request rate', icon: Activity, value: metrics.rate, unit: 'req/s', key: 'rate' as const, color: '#9dcaa9', low: 10, high: Math.max(40, metrics.rate) }, { name: 'P95 latency', icon: Timer, value: metrics.p95, unit: 'ms', key: 'latency' as const, color: '#e6b581', low: 0, high: Math.max(75, metrics.p95) }, { name: 'Success rate', icon: ShieldCheck, value: metrics.served.toFixed(1), unit: '%', key: 'success' as const, color: '#96b7d2', low: 75, high: 102 }, { name: 'Infrastructure cost', icon: Coins, value: '$' + metrics.cost, unit: '/ hr', key: 'cost' as const, color: '#b6a4cb', low: 0, high: offer.budget }] as m}
			<div class="metric">
				<div class="metric-name"><m.icon size={14} color={m.color} />{m.name}</div>
				<div class="mrow">
					<strong>{m.value}</strong><span>{m.unit}</span>
					<div class="spark">
						<Plot
							values={metrics.history.map((h) => h[m.key])}
							color={m.color}
							low={m.low}
							high={m.high}
						/>
					</div>
				</div>
			</div>
		{/each}
	</div>
	<div class="construction" class:expanded={fullscreen}>
		<section class="panel library">
			<div class="panel-title">
				<Boxes size={16} />
				<h2>Build menu</h2>
			</div>
			<div class="lib-inner">
				<div class="micro">COMPONENTS</div>
				{#each lib as item}
					<button
						class="build-item"
						class:armed={placing === item.kind}
						disabled={!sim.active}
						onclick={() => equip(item.kind)}
						aria-label={'Build or configure ' + machines[item.kind].name}
					>
						<span class="iconbox" style:--acc={item.color}>
							<item.icon size={19} strokeWidth={1.6} />
						</span><span>
							<strong>{machines[item.kind].name}</strong><small>
								${machines[item.kind].price} / hr
							</small>
						</span><Plus class="add-icon" size={13} />
					</button>
				{/each}
			</div>
			<div class="build-foot">
				<MousePointer2 size={13} /><span>
					Select a component, then click the canvas to place it.
				</span>
			</div>
		</section>
		<section class="panel map-panel">
			<div class="panel-title topology-title">
				<Workflow size={16} />
				<h2>Network topology</h2>
				<span class="nodecount">
					{board.nodes.length} nodes <b>·</b>
					{board.links.length} links
				</span>
				<div class="playback">
					<button
						title={paused ? 'Resume' : 'Pause'}
						aria-label={paused ? 'Resume' : 'Pause'}
						onclick={() => (paused = !paused)}
					>
						{#if paused}<Play size={13} />{:else}<Pause size={13} />{/if}
					</button><button
						title="Change simulation speed"
						onclick={() => (speed = speed === 1 ? 2 : speed === 2 ? 4 : 1)}
					>
						{speed}×
					</button><span></span><button
						title="Expand canvas"
						aria-label="Expand canvas"
						onclick={() => (fullscreen = !fullscreen)}
					>
						<Maximize2 size={14} />
					</button>
				</div>
			</div>
			<MapView
				{board}
				{sim}
				revision={rev}
				{paused}
				{placing}
				editable={sim.active}
				inspect={(n) => {
					selected = n.id;
					placing = null;
				}}
				put={add}
				connect={wire}
				{move}
				cancel={() => (placing = null)}
			/>
			<div class="mapfoot">
				<span>
					<i class="led" class:orange={paused || trial}></i>{trial
						? 'Contract trial'
						: paused
							? 'Simulation paused'
							: 'Simulation running'}
				</span><span>
					<Clock3 size={11} />{clock(metrics.time)}{trial ? ' / 01:00' : ''}
				</span><button disabled={!undoCount || !sim.active} onclick={revert}>
					<Undo2 size={12} /> Undo
				</button>
			</div>
			{#if selectedNode}
				<aside class="inspector">
					<div class="panel-title">
						<SlidersHorizontal size={15} />
						<h2>Inspector</h2>
						<button
							class="close smallclose"
							aria-label="Close inspector"
							onclick={() => (selected = '')}
						>
							<X size={16} />
						</button>
					</div>
					<div class="inspect-body">
						<img src={'/machines/' + selectedNode.kind + '.png'} alt="" />
						<h3>{selectedNode.label}</h3>
						<p>{machines[selectedNode.kind].desc}</p>
						{#if selectedNode.kind === 'balance'}<label class="checkrow">
								<input
									type="checkbox"
									checked={selectedNode.healthChecks !== false}
									disabled={!sim.active}
									onchange={(e) => {
										if (selectedNode) {
											selectedNode.healthChecks = e.currentTarget.checked;
											changed('Load balancer health checks updated.');
										}
									}}
								/> Route around offline servers
							</label>{/if}
						<div class="data-line">
							<span>Capacity</span><b>
								{machines[selectedNode.kind].capacity * selectedNode.level}/s
							</b>
						</div>
						<div class="data-line"><span>Waiting</span><b>{metrics.queue} requests</b></div>
						{#if selectedNode.kind !== 'client'}<div class="data-line">
								<span>Lease</span><b>
									${machines[selectedNode.kind].price * selectedNode.level}/hr
								</b>
							</div>
							<div class="resize">
								<button
									class="secondary"
									disabled={!sim.active || selectedNode.level <= 1}
									onclick={() => selectedNode && resize(selectedNode, -1)}
								>
									−
								</button><span>Size {selectedNode.level}</span><button
									class="secondary"
									disabled={!sim.active || selectedNode.level >= 4}
									onclick={() => selectedNode && resize(selectedNode, 1)}
								>
									+
								</button>
							</div>{/if}
						{#if ['replica', 'cache', 'app'].includes(selectedNode.kind)}<label class="checkrow">
								<input
									type="checkbox"
									disabled={!sim.active}
									checked={board.authorPrimary}
									onchange={(e) => {
										board.authorPrimary = e.currentTarget.checked;
										changed('Author routing updated.');
									}}
								/> Author reads use primary
							</label>{/if}
						{#if selectedNode.kind === 'replica'}<label class="range">
								Public reads to replicas <b>{board.replicaShare}%</b><input
									type="range"
									min="0"
									max="100"
									step="5"
									disabled={!sim.active}
									value={board.replicaShare}
									oninput={(e) => {
										board.replicaShare = Number(e.currentTarget.value);
										changed();
									}}
								/>
							</label>{/if}
						{#if selectedNode.kind === 'client'}<button
								class="secondary"
								disabled={trial}
								onclick={() => {
									modal = 'customer';
									if (!sim.lastCustomer) customer('read');
								}}
							>
								Open customer view <ArrowUpRight size={13} />
							</button>{/if}
						<div class="micro connections">CONNECTIONS</div>
						{#each board.links.filter((v) => v.includes(selected)) as [a, b]}<div class="wire-row">
								<span>
									{a === selected ? '→' : '←'}
									{board.nodes.find((n) => n.id === (a === selected ? b : a))?.label}
								</span><button
									title="Remove connection"
									aria-label="Remove connection"
									disabled={!sim.active}
									onclick={() => unlink(a, b)}
								>
									<X size={12} />
								</button>
							</div>{:else}<p>No connections</p>{/each}
						{#if selectedNode.kind !== 'client'}<button
								class="remove"
								disabled={!sim.active}
								onclick={() => selectedNode && remove(selectedNode)}
							>
								<Trash2 size={12} /> Remove machine
							</button>{/if}
					</div>
				</aside>
			{/if}
		</section>
	</div>
	<div class="monitor">
		<section class="panel tele">
			<div class="panel-title">
				<ChartNoAxesCombined size={16} />
				<h2>Traffic monitor</h2>
				<div class="tabs">
					<button class:tabon={chart === 'rate'} onclick={() => (chart = 'rate')}>
						Requests
					</button><button class:tabon={chart === 'latency'} onclick={() => (chart = 'latency')}>
						Latency
					</button>
				</div>
			</div>
			<div class="plot-wrap">
				<div class="chart-axis">
					<span>
						{chart === 'rate'
							? Math.max(40, ...metrics.history.map((x) => x.rate))
							: Math.max(80, ...metrics.history.map((x) => x.latency))}
					</span><span>0</span>
				</div>
				<div class="chart">
					<Plot
						values={metrics.history.map((h) => h[chart])}
						high={chart === 'rate'
							? Math.max(40, ...metrics.history.map((x) => x.rate))
							: Math.max(80, ...metrics.history.map((x) => x.latency))}
						color={chart === 'rate' ? '#9ac7a6' : '#e7af7a'}
						large
					/>
				</div>
			</div>
			<div class="chart-caption">
				<span>{clock(Math.max(0, metrics.time - metrics.history.length))}</span><span>
					{chart === 'rate' ? 'REQUESTS / SEC' : 'LATENCY / MS'}
				</span><span>{clock(metrics.time)}</span>
			</div>
		</section>
		<section class="panel logs">
			<div class="panel-title">
				<Terminal size={16} />
				<h2>Event log</h2>
				<button
					class="subtle"
					onclick={() => {
						historyOpen = false;
						modal = 'events';
					}}
				>
					View all <ArrowUpRight size={13} />
				</button>
			</div>
			<div class="logs-body">
				{#each metrics.logs.slice(0, 3) as e}<div class="logrow">
						<time>{clock(e.time)}</time><b
							class:amber={['BUILD', 'SURGE', 'WRITE', 'INCIDENT'].includes(e.tag)}
						>
							{e.tag}
						</b><span>{e.text}</span>
					</div>{/each}
			</div>
		</section>
	</div>
	<footer>
		<span><span class="led"></span> Local workspace</span><span>Factorio meets system design</span>
	</footer>
</main>
{#if toast}<div class="toast" role="status"><Check size={14} />{toast}</div>{/if}
{#if modal}
	<div class="scrim">
		<button class="backdrop" aria-label="Close dialog" onclick={close}></button>
		<div
			class="dialog"
			use:focusDialog
			role="dialog"
			aria-modal="true"
			aria-label={modal === 'brief' ? 'Contract brief' : modal}
		>
			<div class="dialog-top">
				<span class="eyebrow">
					<span class="bar"></span>
					{modal === 'report'
						? 'TRIAL RESULTS'
						: modal === 'trace'
							? 'REQUEST INSPECTION'
							: modal === 'events'
								? 'OBSERVABILITY'
								: modal === 'guide'
									? 'OPERATOR MANUAL'
									: 'CONTRACT DESK'}
				</span><button class="close" aria-label="Close" onclick={close}><X size={19} /></button>
			</div>
			{#if modal === 'contracts'}<h2>Contracts</h2>
				<p>
					Choose a workload for your current factory. Contract earnings total ${offers.reduce(
						(total, o) => total + (won.includes(o.id) ? o.reward : 0),
						clickWin ? clickReward : 0,
					)}.
				</p>
				<a href="/incidents" class="offer">
					<span class="offericon"><Activity size={23} /></span><span>
						<small>Incident lab</small><strong>Real-world outage scenarios</strong><em>
							News feeds, file storage and click aggregation
						</em>
					</span><ChevronRight size={16} />
				</a>
				<a href="/sandbox" class="offer">
					<span class="offericon"><InfinityIcon size={23} /></span><span>
						<small>Free play</small><strong>Endless sandbox</strong><em>
							Grow an everything app across all six workloads
						</em>
					</span><ChevronRight size={16} />
				</a>
				{#each offers as o}{#if o.number === '04'}<a href="/video" class="offer">
							<span class="offericon"><Play size={22} /></span><span>
								<small>Moonlight Festival · Contract 03</small><strong>Premiere night</strong><em>
									Video processing · 8 uploads
								</em>
							</span><ChevronRight size={16} />
						</a>{/if}<button class="offer" onclick={() => useOffer(o)}>
						<span class="offericon"><FileText size={23} /></span><span>
							<small>{o.client} · Contract {o.number}</small><strong>{o.name}</strong><em>
								{o.hazard ? 'Advanced · ' + drills[o.hazard].name + ' · ' : ''}{o.peak} req/s peak · ${o.budget}/hr
								budget
							</em>
						</span><span class="offerstate">
							{won.includes(o.id) ? 'Fulfilled' : offer.id === o.id ? 'Current' : ''}
						</span><ChevronRight size={16} />
					</button>{/each}
				<a href="/clickstream" class="offer">
					<span class="offericon"><Workflow size={23} /></span><span>
						<small>Apogee Ads · Contract 06</small><strong>Clickstream relay</strong><em>
							Advanced · Durable queues and sink outages
						</em>
					</span><span class="offerstate">{clickWin ? 'Fulfilled' : ''}</span><ChevronRight
						size={16}
					/>
				</a>
			{:else if modal === 'stress'}<StressResults
					rows={batch}
					metric="on time"
					replay={replaySeed}
				/>{:else if modal === 'brief'}<h2>{offer.name}</h2>
				<p>{offer.description}</p>
				<div class="briefbox">
					<div class="micro">TRAFFIC FORECAST</div>
					<div class="forecast">
						<span>0–15s<strong>Baseline</strong></span><span>
							15–45s<strong>{offer.peak} req/s peak</strong>
						</span><span>45–60s<strong>Recovery</strong></span>
					</div>
				</div>
				{#if offer.hazard}<div class="briefbox">
						<div class="micro">INCIDENT FORECAST · SEED {forecastSeed}</div>
						<p>
							{drills[offer.hazard].detail} The incident starts between 00:19 and 00:31 and lasts {drills[
								offer.hazard
							].duration} seconds.
						</p>
					</div>{/if}
				<h3>Customer promises</h3>
				<ul class="facts">
					<li><Timer size={16} />Serve 95% of public reads within 200 ms.</li>
					{#if offer.hazard}<li>
							<Activity size={16} />Meet that same deadline for 95% of reads arriving during the
							incident.
						</li>{/if}
					<li><ShieldCheck size={16} />Authors see every edit on their next read.</li>
					<li><Coins size={16} />Keep infrastructure at or below ${offer.budget}/hr.</li>
				</ul>
				<div class="data-line"><span>First fulfillment bonus</span><b>${offer.reward}</b></div>
				<p>
					{offer.mix} Each trial starts with a cold cache and repeats the same traffic.
				</p>
				<button
					class="primary"
					onclick={() => {
						modal = '';
						if (!trial) startTrial();
					}}
				>
					<Play size={14} />{trial ? 'Return to trial' : 'Run trial'}
				</button>
			{:else if modal === 'report'}<h2>
					{branchEdited
						? 'Trial design changed'
						: metrics.result.passed
							? 'Contract fulfilled'
							: 'Trial complete'}
				</h2>
				<p>
					{branchEdited
						? 'Replay this layout against the full forecast to qualify for the contract.'
						: metrics.result.passed
							? offer.client + ' accepted this design. Contract value $' + offer.reward + '.'
							: offer.client + ' needs a design that meets its service promises.'}
				</p>
				<div class="reportrows">
					<div>
						<span>Reads within 200 ms</span><strong class:pass={metrics.result.score >= 95}>
							{metrics.result.score.toFixed(1)}% <small>/ 95%</small>
						</strong>
					</div>
					{#if sim.incident}<div>
							<span>On time during incident</span><strong
								class:pass={metrics.result.incidentScore >= 95}
							>
								{metrics.result.incidentScore.toFixed(1)}% <small>/ 95%</small>
							</strong>
						</div>{/if}
					<div>
						<span>Fresh author rereads</span><strong
							class:pass={sim.stale === 0 && sim.authorReads >= 2}
						>
							{sim.authorReads - sim.stale} <small>/ 2</small>
						</strong>
					</div>
					<div>
						<span>Infrastructure lease</span><strong class:pass={metrics.cost <= offer.budget}>
							${metrics.cost} <small>/ ${offer.budget} per hr</small>
						</strong>
					</div>
				</div>
				{#if sim.incident}<div class="briefbox">
						<div class="micro">
							{drills[sim.incident.kind].name.toUpperCase()} · SEED {sim.incident.seed}
						</div>
						<p>
							{sim.incident.label} · {clock(sim.incident.start)}–{clock(sim.incident.end)}. {sim
								.impact.onTime} of {sim.impact.reads} reads arriving in this window met their deadline.
						</p>
						<button
							class="secondary"
							disabled={!sim.incidentExample}
							onclick={() => openTrace(sim.incidentExample)}
						>
							Inspect incident request
						</button>
					</div>{/if}
				{#if last !== null}<p>
						Previous trial served {last.toFixed(1)}% of reads within the deadline.
					</p>{/if}
				<div class="actionrow">
					<button class="secondary" disabled={!sim.worst} onclick={() => openTrace(sim.worst)}>
						Inspect slowest read <ArrowRight size={14} />
					</button><button
						class="secondary"
						disabled={!sim.lastAuthor}
						onclick={() => openTrace(sim.lastAuthor)}
					>
						Author trace
					</button>
				</div>
				<div class="actionrow">
					{#if branchEdited}<button class="primary" onclick={startTrial}>
							Replay this design
						</button>{/if}
					{#if JSON.stringify(board) !== JSON.stringify(live.board)}<button
							class="secondary"
							onclick={() => back(true)}
						>
							Deploy design · ${metrics.cost}/hr
						</button>{/if}
					<button class="secondary" onclick={() => back()}>
						Return to workspace
					</button>{#if metrics.result.passed && !branchEdited}<button
							class="secondary"
							onclick={() => {
								back();
								modal = 'contracts';
							}}
						>
							Choose contract
						</button>{/if}
				</div>
			{:else if modal === 'trace' && trace}<h2>Request #{trace.id}</h2>
				<p>
					{trace.kind === 'author'
						? 'Author reread'
						: trace.kind === 'edit'
							? 'Save record'
							: 'Open record'} · Key {trace.key} · {trace.ms} ms
				</p>
				<div class="trace-card">
					{#each trace.steps as s, i}<div>
							<small>{String(i + 1).padStart(2, '0')}</small><b>{s.name}</b><span>
								{s.wait} ms waiting
							</span>
						</div>{/each}
				</div>
				<div class="briefbox">
					{trace.ok
						? 'Returned record v' + trace.version
						: (trace.failure ?? 'Request failed before reaching storage.')}{trace.kind === 'author'
						? ' · Author expected v' + trace.expected
						: ''}
				</div>
				<button
					class="secondary"
					onclick={() => (modal = trial && !sim.active ? 'report' : 'events')}
				>
					Back to {trial && !sim.active ? 'results' : 'events'}
				</button>
			{:else if modal === 'events'}<h2>Event log</h2>
				<div class="actionrow">
					<button
						class="secondary"
						class:current={!historyOpen}
						onclick={() => (historyOpen = false)}
					>
						Events
					</button><button
						class="secondary"
						class:current={historyOpen}
						onclick={() => (historyOpen = true)}
					>
						Request traces
					</button>
					{#if !historyOpen}<select bind:value={eventFilter}>
							<option>All events</option><option>TRAFFIC</option><option>BUILD</option><option>
								AUTHOR
							</option><option>WRITE</option><option>INCIDENT</option><option>RECOVERY</option>
						</select>{/if}
				</div>
				<div class="event-list">
					{#if historyOpen}{#each metrics.traces as t}<button onclick={() => openTrace(t)}>
								<time>#{t.id}</time><b>{t.kind}</b><span>
									{t.ms} ms · record v{t.version}
								</span><ChevronRight size={13} />
							</button>{/each}{:else}{#each metrics.logs.filter((e) => eventFilter === 'All events' || e.tag === eventFilter) as e}<div
								class="logrow"
							>
								<time>{clock(e.time)}</time><b>{e.tag}</b><span>{e.text}</span>{#if e.trace}<button
										onclick={() => openTrace(e.trace ?? null)}
									>
										Trace
									</button>{/if}
							</div>{:else}<p>No matching events yet.</p>{/each}{/if}
				</div>
			{:else if modal === 'customer'}<h2>Customer view</h2>
				<p>{offer.client} · Featured record</p>
				<div class="briefbox">
					{#if metrics.pending}<span class="micro">
							REQUEST IN FLIGHT
						</span>{:else if metrics.customer?.ok}<div class="micro">
							PUBLISHED RECORD · V{metrics.customer.version}
						</div>
						<h3 class="headline">{metrics.customer.headline}</h3>
						<p>
							{metrics.customer.kind === 'author' ? 'Author reread' : 'Visitor read'} · {metrics
								.customer.ms} ms
						</p>{:else}<p>This request could not reach storage.</p>{/if}
				</div>
				<div class="actionrow">
					<button class="secondary" disabled={metrics.pending} onclick={() => customer('read')}>
						Read as visitor
					</button><button
						class="secondary"
						disabled={metrics.pending}
						onclick={() => customer('author')}
					>
						Read as author
					</button><button
						class="secondary"
						disabled={!metrics.customer}
						onclick={() => openTrace(metrics.customer)}
					>
						Trace
					</button>
				</div>
				<form
					class="customer-edit"
					onsubmit={(e) => {
						e.preventDefault();
						if (draft.trim()) customer('edit');
					}}
				>
					<label for="headline">Edit the featured record</label><input
						id="headline"
						maxlength="100"
						bind:value={draft}
						placeholder="New headline or product name"
					/><button class="primary" disabled={!draft.trim() || metrics.pending}>
						Publish and reread
					</button>
				</form>
			{:else if modal === 'guide'}<h2>Field guide</h2>
				<p>Build a backend that keeps its promises under load.</p>
				<div class="guide-steps">
					<div>
						<MousePointer2 />
						<section>
							<h3>Build on the canvas</h3>
							<p>
								Pick a component and place it on open ground. Compatible neighbors connect
								automatically. Drag machines to organize your factory.
							</p>
						</section>
					</div>
					<div>
						<Cable />
						<section>
							<h3>Change the flow</h3>
							<p>
								Click a machine to resize it, change its policy, or disconnect a route. Use the
								cable tool to select a source and destination.
							</p>
						</section>
					</div>
					<div>
						<Activity />
						<section>
							<h3>Test your prediction</h3>
							<p>
								Run a one-minute trial with a repeatable surge. Compare deadlines, freshness, and
								lease cost. Inspect the slowest request to find its queue.
							</p>
						</section>
					</div>
				</div>
				<div class="actionrow">
					<a href="/guide" class="secondary">
						System design reference <ArrowUpRight size={13} />
					</a><a href="/classic" class="secondary">Original simulator <ArrowUpRight size={13} /></a>
				</div>
			{/if}
		</div>
	</div>
{/if}
