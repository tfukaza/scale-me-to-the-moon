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
	import '$lib/ui/theme.css';

	let canvas: HTMLCanvasElement;
	let app: Application | null = null;
	let renderer: GameRenderer | null = null;

	let served = $state(0);
	let active = $state(0);
	let avgLatency = $state(0);
	let timedOut = $state(0);
	let dropped = $state(0);
	let rps = $state(1);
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
		rps = val;
		if (renderer) renderer.sim.requestsPerSecond = val;
	}

	function onTimeScaleChange(scale: number) {
		timeScale = scale;
		if (renderer) renderer.timeScale = scale;
	}

	function handleRulesChange(nodeId: string, rules: RoutingRule[]) {
		if (!renderer) return;
		const node = renderer.sim.nodes.find((n) => n.id === nodeId);
		if (node) node.routingRules = rules;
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

		// Clean up previous renderer
		if (renderer) {
			renderer.destroy();
			renderer = null;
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
	}

	async function handleScenarioChange(id: string) {
		scenarioId = id;
		await loadScenario(id);
	}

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
			<span class="control-value">{rps.toFixed(1)} req/s</span>
		</label>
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
		onRulesChange={handleRulesChange}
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
		min-width: 72px;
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
