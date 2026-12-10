<script lang="ts">
	import { onMount, tick } from 'svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import type { Glyph } from './pixel-glyphs';
	import type { Bulletin, MonitorSnapshot } from './monitor';
	let {
		snapshot,
		mode,
		inspect,
		open = $bindable(false),
	}: {
		snapshot: MonitorSnapshot;
		mode: string;
		inspect: (target: string) => void;
		open?: boolean;
	} = $props();
	let saved = $state<Record<string, string[]>>({});
	let hidden = $state.raw<{ run: object; id: number }>();

	const ids = $derived(
		saved[mode]?.filter((id) => snapshot.metrics.some((m) => m.id === id)) ??
			snapshot.metrics.slice(0, 3).map((m) => m.id),
	);
	const pinned = $derived(snapshot.metrics.filter((m) => ids.includes(m.id)));
	const item = $derived(snapshot.bulletin);
	const storageKey = 'moon-dashboard-pins-v1';
	function readPins(): Record<string, string[]> {
		try {
			const value = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
			if (value && typeof value === 'object')
				return Object.fromEntries(
					Object.entries(value).filter(
						(entry): entry is [string, string[]] =>
							Array.isArray(entry[1]) &&
							entry[1].length <= 4 &&
							entry[1].every((id) => typeof id === 'string'),
					),
				);
		} catch {
			/* Pin choices are optional. */
		}
		return {};
	}
	onMount(() => {
		saved = readPins();
	});
	function pin(id: string) {
		const next = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
		if (next.length > 4) return;
		saved = { ...readPins(), [mode]: next };
		try {
			localStorage.setItem(storageKey, JSON.stringify(saved));
		} catch {
			/* Private browsing. */
		}
	}
	const metricIcons: Record<string, Glyph> = {
		promise: 'Crosshair', affected: 'X', health: 'Radio', audience: 'Users', served: 'Check',
		stale: 'Clock3', backlog: 'Layers3', lease: 'Coins', latency: 'Timer', throughput: 'Activity',
		requests: 'Activity', ready: 'Server', queue: 'Layers3', correct: 'Check', releases: 'ShieldCheck', writes: 'Pencil',
	};
	const metricLabels: Record<string, string> = {
		affected: 'Affected requests', health: 'Service health', latency: 'Read p95', queue: 'Longest app queue',
	};
	async function follow(entry: Bulletin) {
		hidden = { run: snapshot.run, id: entry.id };
		open = false;
		await tick();
		inspect(entry.target);
		await tick();
		document.querySelector<HTMLElement>('[data-monitor-evidence]')?.focus();
	}
</script>

{#if item && (hidden?.id !== item.id || hidden.run !== snapshot.run) && !open}
	<aside
		class="bulletin"
		aria-label="Floor bulletin"
		class:urgent={item.critical}
		class:clear={item.resolved}
	>
		<div>
			<small
				>{item.resolved ? 'Recovery' : item.critical ? 'Urgent bulletin' : 'Floor bulletin'}</small
			>
			<strong role="status">{item.message}</strong>
		</div>
		<button onclick={() => follow(item)}>Inspect</button>
		<button
			aria-label="Dismiss bulletin" class="bulletin-dismiss"
			onclick={() => (hidden = { run: snapshot.run, id: item.id })}>×</button
		>
	</aside>
{/if}
<GameWindow {open} title="Customer dashboard" icon="Activity" tone="live"
	closeLabel="Close dashboard" dismiss={() => (open = false)} onclose={() => (open = false)}>
	<div class="cards" role="group" aria-label="Pinned metrics">
		{#each pinned as metric (metric.id)}
			{@const label = metric.id === 'promise' ? metric.label.replace(' · last second', '') : metricLabels[metric.id] ?? metric.label}
			<div class="reading" title={metric.label} class:unhealthy={metric.id === 'health' && metric.value === 'Offline'}
				class:negative={['affected', 'stale', 'writes'].includes(metric.id) && Number(metric.value) > 0}>
				<PixelIcon name={metricIcons[metric.id] ?? 'Activity'} size={16} />
				<div><small aria-label={metric.label}>{label}</small><strong>{metric.value}</strong></div>
			</div>
		{:else}
			<p>No pinned metrics.</p>
		{/each}
	</div>
	<details>
		<summary><PixelIcon name="Pin" size={13} /> Pin metrics <span>{pinned.length}/4</span></summary>
		<div class="choices">
			{#each snapshot.metrics as m (m.id)}
				<label
					><input
						type="checkbox"
						checked={ids.includes(m.id)}
						disabled={!ids.includes(m.id) && ids.length >= 4}
						onchange={() => pin(m.id)}
					/>{m.label}</label
				>
			{/each}
		</div>
	</details>
	<h3>Floor bulletins</h3>
	{#if snapshot.history.length}
		<ul>
			{#each snapshot.history as entry (entry.id)}
				<li>
					<PixelIcon name={entry.resolved ? 'Check' : entry.critical ? 'X' : 'Radio'} color={entry.resolved ? 'var(--lunar-mint)' : entry.critical ? 'var(--lunar-coral)' : 'var(--lunar-amber)'} size={16} />
					<div>
						<small>{entry.at.toFixed(1)} s</small><strong>{entry.message}</strong>
						{#if entry.detail}<p>{entry.detail}</p>{/if}
					</div>
					<button class="inspect" onclick={() => follow(entry)} aria-label={'Inspect: ' + entry.message}><PixelIcon name="Scan" size={15} /> Inspect</button>
				</li>
			{/each}
		</ul>
	{:else}<p class="quiet">No bulletins this run.</p>{/if}
</GameWindow>

<style>
	.bulletin {
		position: fixed;
		z-index: 8;
		bottom: calc(var(--dock-clearance, 15px) + 8px);
		right: 12px;
		width: max-content;
		max-width: min(28rem, calc(100vw - 24px));
		padding: 8px 10px;
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 1px solid var(--lunar-rim);
		border-left: 3px solid var(--lunar-amber);
		font: 13px/1.35 var(--lunar-pixel);
	}
	.bulletin, li { display:flex; align-items:center; gap:8px; }
	.bulletin.urgent { border-left-color:var(--lunar-coral); }
	.bulletin.clear { border-left-color:var(--lunar-mint); }
	.bulletin > div, li > div { flex:1; min-width:0; }
	strong, small { display:block; }
	small { font:11px/1.25 var(--lunar-pixel); color:var(--lunar-muted); }
	button, summary { cursor:pointer; }
	button {
		display:inline-flex;
		align-items:center;
		justify-content:center;
		gap:4px;
		min-height:32px;
		color:inherit;
		background:var(--lunar-inset);
		border:1px solid var(--lunar-edge);
		padding:4px 8px;
		font:inherit;
	}
	button:hover { border-color:var(--lunar-cyan); }
	.bulletin-dismiss { flex:none; min-width:32px; }
	.inspect { font-size:12px; }
	.cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
	.reading {
		--reading-color: var(--lunar-cyan);
		display:flex;
		align-items:center;
		gap:8px;
		min-width:0;
		padding:9px;
		border:1px solid var(--lunar-edge);
		background:var(--lunar-inset);
		color:var(--reading-color);
	}
	.reading > :global(svg), li > :global(svg) { flex:none; }
	.reading.negative, .reading.unhealthy { --reading-color:var(--lunar-coral); }
	.reading strong { font:19px/1.2 var(--lunar-pixel); margin-top:3px; overflow-wrap:anywhere; }
	h3 { margin:15px 0 7px; font:15px var(--lunar-pixel); }
	ul { list-style:none; margin:0; padding:0; }
	li { padding-block:8px; border-top:1px solid var(--lunar-edge); }
	p { margin:4px 0; color:var(--lunar-muted); }
	.quiet { padding:8px 0 0; border-top:1px solid var(--lunar-edge); }
	details { margin:8px 0 0; border:1px solid var(--lunar-edge); }
	summary { padding:7px 8px; }
	summary :global(svg) { color:var(--lunar-cyan); vertical-align:middle; }
	summary span { margin-left:4px; color:var(--lunar-muted); }
	.choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; padding:8px; }
	.choices label { display:flex; align-items:start; gap:4px; }
	input { accent-color:var(--lunar-cyan); }
	@media (max-width:420px) { .choices { grid-template-columns:1fr; } }
</style>
