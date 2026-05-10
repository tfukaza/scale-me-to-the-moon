<script lang="ts">
	import '$lib/ui/theme.css';
	import {
		X, Cloud, DoorOpen, Server, Database, ShieldCheck,
		GitBranch, Zap, Layers, Settings, Globe,
		HardDrive,
	} from 'lucide-svelte';
	import type { NodeDef, EdgeDef, NodeStats, RoutingRule } from '$lib/game/types';
	import { getNodeIps, getReachableTargets, DEFAULT_CORE_COUNT, ADAPTER_BUFFER_MAX } from '$lib/game/types';
	import { hasCompute } from '$lib/game/nodes/guards';
	import type { Simulation } from '$lib/game/simulation-v2';
	import AdapterCard from './AdapterCard.svelte';

	interface Props {
		node: NodeDef;
		nodes: NodeDef[];
		edges: EdgeDef[];
		nodeStats: NodeStats | null;
		/** Live simulation handle for the monitoring panel. */
		sim?: Simulation | null;
		onCpuSpeedChange?: (nodeId: string, vHz: number) => void;
		onCoreCountChange?: (nodeId: string, cores: number) => void;
		onAdapterSpeedChange?: (edgeId: string, role: 'from' | 'to', speed: number) => void;
		onAdapterBufferChange?: (edgeId: string, role: 'from' | 'to', bufferMax: number) => void;
		onClose: () => void;
	}

	let {
		node, nodes, edges, nodeStats, sim,
		onCpuSpeedChange, onCoreCountChange, onAdapterSpeedChange, onAdapterBufferChange,
		onClose,
	}: Props = $props();

	const iconMap: Record<string, typeof Cloud> = {
		internet: Cloud, gateway: DoorOpen, server: Server, database: Database,
		firewall: ShieldCheck, loadbalancer: GitBranch, cache: Zap,
		queue: Layers, worker: Settings, cdn: Globe,
	};

	let isServer = $derived(node.type === 'server');
	/** Show the monitoring panel only on nodes that have a real ComputeEngine. */
	let showMonitoring = $derived(isServer && sim != null);

	let ips = $derived(getNodeIps(node.id, edges));
	let reachableTargets = $derived(getReachableTargets(node.id, nodes, edges));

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

	/* ─── Monitoring: read snapshot from the simulator and render ─── */

	// Architecture: ALL aggregation lives in the simulator (ServerNode.
	// getMonitoringSnapshot). The popup is a pure renderer — one rAF that
	// calls the snapshot method and assigns the result to a single $state
	// reference, triggering exactly one Svelte update per frame. No data
	// processing, no derived calculations, no history tracking here.
	type MonitoringSnapshot = ReturnType<
		import('$lib/game/nodes/server').ServerNode['getMonitoringSnapshot']
	>;
	let snapshot = $state<MonitoringSnapshot | null>(null);
	let cyclesView = $derived(
		snapshot ? stackedCyclesPaths(snapshot.rules, snapshot.cpuUtilizationHistory, 200, 60) : null,
	);
	let queueAreaPath = $derived(snapshot ? areaPath(snapshot.queueDepthHistory, 200, 60) : '');
	let queueSaturationRanges = $derived(
		snapshot ? saturationRanges(snapshot.queueDepthHistory, 0.999, 200) : [],
	);
	// 12-color palette — assigned by index in the rendered template, so the
	// snapshot itself stays color-agnostic.
	const RULE_COLORS = [
		'#2563eb', '#16a34a', '#e16f24', '#a855f7',
		'#0891b2', '#ea580c', '#65a30d', '#dc2626',
		'#0284c7', '#7c3aed', '#059669', '#d946ef',
	];

	// Poll the snapshot at 10Hz wall-clock. The simulator-side history buffer
	// only advances every 50ms of *game* time anyway, and Svelte rerenders
	// the whole popup template on every snapshot ref change — polling at 60Hz
	// was the source of the lag. 100ms gives smooth-enough chart updates and
	// drops popup-driven CPU by ~6×.
	$effect(() => {
		if (!showMonitoring || !sim) return;
		const POLL_MS = 100;
		const id = setInterval(() => {
			const gn = sim?.getGameNode(node.id);
			if (gn && hasCompute(gn) && 'getMonitoringSnapshot' in gn) {
				snapshot = (gn as { getMonitoringSnapshot: () => MonitoringSnapshot })
					.getMonitoringSnapshot();
			}
		}, POLL_MS);
		return () => clearInterval(id);
	});

	/** Filled-area path from a 0..1 history series. y=0 at top, y=height at bottom. */
	function areaPath(history: number[], width: number, height: number): string {
		const n = history.length;
		if (n < 2) return '';
		const dx = width / (n - 1);
		let d = `M 0 ${height.toFixed(1)}`;
		for (let i = 0; i < n; i++) {
			const x = i * dx;
			const y = height - Math.max(0, Math.min(1, history[i])) * height;
			d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
		}
		d += ` L ${width.toFixed(1)} ${height.toFixed(1)} Z`;
		return d;
	}

	/** Contiguous x-ranges where `history[i] >= threshold`. */
	function saturationRanges(history: number[], threshold: number, width: number): { x: number; w: number }[] {
		const n = history.length;
		if (n < 2) return [];
		const dx = width / (n - 1);
		const out: { x: number; w: number }[] = [];
		let runStart = -1;
		for (let i = 0; i < n; i++) {
			const sat = history[i] >= threshold;
			if (sat && runStart < 0) runStart = i;
			if (!sat && runStart >= 0) {
				out.push({ x: runStart * dx, w: (i - runStart) * dx });
				runStart = -1;
			}
		}
		if (runStart >= 0) out.push({ x: runStart * dx, w: (n - 1 - runStart) * dx + dx });
		return out;
	}

	function sparklinePath(history: number[], width: number, height: number): string {
		if (history.length === 0) return '';
		let max = 1;
		for (const v of history) if (v > max) max = v;
		const dx = width / Math.max(1, history.length - 1);
		let d = '';
		for (let i = 0; i < history.length; i++) {
			const x = i * dx;
			const y = height - (history[i] / max) * height;
			d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
		}
		return d;
	}

	/**
	 * Build SVG paths for a stacked-area chart of cycle utilization.
	 * Each rule contributes a band whose top edge = sum of its share + all
	 * higher-priority rules' shares. Bands are rendered bottom-up; total fill
	 * height = total CPU utilization. Sized to fit fully within `[0, height]`
	 * (clamped per sample at total = 1.0 to guard against floating drift).
	 *
	 * Also returns saturation bands — contiguous x-ranges where the total
	 * utilization at every sample is at the cap. The popup paints those
	 * ranges with a red background to flag CPU saturation at a glance.
	 */
	/**
	 * Convert the simulator-aggregated history arrays into SVG paths for the
	 * stacked-area chart, plus the x-ranges where total utilization is at
	 * saturation. No aggregation here — totals come from
	 * `cpuUtilizationHistory`, which the simulator pre-computes.
	 */
	function stackedCyclesPaths(
		rules: { id: string; cyclesHistory: number[] }[],
		utilizationHistory: number[],
		width: number,
		height: number,
	): { bands: { ruleId: string; d: string }[]; saturationRanges: { x: number; w: number }[] } {
		const n = rules[0]?.cyclesHistory.length ?? 0;
		if (n < 2) return { bands: rules.map((r) => ({ ruleId: r.id, d: '' })), saturationRanges: [] };
		const dx = width / (n - 1);

		// Threshold below which we don't call it saturation (floating drift +
		// the engine reports utilization clamped to 1, so the simulator total
		// can be very slightly under 1.0 even when truly saturated).
		const SAT_THRESHOLD = 0.98;

		// Cumulative top edges per rule, per sample. Per-rule cycles already
		// pre-aggregated by the simulator — we just stack them into bands.
		const tops: number[][] = rules.map(() => new Array(n).fill(0));
		for (let i = 0; i < n; i++) {
			let sum = 0;
			for (let r = 0; r < rules.length; r++) {
				sum += rules[r].cyclesHistory[i];
				tops[r][i] = Math.min(1, sum);
			}
		}

		const bands: { ruleId: string; d: string }[] = [];
		for (let r = 0; r < rules.length; r++) {
			let d = '';
			for (let i = 0; i < n; i++) {
				const x = i * dx;
				const y = height - tops[r][i] * height;
				d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
			}
			for (let i = n - 1; i >= 0; i--) {
				const x = i * dx;
				const yPrev = r === 0 ? height : height - tops[r - 1][i] * height;
				d += ` L ${x.toFixed(1)} ${yPrev.toFixed(1)}`;
			}
			d += ' Z';
			bands.push({ ruleId: rules[r].id, d });
		}

		// Saturation bands: contiguous spans where simulator-reported total
		// utilization is at the cap. Purely visual rectangle layout.
		const saturationRanges: { x: number; w: number }[] = [];
		let runStart = -1;
		for (let i = 0; i < n; i++) {
			const sat = (utilizationHistory[i] ?? 0) >= SAT_THRESHOLD;
			if (sat && runStart < 0) runStart = i;
			if (!sat && runStart >= 0) {
				saturationRanges.push({ x: runStart * dx, w: (i - runStart) * dx });
				runStart = -1;
			}
		}
		if (runStart >= 0) {
			saturationRanges.push({ x: runStart * dx, w: (n - 1 - runStart) * dx + dx });
		}

		return { bands, saturationRanges };
	}

</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="overlay" onclick={handleOverlayClick}>
	<div class="popup" class:popup--wide={showMonitoring}>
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
		<div class="popup-body" class:popup-body--two-col={showMonitoring}>
			<div class="popup-col col-adapters">
				{@render adaptersAndStats()}
			</div>

			{#if showMonitoring && snapshot}
				<div class="popup-col popup-col--monitor">
					<!-- ── CYCLES: stacked-area trend of per-rule CPU consumption ── -->
					<div class="popup-section">
						<div class="section-label">CYCLES <span class="util-tag">{(snapshot.cpuUtilization * 100).toFixed(0)}%</span></div>
						<p class="section-desc">Per-process share of total {(snapshot.coreCount * snapshot.cpuSpeed)} vHz over the last {((snapshot.historyLen * snapshot.sampleIntervalMs) / 1000).toFixed(0)}s.</p>
						<svg class="cycles-chart" viewBox="0 0 200 60" preserveAspectRatio="none">
							{#if cyclesView}
								<!-- Saturation tint (drawn first; chart sits on top). -->
								{#each cyclesView.saturationRanges as r, i (i)}
									<rect x={r.x} y="0" width={r.w} height="60" fill="#ef4444" fill-opacity="0.20" />
								{/each}
								<!-- Baseline + 50%/100% gridlines -->
								<line x1="0" y1="60" x2="200" y2="60" stroke="#d1d9e0" stroke-width="0.5" vector-effect="non-scaling-stroke" />
								<line x1="0" y1="30" x2="200" y2="30" stroke="#e2e8f0" stroke-width="0.5" stroke-dasharray="2,2" vector-effect="non-scaling-stroke" />
								<line x1="0" y1="0" x2="200" y2="0" stroke="#e2e8f0" stroke-width="0.5" stroke-dasharray="2,2" vector-effect="non-scaling-stroke" />
								{#each cyclesView.bands as band, i (band.ruleId)}
									<path d={band.d} fill={RULE_COLORS[i % RULE_COLORS.length]} fill-opacity="0.85" />
								{/each}
							{/if}
						</svg>
					</div>

					<!-- ── QUEUE: depth-over-time (same x-axis as CYCLES) ── -->
					<div class="popup-section">
						<div class="section-label">QUEUE
							<span class="util-tag" class:tag-bad={snapshot.queueDepth >= snapshot.queueMaxSlots}>
								{snapshot.queueDepth}/{snapshot.queueMaxSlots}
							</span>
							{#if snapshot.totalDropped > 0}
								<span class="util-tag tag-bad">DROPS {snapshot.totalDropped}</span>
							{/if}
						</div>
						<p class="section-desc">Tasks parked in the engine. Once full, new arrivals are dropped.</p>
						<svg class="cycles-chart" viewBox="0 0 200 60" preserveAspectRatio="none">
							<!-- Tint where queue depth hit 100% (drops were firing). -->
							{#each queueSaturationRanges as r, i (i)}
								<rect x={r.x} y="0" width={r.w} height="60" fill="#ef4444" fill-opacity="0.20" />
							{/each}
							<!-- Gridlines -->
							<line x1="0" y1="60" x2="200" y2="60" stroke="#d1d9e0" stroke-width="0.5" vector-effect="non-scaling-stroke" />
							<line x1="0" y1="30" x2="200" y2="30" stroke="#e2e8f0" stroke-width="0.5" stroke-dasharray="2,2" vector-effect="non-scaling-stroke" />
							<line x1="0" y1="0" x2="200" y2="0" stroke="#e2e8f0" stroke-width="0.5" stroke-dasharray="2,2" vector-effect="non-scaling-stroke" />
							<path d={queueAreaPath} fill="#1b2332" fill-opacity="0.65" />
						</svg>
					</div>

					<!-- ── THROUGHPUT: per-rule live concurrency + sparkline ── -->
					<div class="popup-section">
						<div class="section-label">THROUGHPUT</div>
						<p class="section-desc">Live concurrent threads per process.</p>
						<div class="rule-rows">
							{#each snapshot.rules as rm, i (rm.id)}
								<div class="rule-row">
									<span class="rule-swatch" style="background: {RULE_COLORS[i % RULE_COLORS.length]};"></span>
									<span class="rule-name">{rm.label}</span>
									<span class="rule-count">{rm.inFlight}</span>
									<svg class="rule-spark" viewBox="0 0 100 16" preserveAspectRatio="none">
										<path
											d={sparklinePath(rm.history, 100, 16)}
											stroke={RULE_COLORS[i % RULE_COLORS.length]}
											stroke-width="1.2"
											fill="none"
											vector-effect="non-scaling-stroke"
										/>
									</svg>
								</div>
							{/each}
							{#if snapshot.rules.length === 0}
								<div class="empty-note">No request rules.</div>
							{/if}
						</div>
					</div>
				</div>
			{/if}
		</div>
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

	.popup-col--monitor {
		border-left: 1px solid var(--border);
		padding-left: var(--space-xl);
		gap: var(--space-xl);
	}

	/* ─── CYCLES chart ─── */
	.util-tag {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-primary);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: 1px 5px;
		margin-left: var(--space-xs);
		font-weight: 700;
	}
	.util-tag.tag-bad {
		color: #fff;
		background: #ef4444;
		border-color: #ef4444;
	}
	.cycles-chart {
		width: 100%;
		height: 80px;
		display: block;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
	}

	/* ─── THROUGHPUT rows ─── */
	.rule-rows {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.rule-row {
		display: grid;
		grid-template-columns: 10px 1fr 30px 80px;
		gap: var(--space-sm);
		align-items: center;
	}
	.rule-swatch {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}
	.rule-name {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-primary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.rule-count {
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--text-primary);
		font-weight: 700;
		text-align: right;
	}
	.rule-spark {
		width: 80px;
		height: 16px;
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

</style>
