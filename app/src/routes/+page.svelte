<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { Application } from 'pixi.js';
	import { Simulation } from '$lib/game/simulation-v2';
	import { GameRenderer } from '$lib/renderer/renderer';
	import type { NodeStats, RoutingRule, Packet } from '$lib/game/types';
	import { SCENARIOS, getScenario } from '$lib/game/scenarios';
	import GameHUD from '$lib/ui/GameHUD.svelte';
	import NodePopup from '$lib/ui/NodePopup.svelte';
	import TimeControls from '$lib/ui/TimeControls.svelte';
	import PacketTooltip from '$lib/ui/PacketTooltip.svelte';
	import AdapterTooltip from '$lib/ui/AdapterTooltip.svelte';
	import ScenarioSelector from '$lib/ui/ScenarioSelector.svelte';
	import { MockBackend } from '$lib/agent-prototype/MockBackend';
	import { NetworkFrontend } from '$lib/agent-prototype/NetworkFrontend';
	import { RequestBridge } from '$lib/agent-prototype/bridge';
	import { AgentSimulation } from '$lib/agent-prototype/AgentSimulation';
	import { BLOG_SCENARIO } from '$lib/agent-prototype/scenario-blog';
	import { devBridge } from '$lib/dev/dev-bridge';
	import { logEvent } from '$lib/dev/event-log';
	import '$lib/ui/theme.css';

	let canvas: HTMLCanvasElement;
	let app: Application | null = null;
	let renderer: GameRenderer | null = null;

	// Agent system (instantiated only for scenarios with agentDriven: true).
	let agentSim: AgentSimulation | null = null;
	let agentBridge: RequestBridge | null = null;
	let agentFrontend: NetworkFrontend | null = null;
	let agentMockBackend: MockBackend | null = null;
	let agentTickCounter = $state(0);

	let served = $state(0);
	let active = $state(0);
	let avgLatency = $state(0);
	let timedOut = $state(0);
	let dropped = $state(0);
	let rps = $state(1);
	let generatedRps = $state(0);
	let timeScale = $state(1);
	let scenarioId = $state('moonberry-pi');

	let selectedNodeId = $state<string | null>(null);

	// Popup state (double-click opens)
	let popupNodeId = $state<string | null>(null);
	let popupNode = $derived(
		popupNodeId && renderer ? renderer.sim.nodes.find((n) => n.id === popupNodeId) ?? null : null
	);
	let popupNodeStats = $derived<NodeStats | null>(
		popupNodeId && renderer ? renderer.sim.nodeStats.get(popupNodeId) ?? null : null
	);

	let clickedPacket = $state<Packet | null>(null);
	let clickedAdapterIp = $state<string | null>(null);
	let tooltipX = $state(0);
	let tooltipY = $state(0);

	let showAbout = $state(false);

	function onRpsChange(e: Event) {
		const val = parseFloat((e.target as HTMLInputElement).value);
		setTraffic(val);
	}

	/** Single source of truth for the TRAFFIC multiplier — drives both
	 * UserManager-based scenarios and agent-driven ones. The internet popup's
	 * mirror slider also calls this. */
	function setTraffic(val: number) {
		const prev = rps;
		rps = val;
		if (renderer) renderer.sim.requestsPerSecond = val;
		if (agentSim) agentSim.trafficMultiplier = val;
		logEvent('sim.traffic_changed', 'info', { prev, value: val });
	}

	function onTimeScaleChange(scale: number) {
		const prev = timeScale;
		timeScale = scale;
		if (renderer) renderer.timeScale = scale;
		logEvent('sim.time_scale_changed', 'info', { prev, value: scale });
	}

	function handleRulesChange(nodeId: string, rules: RoutingRule[]) {
		if (!renderer) return;
		const node = renderer.sim.nodes.find((n) => n.id === nodeId);
		if (node) node.routingRules = rules;
		// The GameNode's RoutingEngine holds its own reference to the rules
		// array (captured at construction). We must propagate the update so
		// subsequent matches see the new rules — otherwise edits like
		// thread-count changes silently no-op until the scenario reloads.
		const gameNode = renderer.sim.getGameNode(nodeId);
		if (gameNode && 'setRoutingRules' in gameNode && typeof gameNode.setRoutingRules === 'function') {
			gameNode.setRoutingRules(rules);
		}
	}

	function handleCpuSpeedChange(nodeId: string, vHz: number) {
		if (!renderer) return;
		const node = renderer.sim.nodes.find((n) => n.id === nodeId);
		if (node) node.cpuSpeed = vHz;
		const gameNode = renderer.sim.getGameNode(nodeId);
		if (gameNode && 'setCpuSpeed' in gameNode && typeof gameNode.setCpuSpeed === 'function') {
			gameNode.setCpuSpeed(vHz);
		}
	}

	function handleCoreCountChange(nodeId: string, cores: number) {
		if (!renderer) return;
		const node = renderer.sim.nodes.find((n) => n.id === nodeId);
		if (node) node.coreCount = cores;
		const gameNode = renderer.sim.getGameNode(nodeId);
		if (gameNode && 'setCoreCount' in gameNode && typeof gameNode.setCoreCount === 'function') {
			gameNode.setCoreCount(cores);
		}
	}

	function handleAdapterSpeedChange(edgeId: string, role: 'from' | 'to', speed: number) {
		renderer?.sim.setEdgeAdapterSpeed(edgeId, role, speed);
	}

	function handleAdapterBufferChange(edgeId: string, role: 'from' | 'to', bufferMax: number) {
		renderer?.sim.setEdgeAdapterBuffer(edgeId, role, bufferMax);
	}


	function handleCanvasClick() {
		clickedPacket = null;
		clickedAdapterIp = null;
	}

	function handleZoomToFit() {
		renderer?.zoomToFit();
	}

	function wireRenderer(r: GameRenderer) {
		r.onStats = (stats) => {
			served = stats.served;
			active = stats.active;
			avgLatency = stats.avgLatency;
			timedOut = stats.timedOut;
			dropped = stats.dropped;
			generatedRps = stats.currentGeneratedRps;
		};
		r.onNodeSelect = (nodeId) => {
			selectedNodeId = nodeId;
			clickedPacket = null;
			clickedAdapterIp = null;
		};
		r.onNodeDoubleClick = (nodeId) => {
			popupNodeId = nodeId;
			clickedPacket = null;
			clickedAdapterIp = null;
		};
		r.onPacketClick = (packet, sx, sy) => {
			clickedPacket = packet;
			clickedAdapterIp = null;
			tooltipX = sx;
			tooltipY = sy;
		};
		r.onAdapterClick = (ip, sx, sy) => {
			clickedAdapterIp = ip;
			clickedPacket = null;
			tooltipX = sx;
			tooltipY = sy;
		};
		r.timeScale = timeScale;
	}

	async function loadScenario(id: string) {
		if (!app) return;

		// Clean up previous renderer + agent system
		if (renderer) {
			renderer.destroy();
			renderer = null;
		}
		if (agentSim) {
			agentSim.dispose();
			agentSim = null;
			agentBridge = null;
			agentFrontend = null;
			agentMockBackend = null;
		}

		// Reset UI state
		selectedNodeId = null;
		popupNodeId = null;
		clickedPacket = null;
		clickedAdapterIp = null;
		served = 0; active = 0; avgLatency = 0; timedOut = 0; dropped = 0;

		const scenario = getScenario(id);
		rps = scenario.defaultRps;

		const sim = new Simulation(scenario);
		renderer = new GameRenderer(app, sim);
		wireRenderer(renderer);
		logEvent('sim.scenario_loaded', 'info', {
			scenarioId: scenario.id, agentDriven: !!scenario.agentDriven,
			nodeCount: scenario.nodes.length, edgeCount: scenario.edges.length,
		});

		// Spin up the agent system if this scenario is agent-driven. The
		// bridge wires itself to sim.onResponseArrival, so once renderer
		// starts ticking sim.update, agent requests start flowing.
		if (scenario.agentDriven) {
			agentMockBackend = new MockBackend();
			agentBridge = new RequestBridge(sim);
			agentFrontend = new NetworkFrontend(agentBridge, agentMockBackend);
			agentSim = new AgentSimulation(agentFrontend, BLOG_SCENARIO);
			// Apply the current TRAFFIC value to the freshly created agent sim
			// so the slider state survives a scenario reload.
			agentSim.trafficMultiplier = rps;
			renderer.onAgentTick = (dtMs) => {
				agentBridge?.advanceTime(dtMs);
				agentSim?.tick(dtMs / 1000);
				agentTickCounter++;
			};
		} else {
			renderer.onAgentTick = null;
		}
	}

	async function handleScenarioChange(id: string) {
		scenarioId = id;
		await loadScenario(id);
	}

	// Slow time to 10% while a node popup is open. Restore the user's chosen
	// timeScale on close. The user-facing TimeControls value is left untouched
	// so the original speed can come back exactly.
	//
	// Read both signals BEFORE any short-circuit return so Svelte's $effect
	// tracker registers them as dependencies — otherwise the effect runs
	// once at boot (when renderer is null), early-returns, and never
	// re-runs because no signals were actually read.
	$effect(() => {
		const popupOpen = popupNodeId !== null;
		const userScale = timeScale;
		// The internet popup hosts the agent dashboard — that's meant for
		// LIVE observation (watching agents transact in real time), so we
		// don't slow it down. All other popups (server, db, etc.) are
		// inspection surfaces and benefit from the 10% slow-mo.
		const isInternetPopup = popupNode?.type === 'internet';
		if (!renderer) return;
		renderer.timeScale = popupOpen && !isInternetPopup ? 0.1 : userScale;
	});

	onMount(async () => {
		app = new Application();
		await app.init({
			canvas,
			resizeTo: window,
			antialias: true,
			resolution: window.devicePixelRatio || 1,
			autoDensity: true,
		});

		await loadScenario(scenarioId);

		// Wire the dev bridge in dev mode only — connects to the local MCP
		// server (tools/mcp) so events stream out and Claude Code can drive
		// the sim via tool calls. Production builds tree-shake this.
		if (import.meta.env.DEV) {
			devBridge.registerCommand('set_traffic', (args) => {
				const value = Number(args.value);
				if (!Number.isFinite(value)) throw new Error('value must be a number');
				setTraffic(value);
				return { rps };
			});
			devBridge.registerCommand('set_time_scale', (args) => {
				const value = Number(args.value);
				if (!Number.isFinite(value)) throw new Error('value must be a number');
				onTimeScaleChange(value);
				return { timeScale };
			});
			devBridge.registerCommand('set_cpu_speed', (args) => {
				const nodeId = String(args.nodeId);
				const value = Number(args.value);
				handleCpuSpeedChange(nodeId, value);
				return { ok: true };
			});
			devBridge.registerCommand('set_core_count', (args) => {
				const nodeId = String(args.nodeId);
				const value = Number(args.value);
				handleCoreCountChange(nodeId, value);
				return { ok: true };
			});
			devBridge.registerCommand('reload_scenario', async (args) => {
				const id = typeof args.id === 'string' ? args.id : scenarioId;
				await handleScenarioChange(id);
				return { id: scenarioId };
			});
			devBridge.registerCommand('open_popup', (args) => {
				const nodeId = String(args.nodeId);
				popupNodeId = nodeId;
				return { popupNodeId };
			});
			devBridge.registerCommand('close_popup', () => {
				popupNodeId = null;
				return { popupNodeId: null };
			});
			devBridge.registerStateProvider(() => ({
				scenarioId,
				rps,
				generatedRps,
				timeScale,
				popupNodeId,
				served,
				active,
				avgLatency,
				timedOut,
				dropped,
				agents: agentSim?.agents.map((a) => ({
					id: a.id, role: a.role, phase: a.phase,
					satisfaction: a.satisfaction, currentAction: a.currentAction,
					historyLen: a.history.length,
					bloggerId: a.bloggerId, lastPostId: a.lastPostId,
					followedCount: a.followedBloggers.length,
				})) ?? [],
				agentNow: agentSim?.now ?? 0,
				agentTrafficMultiplier: agentSim?.trafficMultiplier ?? null,
				bridgePending: agentBridge?.pendingCount ?? 0,
				mockBackend: agentMockBackend ? {
					users: agentMockBackend.debug_users().length,
					bloggers: agentMockBackend.debug_bloggers().length,
					posts: agentMockBackend.debug_posts().length,
				} : null,
				server: (() => {
					const s = renderer?.sim.nodes.find((n) => n.type === 'server');
					if (!s) return null;
					const stats = renderer?.sim.nodeStats.get(s.id);
					return {
						id: s.id, cpuSpeed: s.cpuSpeed, coreCount: s.coreCount,
						maxStoreBytes: s.maxStoreBytes,
						storeUsed: stats?.storeUsedBytes, storeEntries: stats?.storeEntryCount,
						cpuUtilization: stats?.cpuUtilization, throughput: stats?.throughput,
						activeCoroutines: stats?.activeCoroutines, totalProcessed: stats?.totalProcessed,
						totalDropped: stats?.totalDropped,
					};
				})(),
			}));
			devBridge.start();
			logEvent('sim.dev_bridge_started', 'info', { port: 8765 });
		}
	});

	onDestroy(() => {
		renderer?.destroy();
		app?.destroy(true);
	});


</script>

<svelte:head>
	<title>Scale Me to the Moon</title>
</svelte:head>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<canvas bind:this={canvas} onclick={handleCanvasClick}></canvas>

<div class="top-bar">
	<ScenarioSelector scenarios={SCENARIOS} selected={scenarioId} onchange={handleScenarioChange} />
	<TimeControls {timeScale} onchange={onTimeScaleChange} />
	<div class="traffic-control">
		<label>
			<span class="control-label">TRAFFIC</span>
			<input type="range" min="0.1" max="50" step="0.1" value={rps} oninput={onRpsChange} />
			<span class="control-value">{rps.toFixed(1)}×</span>
		</label>
		<span class="traffic-actual" title="Measured request generation rate (avg over last 8s)">
			{generatedRps.toFixed(1)} req/s
		</span>
	</div>
	<button class="fit-btn" onclick={handleZoomToFit} title="Zoom to fit all nodes">FIT</button>
	<a href="/guide" class="guide-link" title="Open the guide">GUIDE</a>
	<button class="fit-btn" onclick={() => { showAbout = true; }} title="About this game">ABOUT</button>
</div>

{#if clickedPacket && renderer}
	<PacketTooltip packet={clickedPacket} edges={renderer.sim.edges} x={tooltipX} y={tooltipY} />
{/if}

{#if clickedAdapterIp && renderer}
	<AdapterTooltip ip={clickedAdapterIp} edges={renderer.sim.edges} x={tooltipX} y={tooltipY} />
{/if}

{#if popupNode && renderer}
	<NodePopup
		node={popupNode}
		nodes={renderer.sim.nodes}
		edges={renderer.sim.edges}
		nodeStats={popupNodeStats}
		sim={renderer.sim}
		agentSimContext={agentSim && agentFrontend && agentMockBackend ? {
			agentSim,
			frontend: agentFrontend,
			mockBackend: agentMockBackend,
			tickCounter: agentTickCounter,
			trafficMultiplier: rps,
			onTrafficChange: setTraffic,
			generatedRps,
		} : undefined}
		onRulesChange={handleRulesChange}
		onCpuSpeedChange={handleCpuSpeedChange}
		onCoreCountChange={handleCoreCountChange}
		onAdapterSpeedChange={handleAdapterSpeedChange}
		onAdapterBufferChange={handleAdapterBufferChange}
		onClose={() => { popupNodeId = null; }}
	/>
{/if}

<GameHUD {served} {active} {avgLatency} {timedOut} {dropped} />

{#if showAbout}
<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="about-overlay" onclick={() => { showAbout = false; }}>
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="about-modal" onclick={(e) => e.stopPropagation()}>
		<div class="about-logo">scale me<br/>to the moon</div>
		<div class="about-version">v0.1</div>
		<button class="about-close" onclick={() => { showAbout = false; }}>Close</button>
	</div>
</div>
{/if}

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		overflow: hidden;
		background: #ffffff;
	}

	canvas {
		display: block;
		width: 100vw;
		height: 100vh;
	}

	.top-bar {
		position: fixed;
		top: 16px;
		right: 16px;
		display: flex;
		gap: 8px;
		align-items: center;
		z-index: 10;
	}

	.traffic-control {
		display: flex;
		align-items: center;
		gap: 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 8px 16px;
	}

	.traffic-control label {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.control-label {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.control-value {
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--text-primary);
		min-width: 48px;
		text-align: right;
	}

	.traffic-actual {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
		padding-left: 12px;
		border-left: 1px solid var(--border);
		min-width: 78px;
		text-align: right;
	}

	input[type="range"] {
		width: 160px;
		accent-color: var(--primary);
	}

	.fit-btn, .guide-link {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 8px 16px;
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
		cursor: pointer;
		text-decoration: none;
	}

	.fit-btn:hover, .guide-link:hover {
		color: var(--text-primary);
		border-color: var(--text-dim);
	}

	.about-overlay {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.5);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 100;
	}

	.about-modal {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 48px 64px;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}

	.about-logo {
		font-family: var(--font-mono);
		font-size: 48px;
		font-weight: 400;
		letter-spacing: -0.03em;
		line-height: 1.1;
		color: var(--text-primary);
		text-align: center;
	}

	.about-version {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.about-close {
		margin-top: 16px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 8px 24px;
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
		cursor: pointer;
	}

	.about-close:hover {
		color: var(--text-primary);
		border-color: var(--text-dim);
	}
</style>
