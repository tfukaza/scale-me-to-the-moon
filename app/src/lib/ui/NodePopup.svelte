<script lang="ts">
	import '$lib/ui/theme.css';
	import {
		X, Cloud, DoorOpen, Server, Database, ShieldCheck,
		GitBranch, Zap, Layers, Settings, Globe,
		HardDrive, ArrowRightLeft, ChevronRight,
	} from 'lucide-svelte';
	import type { NodeDef, EdgeDef, NodeStats, RoutingRule } from '$lib/game/types';
	import { getNodeIps, getReachableTargets } from '$lib/game/types';
	import AdapterCard from './AdapterCard.svelte';
	import ProcessCard from './ProcessCard.svelte';

	interface Props {
		node: NodeDef;
		nodes: NodeDef[];
		edges: EdgeDef[];
		nodeStats: NodeStats | null;
		onRulesChange: (nodeId: string, rules: RoutingRule[]) => void;
		onClose: () => void;
	}

	let { node, nodes, edges, nodeStats, onRulesChange, onClose }: Props = $props();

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
	let rules = $derived(node.routingRules ?? []);

	/* Build adapter info from edges */
	interface AdapterInfo {
		ip: string;
		speed: number;
		connectedTo: string;
		sendDepth: number;
		recvDepth: number;
	}

	let adapters = $derived.by(() => {
		const result: AdapterInfo[] = [];
		for (const edge of edges) {
			if (edge.from === node.id) {
				const peer = nodes.find((n) => n.id === edge.to);
				result.push({ ip: edge.fromAdapterIp, speed: edge.fromAdapterSpeed, connectedTo: peer?.label ?? edge.to, sendDepth: 0, recvDepth: 0 });
			}
			if (edge.to === node.id) {
				const peer = nodes.find((n) => n.id === edge.from);
				result.push({ ip: edge.toAdapterIp, speed: edge.toAdapterSpeed, connectedTo: peer?.label ?? edge.from, sendDepth: 0, recvDepth: 0 });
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
		const newRules = [...rules];
		newRules[index] = updated;
		onRulesChange(node.id, newRules);
	}

	function handleRuleDelete(index: number) {
		const newRules = rules.filter((_, i) => i !== index);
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
		onRulesChange(node.id, [...rules, newRule]);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') onClose();
	}

	function handleOverlayClick(e: MouseEvent) {
		if (e.target === e.currentTarget) onClose();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="overlay" onclick={handleOverlayClick}>
	<div class="popup" class:popup--server={isServer} class:popup--wide={hasRules && !isServer}>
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

		<!-- Body -->
		<div class="popup-body" class:popup-body--three-col={isServer} class:popup-body--two-col={hasRules && !isServer}>

			<!-- COLUMN 1: Adapters + Stats -->
			<div class="popup-col col-adapters">
				<div class="popup-section">
					<div class="section-label">ADAPTERS</div>
					{#if adapters.length > 0}
						<div class="adapter-list">
							{#each adapters as adapter}
								<AdapterCard
									ip={adapter.ip}
									speed={adapter.speed}
									connectedTo={adapter.connectedTo}
									sendDepth={adapter.sendDepth}
									recvDepth={adapter.recvDepth}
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
			</div>

			<!-- COLUMN 2 (servers): Process List -->
			{#if isServer}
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

				<!-- COLUMN 3 (servers): Process Detail -->
				<div class="popup-col col-detail">
					{#if selectedProcess && selectedRule != null && selectedProcess.ruleIndex != null}
						<div class="popup-section">
							<div class="section-label">PROCESS DETAIL</div>
							<div class="detail-header">
								<span class="detail-name">{selectedProcess.name}</span>
							</div>
							<div class="detail-body">
								<div class="detail-subsection">
									<span class="detail-sublabel">TRIGGER</span>
									<ProcessCard
										rule={selectedRule}
										{reachableTargets}
										onchange={(updated) => handleRuleChange(selectedProcess.ruleIndex!, updated)}
										ondelete={() => handleRuleDelete(selectedProcess.ruleIndex!)}
									/>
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
			{/if}

			<!-- For non-server nodes with rules: show rules in column 2 (old two-column layout) -->
			{#if hasRules && !isServer}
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
