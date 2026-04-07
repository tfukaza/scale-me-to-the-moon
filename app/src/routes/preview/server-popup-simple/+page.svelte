<script lang="ts">
	import '$lib/ui/theme.css';
	import {
		Server, HardDrive, ArrowRightLeft, ChevronRight,
		Plus, X, Database, Send, FileCode, Plug,
		Activity, Wifi, Cpu,
	} from 'lucide-svelte';

	interface MockAdapter { ip: string; speed: number; connectedTo: string; }

	interface SimpleProcess {
		id: string;
		name: string;
		type: 'handler' | 'database';
		icon: typeof Server;
		// handler fields
		method?: string;
		endpoint?: string;
		adapter?: string;
		targetIp?: string;
		operation?: 'read' | 'write';
		connectionTier?: 'direct' | 'pool-sync' | 'pool-async';
		poolSize?: number;
		// database fields
		storeInfo?: string;
	}

	const adapters: MockAdapter[] = [
		{ ip: '10.0.0.2', speed: 32, connectedTo: 'Internet' },
	];

	const processes: SimpleProcess[] = [
		{
			id: 'proc-upload', name: 'Upload Blog Post', type: 'handler', icon: ArrowRightLeft,
			method: 'POST', endpoint: '/api/blog/upload', adapter: '10.0.0.2',
			targetIp: '127.0.0.1', operation: 'write', connectionTier: 'direct',
		},
		{
			id: 'proc-read', name: 'Read Blog Post', type: 'handler', icon: ArrowRightLeft,
			method: 'GET', endpoint: '/api/blog/read', adapter: '10.0.0.2',
			targetIp: '127.0.0.1', operation: 'read', connectionTier: 'direct',
		},
		{
			id: 'db-embedded', name: 'SQLite Database', type: 'database', icon: HardDrive,
			storeInfo: '32/64B · 8 entries',
		},
	];

	type Tab = 'overview' | 'adapters' | 'processes';
	let activeTab = $state<Tab>('processes');
	let selectedProcessId = $state<string | null>('proc-upload');
	let selectedProcess = $derived(processes.find(p => p.id === selectedProcessId) ?? null);
</script>

<svelte:head>
	<title>Server Popup (Simple) — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="page">
	<a href="/preview" class="back-link">← Back to preview</a>
	<h1>Server Popup — Beginner Mode</h1>
	<p class="subtitle">Simplified process configuration. Auto-maps fields 1:1. No separate extract/format/response steps.</p>

	<div class="popup-mock">
		<div class="popup-header">
			<div class="popup-title">
				<Server size={18} />
				<span>Moonberry Pi</span>
				<span class="badge">server</span>
				<span class="badge">20 vHz</span>
			</div>
			<button class="close-btn"><X size={16} /></button>
		</div>

		<div class="tabs">
			<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
			<div class="tab" class:active={activeTab === 'overview'} onclick={() => activeTab = 'overview'}><Activity size={13} /> Overview</div>
			<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
			<div class="tab" class:active={activeTab === 'adapters'} onclick={() => activeTab = 'adapters'}><Wifi size={13} /> Adapters</div>
			<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
			<div class="tab" class:active={activeTab === 'processes'} onclick={() => activeTab = 'processes'}><Cpu size={13} /> Processes</div>
		</div>

		<div class="tab-content">

			{#if activeTab === 'overview'}
				<div class="tab-panel overview-panel">
					<div class="power-controls">
						<button class="power-btn">↻ Restart</button>
						<button class="power-btn power-shutdown">⏻ Shut Down</button>
						<span class="power-status">● Running</span>
					</div>
					<div class="overview-layout">
						<div class="gauges">
							<div class="gauge">
								<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" stroke-width="6"/><circle cx="50" cy="50" r="42" fill="none" stroke="var(--orange)" stroke-width="6" stroke-dasharray="{42*2*3.14159*0.45} {42*2*3.14159*0.55}" stroke-dashoffset="{42*2*3.14159*0.25}" stroke-linecap="round"/><text x="50" y="46" text-anchor="middle" class="gv">45%</text><text x="50" y="58" text-anchor="middle" class="gl">CPU</text></svg>
							</div>
							<div class="gauge">
								<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" stroke-width="6"/><circle cx="50" cy="50" r="42" fill="none" stroke="var(--green)" stroke-width="6" stroke-dasharray="{42*2*3.14159*0.167} {42*2*3.14159*0.833}" stroke-dashoffset="{42*2*3.14159*0.25}" stroke-linecap="round"/><text x="50" y="46" text-anchor="middle" class="gv">1/6</text><text x="50" y="58" text-anchor="middle" class="gl">Queue</text></svg>
							</div>
							<div class="gauge">
								<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" stroke-width="6"/><circle cx="50" cy="50" r="42" fill="none" stroke="var(--blue)" stroke-width="6" stroke-dasharray="{42*2*3.14159*0.5} {42*2*3.14159*0.5}" stroke-dashoffset="{42*2*3.14159*0.25}" stroke-linecap="round"/><text x="50" y="46" text-anchor="middle" class="gv">32/64B</text><text x="50" y="58" text-anchor="middle" class="gl">Store</text></svg>
							</div>
						</div>
						<div class="config-sidebar">
							<div class="section-label">CONFIG</div>
							<div class="cfg-item"><span class="cfg-k">Queue</span><span class="cfg-v">6</span></div>
							<div class="cfg-item"><span class="cfg-k">CPU</span><span class="cfg-v">20 vHz</span></div>
							<div class="cfg-item"><span class="cfg-k">Store</span><span class="cfg-v">64 B</span></div>
							<div class="cfg-item"><span class="cfg-k">Conn</span><span class="cfg-v">direct</span></div>
						</div>
					</div>
				</div>

			{:else if activeTab === 'adapters'}
				<div class="tab-panel adapters-panel">
					<div class="section-label">NETWORK ADAPTERS</div>
					{#each adapters as a}
						<div class="adapter-card">
							<div class="adapter-ip">{a.ip} <span class="adapter-peer">← {a.connectedTo}</span></div>
							<div class="adapter-detail">Speed: {a.speed} B/s · Send: 0 · Recv: 0</div>
						</div>
					{/each}
					<button class="add-btn"><Plus size={12} /> Add Adapter</button>
				</div>

			{:else if activeTab === 'processes'}
				<div class="tab-panel processes-panel">
					<!-- Process list -->
					<div class="proc-list-col">
						<div class="section-label">PROCESSES</div>
						<div class="process-list">
							{#each processes as proc}
								<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
								<div class="process-item" class:selected={selectedProcessId === proc.id} onclick={() => selectedProcessId = proc.id}>
									<svelte:component this={proc.icon} size={14} />
									<div class="process-info">
										<span class="process-name">{proc.name}</span>
										{#if proc.type === 'handler'}
											<span class="process-meta">{proc.method} {proc.endpoint}</span>
										{:else}
											<span class="process-meta">{proc.storeInfo}</span>
										{/if}
									</div>
									<ChevronRight size={12} />
								</div>
							{/each}
						</div>
						<button class="add-btn">+ Add Process</button>
					</div>

					<!-- Simple detail -->
					<div class="proc-detail-col">
						{#if selectedProcess?.type === 'handler'}
							<div class="section-label">PROCESS CONFIG</div>

							<!-- Single card — everything in one place -->
							<div class="simple-card">
								<div class="simple-header">
									<Plug size={14} />
									<span>Trigger</span>
								</div>
								<div class="simple-body">
									<div class="field-row">
										<span class="fl">Method</span>
										<select class="fs">
											<option selected={selectedProcess.method === 'POST'}>POST</option>
											<option selected={selectedProcess.method === 'GET'}>GET</option>
											<option>PUT</option>
											<option>DELETE</option>
										</select>
									</div>
									<div class="field-row">
										<span class="fl">Endpoint</span>
										<input class="fi" type="text" value={selectedProcess.endpoint} />
									</div>
									<div class="field-row">
										<span class="fl">Adapter</span>
										<select class="fs">
											{#each adapters as a}
												<option selected>{a.ip} (← {a.connectedTo})</option>
											{/each}
										</select>
									</div>
								</div>
							</div>

							<div class="simple-arrow">↓</div>

							<div class="simple-card">
								<div class="simple-header">
									<Database size={14} />
									<span>Database</span>
								</div>
								<div class="simple-body">
									<div class="field-row">
										<span class="fl">Target</span>
										<select class="fs">
											<option selected={selectedProcess.targetIp === '127.0.0.1'}>127.0.0.1 (localhost)</option>
											<option>10.0.0.1 (Internet)</option>
										</select>
									</div>
									<div class="field-row">
										<span class="fl">Operation</span>
										<select class="fs">
											<option selected={selectedProcess.operation === 'write'}>Write</option>
											<option selected={selectedProcess.operation === 'read'}>Read</option>
										</select>
									</div>
									<div class="divider"></div>
									<div class="sub-label">CONNECTION</div>
									<div class="field-row">
										<span class="fl">Tier</span>
										<select class="fs">
											<option selected={selectedProcess.connectionTier === 'direct'}>Tier 1: Direct</option>
											<option selected={selectedProcess.connectionTier === 'pool-sync'}>Tier 2: Pool (sync)</option>
											<option selected={selectedProcess.connectionTier === 'pool-async'}>Tier 2: Pool (async)</option>
										</select>
									</div>
									{#if selectedProcess.connectionTier === 'pool-sync' || selectedProcess.connectionTier === 'pool-async'}
										<div class="field-row">
											<span class="fl">Pool Size</span>
											<input class="fi" type="number" value={selectedProcess.poolSize ?? 5} min="1" max="50" />
										</div>
									{/if}
								</div>
							</div>

							<div class="auto-note">
								Fields are mapped 1:1 automatically. Response is sent back to the original sender.
							</div>

						{:else if selectedProcess?.type === 'database'}
							<div class="section-label">DATABASE</div>
							<div class="db-header"><HardDrive size={16} /> <span>{selectedProcess.name}</span></div>
							<div class="config-list">
								<div class="config-row"><span class="ck">Address</span><span class="cv">127.0.0.1</span></div>
								<div class="config-row"><span class="ck">Capacity</span><span class="cv">64 B</span></div>
								<div class="config-row"><span class="ck">Used</span><span class="cv">32 B</span></div>
								<div class="config-row"><span class="ck">Entries</span><span class="cv">8</span></div>
							</div>
						{:else}
							<div class="empty-section">
								<span class="empty-text">Select a process</span>
							</div>
						{/if}
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	:global(body) { margin: 0; padding: 0; background: var(--bg); color: var(--text-primary); font-family: var(--font-body); font-size: 13px; line-height: 1.5; }
	.page { max-width: 900px; margin: 0 auto; padding: 48px 24px 96px; }
	.back-link { font-family: var(--font-mono); font-size: 12px; color: var(--text-dim); text-decoration: none; display: inline-block; margin-bottom: 16px; }
	.back-link:hover { color: var(--text-primary); }
	h1 { font-family: var(--font-heading); font-size: 24px; font-weight: 400; margin: 0 0 8px; }
	.subtitle { color: var(--text-secondary); margin: 0 0 32px; }
	.popup-mock { border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg); overflow: hidden; }

	.popup-header { display: flex; align-items: center; justify-content: space-between; padding: var(--space-lg); border-bottom: 1px solid var(--border); }
	.popup-title { display: flex; align-items: center; gap: var(--space-sm); font-family: var(--font-mono); font-size: 15px; font-weight: 700; }
	.popup-title :global(svg) { color: var(--text-secondary); }
	.badge { font-family: var(--font-mono); font-size: 11px; color: var(--text-dim); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 1px 6px; font-weight: 400; }
	.close-btn { background: none; border: 1px solid transparent; padding: 4px; cursor: pointer; color: var(--text-dim); border-radius: var(--radius-sm); display: flex; }
	.close-btn:hover { color: var(--text-primary); border-color: var(--border); }

	.tabs { display: flex; border-bottom: 1px solid var(--border); padding: 0 var(--space-lg); }
	.tab { display: flex; align-items: center; gap: 6px; padding: var(--space-sm) var(--space-lg); font-family: var(--font-mono); font-size: 12px; color: var(--text-dim); cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; }
	.tab:hover { color: var(--text-primary); }
	.tab.active { color: var(--text-primary); border-bottom-color: var(--primary); }
	.tab :global(svg) { flex-shrink: 0; }

	.tab-content { min-height: 350px; }
	.tab-panel { padding: var(--space-lg); }
	.section-label { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); letter-spacing: 0.5px; margin-bottom: var(--space-sm); }

	/* Overview */
	.overview-panel { max-width: 600px; }
	.power-controls { display: flex; align-items: center; gap: var(--space-sm); margin-bottom: var(--space-lg); }
	.power-btn { font-family: var(--font-mono); font-size: 11px; border: 1px solid var(--border); border-radius: var(--radius-md); padding: 6px 14px; cursor: pointer; background: var(--bg); color: var(--text-secondary); }
	.power-btn:hover { border-color: var(--text-dim); color: var(--text-primary); }
	.power-shutdown:hover { border-color: var(--red); color: var(--red); }
	.power-status { font-family: var(--font-mono); font-size: 11px; color: var(--green); margin-left: auto; }
	.overview-layout { display: grid; grid-template-columns: 1fr auto; gap: var(--space-lg); }
	.gauges { display: flex; gap: var(--space-xl); }
	.gauge { width: 100px; height: 100px; }
	.gauge svg { width: 100%; height: 100%; }
	:global(.gv) { font-family: var(--font-mono); font-size: 14px; fill: var(--text-primary); font-weight: 600; }
	:global(.gl) { font-family: var(--font-mono); font-size: 9px; fill: var(--text-dim); }
	.config-sidebar { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-md); min-width: 120px; }
	.cfg-item { display: flex; justify-content: space-between; gap: var(--space-md); padding: 3px 0; border-bottom: 1px solid var(--border); }
	.cfg-item:last-child { border-bottom: none; }
	.cfg-k { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }
	.cfg-v { font-family: var(--font-mono); font-size: 11px; font-weight: 600; }

	/* Adapters */
	.adapters-panel { max-width: 500px; }
	.adapter-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-sm) var(--space-md); margin-bottom: var(--space-sm); }
	.adapter-ip { font-family: var(--font-mono); font-size: 12px; font-weight: 600; }
	.adapter-peer { font-weight: 400; color: var(--text-dim); }
	.adapter-detail { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); margin-top: 2px; }
	.add-btn { font-family: var(--font-mono); font-size: 11px; background: none; border: 1px dashed var(--border); border-radius: var(--radius-md); padding: var(--space-sm); color: var(--text-dim); cursor: pointer; width: 100%; display: flex; align-items: center; justify-content: center; gap: 4px; }
	.add-btn:hover { border-color: var(--primary); color: var(--text-primary); }

	/* Processes */
	.processes-panel { display: grid; grid-template-columns: 220px 1fr; gap: 0; padding: 0; }
	.proc-list-col { padding: var(--space-lg); border-right: 1px solid var(--border); }
	.proc-detail-col { padding: var(--space-lg); }
	.process-list { display: flex; flex-direction: column; gap: 2px; margin-bottom: var(--space-sm); }
	.process-item { display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-sm) var(--space-md); border-radius: var(--radius-md); cursor: pointer; border: 1px solid transparent; }
	.process-item:hover { background: var(--surface); }
	.process-item.selected { background: var(--surface); border-color: var(--border); }
	.process-item :global(svg) { color: var(--text-dim); flex-shrink: 0; }
	.process-item.selected :global(svg) { color: var(--text-primary); }
	.process-info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
	.process-name { font-family: var(--font-mono); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.process-meta { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }

	/* Simple cards */
	.simple-card { border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; max-width: 450px; }
	.simple-header { display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-sm) var(--space-md); background: var(--surface); border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 12px; font-weight: 600; }
	.simple-header :global(svg) { color: var(--text-secondary); }
	.simple-body { padding: var(--space-md); display: flex; flex-direction: column; gap: var(--space-sm); }
	.simple-arrow { text-align: center; font-family: var(--font-mono); font-size: 16px; color: var(--text-dim); padding: var(--space-xs) 0; }

	.field-row { display: flex; align-items: center; gap: var(--space-sm); }
	.fl { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); width: 65px; flex-shrink: 0; }
	.fs, .fi { font-family: var(--font-mono); font-size: 11px; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 3px 6px; color: var(--text-primary); outline: none; flex: 1; min-width: 0; }
	.fs:focus, .fi:focus { border-color: var(--primary); }

	.divider { height: 1px; background: var(--border); margin: var(--space-xs) 0; }
	.sub-label { font-family: var(--font-mono); font-size: 9px; color: var(--text-dim); letter-spacing: 0.5px; margin-bottom: var(--space-xs); }

	.auto-note { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); margin-top: var(--space-md); padding: var(--space-sm) var(--space-md); background: var(--surface); border-radius: var(--radius-sm); max-width: 450px; }

	/* DB detail */
	.db-header { display: flex; align-items: center; gap: var(--space-sm); font-family: var(--font-mono); font-size: 13px; font-weight: 600; margin-bottom: var(--space-md); }
	.db-header :global(svg) { color: var(--text-secondary); }
	.config-list { display: flex; flex-direction: column; gap: var(--space-xs); max-width: 300px; }
	.config-row { display: flex; justify-content: space-between; padding: 2px 0; }
	.ck { font-family: var(--font-mono); font-size: 11px; color: var(--text-secondary); }
	.cv { font-family: var(--font-mono); font-size: 12px; }

	.empty-section { display: flex; align-items: center; justify-content: center; min-height: 200px; }
	.empty-text { color: var(--text-dim); font-size: 13px; }

	@media (max-width: 768px) {
		.processes-panel { grid-template-columns: 1fr; }
		.proc-list-col { border-right: none; border-bottom: 1px solid var(--border); }
		.overview-layout { grid-template-columns: 1fr; }
		.gauges { justify-content: center; }
	}
</style>
