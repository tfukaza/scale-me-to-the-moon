<script lang="ts">
	import type { Packet, EdgeDef } from '$lib/game/types';

	interface Props {
		packet: Packet;
		edges: EdgeDef[];
		x: number;
		y: number;
	}

	let { packet, edges, x, y }: Props = $props();

	let edge = $derived(edges.find((e) => e.id === packet.edgeId));
	let fromIp = $derived(edge ? edge.fromAdapterIp : '?');
	let toIp = $derived(edge ? edge.toAdapterIp : '?');

	let travelDir = $derived(
		packet.direction === 'forward'
			? `${fromIp} → ${toIp}`
			: `${toIp} → ${fromIp}`
	);
</script>

<div class="tooltip" style="left: {x}px; top: {y}px;">
	<div class="tooltip-header">
		{#if packet.meta.httpMethod}
			<span class="method">{packet.meta.httpMethod}</span>
		{/if}
		{#if packet.meta.endpoint}
			<span class="endpoint">{packet.meta.endpoint}</span>
		{/if}
		{#if !packet.meta.httpMethod && !packet.meta.endpoint}
			<span class="purpose">{packet.meta.purpose}</span>
		{/if}
	</div>
	<div class="tooltip-rows">
		<div class="row">
			<span class="key">Purpose</span>
			<span class="val">{packet.meta.purpose}</span>
		</div>
		{#if packet.meta.dataKey}
			<div class="row">
				<span class="key">Data Key</span>
				<span class="val">{packet.meta.dataKey}</span>
			</div>
		{/if}
		<div class="row">
			<span class="key">Size</span>
			<span class="val">{packet.size}B</span>
		</div>
		<div class="row">
			<span class="key">Direction</span>
			<span class="val">{travelDir}</span>
		</div>
		<div class="row">
			<span class="key">Progress</span>
			<span class="val">{(packet.progress * 100).toFixed(0)}%</span>
		</div>
		{#if packet.meta.httpStatus}
			<div class="row">
				<span class="key">Status</span>
				<span class="val">{packet.meta.httpStatus}</span>
			</div>
		{/if}
		<div class="row">
			<span class="key">Request</span>
			<span class="val id">{packet.meta.userRequestId}</span>
		</div>
	</div>
</div>

<style>
	.tooltip {
		position: fixed;
		transform: translate(-50%, calc(-100% - 12px));
		background: var(--primary);
		border-radius: var(--radius-md);
		padding: 8px 12px;
		z-index: 30;
		pointer-events: none;
		min-width: 180px;
	}

	.tooltip::after {
		content: '';
		position: absolute;
		bottom: -5px;
		left: 50%;
		transform: translateX(-50%) rotate(45deg);
		width: 10px;
		height: 10px;
		background: var(--primary);
	}

	.tooltip-header {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-bottom: 6px;
		font-family: var(--font-mono);
		font-size: 12px;
		color: #ffffff;
	}

	.method {
		font-weight: 600;
	}

	.endpoint, .purpose {
		color: #ffffffcc;
	}

	.tooltip-rows {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.row {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		font-size: 10px;
	}

	.key {
		font-family: var(--font-mono);
		color: #ffffff88;
	}

	.val {
		font-family: var(--font-mono);
		color: #ffffffcc;
	}

	.val.id {
		font-size: 9px;
	}
</style>
