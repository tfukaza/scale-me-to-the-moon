<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { Application } from 'pixi.js';
	import { ProcessRenderer } from '$lib/renderer/process-renderer';
	import type {
		ProcessNodeDef,
		ProcessConnectionDef,
		PipelineDef,
		ProcessGraph,
		LiveTaskState,
	} from '$lib/renderer/process-renderer';
	import '$lib/ui/theme.css';

	let canvas: HTMLCanvasElement;
	let app: Application | null = null;
	let renderer: ProcessRenderer | null = null;
	let waveCount = $state(3);
	let demoTimer: ReturnType<typeof setInterval> | null = null;

	function onWaveCountChange(e: Event) {
		const val = parseInt((e.target as HTMLInputElement).value);
		waveCount = val;
		// Demo loop reads waveCount each tick — no renderer call needed.
	}

	// ─── Upload Blog Post pipeline ───
	const nodes: ProcessNodeDef[] = [
		{
			id: 'adapter-internet', x: 80, y: 240, type: 'adapter',
			label: '10.0.0.2', sublabel: 'Internet',
			meta: { arrow: '↔' },
		},
		{
			id: 'trigger', x: 230, y: 240, type: 'trigger',
			label: 'TRIGGER', sublabel: 'POST /api/blog/upload',
			meta: { method: 'POST', endpoint: '/api/blog/upload', threads: '4' },
		},
		{
			id: 'splitter', x: 400, y: 240, type: 'splitter',
			label: 'Extract Fields', sublabel: 'Parse body → fields',
			meta: { fields: ['title', 'body', 'author_id', 'thumbnail'] },
		},
		{
			id: 'constructor', x: 560, y: 240, type: 'constructor',
			label: 'Build Query',
			meta: { fields: ['title', 'body', 'author_id', 'thumbnail'], query: 'INSERT INTO blog_posts' },
		},
		{
			id: 'send-query', x: 740, y: 240, type: 'send',
			label: 'Query DB', sublabel: 'Write → 127.0.0.1',
			meta: { tier: 'direct connection' },
		},
		{
			id: 'adapter-db', x: 740, y: 80, type: 'adapter',
			label: '127.0.0.1', sublabel: 'Embedded DB',
			meta: { arrow: '↕', dbAdapter: 'true' },
		},
		{
			id: 'on-response', x: 740, y: 420, type: 'event',
			label: 'On Response', sublabel: 'DB write acknowledged',
		},
		{
			id: 'send-ok', x: 520, y: 420, type: 'ok',
			label: 'Send 200 OK', sublabel: '→ original sender',
		},
		{
			id: 'relay-return', x: 200, y: 350, type: 'relay',
			label: '',
		},
	];

	const connections: ProcessConnectionDef[] = [
		{ from: 'adapter-internet', to: 'trigger',      dotType: 'packet' },
		{ from: 'trigger',          to: 'splitter',      dotType: 'packet' },
		{ from: 'splitter',         to: 'constructor',   dotType: 'fields', fromPort: 'right-0', toPort: 'left-0' },
		{ from: 'splitter',         to: 'constructor',   dotType: 'fields', fromPort: 'right-1', toPort: 'left-1' },
		{ from: 'splitter',         to: 'constructor',   dotType: 'fields', fromPort: 'right-2', toPort: 'left-2' },
		{ from: 'splitter',         to: 'constructor',   dotType: 'fields', fromPort: 'right-3', toPort: 'left-3' },
		{ from: 'constructor',      to: 'send-query',    dotType: 'query' },
		{ from: 'send-query',       to: 'adapter-db',    dotType: 'query',    fromPort: 'top', toPort: 'bottom' },
		{ from: 'adapter-db',       to: 'on-response',   dotType: 'response', fromPort: 'bottom', toPort: 'top', dashed: true },
		{ from: 'on-response',      to: 'send-ok',       dotType: 'response' },
		{ from: 'send-ok',          to: 'relay-return',   dotType: 'response' },
		{ from: 'relay-return',     to: 'adapter-internet', dotType: 'response', toPort: 'bottom' },
	];

	// Wrap the hardcoded nodes/connections into a single PipelineDef so the
	// preview keeps working with the new pipelines-based API.
	const previewPipeline: PipelineDef = {
		ruleId: 'preview-upload',
		trigger: { httpMethod: 'POST', endpoint: '/api/blog/upload' },
		nodes,
		connections,
		segments: [
			{
				index: 0,
				connectionIndices: connections.map((_, i) => i),
				totalCost: 1,
			},
		],
	};

	onMount(async () => {
		const container = canvas.parentElement!;
		app = new Application();
		await app.init({
			canvas,
			width: container.clientWidth,
			height: 540,
			antialias: true,
			resolution: window.devicePixelRatio || 1,
			autoDensity: true,
		});

		const previewGraph: ProcessGraph = {
			sharedNodes: [],
			pipelines: [previewPipeline],
		};
		renderer = new ProcessRenderer(app.stage, app.ticker, previewGraph);
		app.ticker.start();

		// Demo loop: synthesize a moving set of LiveTaskStates so the preview
		// shows animated dots without a real ComputeEngine. Replaces the old
		// decorative particle system. Each "wave" gets one synthetic task whose
		// progress sweeps 0 → 1 over a fixed cycle.
		const cycleMs = 4000;
		const start = performance.now();
		demoTimer = setInterval(() => {
			if (!renderer) return;
			const now = performance.now();
			const states: LiveTaskState[] = [];
			for (let w = 0; w < waveCount; w++) {
				const offset = (w * cycleMs) / Math.max(1, waveCount);
				const t = (((now - start) + offset) % cycleMs) / cycleMs;
				// Synthetic walker entity: cycle through trigger → link1 → db → link2 → ok
				// over the demo cycleMs so the preview exercises both node anim
				// and link flash without a real walker behind it.
				const ruleId = previewPipeline.ruleId;
				const stops: Array<{ id: string; kind: 'compute' | 'link' }> = [
					{ id: `${ruleId}::trigger`, kind: 'compute' },
					{ id: `${ruleId}::link1`,   kind: 'link'    },
					{ id: `${ruleId}::db`,      kind: 'compute' },
					{ id: `${ruleId}::link2`,   kind: 'link'    },
					{ id: `${ruleId}::ok`,      kind: 'compute' },
				];
				const stopMs = cycleMs / stops.length;
				const stopIdx = Math.min(stops.length - 1, Math.floor(t * stops.length));
				const stop = stops[stopIdx];
				const elapsedInStop = (t * cycleMs) - stopIdx * stopMs;
				states.push({
					taskId: `demo-${w}`,
					ruleId,
					segmentIndex: 0,
					progressInSegment: t,
					phase: 'parse',
					entityId: stop.id,
					entityKind: stop.kind,
					elapsedMsOnEntity: elapsedInStop,
					predictedRemainingMs: stopMs - elapsedInStop,
					packetPurpose: 'request',
				});
			}
			renderer.setLiveTasks(states);
		}, 33);
	});

	onDestroy(() => {
		if (demoTimer) clearInterval(demoTimer);
		renderer?.destroy();
		app?.destroy(true);
	});
</script>

<svelte:head>
	<title>Server Popup (Node UI) — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="page">
	<a href="/preview" class="back-link">&larr; Back to preview</a>
	<h1>Server Popup — Node UI Canvas</h1>
	<p class="subtitle">Visual dataflow programming inside the server using PixiJS. Packets animate through process nodes, splitting into fields and recombining into queries.</p>

	<div class="popup-mock">
		<div class="popup-header">
			<div class="popup-title">
				<span class="server-icon">S</span>
				<span>Moonberry Pi</span>
				<span class="badge">server</span>
				<span class="badge">20 vHz</span>
			</div>
			<div class="popup-controls">
				<label class="thread-slider">
					<span class="control-label">THREADS</span>
					<input type="range" min="1" max="100" step="1" value={waveCount} oninput={onWaveCountChange} />
					<span class="control-value">{waveCount}</span>
				</label>
			</div>
		</div>

		<div class="canvas-container">
			<canvas bind:this={canvas}></canvas>
		</div>
	</div>
</div>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		background: var(--bg);
		color: var(--text-primary);
		font-family: var(--font-body);
	}

	.page {
		max-width: 1050px;
		margin: 40px auto;
		padding: 0 var(--space-lg);
	}

	.back-link {
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--text-dim);
		text-decoration: none;
	}
	.back-link:hover { color: var(--text-primary); }

	h1 {
		font-family: var(--font-heading);
		font-size: 22px;
		font-weight: 700;
		margin: var(--space-md) 0 var(--space-xs);
	}

	.subtitle {
		color: var(--text-secondary);
		font-size: 13px;
		margin: 0 0 var(--space-xl);
	}

	.popup-mock {
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		overflow: hidden;
	}

	.popup-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-md) var(--space-lg);
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	.popup-title {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
	}

	.server-icon {
		width: 22px;
		height: 22px;
		background: var(--primary);
		color: #fff;
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-sm);
	}

	.badge {
		font-size: 11px;
		font-weight: 500;
		padding: 2px 8px;
		border-radius: 10px;
		background: var(--surface);
		color: var(--text-secondary);
		border: 1px solid var(--border);
	}

	.popup-controls {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.thread-slider {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-secondary);
	}

	.control-label {
		font-weight: 700;
		font-size: 10px;
		color: var(--text-dim);
		letter-spacing: 0.5px;
	}

	.control-value {
		min-width: 24px;
		text-align: right;
		font-weight: 700;
		color: var(--text-primary);
	}

	.thread-slider input[type="range"] {
		width: 100px;
		accent-color: var(--primary);
	}

	.canvas-container {
		width: 100%;
		height: 540px;
	}

	.canvas-container canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
