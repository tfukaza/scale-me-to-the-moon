<script lang="ts">
	import '$lib/ui/theme.css';
	import {
		Server, HardDrive, ArrowRightLeft, ChevronRight,
		Plus, X, Database, Send, FileCode, Plug,
		Activity, Wifi, Cpu,
	} from 'lucide-svelte';

	// ─── Mock schemas ───
	interface SchemaField { name: string; type: string; }
	interface Schema { name: string; fields: SchemaField[]; }

	const schemas: Schema[] = [
		{ name: 'blog_posts', fields: [
			{ name: 'id', type: 'int' },
			{ name: 'title', type: 'string' },
			{ name: 'body', type: 'string' },
			{ name: 'author_id', type: 'int' },
			{ name: 'created_at', type: 'timestamp' },
		]},
		{ name: 'post_upload', fields: [
			{ name: 'title', type: 'string' },
			{ name: 'content', type: 'string' },
			{ name: 'user_id', type: 'int' },
		]},
		{ name: 'post_read_request', fields: [
			{ name: 'post_id', type: 'int' },
		]},
	];

	// ─── Mock data ───
	interface MockAdapter { ip: string; speed: number; connectedTo: string; }
	interface FieldMapping { sourceField: string; targetField: string; }

	interface MockStep {
		id: string;
		type: 'extract-format' | 'query-database' | 'format-response' | 'send-response';
		label: string;
		queryType?: 'read' | 'write';
		inputSchema?: string;   // schema of incoming data (from trigger)
		outputSchema?: string;  // schema to map TO (database table)
		fieldMappings?: FieldMapping[];
		targetIp?: string;
		operation?: 'read' | 'write';
		connectionTier?: 'direct' | 'pool-sync' | 'pool-async';
		poolSize?: number;
		respondTo?: 'sender' | 'specific';
		responseTargetIp?: string;
		httpStatus?: number;
	}

	interface MockProcess {
		id: string;
		name: string;
		type: 'handler' | 'database';
		icon: typeof Server;
		trigger?: { type: string; method: string; endpoint: string; inputSchema?: string };
		steps?: MockStep[];
		storeInfo?: string;
	}

	const adapters: MockAdapter[] = [
		{ ip: '10.0.0.2', speed: 32, connectedTo: 'Internet' },
	];

	const processes: MockProcess[] = [
		{
			id: 'proc-upload', name: 'Upload Blog Post', type: 'handler', icon: ArrowRightLeft,
			trigger: { type: 'HTTP POST', method: 'POST', endpoint: '/api/blog/upload', inputSchema: 'post_upload' },
			steps: [
				{
					id: 's1', type: 'extract-format', label: 'Extract & Format',
					queryType: 'write',
					inputSchema: 'post_upload',
					outputSchema: 'blog_posts',
					fieldMappings: [
						{ sourceField: 'title', targetField: 'title' },
						{ sourceField: 'content', targetField: 'body' },
						{ sourceField: 'user_id', targetField: 'author_id' },
					],
				},
				{ id: 's2', type: 'query-database', label: 'Query Database', targetIp: '127.0.0.1', operation: 'write', connectionTier: 'direct' },
				{ id: 's2b', type: 'format-response', label: 'Format Response',
					inputSchema: 'blog_posts', outputSchema: 'post_upload',
					fieldMappings: [
						{ sourceField: 'id', targetField: 'post_id' },
					],
				},
				{ id: 's3', type: 'send-response', label: 'Send Response', respondTo: 'sender', httpStatus: 200 },
			],
		},
		{
			id: 'proc-read', name: 'Read Blog Post', type: 'handler', icon: ArrowRightLeft,
			trigger: { type: 'HTTP GET', method: 'GET', endpoint: '/api/blog/read', inputSchema: 'post_read_request' },
			steps: [
				{
					id: 's4', type: 'extract-format', label: 'Extract & Format',
					queryType: 'read',
					inputSchema: 'post_read_request',
					outputSchema: 'blog_posts',
					fieldMappings: [
						{ sourceField: 'post_id', targetField: 'id' },
					],
				},
				{ id: 's5', type: 'query-database', label: 'Query Database', targetIp: '127.0.0.1', operation: 'read', connectionTier: 'direct' },
				{ id: 's5b', type: 'format-response', label: 'Format Response',
					inputSchema: 'blog_posts', outputSchema: 'post_read_request',
					fieldMappings: [
						{ sourceField: 'id', targetField: 'post_id' },
						{ sourceField: 'title', targetField: 'title' },
						{ sourceField: 'body', targetField: 'content' },
					],
				},
				{ id: 's6', type: 'send-response', label: 'Send Response', respondTo: 'sender', httpStatus: 200 },
			],
		},
		{ id: 'db-embedded', name: 'SQLite Database', type: 'database', icon: HardDrive, storeInfo: '32/64B · 8 entries' },
	];

	import { ArrowDownUp } from 'lucide-svelte';

	const stepIcons: Record<string, typeof Server> = {
		'extract-format': FileCode, 'query-database': Database, 'send-response': Send, 'format-response': ArrowDownUp,
	};

	type Tab = 'overview' | 'adapters' | 'processes';
	let activeTab = $state<Tab>('processes');
	let selectedProcessId = $state<string | null>('proc-upload');
	let selectedProcess = $derived(processes.find(p => p.id === selectedProcessId) ?? null);

	function getSchema(name: string): Schema | undefined { return schemas.find(s => s.name === name); }
	function getSchemaFields(name: string): SchemaField[] { return getSchema(name)?.fields ?? []; }
</script>

<svelte:head>
	<title>Server Popup Mock — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="page">
	<a href="/preview" class="back-link">← Back to preview</a>
	<h1>Server Popup Mock</h1>
	<p class="subtitle">Moonberry Pi — tab layout with schema-aware field mapping</p>

	<div class="popup-mock">
		<div class="popup-header">
			<div class="popup-title">
				<Server size={18} />
				<span>Moonberry Pi</span>
				<span class="badge">server</span>
				<span class="badge">20 vHz</span>
				<span class="badge">direct</span>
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
					<!-- Power controls -->
					<div class="power-controls">
						<button class="power-btn power-restart">↻ Restart</button>
						<button class="power-btn power-shutdown">⏻ Shut Down</button>
						<span class="power-status">● Running</span>
					</div>

					<div class="overview-layout">
						<!-- Gauges -->
						<div class="gauges">
							<!-- CPU gauge -->
							<div class="gauge">
								<svg viewBox="0 0 100 100" class="gauge-svg">
									<circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" stroke-width="6" />
									<circle cx="50" cy="50" r="42" fill="none" stroke="var(--orange)" stroke-width="6"
										stroke-dasharray="{42 * 2 * 3.14159 * 0.45} {42 * 2 * 3.14159 * (1 - 0.45)}"
										stroke-dashoffset="{42 * 2 * 3.14159 * 0.25}"
										stroke-linecap="round" />
									<text x="50" y="46" text-anchor="middle" class="gauge-val">45%</text>
									<text x="50" y="58" text-anchor="middle" class="gauge-lbl">CPU</text>
								</svg>
							</div>

							<!-- Queue gauge -->
							<div class="gauge">
								<svg viewBox="0 0 100 100" class="gauge-svg">
									<circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" stroke-width="6" />
									<circle cx="50" cy="50" r="42" fill="none" stroke="var(--green)" stroke-width="6"
										stroke-dasharray="{42 * 2 * 3.14159 * 0.167} {42 * 2 * 3.14159 * (1 - 0.167)}"
										stroke-dashoffset="{42 * 2 * 3.14159 * 0.25}"
										stroke-linecap="round" />
									<text x="50" y="46" text-anchor="middle" class="gauge-val">1/6</text>
									<text x="50" y="58" text-anchor="middle" class="gauge-lbl">Queue</text>
								</svg>
							</div>

							<!-- Store gauge -->
							<div class="gauge">
								<svg viewBox="0 0 100 100" class="gauge-svg">
									<circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" stroke-width="6" />
									<circle cx="50" cy="50" r="42" fill="none" stroke="var(--blue)" stroke-width="6"
										stroke-dasharray="{42 * 2 * 3.14159 * 0.5} {42 * 2 * 3.14159 * 0.5}"
										stroke-dashoffset="{42 * 2 * 3.14159 * 0.25}"
										stroke-linecap="round" />
									<text x="50" y="46" text-anchor="middle" class="gauge-val">32/64B</text>
									<text x="50" y="58" text-anchor="middle" class="gauge-lbl">Store</text>
								</svg>
							</div>
						</div>

						<!-- Metrics row -->
						<div class="metrics-row">
							<div class="metric">
								<span class="metric-val">0.7/s</span>
								<div class="metric-bar"><div class="metric-fill" style="width: 14%;"></div></div>
								<span class="metric-lbl">Throughput</span>
							</div>
							<div class="metric">
								<span class="metric-val good">0</span>
								<div class="metric-bar"><div class="metric-fill" style="width: 0%;"></div></div>
								<span class="metric-lbl">Dropped</span>
							</div>
							<div class="metric">
								<span class="metric-val">8</span>
								<div class="metric-bar"><div class="metric-fill" style="width: 40%; background: var(--blue);"></div></div>
								<span class="metric-lbl">Entries</span>
							</div>
						</div>

						<!-- Config sidebar -->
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
					<div class="section">
						<div class="section-label">NETWORK ADAPTERS</div>
						{#each adapters as adapter}
							<div class="adapter-card">
								<div class="adapter-ip">{adapter.ip} <span class="adapter-peer">← {adapter.connectedTo}</span></div>
								<div class="adapter-detail">Speed: {adapter.speed} B/s · Send: 0 · Recv: 0</div>
							</div>
						{/each}
						<button class="add-btn"><Plus size={12} /> Add Adapter</button>
					</div>
				</div>

			{:else if activeTab === 'processes'}
				<div class="tab-panel processes-panel">
					<div class="proc-list-col">
						<div class="section">
							<div class="section-label">PROCESSES</div>
							<div class="process-list">
								{#each processes as proc}
									<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
									<div class="process-item" class:selected={selectedProcessId === proc.id} onclick={() => selectedProcessId = proc.id}>
										<svelte:component this={proc.icon} size={14} />
										<div class="process-info">
											<span class="process-name">{proc.name}</span>
											{#if proc.type === 'database'}
												<span class="process-meta">{proc.storeInfo}</span>
											{:else if proc.trigger}
												<span class="process-meta">{proc.trigger.type}</span>
											{/if}
										</div>
										<ChevronRight size={12} />
									</div>
								{/each}
							</div>
							<button class="add-btn">+ Add Process</button>
						</div>
					</div>

					<div class="proc-detail-col">
						{#if selectedProcess?.type === 'handler' && selectedProcess.trigger && selectedProcess.steps}
							<div class="section">
								<div class="section-label">PROCESS PIPELINE</div>
								<div class="pipeline">

									<!-- Trigger -->
									<div class="pipeline-block">
										<div class="block-header trigger-header">
											<Plug size={12} />
											<span class="block-type">TRIGGER</span>
											<span class="block-label">{selectedProcess.trigger.type}</span>
										</div>
										<div class="block-body">
											<div class="field-row">
												<span class="fl">Method</span>
												<select class="fs">
													<option selected={selectedProcess.trigger.method === 'POST'}>POST</option>
													<option selected={selectedProcess.trigger.method === 'GET'}>GET</option>
													<option>PUT</option>
													<option>DELETE</option>
												</select>
											</div>
											<div class="field-row">
												<span class="fl">Endpoint</span>
												<input class="fi" type="text" value={selectedProcess.trigger.endpoint} />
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

									{#each selectedProcess.steps as step, i}
										<div class="connector">
											<div class="connector-line"></div>
											<button class="connector-add"><Plus size={10} /></button>
											<div class="connector-line"></div>
										</div>

										<div class="pipeline-block">
											<div class="block-header step-header">
												<svelte:component this={stepIcons[step.type]} size={12} />
												<span class="block-type">STEP {i + 1}</span>
												<span class="block-label">{step.label}</span>
												<button class="block-delete"><X size={10} /></button>
											</div>
											<div class="block-body">

												{#if step.type === 'extract-format'}
													<div class="field-row">
														<span class="fl">Type</span>
														<select class="fs">
															<option selected={step.queryType === 'write'}>Write</option>
															<option selected={step.queryType === 'read'}>Read</option>
														</select>
													</div>

													<!-- Output schema (DB table to construct query for) -->
													<div class="divider"></div>
													<div class="sub-label">TARGET SCHEMA (database table)</div>
													<div class="field-row">
														<span class="fl">Schema</span>
														<select class="fs">
															<option value="">— Select —</option>
															{#each schemas as s}
																<option selected={step.outputSchema === s.name}>{s.name}</option>
															{/each}
														</select>
													</div>

													<!-- Field mapping: input schema → output schema -->
													{#if step.inputSchema && step.outputSchema && step.fieldMappings}
														<div class="divider"></div>
														<div class="sub-label">FIELD MAPPING</div>
														<div class="mapping-header">
															<span class="mh-col">
																<span class="mh-schema">{step.inputSchema}</span>
															</span>
															<span class="mh-arrow">→</span>
															<span class="mh-col">
																<span class="mh-schema">{step.outputSchema}</span>
															</span>
														</div>
														{#each step.fieldMappings as mapping}
															<div class="mapping-row">
																<select class="fs">
																	{#each getSchemaFields(step.inputSchema) as sf}
																		<option selected={mapping.sourceField === sf.name}>{sf.name}</option>
																	{/each}
																</select>
																<span class="m-arrow">→</span>
																<select class="fs">
																	{#each getSchemaFields(step.outputSchema) as sf}
																		<option selected={mapping.targetField === sf.name}>{sf.name} ({sf.type})</option>
																	{/each}
																</select>
																<button class="icon-btn"><X size={10} /></button>
															</div>
														{/each}
														<button class="add-btn-mini"><Plus size={10} /> Add mapping</button>
													{/if}

												{:else if step.type === 'query-database'}
													<div class="field-row">
														<span class="fl">Target</span>
														<select class="fs">
															<option selected={step.targetIp === '127.0.0.1'}>127.0.0.1 (localhost)</option>
															<option>10.0.0.1 (Internet)</option>
														</select>
													</div>
													<div class="field-row">
														<span class="fl">Operation</span>
														<select class="fs">
															<option selected={step.operation === 'write'}>Write</option>
															<option selected={step.operation === 'read'}>Read</option>
														</select>
													</div>
													<div class="divider"></div>
													<div class="sub-label">CONNECTION</div>
													<div class="field-row">
														<span class="fl">Tier</span>
														<select class="fs">
															<option selected={step.connectionTier === 'direct'}>Tier 1: Direct</option>
															<option selected={step.connectionTier === 'pool-sync'}>Tier 2: Pool (sync)</option>
															<option selected={step.connectionTier === 'pool-async'}>Tier 2: Pool (async)</option>
														</select>
													</div>
													{#if step.connectionTier === 'pool-sync' || step.connectionTier === 'pool-async'}
														<div class="field-row">
															<span class="fl">Pool Size</span>
															<input class="fi" type="number" value={step.poolSize ?? 5} min="1" max="50" />
														</div>
													{/if}

												{:else if step.type === 'format-response'}
													<!-- Format DB result → client JSON -->
													{#if step.inputSchema && step.outputSchema && step.fieldMappings}
														<div class="sub-label">MAPPING (DB result → response)</div>
														<div class="mapping-header">
															<span class="mh-col"><span class="mh-schema">{step.inputSchema}</span></span>
															<span class="mh-arrow">→</span>
															<span class="mh-col"><span class="mh-schema">{step.outputSchema}</span></span>
														</div>
														{#each step.fieldMappings as mapping}
															<div class="mapping-row">
																<select class="fs">
																	{#each getSchemaFields(step.inputSchema) as sf}
																		<option selected={mapping.sourceField === sf.name}>{sf.name}</option>
																	{/each}
																</select>
																<span class="m-arrow">→</span>
																<select class="fs">
																	{#each getSchemaFields(step.outputSchema) as sf}
																		<option selected={mapping.targetField === sf.name}>{sf.name}</option>
																	{/each}
																</select>
																<button class="icon-btn"><X size={10} /></button>
															</div>
														{/each}
														<button class="add-btn-mini"><Plus size={10} /> Add mapping</button>
													{/if}

												{:else if step.type === 'send-response'}
													<div class="field-row">
														<span class="fl">Send to</span>
														<select class="fs">
															<option selected={step.respondTo === 'sender'}>← Original sender</option>
															<option selected={step.respondTo === 'specific'}>Specific IP...</option>
														</select>
													</div>
													{#if step.respondTo === 'specific'}
														<div class="field-row">
															<span class="fl">Target</span>
															<select class="fs"><option>10.0.0.1 (Internet)</option></select>
														</div>
													{/if}
													<div class="field-row">
														<span class="fl">Status</span>
														<select class="fs">
															<option selected={step.httpStatus === 200}>200 OK</option>
															<option>400 Bad Request</option>
															<option>404 Not Found</option>
															<option>500 Internal Error</option>
														</select>
													</div>
												{/if}
											</div>
										</div>
									{/each}

									<div class="connector">
										<div class="connector-line"></div>
										<button class="connector-add"><Plus size={10} /></button>
									</div>
								</div>
							</div>

						{:else if selectedProcess?.type === 'database'}
							<div class="section">
								<div class="section-label">DATABASE PROCESS</div>
								<div class="db-header"><HardDrive size={16} /> <span>{selectedProcess.name}</span></div>
								<div class="config-list">
									<div class="config-row"><span class="ck">Address</span><span class="cv">127.0.0.1</span></div>
									<div class="config-row"><span class="ck">Capacity</span><span class="cv">64 B</span></div>
									<div class="config-row"><span class="ck">Used</span><span class="cv">32 B</span></div>
									<div class="config-row"><span class="ck">Entries</span><span class="cv">8</span></div>
									<div class="config-row"><span class="ck">Eviction</span><span class="cv">FIFO</span></div>
								</div>
								<div class="divider"></div>
								<div class="sub-label">SCHEMA</div>
								<div class="schema-table">
									<div class="schema-hd"><span>Column</span><span>Type</span></div>
									{#each schemas[0].fields as f}
										<div class="schema-row"><span>{f.name}</span><span class="dim">{f.type}</span></div>
									{/each}
								</div>
							</div>

						{:else}
							<div class="section empty-section">
								<span class="empty-text">Select a process to view details</span>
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
	.page { max-width: 1000px; margin: 0 auto; padding: 48px 24px 96px; }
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
	.tab { display: flex; align-items: center; gap: 6px; padding: var(--space-sm) var(--space-lg); font-family: var(--font-mono); font-size: 12px; color: var(--text-dim); cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; transition: all 100ms ease; }
	.tab:hover { color: var(--text-primary); }
	.tab.active { color: var(--text-primary); border-bottom-color: var(--primary); }
	.tab :global(svg) { flex-shrink: 0; }

	.tab-content { min-height: 400px; }
	.tab-panel { padding: var(--space-lg); }

	.overview-panel { max-width: 700px; }

	/* Power controls */
	.power-controls { display: flex; align-items: center; gap: var(--space-sm); margin-bottom: var(--space-lg); }
	.power-btn { font-family: var(--font-mono); font-size: 11px; border: 1px solid var(--border); border-radius: var(--radius-md); padding: 6px 14px; cursor: pointer; background: var(--bg); color: var(--text-secondary); transition: all 100ms ease; }
	.power-btn:hover { border-color: var(--text-dim); color: var(--text-primary); }
	.power-restart:hover { border-color: var(--orange); color: var(--orange); }
	.power-shutdown:hover { border-color: var(--red); color: var(--red); }
	.power-status { font-family: var(--font-mono); font-size: 11px; color: var(--green); margin-left: auto; }

	/* Overview layout */
	.overview-layout { display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto auto; gap: var(--space-lg); }

	/* Gauges */
	.gauges { display: flex; gap: var(--space-xl); justify-content: center; grid-column: 1; }
	.gauge { width: 100px; height: 100px; }
	.gauge-svg { width: 100%; height: 100%; }
	.gauge-val { font-family: var(--font-mono); font-size: 14px; fill: var(--text-primary); font-weight: 600; }
	.gauge-lbl { font-family: var(--font-mono); font-size: 9px; fill: var(--text-dim); }

	/* Metrics with bars */
	.metrics-row { display: flex; gap: var(--space-xl); grid-column: 1; }
	.metric { flex: 1; display: flex; flex-direction: column; gap: 4px; }
	.metric-val { font-family: var(--font-mono); font-size: 14px; }
	.metric-val.good { color: var(--green); }
	.metric-bar { height: 4px; background: var(--surface); border-radius: 2px; overflow: hidden; }
	.metric-fill { height: 100%; background: var(--primary); border-radius: 2px; transition: width 300ms ease; }
	.metric-lbl { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }

	/* Config sidebar */
	.config-sidebar { grid-column: 2; grid-row: 1 / 3; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-md); min-width: 120px; }
	.cfg-item { display: flex; justify-content: space-between; gap: var(--space-md); padding: 3px 0; border-bottom: 1px solid var(--border); }
	.cfg-item:last-child { border-bottom: none; }
	.cfg-k { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }
	.cfg-v { font-family: var(--font-mono); font-size: 11px; color: var(--text-primary); font-weight: 600; }

	.adapters-panel { max-width: 500px; }
	.adapter-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-sm) var(--space-md); margin-bottom: var(--space-sm); }
	.adapter-ip { font-family: var(--font-mono); font-size: 12px; font-weight: 600; }
	.adapter-peer { font-weight: 400; color: var(--text-dim); }
	.adapter-detail { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); margin-top: 2px; }

	.processes-panel { display: grid; grid-template-columns: 220px 1fr; gap: 0; padding: 0; }
	.proc-list-col { padding: var(--space-lg); border-right: 1px solid var(--border); }
	.proc-detail-col { padding: var(--space-lg); overflow-y: auto; max-height: 70vh; }

	.process-list { display: flex; flex-direction: column; gap: 2px; margin-bottom: var(--space-sm); }
	.process-item { display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-sm) var(--space-md); border-radius: var(--radius-md); cursor: pointer; border: 1px solid transparent; }
	.process-item:hover { background: var(--surface); }
	.process-item.selected { background: var(--surface); border-color: var(--border); }
	.process-item :global(svg) { color: var(--text-dim); flex-shrink: 0; }
	.process-item.selected :global(svg) { color: var(--text-primary); }
	.process-info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
	.process-name { font-family: var(--font-mono); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.process-meta { font-size: 10px; color: var(--text-dim); }

	.section { margin-bottom: var(--space-lg); }
	.section-label { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); letter-spacing: 0.5px; margin-bottom: var(--space-sm); }
	.add-btn { font-family: var(--font-mono); font-size: 11px; background: none; border: 1px dashed var(--border); border-radius: var(--radius-md); padding: var(--space-sm); color: var(--text-dim); cursor: pointer; width: 100%; display: flex; align-items: center; justify-content: center; gap: 4px; }
	.add-btn:hover { border-color: var(--primary); color: var(--text-primary); }

	.pipeline { display: flex; flex-direction: column; }
	.pipeline-block { border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; }

	.block-header { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }
	.block-header :global(svg) { flex-shrink: 0; }
	.block-type { font-weight: 600; letter-spacing: 0.3px; }
	.block-label { color: var(--text-secondary); margin-left: auto; }
	.block-delete { background: none; border: none; padding: 2px; cursor: pointer; color: var(--text-dim); display: flex; margin-left: var(--space-xs); }
	.block-delete:hover { color: var(--red); }
	.block-body { padding: var(--space-sm) var(--space-md); display: flex; flex-direction: column; gap: var(--space-xs); }

	.trigger-header { background: var(--red); color: #ffffff; border-bottom-color: var(--red-dark); }
	.trigger-header :global(svg) { color: #ffffff; }
	.trigger-header .block-label { color: #ffffffcc; }
	.step-header { background: var(--surface); }

	.connector { display: flex; flex-direction: column; align-items: center; padding: 2px 0; }
	.connector-line { width: 1px; height: 8px; background: var(--border); }
	.connector-add { width: 18px; height: 18px; border-radius: 50%; border: 1px solid var(--border); background: var(--bg); cursor: pointer; display: flex; align-items: center; justify-content: center; color: var(--text-dim); padding: 0; }
	.connector-add:hover { border-color: var(--primary); color: var(--primary); background: var(--surface); }

	.field-row { display: flex; align-items: center; gap: var(--space-sm); }
	.fl { font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); width: 65px; flex-shrink: 0; }
	.fs, .fi { font-family: var(--font-mono); font-size: 11px; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 3px 6px; color: var(--text-primary); outline: none; flex: 1; min-width: 0; }
	.fs:focus, .fi:focus { border-color: var(--primary); }

	.divider { height: 1px; background: var(--border); margin: var(--space-sm) 0; }
	.sub-label { font-family: var(--font-mono); font-size: 9px; color: var(--text-dim); letter-spacing: 0.5px; margin-bottom: var(--space-xs); }

	/* Mapping */
	.mapping-header { display: flex; align-items: center; gap: var(--space-sm); margin-bottom: var(--space-xs); padding: var(--space-xs) 0; }
	.mh-col { flex: 1; display: flex; flex-direction: column; gap: 1px; }
	.mh-schema { font-family: var(--font-mono); font-size: 10px; color: var(--text-secondary); font-weight: 600; }
	.mh-arrow { font-family: var(--font-mono); font-size: 11px; color: var(--text-dim); flex-shrink: 0; width: 16px; text-align: center; }
	.mapping-row { display: flex; align-items: center; gap: var(--space-sm); margin-bottom: 3px; }
	.m-arrow { font-family: var(--font-mono); font-size: 11px; color: var(--text-dim); flex-shrink: 0; width: 16px; text-align: center; }
	.icon-btn { background: none; border: none; padding: 2px; cursor: pointer; color: var(--text-dim); display: flex; flex-shrink: 0; }
	.icon-btn:hover { color: var(--red); }
	.add-btn-mini { font-family: var(--font-mono); font-size: 10px; background: none; border: 1px dashed var(--border); border-radius: var(--radius-sm); padding: 3px 8px; color: var(--text-dim); cursor: pointer; display: flex; align-items: center; gap: 4px; margin-top: var(--space-xs); }
	.add-btn-mini:hover { border-color: var(--primary); color: var(--text-primary); }

	/* DB detail */
	.db-header { display: flex; align-items: center; gap: var(--space-sm); font-family: var(--font-mono); font-size: 13px; font-weight: 600; margin-bottom: var(--space-md); }
	.db-header :global(svg) { color: var(--text-secondary); }
	.config-list { display: flex; flex-direction: column; gap: var(--space-xs); }
	.config-row { display: flex; justify-content: space-between; padding: 2px 0; }
	.ck { font-family: var(--font-mono); font-size: 11px; color: var(--text-secondary); }
	.cv { font-family: var(--font-mono); font-size: 12px; }

	.schema-table { border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; margin-top: var(--space-xs); }
	.schema-hd, .schema-row { display: flex; padding: var(--space-xs) var(--space-md); }
	.schema-hd { background: var(--surface); border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); font-weight: 600; }
	.schema-row { border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 11px; }
	.schema-row:last-child { border-bottom: none; }
	.schema-hd span, .schema-row span { flex: 1; }
	.dim { color: var(--text-dim); }

	.empty-section { display: flex; align-items: center; justify-content: center; min-height: 300px; }
	.empty-text { color: var(--text-dim); font-size: 13px; }

	@media (max-width: 768px) {
		.processes-panel { grid-template-columns: 1fr; }
		.proc-list-col { border-right: none; border-bottom: 1px solid var(--border); }
		.proc-detail-col { max-height: none; }
		.stats-grid { grid-template-columns: repeat(2, 1fr); }
	}
	@media (max-width: 480px) {
		.page { padding: 24px 12px 48px; }
		.popup-header { padding: var(--space-md); }
		.tab { padding: var(--space-sm) var(--space-md); font-size: 11px; }
		.fl { width: 50px; }
	}
</style>
