<script lang="ts">
	import '$lib/ui/theme.css';
	import { onMount, onDestroy } from 'svelte';
	import { Play, Pause, SkipForward, RotateCcw } from 'lucide-svelte';
	import { MockBackend } from '$lib/agent-prototype/MockBackend';
	import { SyncFrontend } from '$lib/agent-prototype/Frontend';
	import { AgentSimulation } from '$lib/agent-prototype/AgentSimulation';
	import { BLOG_SCENARIO } from '$lib/agent-prototype/scenario-blog';
	import AgentDashboard from '$lib/ui/AgentDashboard.svelte';

	// Standalone POC — uses SyncFrontend so handles resolve immediately
	// against the in-memory MockBackend. The main game uses NetworkFrontend
	// (lib/agent-prototype/NetworkFrontend.ts) which routes via real packets.
	let backend = new MockBackend();
	let frontend = new SyncFrontend(backend);
	let sim = new AgentSimulation(frontend, BLOG_SCENARIO);

	let playing = $state(true);
	let speed = $state(1);
	let tickCounter = $state(0);

	let rafId: number | null = null;
	let lastFrame: number = 0;

	function step(simSeconds: number): void {
		const sub = 0.1;
		let remaining = simSeconds;
		while (remaining > 0) {
			const dt = Math.min(sub, remaining);
			sim.tick(dt);
			remaining -= dt;
		}
		tickCounter++;
	}

	function frame(t: number): void {
		if (lastFrame === 0) lastFrame = t;
		const realDt = Math.min(0.1, (t - lastFrame) / 1000);
		lastFrame = t;
		if (playing) step(realDt * speed);
		rafId = requestAnimationFrame(frame);
	}

	onMount(() => {
		rafId = requestAnimationFrame(frame);
	});

	onDestroy(() => {
		if (rafId !== null) cancelAnimationFrame(rafId);
		sim.dispose();
	});

	function reset(): void {
		sim.dispose();
		backend = new MockBackend();
		frontend = new SyncFrontend(backend);
		sim = new AgentSimulation(frontend, BLOG_SCENARIO);
		lastFrame = 0;
		tickCounter++;
	}

	function singleStep(): void {
		playing = false;
		step(0.5);
	}
</script>

<svelte:head>
	<title>Agent Prototype — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="page">
	<a href="/preview" class="back-link">← Back to preview</a>
	<h1>Agent Prototype</h1>
	<p class="subtitle">
		Switchboard view: agents on the left, frontend buttons on the right. Lines flash when an agent
		clicks a button. Standalone — uses SyncFrontend (handles resolve immediately, no network).
	</p>

	<!-- POC-only controls (the main game uses its own play/pause/speed). -->
	<div class="controls">
		<button class="ctrl" onclick={() => (playing = !playing)}>
			{#if playing}<Pause size={14} />{:else}<Play size={14} />{/if}
			{playing ? 'Pause' : 'Play'}
		</button>
		<button class="ctrl" onclick={singleStep}><SkipForward size={14} /> Step</button>
		<button class="ctrl" onclick={reset}><RotateCcw size={14} /> Reset</button>
		<div class="speed-group">
			<span class="speed-label">Speed</span>
			{#each [1, 2, 5, 10] as opt (opt)}
				<button class="speed-btn" class:active={speed === opt} onclick={() => (speed = opt)}>{opt}×</button>
			{/each}
		</div>
	</div>

	<AgentDashboard {sim} {frontend} mockBackend={backend} {tickCounter} />
</div>

<style>
	.page {
		min-height: 100vh;
		background: var(--bg);
		color: var(--text-primary);
		font-family: var(--font-body);
		padding: var(--space-xl) var(--space-2xl);
		max-width: 1400px;
		margin: 0 auto;
	}

	.back-link {
		display: inline-block;
		font-size: 12px;
		color: var(--text-secondary);
		text-decoration: none;
		margin-bottom: var(--space-md);
	}
	.back-link:hover { color: var(--primary); }

	h1 {
		font-family: var(--font-heading);
		font-size: 22px;
		font-weight: 700;
		margin: 0 0 var(--space-xs);
	}
	.subtitle {
		color: var(--text-secondary);
		font-size: 13px;
		margin: 0 0 var(--space-lg);
	}

	.controls {
		display: flex;
		gap: var(--space-md);
		align-items: center;
		padding: var(--space-md);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		margin-bottom: var(--space-md);
		flex-wrap: wrap;
	}
	.ctrl {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		padding: 6px 10px;
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		background: var(--surface);
		color: var(--text-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.ctrl:hover { border-color: var(--primary); }

	.speed-group { display: inline-flex; gap: 4px; align-items: center; }
	.speed-label {
		font-family: var(--font-mono); font-size: 11px;
		text-transform: uppercase; letter-spacing: 0.5px;
		color: var(--text-secondary); margin-right: 2px;
	}
	.speed-btn {
		padding: 4px 8px; font-family: var(--font-mono); font-size: 11px;
		background: var(--surface); color: var(--text-secondary);
		border: 1px solid var(--border); border-radius: var(--radius-sm); cursor: pointer;
	}
	.speed-btn.active { background: var(--primary); color: var(--bg); border-color: var(--primary); }
</style>
