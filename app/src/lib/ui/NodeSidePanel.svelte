<script lang="ts">
	import { X, Cloud, DoorOpen, Server, Database, ShieldCheck, GitBranch, Zap, Layers, Settings, Globe } from 'lucide-svelte';
	import type { NodeDef, EdgeDef, NodeStats, RoutingRule } from '$lib/game/types';
	import { getNodeIps, getReachableTargets } from '$lib/game/types';
	import RoutingRuleRow from './RoutingRuleRow.svelte';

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

	let ips = $derived(getNodeIps(node.id, edges));
	let reachableTargets = $derived(getReachableTargets(node.id, nodes, edges));
	let rules = $derived(node.routingRules ?? []);

	let nextRuleId = 100;

	function handleRuleChange(index: number, updated: RoutingRule) {
		const newRules = [...rules];
		newRules[index] = updated;
		onRulesChange(node.id, newRules);
	}

	function handleRuleDelete(index: number) {
		const newRules = rules.filter((_, i) => i !== index);
		onRulesChange(node.id, newRules);
	}

	function handleAddRule() {
		const defaultTarget = reachableTargets[0]?.ip ?? '';
		const newRule: RoutingRule = {
			id: `rule-new-${nextRuleId++}`,
			match: {},
			action: { purpose: 'query', targetIp: defaultTarget },
		};
		onRulesChange(node.id, [...rules, newRule]);
	}
</script>

<div class="panel">
	<div class="panel-header">
		<div class="panel-title">
			<svelte:component this={iconMap[node.type]} size={16} />
			<span>{node.label}</span>
		</div>
		<button class="panel-close" onclick={onClose}>
			<X size={16} />
		</button>
	</div>

	<!-- IPs -->
	<div class="panel-section">
		<div class="section-label">IP ADDRESSES</div>
		<div class="ip-list">
			{#each ips as ip}
				<span class="ip-badge">{ip}</span>
			{/each}
		</div>
	</div>

	<!-- Stats -->
	{#if nodeStats}
		<div class="panel-section">
			<div class="section-label">STATS</div>
			<div class="stats-grid">
				<div class="stat">
					<span class="stat-value">{nodeStats.queueDepth}/{nodeStats.maxQueue}</span>
					<span class="stat-label">Queue</span>
				</div>
				<div class="stat">
					<span class="stat-value">{nodeStats.throughput.toFixed(1)}/s</span>
					<span class="stat-label">Throughput</span>
				</div>
				<div class="stat">
					<span class="stat-value" class:bad={nodeStats.totalDropped > 0}>{nodeStats.totalDropped}</span>
					<span class="stat-label">Dropped</span>
				</div>
				{#if nodeStats.storeMaxBytes > 0}
					<div class="stat">
						<span class="stat-value">{nodeStats.storeUsedBytes}/{nodeStats.storeMaxBytes}B</span>
						<span class="stat-label">Store</span>
					</div>
					<div class="stat">
						<span class="stat-value">{nodeStats.storeEntryCount}</span>
						<span class="stat-label">Entries</span>
					</div>
				{/if}
				{#if node.type === 'cache'}
					<div class="stat">
						<span class="stat-value">{(nodeStats.cacheHitRate * 100).toFixed(0)}%</span>
						<span class="stat-label">Hit Rate</span>
					</div>
				{/if}
				{#if nodeStats.maxConnectionsLimit > 0}
					<div class="stat">
						<span class="stat-value">{nodeStats.activeConnections}/{nodeStats.maxConnectionsLimit}</span>
						<span class="stat-label">Connections</span>
					</div>
				{/if}
				{#if nodeStats.cpuThreadCount > 0}
					<div class="stat">
						<span class="stat-value">{nodeStats.cpuThreadCount}</span>
						<span class="stat-label">CPU Threads</span>
					</div>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Routing Rules (server only) -->
	{#if node.type === 'server' || (node.routingRules && node.routingRules.length > 0)}
		<div class="panel-section">
			<div class="section-label">ROUTING RULES</div>
			<p class="section-desc">First matching rule wins. No match = packet dropped.</p>
			<div class="rules-list">
				{#each rules as rule, i (rule.id)}
					<RoutingRuleRow
						{rule}
						{reachableTargets}
						onchange={(updated) => handleRuleChange(i, updated)}
						ondelete={() => handleRuleDelete(i)}
					/>
				{/each}
			</div>
			<button class="add-rule-btn" onclick={handleAddRule}>+ Add Rule</button>
		</div>
	{/if}
</div>

<style>
	.panel {
		position: fixed;
		top: 0;
		right: 0;
		width: 340px;
		height: calc(100vh - 44px); /* above the HUD */
		background: var(--surface);
		border-left: 1px solid var(--border);
		z-index: 20;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
	}

	.panel-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 16px;
		border-bottom: 1px solid var(--border);
	}

	.panel-title {
		display: flex;
		align-items: center;
		gap: 8px;
		font-family: var(--font-mono);
		font-size: 14px;
		color: var(--text-primary);
	}

	.panel-title :global(svg) { color: var(--text-secondary); }

	.panel-close {
		background: none;
		border: none;
		padding: 4px;
		cursor: pointer;
		color: var(--text-dim);
		border-radius: var(--radius-sm);
	}
	.panel-close:hover { color: var(--text-primary); }

	.panel-section {
		padding: 12px 16px;
		border-bottom: 1px solid var(--border);
	}

	.section-label {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-dim);
		letter-spacing: 0.5px;
		margin-bottom: 8px;
	}

	.section-desc {
		font-family: var(--font-body);
		font-size: 11px;
		color: var(--text-dim);
		margin: 0 0 8px;
	}

	.ip-list {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}

	.ip-badge {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-secondary);
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: 2px 8px;
	}

	.stats-grid {
		display: flex;
		gap: 16px;
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stat-value {
		font-family: var(--font-mono);
		font-size: 14px;
		color: var(--text-primary);
	}

	.stat-value.bad { color: var(--red); }

	.stat-label {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-dim);
	}

	.rules-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 8px;
	}

	.add-rule-btn {
		font-family: var(--font-mono);
		font-size: 11px;
		background: none;
		border: 1px dashed var(--border);
		border-radius: var(--radius-md);
		padding: 6px 12px;
		color: var(--text-dim);
		cursor: pointer;
		width: 100%;
	}
	.add-rule-btn:hover { border-color: var(--primary); color: var(--text-primary); }
</style>
