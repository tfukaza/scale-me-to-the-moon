<script lang="ts">
	import '$lib/ui/theme.css';
	import { Application } from 'pixi.js';
	import {
		X, Cloud, DoorOpen, Server, Database, ShieldCheck,
		GitBranch, Zap, Layers, Settings, Globe,
		HardDrive, ArrowRightLeft, ChevronRight,
	} from 'lucide-svelte';
	import type { NodeDef, EdgeDef, NodeStats, RoutingRule } from '$lib/game/types';
	import { getNodeIps, getReachableTargets, DEFAULT_MAX_THREADS, DEFAULT_CORE_COUNT, ADAPTER_BUFFER_MAX } from '$lib/game/types';
	import { deriveProcessGraph } from '$lib/game/process-graph';
	import { hasCompute } from '$lib/game/nodes/guards';
	import { ProcessRenderer } from '$lib/renderer/process-renderer';
	import type { LiveTaskState, PipelineDef, ProcessGraph } from '$lib/renderer/process-renderer';
	import type { Simulation } from '$lib/game/simulation-v2';
	import type { AgentSimulation } from '$lib/agent-prototype/AgentSimulation';
	import type { AgentBackend } from '$lib/agent-prototype/agent-types';
	import type { MockBackend } from '$lib/agent-prototype/MockBackend';
	import AdapterCard from './AdapterCard.svelte';
	import ProcessCard from './ProcessCard.svelte';
	import AgentDashboard from './AgentDashboard.svelte';

	interface Props {
		node: NodeDef;
		nodes: NodeDef[];
		edges: EdgeDef[];
		nodeStats: NodeStats | null;
		sim: Simulation | null;
		onRulesChange: (nodeId: string, rules: RoutingRule[]) => void;
		onCpuSpeedChange?: (nodeId: string, vHz: number) => void;
		onCoreCountChange?: (nodeId: string, cores: number) => void;
		onAdapterSpeedChange?: (edgeId: string, role: 'from' | 'to', speed: number) => void;
		onAdapterBufferChange?: (edgeId: string, role: 'from' | 'to', bufferMax: number) => void;
		/** Agent system context, only present for agent-driven scenarios. */
		agentSimContext?: {
			agentSim: AgentSimulation;
			frontend: AgentBackend;
			mockBackend: MockBackend;
			tickCounter: number;
			/** Current TRAFFIC multiplier (top-bar value). */
			trafficMultiplier: number;
			/** Two-way binding back to the parent's slider state. */
			onTrafficChange: (value: number) => void;
			/** Empirically measured generated req/s. */
			generatedRps: number;
		};
		onClose: () => void;
	}

	let {
		node, nodes, edges, nodeStats, sim,
		onRulesChange, onCpuSpeedChange, onCoreCountChange, onAdapterSpeedChange, onAdapterBufferChange,
		agentSimContext, onClose,
	}: Props = $props();

	let isInternet = $derived(node.type === 'internet');
	let showAgentDashboard = $derived(isInternet && agentSimContext != null);

	const iconMap: Record<string, typeof Cloud> = {
		internet: Cloud, gateway: DoorOpen, server: Server, database: Database,
		firewall: ShieldCheck, loadbalancer: GitBranch, cache: Zap,
		queue: Layers, worker: Settings, cdn: Globe,
	};

	let isServer = $derived(node.type === 'server');

	let hasRules = $derived(
		node.type === 'server' || node.type === 'gateway' ||
		node.type === 'firewall' || node.type === 'loadbalancer' ||
		(node.routingRules != null && node.routingRules.length > 0)
	);

	let ips = $derived(getNodeIps(node.id, edges));
	let reachableTargets = $derived(getReachableTargets(node.id, nodes, edges));

	// Local mirror of the rule list. Svelte 5 props don't react to property
	// mutations on the parent's plain objects (the parent assigns
	// `node.routingRules = newArray`, but `node` is the same prop reference,
	// so any $derived that reads `node.routingRules` won't re-run). We keep
	// our own $state copy that the UI binds to, mutate it locally, and
	// propagate up via onRulesChange. See plan §"Risks".
	let localRules = $state<RoutingRule[]>(node.routingRules ?? []);
	let rules = $derived(localRules);

	/* Build adapter info from edges */
	interface AdapterInfo {
		edgeId: string;
		role: 'from' | 'to';
		ip: string;
		speed: number;
		bufferMax: number;
		connectedTo: string;
		sendDepth: number;
		recvDepth: number;
	}

	let adapters = $derived.by(() => {
		const result: AdapterInfo[] = [];
		for (const edge of edges) {
			if (edge.from === node.id) {
				const peer = nodes.find((n) => n.id === edge.to);
				result.push({
					edgeId: edge.id, role: 'from',
					ip: edge.fromAdapterIp, speed: edge.fromAdapterSpeed,
					bufferMax: edge.fromAdapterBufferMax ?? ADAPTER_BUFFER_MAX,
					connectedTo: peer?.label ?? edge.to, sendDepth: 0, recvDepth: 0,
				});
			}
			if (edge.to === node.id) {
				const peer = nodes.find((n) => n.id === edge.from);
				result.push({
					edgeId: edge.id, role: 'to',
					ip: edge.toAdapterIp, speed: edge.toAdapterSpeed,
					bufferMax: edge.toAdapterBufferMax ?? ADAPTER_BUFFER_MAX,
					connectedTo: peer?.label ?? edge.from, sendDepth: 0, recvDepth: 0,
				});
			}
		}
		return result;
	});

	/* ─── Process list for servers ─── */
	interface ProcessInfo {
		id: string;
		name: string;
		icon: typeof Server;
		type: 'handler' | 'database' | 'cron';
		/** For handlers: the associated routing rule index */
		ruleIndex?: number;
		/** For database: embedded store info */
		storeInfo?: string;
	}

	let processes = $derived.by((): ProcessInfo[] => {
		if (!isServer) return [];
		const result: ProcessInfo[] = [];

		// Each routing rule with purpose 'request' is a request handler process
		for (let i = 0; i < rules.length; i++) {
			const rule = rules[i];
			if (rule.match.purpose === 'request' || !rule.match.purpose) {
				const method = rule.match.httpMethod ?? 'ANY';
				const endpoint = rule.match.endpoint ?? '*';
				result.push({
					id: `handler-${i}`,
					name: `${method} ${endpoint}`,
					icon: ArrowRightLeft,
					type: 'handler',
					ruleIndex: i,
				});
			}
		}

		// If the server has an embedded data store, show it as a database process
		if (node.maxStoreBytes && node.maxStoreBytes > 0) {
			const used = nodeStats?.storeUsedBytes ?? 0;
			const max = nodeStats?.storeMaxBytes ?? node.maxStoreBytes;
			result.push({
				id: 'embedded-db',
				name: 'SQLite Database',
				icon: HardDrive,
				type: 'database',
				storeInfo: `${used}/${max}B · ${nodeStats?.storeEntryCount ?? 0} entries`,
			});
		}

		return result;
	});

	let selectedProcessId = $state<string | null>(null);
	let selectedProcess = $derived(processes.find((p) => p.id === selectedProcessId) ?? null);
	let selectedRule = $derived(
		selectedProcess?.ruleIndex != null ? rules[selectedProcess.ruleIndex] ?? null : null
	);

	/* ─── Rule editing ─── */
	let nextRuleId = 100;

	function handleRuleChange(index: number, updated: RoutingRule) {
		const newRules = localRules.map((r, i) => (i === index ? updated : r));
		localRules = newRules;
		onRulesChange(node.id, newRules);
	}

	function handleRuleDelete(index: number) {
		const newRules = localRules.filter((_, i) => i !== index);
		localRules = newRules;
		onRulesChange(node.id, newRules);
		selectedProcessId = null;
	}

	function handleAddRule() {
		const defaultTarget = reachableTargets[0]?.ip ?? '';
		const newRule: RoutingRule = {
			id: `rule-new-${nextRuleId++}`,
			match: { purpose: 'request' },
			action: { purpose: 'query', targetIp: defaultTarget },
		};
		const newRules = [...localRules, newRule];
		localRules = newRules;
		onRulesChange(node.id, newRules);
	}

	const MIN_THREADS = 1;
	const MAX_THREADS = 16;

	function handleThreadAdjust(delta: number) {
		if (selectedProcess?.ruleIndex == null || !selectedRule) return;
		const current = selectedRule.maxThreads ?? DEFAULT_MAX_THREADS;
		const next = Math.max(MIN_THREADS, Math.min(MAX_THREADS, current + delta));
		if (next === current) return;
		const updated: RoutingRule = { ...selectedRule, maxThreads: next };
		handleRuleChange(selectedProcess.ruleIndex, updated);
	}

	const MIN_CPU_SPEED = 1;
	const MAX_CPU_SPEED = 200;
	const MIN_CORES = 1;
	const MAX_CORES = 8;

	let localCpuSpeed = $state<number>(node.cpuSpeed ?? 50);
	let localCoreCount = $state<number>(node.coreCount ?? DEFAULT_CORE_COUNT);

	function handleCpuSpeedAdjust(delta: number) {
		const next = Math.max(MIN_CPU_SPEED, Math.min(MAX_CPU_SPEED, localCpuSpeed + delta));
		if (next === localCpuSpeed) return;
		localCpuSpeed = next;
		onCpuSpeedChange?.(node.id, next);
	}

	function handleCoreAdjust(delta: number) {
		const next = Math.max(MIN_CORES, Math.min(MAX_CORES, localCoreCount + delta));
		if (next === localCoreCount) return;
		localCoreCount = next;
		onCoreCountChange?.(node.id, next);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') onClose();
	}

	function handleOverlayClick(e: MouseEvent) {
		if (e.target === e.currentTarget) onClose();
	}

	/* ─── Process canvas mount + live-task pump ─── */

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let pixiApp: Application | null = null;
	let processRenderer: ProcessRenderer | null = null;
	let rafId: number | null = null;
	let pumpRuleByTrigger: Map<string, string> = new Map();

	$effect(() => {
		// Re-mount whenever the canvas element appears (it does once when the
		// popup opens for a server). The cleanup handler tears everything down
		// when the popup closes or the user switches to a different node.
		if (!isServer || !canvasEl) return;

		const canvas = canvasEl;
		let cancelled = false;
		const graph: ProcessGraph = deriveProcessGraph(node, edges);
		pumpRuleByTrigger = buildTriggerLookup(graph.pipelines);

		const setup = async () => {
			const app = new Application();
			await app.init({
				canvas,
				width: canvas.parentElement?.clientWidth ?? 800,
				height: canvas.parentElement?.clientHeight ?? 480,
				antialias: true,
				resolution: window.devicePixelRatio || 1,
				autoDensity: true,
				background: 0xffffff,
			});
			if (cancelled) {
				app.destroy(true);
				return;
			}
			pixiApp = app;
			processRenderer = new ProcessRenderer(app, graph);
			processRenderer.onNodeClick = (nodeId) => handleCanvasNodeClick(nodeId);
			startPump();
		};
		void setup();

		return () => {
			cancelled = true;
			stopPump();
			// Capture references and null out fields immediately so any
			// in-flight pump/ticker sees null and bails out before destroy.
			const rendererToDestroy = processRenderer;
			const appToDestroy = pixiApp;
			processRenderer = null;
			pixiApp = null;

			// Defer the actual destroy to the next microtask. PixiJS v8 has a
			// known bug where TexturePool.returnTexture crashes ("Cannot read
			// properties of undefined (reading 'push')") when Text textures
			// from multiple Applications (main canvas + popup canvas) are
			// returned to the shared singleton pool — the pool's per-dimension
			// stack hasn't been initialized for the dimensions our Text
			// produces. Two mitigations:
			//   1. `texture: false` — don't try to return textures to the pool
			//      at all. They leak briefly until GC, no crash.
			//   2. Wrap in try/catch — anything else that throws during teardown
			//      shouldn't take down the surrounding game canvas.
			queueMicrotask(() => {
				try { rendererToDestroy?.destroy(); } catch (e) { console.warn('renderer destroy', e); }
				try {
					// removeView: false — Svelte already detaches the canvas
					// when this component unmounts; asking PixiJS to do it
					// again races with the DOM mutation.
					appToDestroy?.destroy(false, { children: true, texture: false });
				} catch (e) { console.warn('pixi app destroy', e); }
			});
		};
	});

	function buildTriggerLookup(pipelines: PipelineDef[]): Map<string, string> {
		const m = new Map<string, string>();
		for (const p of pipelines) {
			m.set(`${p.trigger.httpMethod}|${p.trigger.endpoint}`, p.ruleId);
		}
		return m;
	}

	/**
	 * Translate a click on a canvas node into a side-panel selection. Trigger
	 * nodes carry the id pattern `<ruleId>__trigger`. Other node types are
	 * a no-op for now (Phase 2 will give them their own detail UIs).
	 */
	function handleCanvasNodeClick(nodeId: string) {
		const triggerSuffix = '__trigger';
		if (!nodeId.endsWith(triggerSuffix)) return;
		const ruleId = nodeId.slice(0, -triggerSuffix.length);
		const ruleIndex = rules.findIndex((r) => r.id === ruleId);
		if (ruleIndex < 0) return;
		const procId = `handler-${ruleIndex}`;
		selectedProcessId = procId;
	}

	function startPump() {
		const tick = () => {
			if (!processRenderer) return;
			const states: LiveTaskState[] = [];
			const gameNode = sim?.getGameNode(node.id);
			if (gameNode && hasCompute(gameNode)) {
				for (const task of gameNode.compute.allTasks) {
					const meta = task.packet.meta;
					const triggerKey = `${meta.httpMethod}|${meta.endpoint}`;
					const ruleId = pumpRuleByTrigger.get(triggerKey);
					if (!ruleId) continue;
					const progress = task.totalCost > 0
						? Math.max(0, Math.min(1, 1 - task.cyclesRemaining / task.totalCost))
						: 0;
					states.push({
						taskId: task.id,
						ruleId,
						segmentIndex: 0, // Phase 1: pipelines are single-segment
						progressInSegment: progress,
						phase: task.phase,
					});
				}
			}
			processRenderer.setLiveTasks(states);
			rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);
	}

	function stopPump() {
		if (rafId !== null) cancelAnimationFrame(rafId);
		rafId = null;
	}

	// No onDestroy needed — the $effect cleanup above runs on both dep
	// changes AND component unmount, and a duplicate cleanup path was
	// making it possible to double-destroy the PixiJS stage.
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="overlay" onclick={handleOverlayClick}>
	<div class="popup"
		class:popup--server={isServer}
		class:popup--wide={hasRules && !isServer && !showAgentDashboard}
		class:popup--internet={showAgentDashboard}
	>
		<!-- Header -->
		<div class="popup-header">
			<div class="popup-title">
				{#if iconMap[node.type]}
					{@const IconComponent = iconMap[node.type]}
					<IconComponent size={18} />
				{/if}
				<span>{node.label}</span>
				<span class="popup-type">{node.type}</span>
				{#if node.cpuSpeed}
					<span class="popup-badge">{node.cpuSpeed} vHz</span>
				{/if}
				{#if node.connectionMode}
					<span class="popup-badge">{node.connectionMode}</span>
				{/if}
			</div>
			<button class="popup-close" onclick={onClose}>
				<X size={16} />
			</button>
		</div>

		{#snippet adaptersAndStats()}
			{#if isServer}
				<div class="popup-section">
					<div class="section-label">HARDWARE</div>
					<div class="hardware-grid">
						<div class="hardware-row">
							<span class="hardware-label">vHz / core</span>
							<div class="hardware-controls">
								<button
									type="button" class="thread-btn"
									aria-label="Decrease CPU speed"
									onclick={() => handleCpuSpeedAdjust(-5)}
									disabled={localCpuSpeed <= MIN_CPU_SPEED}
								>−</button>
								<span class="hardware-value">{localCpuSpeed}</span>
								<button
									type="button" class="thread-btn"
									aria-label="Increase CPU speed"
									onclick={() => handleCpuSpeedAdjust(5)}
									disabled={localCpuSpeed >= MAX_CPU_SPEED}
								>+</button>
							</div>
						</div>
						<div class="hardware-row">
							<span class="hardware-label">cores</span>
							<div class="hardware-controls">
								<button
									type="button" class="thread-btn"
									aria-label="Decrease core count"
									onclick={() => handleCoreAdjust(-1)}
									disabled={localCoreCount <= MIN_CORES}
								>−</button>
								<span class="hardware-value">{localCoreCount}</span>
								<button
									type="button" class="thread-btn"
									aria-label="Increase core count"
									onclick={() => handleCoreAdjust(1)}
									disabled={localCoreCount >= MAX_CORES}
								>+</button>
							</div>
						</div>
					</div>
				</div>
			{/if}

			<div class="popup-section">
				<div class="section-label">ADAPTERS</div>
				{#if adapters.length > 0}
					<div class="adapter-list">
						{#each adapters as adapter (adapter.edgeId + ':' + adapter.role)}
							<AdapterCard
								ip={adapter.ip}
								speed={adapter.speed}
								bufferMax={adapter.bufferMax}
								connectedTo={adapter.connectedTo}
								sendDepth={adapter.sendDepth}
								recvDepth={adapter.recvDepth}
								onSpeedChange={
									onAdapterSpeedChange
										? (s) => onAdapterSpeedChange!(adapter.edgeId, adapter.role, s)
										: undefined
								}
								onBufferChange={
									onAdapterBufferChange
										? (b) => onAdapterBufferChange!(adapter.edgeId, adapter.role, b)
										: undefined
								}
							/>
						{/each}
					</div>
				{:else}
					<div class="empty-note">No adapters</div>
				{/if}
			</div>

			{#if nodeStats}
				<div class="popup-section">
					<div class="section-label">STATS</div>
					<div class="stats-grid">
						<div class="stat-item">
							<span class="stat-value">{nodeStats.queueDepth}/{nodeStats.maxQueue}</span>
							<span class="stat-label">Queue</span>
						</div>
						<div class="stat-item">
							<span class="stat-value">{nodeStats.throughput.toFixed(1)}/s</span>
							<span class="stat-label">Throughput</span>
						</div>
						<div class="stat-item">
							<span class="stat-value" class:stat-bad={nodeStats.totalDropped > 0}>{nodeStats.totalDropped}</span>
							<span class="stat-label">Dropped</span>
						</div>
						{#if nodeStats.cpuSpeedVHz > 0}
							<div class="stat-item">
								<span class="stat-value">{(nodeStats.cpuUtilization * 100).toFixed(0)}%</span>
								<span class="stat-label">CPU</span>
							</div>
						{/if}
						{#if nodeStats.storeMaxBytes > 0}
							<div class="stat-item">
								<span class="stat-value">{nodeStats.storeUsedBytes}/{nodeStats.storeMaxBytes}B</span>
								<span class="stat-label">Store</span>
							</div>
						{/if}
						{#if node.type === 'cache'}
							<div class="stat-item">
								<span class="stat-value">{(nodeStats.cacheHitRate * 100).toFixed(0)}%</span>
								<span class="stat-label">Hit Rate</span>
							</div>
						{/if}
					</div>
				</div>
			{/if}
		{/snippet}

		<!-- Body -->
		{#if isServer}
			<div class="popup-body popup-body--server-canvas">
				<!-- Top: adapters/stats rail | process pipeline canvas -->
				<div class="server-top">
					<div class="server-rail">
						{@render adaptersAndStats()}
					</div>
					<div class="server-canvas-wrap">
						<canvas bind:this={canvasEl} class="server-canvas"></canvas>
					</div>
				</div>

				<!-- Bottom: editor strip (process list | selected detail). -->
				<!-- Phase 2 will fold this into the canvas itself. -->
				<div class="server-editor">
					<div class="popup-col col-processes">
						<div class="popup-section">
							<div class="section-label">PROCESSES</div>
							<div class="process-list">
								{#each processes as proc}
									<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
									<div
										class="process-item"
										class:process-item--selected={selectedProcessId === proc.id}
										onclick={() => selectedProcessId = selectedProcessId === proc.id ? null : proc.id}
									>
										<svelte:component this={proc.icon} size={14} />
										<div class="process-info">
											<span class="process-name">{proc.name}</span>
											{#if proc.type === 'database' && proc.storeInfo}
												<span class="process-detail">{proc.storeInfo}</span>
											{:else if proc.type === 'handler'}
												<span class="process-detail">Request handler</span>
											{/if}
										</div>
										<ChevronRight size={12} class="process-chevron" />
									</div>
								{/each}
							</div>
							<button class="add-process-btn" onclick={handleAddRule}>+ Add Process</button>
						</div>
					</div>

					<div class="popup-col col-detail">
						{#if selectedProcess && selectedRule != null && selectedProcess.ruleIndex != null}
							<div class="popup-section">
								<div class="section-label">PROCESS DETAIL</div>
								<div class="detail-header">
									<span class="detail-name">{selectedProcess.name}</span>
								</div>
								<div class="detail-body">
									<div class="thread-adjuster">
										<div class="thread-label">THREADS</div>
										<div class="thread-controls">
											<button
												type="button"
												class="thread-btn"
												aria-label="Decrease threads"
												onclick={() => handleThreadAdjust(-1)}
												disabled={(selectedRule.maxThreads ?? DEFAULT_MAX_THREADS) <= MIN_THREADS}
											>−</button>
											<span class="thread-value">{selectedRule.maxThreads ?? DEFAULT_MAX_THREADS}</span>
											<button
												type="button"
												class="thread-btn"
												aria-label="Increase threads"
												onclick={() => handleThreadAdjust(1)}
												disabled={(selectedRule.maxThreads ?? DEFAULT_MAX_THREADS) >= MAX_THREADS}
											>+</button>
										</div>
										<div class="thread-hint">
											Concurrent in-flight requests for this process. Excess requests are dropped while the threads are full.
										</div>
									</div>
								</div>
							</div>
						{:else if selectedProcess && selectedProcess.type === 'database'}
							<div class="popup-section">
								<div class="section-label">DATABASE PROCESS</div>
								<div class="detail-header">
									<HardDrive size={14} />
									<span class="detail-name">{selectedProcess.name}</span>
								</div>
								<div class="detail-body">
									<div class="config-grid">
										<div class="config-row">
											<span class="config-key">Capacity</span>
											<span class="config-val">{node.maxStoreBytes ?? 0} B</span>
										</div>
										<div class="config-row">
											<span class="config-key">Used</span>
											<span class="config-val">{nodeStats?.storeUsedBytes ?? 0} B</span>
										</div>
										<div class="config-row">
											<span class="config-key">Entries</span>
											<span class="config-val">{nodeStats?.storeEntryCount ?? 0}</span>
										</div>
										<div class="config-row">
											<span class="config-key">Eviction</span>
											<span class="config-val">FIFO</span>
										</div>
									</div>
								</div>
							</div>
						{:else}
							<div class="popup-section">
								<div class="empty-detail">
									<span class="empty-detail-text">Select a process to view details</span>
								</div>
							</div>
						{/if}
					</div>
				</div>
			</div>
		{:else if showAgentDashboard && agentSimContext}
			<!-- Internet node, agent-driven scenario: show the agent dashboard. -->
			<div class="popup-body popup-body--internet">
				<div class="internet-rail">
					{@render adaptersAndStats()}
				</div>
				<div class="internet-dashboard">
					<div class="dashboard-traffic">
						<label class="dash-traffic-label">
							<span class="dash-control-label">TRAFFIC</span>
							<input
								type="range" min="0.1" max="50" step="0.1"
								value={agentSimContext.trafficMultiplier}
								oninput={(e) => agentSimContext?.onTrafficChange(parseFloat((e.target as HTMLInputElement).value))}
							/>
							<span class="dash-control-value">{agentSimContext.trafficMultiplier.toFixed(1)}×</span>
						</label>
						<span class="dash-traffic-actual" title="Measured request generation rate (avg over last 8s)">
							{agentSimContext.generatedRps.toFixed(1)} req/s
						</span>
					</div>
					<AgentDashboard
						sim={agentSimContext.agentSim}
						frontend={agentSimContext.frontend}
						mockBackend={agentSimContext.mockBackend}
						tickCounter={agentSimContext.tickCounter}
					/>
				</div>
			</div>
		{:else}
			<div class="popup-body" class:popup-body--two-col={hasRules}>
				<div class="popup-col col-adapters">
					{@render adaptersAndStats()}
				</div>

				{#if hasRules}
					<div class="popup-col popup-col--rules">
						<div class="popup-section">
							<div class="section-label">ROUTING RULES</div>
							<p class="section-desc">First matching rule wins. No match = packet dropped.</p>
							<div class="rules-list">
								{#each rules as rule, i (rule.id)}
									<ProcessCard
										{rule}
										{reachableTargets}
										onchange={(updated) => handleRuleChange(i, updated)}
										ondelete={() => handleRuleDelete(i)}
									/>
								{/each}
							</div>
							<button class="add-rule-btn" onclick={handleAddRule}>+ Add Rule</button>
						</div>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	/* ─── Overlay ─── */
	.overlay {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.3);
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	/* ─── Popup panel ─── */
	.popup {
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		max-width: 520px;
		width: 90vw;
		max-height: 85vh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.popup--wide { max-width: 800px; }
	.popup--server { max-width: 1050px; }
	.popup--internet { max-width: 1400px; }

	/* ─── Internet popup layout (agent dashboard) ─── */
	.popup-body--internet {
		display: grid;
		grid-template-columns: 220px 1fr;
		gap: 0;
		padding: 0;
		min-height: 0;
		max-height: calc(85vh - 60px);
		overflow: hidden;
	}

	.internet-rail {
		padding: var(--space-lg);
		border-right: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		overflow-y: auto;
	}

	.internet-dashboard {
		padding: var(--space-md) var(--space-lg);
		overflow-y: auto;
		min-width: 0;
	}

	.dashboard-traffic {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		padding: var(--space-sm) var(--space-md);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		margin-bottom: var(--space-md);
	}

	.dash-traffic-label {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		flex: 1;
	}

	.dash-control-label {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.dashboard-traffic input[type="range"] {
		flex: 1;
		max-width: 320px;
		accent-color: var(--primary);
	}

	.dash-control-value {
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		color: var(--text-primary);
		min-width: 48px;
		text-align: right;
	}

	.dash-traffic-actual {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
		padding-left: var(--space-md);
		border-left: 1px solid var(--border);
		min-width: 78px;
		text-align: right;
	}

	/* ─── Header ─── */
	.popup-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-lg);
		border-bottom: 1px solid var(--border);
		flex-shrink: 0;
	}

	.popup-title {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		font-family: var(--font-mono);
		font-size: 15px;
		color: var(--text-primary);
		font-weight: 700;
	}

	.popup-title :global(svg) { color: var(--text-secondary); flex-shrink: 0; }

	.popup-type, .popup-badge {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: 1px 6px;
		font-weight: 400;
	}

	.popup-close {
		background: none;
		border: 1px solid transparent;
		padding: var(--space-xs);
		cursor: pointer;
		color: var(--text-dim);
		border-radius: var(--radius-sm);
		display: flex;
		align-items: center;
	}
	.popup-close:hover { color: var(--text-primary); border-color: var(--border); }

	/* ─── Body ─── */
	.popup-body {
		overflow-y: auto;
		padding: var(--space-lg);
	}

	.popup-body--two-col {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-xl);
	}

	.popup-body--three-col {
		display: grid;
		grid-template-columns: 220px 200px 1fr;
		gap: 0;
	}

	/* ─── Server canvas layout ─── */
	.popup-body--server-canvas {
		padding: 0;
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.server-top {
		display: grid;
		grid-template-columns: 220px 1fr;
		gap: 0;
		min-height: 460px;
		flex: 1 1 auto;
		min-height: 0;
	}

	.server-rail {
		padding: var(--space-lg);
		border-right: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		overflow-y: auto;
	}

	.server-canvas-wrap {
		position: relative;
		background: var(--bg);
		min-height: 460px;
		min-width: 0;
	}

	.server-canvas {
		display: block;
		width: 100%;
		height: 100%;
	}

	.server-editor {
		display: grid;
		grid-template-columns: 220px 1fr;
		gap: 0;
		border-top: 1px solid var(--border);
		max-height: 260px;
		overflow: hidden;
	}

	.server-editor .col-processes {
		padding: var(--space-md) var(--space-lg);
		border-right: 1px solid var(--border);
		overflow-y: auto;
	}

	.server-editor .col-detail {
		padding: var(--space-md) var(--space-lg);
		overflow-y: auto;
	}

	/* ─── Hardware (server-level) ─── */
	.hardware-grid {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.hardware-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.hardware-label {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-secondary);
	}

	.hardware-controls {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
	}

	.hardware-value {
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		color: var(--text-primary);
		min-width: 32px;
		text-align: center;
	}

	/* ─── Thread adjuster ─── */
	.thread-adjuster {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.thread-label {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-dim);
		letter-spacing: 0.5px;
	}

	.thread-controls {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.thread-btn {
		width: 28px;
		height: 28px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		font-family: var(--font-mono);
		font-size: 16px;
		color: var(--text-primary);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
	}
	.thread-btn:hover:not(:disabled) {
		border-color: var(--primary);
	}
	.thread-btn:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.thread-value {
		font-family: var(--font-mono);
		font-size: 18px;
		font-weight: 700;
		color: var(--text-primary);
		min-width: 24px;
		text-align: center;
	}

	.thread-hint {
		font-family: var(--font-body);
		font-size: 11px;
		color: var(--text-dim);
		line-height: 1.4;
	}

	/* ─── Columns ─── */
	.popup-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		min-width: 0;
	}

	.col-adapters {
		padding-right: var(--space-lg);
		border-right: 1px solid var(--border);
	}

	.col-processes {
		padding: 0 var(--space-lg);
		border-right: 1px solid var(--border);
	}

	.col-detail {
		padding-left: var(--space-lg);
	}

	.popup-col--rules {
		border-left: 1px solid var(--border);
		padding-left: var(--space-xl);
	}

	/* ─── Sections ─── */
	.popup-section { display: flex; flex-direction: column; }
	.section-label {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-dim);
		letter-spacing: 0.5px;
		margin-bottom: var(--space-sm);
	}
	.section-desc {
		font-family: var(--font-body);
		font-size: 12px;
		color: var(--text-dim);
		margin: 0 0 var(--space-sm);
	}
	.empty-note {
		font-family: var(--font-body);
		font-size: 12px;
		color: var(--text-dim);
	}

	/* ─── Adapters ─── */
	.adapter-list { display: flex; flex-direction: column; gap: var(--space-sm); }

	/* ─── Stats ─── */
	.stats-grid { display: flex; flex-wrap: wrap; gap: var(--space-lg); }
	.stat-item { display: flex; flex-direction: column; gap: 2px; }
	.stat-value { font-family: var(--font-mono); font-size: 14px; color: var(--text-primary); }
	.stat-bad { color: var(--red); }
	.stat-label { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }

	/* ─── Process List ─── */
	.process-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-bottom: var(--space-sm);
	}

	.process-item {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: var(--space-sm) var(--space-md);
		border-radius: var(--radius-md);
		cursor: pointer;
		transition: background 100ms ease;
	}

	.process-item:hover { background: var(--surface); }
	.process-item--selected {
		background: var(--surface);
		border: 1px solid var(--border);
	}

	.process-item :global(svg) { color: var(--text-dim); flex-shrink: 0; }
	.process-item--selected :global(svg) { color: var(--text-primary); }

	.process-info {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.process-name {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-primary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.process-detail {
		font-family: var(--font-body);
		font-size: 10px;
		color: var(--text-dim);
	}

	.process-item :global(.process-chevron) {
		color: var(--text-dim);
		opacity: 0;
		transition: opacity 100ms ease;
	}
	.process-item:hover :global(.process-chevron),
	.process-item--selected :global(.process-chevron) { opacity: 1; }

	.add-process-btn {
		font-family: var(--font-mono);
		font-size: 11px;
		background: none;
		border: 1px dashed var(--border);
		border-radius: var(--radius-md);
		padding: var(--space-sm) var(--space-md);
		color: var(--text-dim);
		cursor: pointer;
		width: 100%;
	}
	.add-process-btn:hover { border-color: var(--primary); color: var(--text-primary); }

	/* ─── Detail Panel ─── */
	.detail-header {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin-bottom: var(--space-md);
	}

	.detail-header :global(svg) { color: var(--text-secondary); }

	.detail-name {
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--text-primary);
	}

	.detail-body { display: flex; flex-direction: column; gap: var(--space-md); }

	.detail-subsection { display: flex; flex-direction: column; gap: var(--space-xs); }
	.detail-sublabel {
		font-family: var(--font-mono);
		font-size: 9px;
		color: var(--text-dim);
		letter-spacing: 0.5px;
	}

	.empty-detail {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 200px;
	}

	.empty-detail-text {
		font-family: var(--font-body);
		font-size: 13px;
		color: var(--text-dim);
	}

	/* ─── Config ─── */
	.config-grid { display: flex; flex-direction: column; gap: var(--space-xs); }
	.config-row { display: flex; align-items: center; justify-content: space-between; padding: 2px 0; }
	.config-key { font-family: var(--font-mono); font-size: 11px; color: var(--text-secondary); }
	.config-val { font-family: var(--font-mono); font-size: 12px; color: var(--text-primary); }

	/* ─── Rules (non-server) ─── */
	.rules-list { display: flex; flex-direction: column; gap: var(--space-sm); margin-bottom: var(--space-sm); }
	.add-rule-btn {
		font-family: var(--font-mono);
		font-size: 11px;
		background: none;
		border: 1px dashed var(--border);
		border-radius: var(--radius-md);
		padding: var(--space-sm) var(--space-md);
		color: var(--text-dim);
		cursor: pointer;
		width: 100%;
	}
	.add-rule-btn:hover { border-color: var(--primary); color: var(--text-primary); }
</style>
