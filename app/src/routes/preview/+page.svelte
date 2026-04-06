<script lang="ts">
	import {
		Cloud, DoorOpen, Server, Database, Zap, GitBranch, Layers, ShieldCheck,
		Settings, Play, Pause, FastForward, Bell, TrendingUp, TrendingDown,
		Cable, ArrowDown, ArrowUp, CheckCircle, AlertTriangle, XCircle,
		GripVertical, ChevronDown, X
	} from 'lucide-svelte';
	import { Button, Input, Dropdown, Card, StatusBadge, Alert, MetricBar, Toggle } from '$lib/ui';
	import '$lib/ui/theme.css';

	let dropdownValue = $state('Round Robin');
	let toggleChecked = $state(true);

	const icons = [
		{ name: 'Cloud / Internet', component: Cloud },
		{ name: 'Gateway', component: DoorOpen },
		{ name: 'Server', component: Server },
		{ name: 'Database', component: Database },
		{ name: 'Cache', component: Zap },
		{ name: 'Load Balancer', component: GitBranch },
		{ name: 'Worker Queue', component: Layers },
		{ name: 'Firewall', component: ShieldCheck },
		{ name: 'Settings', component: Settings },
		{ name: 'Play', component: Play },
		{ name: 'Pause', component: Pause },
		{ name: 'Speed', component: FastForward },
		{ name: 'Alert', component: Bell },
		{ name: 'Metric Up', component: TrendingUp },
		{ name: 'Metric Down', component: TrendingDown },
		{ name: 'Connection', component: Cable },
		{ name: 'GET Request', component: ArrowDown },
		{ name: 'POST Request', component: ArrowUp },
		{ name: 'Healthy', component: CheckCircle },
		{ name: 'Warning', component: AlertTriangle },
		{ name: 'Error', component: XCircle },
		{ name: 'Drag', component: GripVertical },
		{ name: 'Expand', component: ChevronDown },
		{ name: 'Close', component: X },
	];

	const listItems = [
		{ name: 'web-server-01', status: 'healthy' as const, connections: 24, latency: '45ms' },
		{ name: 'web-server-02', status: 'healthy' as const, connections: 31, latency: '52ms' },
		{ name: 'web-server-03', status: 'warning' as const, connections: 89, latency: '210ms' },
		{ name: 'db-primary', status: 'healthy' as const, connections: 12, latency: '8ms' },
		{ name: 'db-replica-01', status: 'error' as const, connections: 0, latency: '—' },
	];

	const metricGroups = [
		[{ value: '2,847', label: 'req/s' }],
		[{ value: '99.97%', label: 'uptime', color: 'green' as const }],
		[
			{ value: '45ms', label: 'p50' },
			{ value: '120ms', label: 'p95' },
			{ value: '340ms', label: 'p99', color: 'yellow' as const },
		],
		[{ value: '0.02%', label: 'error rate', color: 'green' as const }],
		[
			{ value: '$12,450', label: 'revenue' },
			{ value: '72', label: 'reputation' },
		],
	];
</script>

<svelte:head>
	<title>Design Preview — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="preview">
	<header class="preview-header">
		<h1>Scale Me to the Moon</h1>
		<p class="subtitle">Design System Preview — typography, palette, components, and node UI</p>
	</header>

	<!-- ─── TYPOGRAPHY ─── -->
	<section>
		<h2>Typography</h2>
		<p class="section-desc">Space Mono for headings, labels, and metrics. Geist for body text and UI copy.</p>

		<div class="type-samples">
			<div class="type-row">
				<span class="type-label">Page Title — Space Mono 20px</span>
				<span class="type-sample title">System Architecture Overview</span>
			</div>
			<div class="type-row">
				<span class="type-label">Section Heading — Space Mono 15px</span>
				<span class="type-sample heading">Server Pool Configuration</span>
			</div>
			<div class="type-row">
				<span class="type-label">Body — Geist 13px</span>
				<span class="type-sample body-text">Distribute incoming traffic across multiple backend servers using configurable load balancing algorithms.</span>
			</div>
			<div class="type-row">
				<span class="type-label">Label — Space Mono 11px</span>
				<span class="type-sample label-text">ACTIVE CONNECTIONS</span>
			</div>
			<div class="type-row">
				<span class="type-label">Metric Value — Space Mono 18px</span>
				<span class="type-sample metric-value">2,847 <span class="metric-label-inline">req/s</span></span>
			</div>
			<div class="type-row">
				<span class="type-label">Code / Data — Space Mono 12px</span>
				<span class="type-sample code-text">GET /api/users/42 → 200 OK (23ms)</span>
			</div>
		</div>
	</section>

	<!-- ─── COLORS ─── -->
	<section>
		<h2>Color Palette</h2>

		<h3>Monochrome Base</h3>
		<div class="color-grid">
			<div class="color-swatch bordered" style="background: #ffffff;">
				<span class="swatch-name dark">Background</span>
				<span class="swatch-hex dark">#ffffff</span>
			</div>
			<div class="color-swatch bordered" style="background: #f6f8fa;">
				<span class="swatch-name dark">Surface</span>
				<span class="swatch-hex dark">#f6f8fa</span>
			</div>
			<div class="color-swatch" style="background: #d1d9e0;">
				<span class="swatch-name dark">Border</span>
				<span class="swatch-hex dark">#d1d9e0</span>
			</div>
			<div class="color-swatch" style="background: #1b2332;">
				<span class="swatch-name">Primary</span>
				<span class="swatch-hex">#1b2332</span>
			</div>
			<div class="color-swatch" style="background: #2b3545;">
				<span class="swatch-name">Primary Hover</span>
				<span class="swatch-hex">#2b3545</span>
			</div>
		</div>

		<h3>Text</h3>
		<div class="color-grid">
			<div class="color-swatch bordered" style="background: #f6f8fa;">
				<span class="swatch-name" style="color: #1b2332;">Primary — #1b2332</span>
			</div>
			<div class="color-swatch bordered" style="background: #f6f8fa;">
				<span class="swatch-name" style="color: #656d76;">Secondary — #656d76</span>
			</div>
			<div class="color-swatch bordered" style="background: #f6f8fa;">
				<span class="swatch-name" style="color: #8b949e;">Dim — #8b949e</span>
			</div>
		</div>

		<h3>Accent Colors (status &amp; categorization only)</h3>
		<div class="color-grid">
			{#each [
				{ name: 'Blue', hex: '#0969da' },
				{ name: 'Green', hex: '#2da44e' },
				{ name: 'Orange', hex: '#e16f24' },
				{ name: 'Red', hex: '#e5534b' },
			] as color}
				<div class="color-swatch" style="background: {color.hex};">
					<span class="swatch-name">{color.name}</span>
					<span class="swatch-hex">{color.hex}</span>
				</div>
			{/each}
		</div>

		<h3>Traffic Dots</h3>
		<div class="dot-preview-row">
			<div class="dot-preview">
				<span class="dot-circle" style="background: var(--text-primary);"></span>
				<span>All traffic is uniform — small black dots. No color differentiation by default. The player unlocks observability tools to inspect and categorize traffic.</span>
			</div>
		</div>
	</section>

	<!-- ─── ICONS ─── -->
	<section>
		<h2>Icons</h2>
		<p class="section-desc">Lucide — monoline, geometric, 1.5px stroke. Always secondary to text.</p>
		<div class="icon-grid">
			{#each icons as icon}
				<div class="icon-item">
					<icon.component size={20} strokeWidth={1.5} />
					<span>{icon.name}</span>
				</div>
			{/each}
		</div>
	</section>

	<!-- ─── BUTTONS ─── -->
	<section>
		<h2>Buttons</h2>
		<div class="row">
			<Button variant="primary">Deploy Changes</Button>
			<Button variant="secondary">Configure</Button>
			<Button variant="danger">Shut Down</Button>
			<Button variant="secondary" disabled>Disabled</Button>
		</div>
		<div class="row" style="margin-top: 12px;">
			<Button><Play size={14} /> Start</Button>
			<Button><Pause size={14} /> Pause</Button>
			<Button><FastForward size={14} /> 2x Speed</Button>
		</div>
	</section>

	<!-- ─── INPUTS ─── -->
	<section>
		<h2>Inputs</h2>
		<div class="row">
			<Input id="text-input" label="Server Name" placeholder="e.g. web-server-04" />
			<Input id="number-input" label="Max Connections" type="number" value={100} />
			<Input id="disabled-input" label="Region (locked)" value="us-east-1" disabled />
		</div>
	</section>

	<!-- ─── DROPDOWN ─── -->
	<section>
		<h2>Dropdown</h2>
		<div style="max-width: 280px;">
			<Dropdown
				id="dropdown-lb"
				label="Load Balancing Algorithm"
				options={['Round Robin', 'Least Connections', 'IP Hash', 'Weighted', 'Least Response Time']}
				bind:value={dropdownValue}
			/>
		</div>
	</section>

	<!-- ─── CARDS ─── -->
	<section>
		<h2>Cards</h2>
		<div class="card-grid">
			<Card>
				<div class="card-header">
					<Server size={16} />
					<span>Web Server</span>
					<StatusBadge status="healthy" label="Healthy" />
				</div>
				<div class="card-metrics">
					<div class="card-metric"><span class="card-metric-value">847</span><span class="card-metric-label">req/s</span></div>
					<div class="card-metric"><span class="card-metric-value">45ms</span><span class="card-metric-label">latency</span></div>
					<div class="card-metric"><span class="card-metric-value">24</span><span class="card-metric-label">connections</span></div>
				</div>
			</Card>
			<Card>
				<div class="card-header">
					<Database size={16} />
					<span>Primary DB</span>
					<StatusBadge status="warning" label="Stressed" />
				</div>
				<div class="card-metrics">
					<div class="card-metric"><span class="card-metric-value">312</span><span class="card-metric-label">queries/s</span></div>
					<div class="card-metric"><span class="card-metric-value">180ms</span><span class="card-metric-label">latency</span></div>
					<div class="card-metric"><span class="card-metric-value">87%</span><span class="card-metric-label">capacity</span></div>
				</div>
			</Card>
			<Card>
				<div class="card-header">
					<Zap size={16} />
					<span>Cache</span>
					<StatusBadge status="error" label="Down" />
				</div>
				<div class="card-metrics">
					<div class="card-metric"><span class="card-metric-value">0</span><span class="card-metric-label">hit rate</span></div>
					<div class="card-metric"><span class="card-metric-value">—</span><span class="card-metric-label">latency</span></div>
					<div class="card-metric"><span class="card-metric-value">0</span><span class="card-metric-label">entries</span></div>
				</div>
			</Card>
		</div>
	</section>

	<!-- ─── LIST ─── -->
	<section>
		<h2>List</h2>
		<div class="list-container">
			<div class="list-header">
				<span class="list-col name-col">Component</span>
				<span class="list-col">Status</span>
				<span class="list-col">Connections</span>
				<span class="list-col">Latency</span>
			</div>
			{#each listItems as item}
				<div class="list-row">
					<span class="list-col name-col"><Server size={14} /> {item.name}</span>
					<span class="list-col"><StatusBadge status={item.status} /></span>
					<span class="list-col">{item.connections}</span>
					<span class="list-col">{item.latency}</span>
				</div>
			{/each}
		</div>
	</section>

	<!-- ─── TOOLTIP ─── -->
	<section>
		<h2>Tooltip</h2>
		<div class="tooltip-box">
			<div class="tooltip-title">req-48271</div>
			<div class="tooltip-row"><span class="tooltip-key">Type</span><span class="tooltip-val code-text">GET</span></div>
			<div class="tooltip-row"><span class="tooltip-key">Endpoint</span><span class="tooltip-val code-text">/api/users/42</span></div>
			<div class="tooltip-row"><span class="tooltip-key">Source</span><span class="tooltip-val">203.0.113.47</span></div>
			<div class="tooltip-row"><span class="tooltip-key">Region</span><span class="tooltip-val">us-east</span></div>
			<div class="tooltip-row"><span class="tooltip-key">Latency</span><span class="tooltip-val">23ms</span></div>
			<div class="tooltip-arrow"></div>
		</div>
		<span class="caption">Inverted dark tooltip — the one exception to flatness.</span>
	</section>

	<!-- ─── METRIC BAR ─── -->
	<section>
		<h2>HUD / Metric Bar</h2>
		<MetricBar groups={metricGroups} />
	</section>

	<!-- ─── ALERTS ─── -->
	<section>
		<h2>Alerts</h2>
		<div class="alert-stack">
			<Alert variant="info" time="3s ago">Traffic spike incoming — your site was posted on social media!</Alert>
			<Alert variant="warning" time="12s ago">web-server-03 latency exceeding 200ms threshold</Alert>
			<Alert variant="error" time="45s ago">db-replica-01 is offline — connection refused</Alert>
		</div>
	</section>

	<!-- ─── TOGGLE ─── -->
	<section>
		<h2>Toggles</h2>
		<Toggle label="Auto-scaling enabled" bind:checked={toggleChecked} />
	</section>

	<!-- ─── NODE UI MOCKUP ─── -->
	<section>
		<h2>Node-Based UI (Canvas Mockup)</h2>
		<p class="section-desc">Visual reference for how infrastructure nodes, edges, and traffic dots will appear on the PixiJS canvas.</p>

		<div class="canvas-mockup">
			<!-- Internet node -->
			<div class="mock-node internet" style="left: 40px; top: 100px;">
				<Cloud size={18} />
				<span class="mock-node-label">Internet</span>
				<span class="mock-node-stats">3 users</span>
			</div>

			<!-- Edge: Internet → Gateway -->
			<svg class="mock-edge" style="left: 160px; top: 128px; width: 100px; height: 2px;">
				<line x1="0" y1="1" x2="100" y2="1" stroke="#d1d9e0" stroke-width="1.5"/>
			</svg>
			<!-- Dots on edge — all uniform black -->
			<span class="mock-dot" style="left: 185px; top: 122px;"></span>
			<span class="mock-dot" style="left: 200px; top: 122px;"></span>
			<span class="mock-dot" style="left: 220px; top: 134px;"></span>
			<span class="mock-dot" style="left: 235px; top: 122px;"></span>

			<!-- Gateway node -->
			<div class="mock-node" style="left: 270px; top: 100px;">
				<DoorOpen size={18} />
				<span class="mock-node-label">Gateway</span>
				<span class="mock-node-stats">42 req/s</span>
			</div>

			<!-- Edge: Gateway → Server -->
			<svg class="mock-edge" style="left: 410px; top: 128px; width: 100px; height: 2px;">
				<line x1="0" y1="1" x2="100" y2="1" stroke="#d1d9e0" stroke-width="1.5"/>
			</svg>
			<span class="mock-dot" style="left: 435px; top: 122px;"></span>
			<span class="mock-dot" style="left: 455px; top: 134px;"></span>
			<span class="mock-dot" style="left: 470px; top: 122px;"></span>

			<!-- Server node (active — green border) -->
			<div class="mock-node active-green" style="left: 520px; top: 100px;">
				<Server size={18} />
				<span class="mock-node-label">Server</span>
				<span class="mock-node-stats">24 conn · 45ms</span>
			</div>

			<!-- Edge: Server → Database -->
			<svg class="mock-edge" style="left: 660px; top: 128px; width: 100px; height: 2px;">
				<line x1="0" y1="1" x2="100" y2="1" stroke="#d1d9e0" stroke-width="1.5"/>
			</svg>
			<span class="mock-dot" style="left: 690px; top: 122px;"></span>
			<span class="mock-dot" style="left: 715px; top: 134px;"></span>

			<!-- Database node (selected — primary border) -->
			<div class="mock-node selected" style="left: 770px; top: 100px;">
				<Database size={18} />
				<span class="mock-node-label">Database</span>
				<span class="mock-node-stats">12 qps · 8ms</span>
			</div>

			<!-- Second row: stressed node example -->
			<div class="mock-node active-orange" style="left: 270px; top: 230px;">
				<Server size={18} />
				<span class="mock-node-label">Server-02</span>
				<span class="mock-node-stats">89 conn · 210ms</span>
			</div>

			<!-- Error node example -->
			<div class="mock-node active-red" style="left: 520px; top: 230px;">
				<Database size={18} />
				<span class="mock-node-label">DB Replica</span>
				<span class="mock-node-stats">offline</span>
			</div>

			<!-- Labels -->
			<span class="mock-annotation" style="left: 270px; top: 310px;">Stressed (orange border)</span>
			<span class="mock-annotation" style="left: 520px; top: 310px;">Down (red border)</span>
			<span class="mock-annotation" style="left: 770px; top: 180px;">Selected (primary border)</span>
		</div>
	</section>
</div>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		background: var(--bg);
		color: var(--text-primary);
		font-family: var(--font-body);
		font-size: 17px;
		line-height: 1.5;
	}

	.preview {
		max-width: 1060px;
		margin: 0 auto;
		padding: 48px 24px 96px;
	}

	.preview-header {
		margin-bottom: 48px;
		border-bottom: 1px solid var(--border);
		padding-bottom: 24px;
	}

	.preview-header h1 { font-family: var(--font-heading); font-size: 36px; font-weight: 400; margin: 0 0 12px; letter-spacing: -0.5px; }
	.subtitle { color: var(--text-secondary); margin: 0; }

	section { margin-bottom: 48px; }

	h2 {
		font-family: var(--font-heading); font-size: 24px; font-weight: 400;
		margin: 0 0 12px; padding-bottom: 12px; border-bottom: 1px solid var(--border);
	}

	h3 { font-family: var(--font-heading); font-size: 16px; font-weight: 400; color: var(--text-secondary); margin: 16px 0 8px; }
	.section-desc { color: var(--text-secondary); margin: 4px 0 16px; }
	.row { display: flex; gap: 8px; flex-wrap: wrap; }
	.caption { font-size: 17px; color: var(--text-dim); margin-top: 8px; display: block; }

	/* ─── Typography samples ─── */
	.type-samples { display: flex; flex-direction: column; gap: 12px; }
	.type-row { display: flex; flex-direction: column; gap: 4px; padding: 12px 16px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); }
	.type-label { font-family: var(--font-mono); font-size: 17px; color: var(--text-dim); }
	.type-sample.title { font-family: var(--font-heading); font-size: 20px; font-weight: 400; }
	.type-sample.heading { font-family: var(--font-heading); font-size: 17px; font-weight: 400; }
	.type-sample.body-text { font-family: var(--font-body); font-size: 17px; color: var(--text-secondary); }
	.type-sample.label-text { font-family: var(--font-mono); font-size: 17px; color: var(--text-secondary); letter-spacing: 0.5px; }
	.type-sample.metric-value { font-family: var(--font-mono); font-size: 18px; }
	.metric-label-inline { font-family: var(--font-mono); font-size: 17px; color: var(--text-dim); }
	.code-text { font-family: var(--font-mono); font-size: 16px; color: var(--blue); }

	/* ─── Color swatches ─── */
	.color-grid { display: flex; gap: 8px; flex-wrap: wrap; }
	.color-swatch { width: 140px; height: 72px; border-radius: var(--radius-lg); display: flex; flex-direction: column; justify-content: flex-end; padding: 8px 10px; }
	.bordered { border: 1px solid var(--border); }
	.swatch-name { font-family: var(--font-mono); font-size: 17px; color: #ffffff; }
	.swatch-name.dark { color: var(--text-primary); }
	.swatch-hex { font-family: var(--font-mono); font-size: 16px; color: #ffffffcc; }
	.swatch-hex.dark { color: var(--text-secondary); }

	.dot-preview-row { display: flex; gap: 24px; margin-top: 8px; }
	.dot-preview { display: flex; align-items: center; gap: 10px; color: var(--text-secondary); font-size: 17px; }
	.dot-circle { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }

	/* ─── Icons ─── */
	.icon-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px; }
	.icon-item { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: var(--radius-md); color: var(--text-secondary); font-family: var(--font-mono); font-size: 17px; }
	.icon-item:hover { background: var(--surface); }
	.icon-item :global(svg) { color: var(--text-primary); flex-shrink: 0; }

	/* ─── Cards (internal layout) ─── */
	.card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; margin-top: 12px; }
	.card-header { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; font-family: var(--font-heading); font-weight: 400; font-size: 17px; }
	.card-header :global(svg) { color: var(--text-secondary); }
	.card-metrics { display: flex; gap: 16px; }
	.card-metric { display: flex; flex-direction: column; gap: 2px; }
	.card-metric-value { font-family: var(--font-mono); font-size: 18px; font-weight: 400; }
	.card-metric-label { font-family: var(--font-mono); font-size: 17px; color: var(--text-dim); }

	/* ─── List ─── */
	.list-container { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); overflow: hidden; margin-top: 12px; }
	.list-header { display: flex; padding: 10px 16px; border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 17px; color: var(--text-dim); }
	.list-row { display: flex; padding: 10px 16px; border-bottom: 1px solid var(--border); align-items: center; transition: background 150ms ease; font-size: 17px; color: var(--text-secondary); }
	.list-row:last-child { border-bottom: none; }
	.list-row:hover { background: var(--bg); }
	.list-col { flex: 1; display: flex; align-items: center; gap: 8px; }
	.name-col { flex: 2; font-family: var(--font-mono); font-size: 16px; }
	.list-col :global(svg) { color: var(--text-dim); }

	/* ─── Tooltip ─── */
	.tooltip-box { background: var(--primary); border-radius: var(--radius-md); padding: 10px 14px; max-width: 250px; position: relative; margin-top: 12px; }
	.tooltip-title { font-family: var(--font-mono); font-weight: 400; font-size: 16px; margin-bottom: 6px; color: #ffffff; }
	.tooltip-row { display: flex; justify-content: space-between; gap: 16px; font-size: 17px; padding: 2px 0; }
	.tooltip-key { color: #8b949e; }
	.tooltip-val { color: #e6edf3; }
	.tooltip-box .code-text { color: #6cb6ff; }
	.tooltip-arrow { position: absolute; bottom: -5px; left: 20px; width: 10px; height: 10px; background: var(--primary); transform: rotate(45deg); }

	/* ─── Alerts ─── */
	.alert-stack { display: flex; flex-direction: column; gap: 6px; margin-top: 12px; }

	/* ─── Node UI Mockup ─── */
	.canvas-mockup {
		position: relative;
		background: var(--bg);
		background-image: radial-gradient(circle, #d1d9e0 0.5px, transparent 0.5px);
		background-size: 20px 20px;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		height: 360px;
		margin-top: 12px;
		overflow: hidden;
	}

	.mock-node {
		position: absolute;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 12px 20px;
		background: var(--bg);
		border: 1.5px solid var(--border);
		border-radius: var(--radius-lg);
		min-width: 120px;
		text-align: center;
	}

	.mock-node :global(svg) { color: var(--text-secondary); }

	.mock-node-label {
		font-family: var(--font-mono);
		font-size: 16px;
		color: var(--text-primary);
	}

	.mock-node-stats {
		font-family: var(--font-mono);
		font-size: 16px;
		color: var(--text-dim);
	}

	.mock-node.active-green { border-color: var(--green); }
	.mock-node.active-orange { border-color: var(--orange); }
	.mock-node.active-red { border-color: var(--red); }
	.mock-node.selected { border-color: var(--primary); border-width: 2px; }
	.mock-node.internet { border-style: dashed; }

	.mock-edge {
		position: absolute;
		overflow: visible;
	}

	.mock-dot {
		position: absolute;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-primary);
	}

	.mock-annotation {
		position: absolute;
		font-family: var(--font-mono);
		font-size: 16px;
		color: var(--text-dim);
	}

	/* ─── Scrollbar ─── */
	:global(::-webkit-scrollbar) { width: 6px; }
	:global(::-webkit-scrollbar-track) { background: transparent; }
	:global(::-webkit-scrollbar-thumb) { background: var(--border); border-radius: 3px; }
	:global(::-webkit-scrollbar-thumb:hover) { background: var(--text-dim); }
</style>
