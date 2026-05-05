<script lang="ts">
	import type { EdgeDef } from '$lib/game/types';
	import { propagationMsFor } from '$lib/game/link';
	import { DISPLAY_TIME_SCALE } from '$lib/game/types';

	interface Props {
		ip: string;
		edges: EdgeDef[];
		x: number;
		y: number;
	}

	let { ip, edges, x, y }: Props = $props();

	let edge = $derived(edges.find((e) => e.fromAdapterIp === ip || e.toAdapterIp === ip));
	let side = $derived(edge?.fromAdapterIp === ip ? 'from' : 'to');
	let speed = $derived(edge ? (side === 'from' ? edge.fromAdapterSpeed : edge.toAdapterSpeed) : 0);
	let speedLabel = $derived(speed >= 9999 ? '∞' : `${speed}`);
	let linkLabel = $derived(edge ? edge.linkType : '');
	let propagationDisplayMs = $derived(
		edge ? (propagationMsFor(edge.linkType) / DISPLAY_TIME_SCALE).toFixed(1) : '',
	);
</script>

<div class="tooltip" style="left: {x}px; top: {y}px;">
	<div class="tooltip-header">{ip}</div>
	<div class="tooltip-rows">
		<div class="row">
			<span class="key">Speed</span>
			<span class="val">{speedLabel} B/s</span>
		</div>
		<div class="row">
			<span class="key">Duplex</span>
			<span class="val">Full</span>
		</div>
		{#if edge}
			<div class="row">
				<span class="key">Link</span>
				<span class="val">{linkLabel}</span>
			</div>
			<div class="row">
				<span class="key">Propagation</span>
				<span class="val">{propagationDisplayMs}ms</span>
			</div>
		{/if}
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
		min-width: 140px;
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
		font-family: var(--font-mono);
		font-size: 13px;
		color: #ffffff;
		margin-bottom: 6px;
		font-weight: 600;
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
</style>
