<script lang="ts">
	import '$lib/ui/theme.css';
	import { Pencil, Eye } from 'lucide-svelte';
	import type { ButtonName, AgentBackend, ButtonClick } from '$lib/agent-prototype/agent-types';
	import type { AgentSimulation } from '$lib/agent-prototype/AgentSimulation';
	import type { MockBackend } from '$lib/agent-prototype/MockBackend';

	interface Props {
		/** The active AgentSimulation. Read-only here — the caller drives ticks. */
		sim: AgentSimulation;
		/** The agent's backend (SyncFrontend or NetworkFrontend). */
		frontend: AgentBackend;
		/** MockBackend instance — exposed so the debug knobs can perturb it. */
		mockBackend: MockBackend;
		/** Increment when sim state changes so the dashboard's $derived re-evaluates. */
		tickCounter: number;
	}

	let { sim, frontend, mockBackend, tickCounter }: Props = $props();

	// MockBackend perturbations are turned off — the network simulation
	// (drops, server saturation, store misses) provides real failures
	// for agents to react to. Force the config zero on mount so a stale
	// MockBackend instance can't contribute fake latency/failures.
	$effect(() => {
		mockBackend.config.latencyMs = 0;
		mockBackend.config.latencyJitter = 0;
		mockBackend.config.failureRate = 0;
	});

	// ─── Active line tracking (Bezier overlay between agents and buttons) ───
	interface ActiveLine {
		key: number;
		agentId: string;
		button: ButtonName;
		ok: boolean;
		startedAt: number;
		expiresAt: number;
	}
	let activeLines = $state<ActiveLine[]>([]);
	let lineKey = 0;
	// Lines fade linearly from full to invisible over this many sim-seconds
	// (sim.now units). Short lifetime keeps the switchboard readable under
	// high traffic — at 270 agents firing constantly, longer-lived lines
	// would just smear into a permanent fog.
	const LINE_LIFETIME = 0.5;

	// Subscribe to clicks; auto-unsubscribe via $effect cleanup.
	$effect(() => {
		const unsub = frontend.onClick((click: ButtonClick) => {
			activeLines.push({
				key: ++lineKey,
				agentId: click.agent_id,
				button: click.button,
				ok: click.ok,
				startedAt: click.timestamp,
				expiresAt: click.timestamp + LINE_LIFETIME,
			});
			if (activeLines.length > 200) activeLines.splice(0, activeLines.length - 200);
		});
		return unsub;
	});

	// Prune expired lines whenever sim time advances. Reading tickCounter
	// inside this effect makes it re-run on every sim tick.
	$effect(() => {
		void tickCounter;
		const t = sim.now;
		let writeIdx = 0;
		for (let i = 0; i < activeLines.length; i++) {
			if (activeLines[i].expiresAt > t) activeLines[writeIdx++] = activeLines[i];
		}
		activeLines.length = writeIdx;
	});

	// ─── Derived views ───
	let now = $derived.by(() => { void tickCounter; return sim.now; });

	let agentsView = $derived.by(() => {
		void tickCounter;
		return sim.agents.map((a) => ({
			id: a.id,
			role: a.role,
			username: a.username,
			phase: a.phase,
			satisfaction: a.satisfaction,
			currentAction: a.currentAction,
			bloggerId: a.bloggerId,
			lastPostId: a.lastPostId,
			followedBloggers: [...a.followedBloggers],
			history: [...a.history],
		}));
	});

	let selectedAgentId = $state<string | null>(null);
	let selectedAgent = $derived.by(() =>
		selectedAgentId ? agentsView.find((a) => a.id === selectedAgentId) ?? null : null,
	);

	let feedView = $derived.by(() => { void tickCounter; return [...sim.getActivityFeed()]; });
	let phaseCounts = $derived.by(() => { void tickCounter; return sim.countByPhase(); });
	let score = $derived.by(() => { void tickCounter; return sim.meanReaderSatisfaction(); });
	let backendState = $derived.by(() => {
		void tickCounter;
		return {
			users: mockBackend.debug_users(),
			bloggers: mockBackend.debug_bloggers(),
			posts: mockBackend.debug_posts(),
		};
	});

	let buttonCounts = $derived.by(() => {
		void tickCounter;
		const counts: Record<string, { ok: number; err: number }> = {};
		for (const click of sim.getActivityFeed()) {
			const c = counts[click.button] ?? (counts[click.button] = { ok: 0, err: 0 });
			if (click.ok) c.ok++;
			else c.err++;
		}
		return counts;
	});

	// ─── Switchboard layout ───
	const PANE_HEADER_H = 32;
	const AGENT_ROW_H = 26;
	const BUTTON_ROW_H = 38;
	const SWITCHBOARD_PADDING_TOP = 8;

	const BUTTONS: { name: ButtonName; label: string; argHint: string }[] = [
		{ name: 'register', label: 'register', argHint: 'username, password' },
		{ name: 'login', label: 'login', argHint: 'username, password' },
		{ name: 'claim_blogger_identity', label: 'claim blogger', argHint: 'desired name' },
		{ name: 'publish_post', label: 'publish post', argHint: 'content size' },
		{ name: 'list_bloggers', label: 'list bloggers', argHint: '—' },
		{ name: 'search', label: 'search', argHint: 'query' },
		{ name: 'fetch_feed', label: 'fetch feed', argHint: 'blogger id' },
		{ name: 'fetch_post', label: 'fetch post', argHint: 'post id' },
	];

	function agentRowY(index: number): number {
		return PANE_HEADER_H + SWITCHBOARD_PADDING_TOP + index * AGENT_ROW_H + AGENT_ROW_H / 2;
	}
	function buttonRowY(index: number): number {
		return PANE_HEADER_H + SWITCHBOARD_PADDING_TOP + index * BUTTON_ROW_H + BUTTON_ROW_H / 2;
	}

	let switchboardHeight = $derived(
		PANE_HEADER_H + SWITCHBOARD_PADDING_TOP * 2 +
		Math.max(agentsView.length * AGENT_ROW_H, BUTTONS.length * BUTTON_ROW_H),
	);

	let linesView = $derived.by(() => {
		void tickCounter;
		const out: { key: number; x1: number; y1: number; x2: number; y2: number; ok: boolean; opacity: number }[] = [];
		for (const line of activeLines) {
			const agentIdx = agentsView.findIndex((a) => a.id === line.agentId);
			const buttonIdx = BUTTONS.findIndex((b) => b.name === line.button);
			if (agentIdx < 0 || buttonIdx < 0) continue;
			const age = now - line.startedAt;
			const totalLife = line.expiresAt - line.startedAt;
			const opacity = Math.max(0, 1 - age / totalLife);
			out.push({
				key: line.key, x1: 0, y1: agentRowY(agentIdx),
				x2: 1, y2: buttonRowY(buttonIdx), ok: line.ok, opacity,
			});
		}
		return out;
	});

	// ─── UI helpers ───
	let showBackend = $state(false);

	function colorForSatisfaction(s: number): string {
		if (s >= 70) return 'var(--green)';
		if (s >= 40) return 'var(--orange)';
		return 'var(--red)';
	}
	function colorForPhase(phase: string): string {
		switch (phase) {
			case 'spawning': return 'var(--text-dim)';
			case 'onboarding': return 'var(--blue)';
			case 'active': return 'var(--green)';
			case 'churned': return 'var(--red)';
			default: return 'var(--text-secondary)';
		}
	}
	function fmtTime(t: number): string { return `${t.toFixed(1)}s`; }
	function outcomeColor(o: string): string {
		switch (o) {
			case 'success': return 'var(--green)';
			case 'slow': return 'var(--orange)';
			case 'failed': return 'var(--red)';
			case 'wrong-data': return 'var(--red)';
			default: return 'var(--text-secondary)';
		}
	}
</script>

<div class="dashboard">
	<!-- ─── Top: phase counts + debug knobs ─── -->
	<div class="top-row">
		<div class="meta">
			<span class="meta-item">t = {fmtTime(now)}</span>
			<span class="meta-item">spawning {phaseCounts.spawning}</span>
			<span class="meta-item phase-onb">onboarding {phaseCounts.onboarding}</span>
			<span class="meta-item phase-act">active {phaseCounts.active}</span>
			<span class="meta-item phase-chu">churned {phaseCounts.churned}</span>
			<span class="meta-item score">score {score.toFixed(0)}</span>
		</div>
	</div>

	<!-- ─── Switchboard: agents | lines | buttons ─── -->
	<div class="panel switchboard-panel">
		<div class="switchboard" style="min-height: {switchboardHeight}px;">
			<div class="sb-pane left">
				<div class="sb-header">Agents ({agentsView.length})</div>
				<div class="sb-body">
					{#each agentsView as agent, i (agent.id)}
						<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
						<div
							class="agent-row"
							class:selected={selectedAgentId === agent.id}
							class:churned={agent.phase === 'churned'}
							style="height: {AGENT_ROW_H}px;"
							onclick={() => (selectedAgentId = agent.id)}
						>
							<span class="agent-icon" style="color: {agent.role === 'poster' ? 'var(--blue)' : 'var(--green)'};">
								{#if agent.role === 'poster'}<Pencil size={11} />{:else}<Eye size={11} />{/if}
							</span>
							<span class="agent-id">{agent.id}</span>
							<span class="agent-phase" style="color: {colorForPhase(agent.phase)};">{agent.phase}</span>
							<span class="agent-action">{agent.currentAction}</span>
							<span class="agent-sat" style="color: {colorForSatisfaction(agent.satisfaction)};">{agent.satisfaction.toFixed(0)}</span>
						</div>
					{/each}
				</div>
			</div>

			<div class="sb-lines">
				<svg class="lines-svg" preserveAspectRatio="none" viewBox="0 0 1 {switchboardHeight}">
					{#each linesView as line (line.key)}
						<path
							d={`M ${line.x1} ${line.y1} C 0.4 ${line.y1}, 0.6 ${line.y2}, ${line.x2} ${line.y2}`}
							stroke={line.ok ? 'var(--green)' : 'var(--red)'}
							stroke-width="2"
							fill="none"
							opacity={line.opacity}
							vector-effect="non-scaling-stroke"
						/>
					{/each}
				</svg>
			</div>

			<div class="sb-pane right">
				<div class="sb-header">Frontend buttons</div>
				<div class="sb-body">
					{#each BUTTONS as btn (btn.name)}
						<div class="button-row" style="height: {BUTTON_ROW_H}px;">
							<div class="button-name">{btn.label}</div>
							<div class="button-args">{btn.argHint}</div>
							<div class="button-counts">
								{#if buttonCounts[btn.name]}
									<span class="count-ok">{buttonCounts[btn.name].ok}</span>
									{#if buttonCounts[btn.name].err > 0}
										<span class="count-err">/ {buttonCounts[btn.name].err}</span>
									{/if}
								{:else}
									<span class="count-empty">—</span>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>

	<!-- ─── Lower row: feed + inspector ─── -->
	<div class="lower">
		<div class="panel feed-panel">
			<div class="panel-header"><span>Activity feed</span></div>
			<div class="feed">
				{#each feedView as click, i (i + click.timestamp + click.agent_id)}
					<div class="feed-line" class:err={!click.ok}>
						<span class="feed-t">{fmtTime(click.timestamp)}</span>
						<span class="feed-agent">{click.agent_id}</span>
						<span class="feed-summary">{click.summary}</span>
					</div>
				{/each}
				{#if feedView.length === 0}
					<div class="feed-empty">No activity yet.</div>
				{/if}
			</div>
		</div>

		<div class="panel inspector-panel">
			<div class="panel-header"><span>Inspector</span></div>
			{#if selectedAgent}
				<div class="inspector">
					<div class="kv-grid">
						<span class="k">id</span><span class="v mono">{selectedAgent.id}</span>
						<span class="k">role</span><span class="v">{selectedAgent.role}</span>
						<span class="k">username</span><span class="v mono">{selectedAgent.username}</span>
						<span class="k">phase</span><span class="v" style="color: {colorForPhase(selectedAgent.phase)};">{selectedAgent.phase}</span>
						<span class="k">satisfaction</span><span class="v" style="color: {colorForSatisfaction(selectedAgent.satisfaction)};">{selectedAgent.satisfaction.toFixed(1)}</span>
						<span class="k">current</span><span class="v">{selectedAgent.currentAction}</span>
						{#if selectedAgent.role === 'poster'}
							<span class="k">blogger id</span><span class="v mono">{selectedAgent.bloggerId ?? '—'}</span>
							<span class="k">last post</span><span class="v mono">{selectedAgent.lastPostId ?? '—'}</span>
						{:else}
							<span class="k">following</span><span class="v mono small-list">
								{#if selectedAgent.followedBloggers.length === 0}—{:else}{selectedAgent.followedBloggers.join(', ')}{/if}
							</span>
						{/if}
					</div>
					<h4>Recent history</h4>
					<div class="history">
						{#each selectedAgent.history as entry, i (i)}
							<div class="hist-line">
								<span class="hist-t">{fmtTime(entry.timestamp)}</span>
								<span class="hist-action">{entry.action}</span>
								<span class="hist-outcome" style="color: {outcomeColor(entry.outcome)};">{entry.outcome}</span>
								{#if entry.note}<span class="hist-note">{entry.note}</span>{/if}
							</div>
						{/each}
						{#if selectedAgent.history.length === 0}
							<div class="hist-empty">no actions yet</div>
						{/if}
					</div>
				</div>
			{:else}
				<div class="inspector-empty">Click a user to inspect.</div>
			{/if}
		</div>
	</div>

	<!-- ─── Mock backend state (collapsible) ─── -->
	<div class="panel backend-panel">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="panel-header clickable" onclick={() => (showBackend = !showBackend)}>
			<span>Mock backend state</span>
			<span class="toggle">{showBackend ? '▾' : '▸'}</span>
		</div>
		{#if showBackend}
			<div class="backend-grid">
				<div>
					<h4>users ({backendState.users.length})</h4>
					<div class="bd-list">
						{#each backendState.users as u (u.username)}
							<div class="bd-row mono">{u.username} {u.blogger_id ? `→ ${u.blogger_id}` : ''}</div>
						{/each}
					</div>
				</div>
				<div>
					<h4>bloggers ({backendState.bloggers.length})</h4>
					<div class="bd-list">
						{#each backendState.bloggers as b (b.blogger_id)}
							<div class="bd-row mono">{b.blogger_id} ({b.post_ids.length} posts)</div>
						{/each}
					</div>
				</div>
				<div>
					<h4>posts ({backendState.posts.length})</h4>
					<div class="bd-list">
						{#each backendState.posts as p (p.post_id)}
							<div class="bd-row mono">{p.post_id} by {p.blogger_id} [{p.topics.join(',')}]</div>
						{/each}
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	.dashboard {
		font-family: var(--font-body);
		color: var(--text-primary);
	}

	.top-row {
		display: flex;
		gap: var(--space-md);
		align-items: center;
		margin-bottom: var(--space-md);
	}
	.meta {
		display: flex;
		gap: var(--space-md);
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-secondary);
	}
	.meta-item.score { color: var(--text-primary); font-weight: 700; }
	.meta-item.phase-onb { color: var(--blue); }
	.meta-item.phase-act { color: var(--green); }
	.meta-item.phase-chu { color: var(--red); }

	.panel {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		overflow: hidden;
	}
	.panel-header {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: var(--space-sm) var(--space-md);
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-dim);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.panel-header.clickable { cursor: pointer; }
	.panel-header .toggle { margin-left: auto; }

	.switchboard-panel { margin-bottom: var(--space-md); }
	.switchboard {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		gap: 0;
		position: relative;
	}
	.sb-pane {
		display: flex;
		flex-direction: column;
		background: var(--surface);
	}
	.sb-pane.left { border-right: 1px solid var(--border); }
	.sb-pane.right { border-left: 1px solid var(--border); }
	.sb-header {
		height: 32px;
		padding: 0 var(--space-md);
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-dim);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		display: flex;
		align-items: center;
	}
	.sb-body { padding: 8px 0; }

	.agent-row {
		display: grid;
		grid-template-columns: 18px 70px 70px 1fr 30px;
		gap: var(--space-sm);
		padding: 0 var(--space-md);
		align-items: center;
		font-size: 11px;
		font-family: var(--font-mono);
		cursor: pointer;
		border-left: 3px solid transparent;
	}
	.agent-row:hover { background: var(--bg); }
	.agent-row.selected { background: var(--bg); border-left-color: var(--primary); }
	.agent-row.churned { opacity: 0.5; }
	.agent-icon { display: inline-flex; align-items: center; }
	.agent-id { color: var(--text-primary); }
	.agent-phase, .agent-sat { font-family: var(--font-mono); font-size: 10px; text-transform: uppercase; }
	.agent-action {
		color: var(--text-dim);
		font-size: 10px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.agent-sat { text-align: right; }

	.button-row {
		display: grid;
		grid-template-columns: 1fr 60px;
		grid-template-rows: 1fr 1fr;
		grid-template-areas: "name counts" "args counts";
		padding: 0 var(--space-md);
		align-items: center;
		border-bottom: 1px solid var(--border);
	}
	.button-row:last-child { border-bottom: none; }
	.button-name {
		grid-area: name;
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-primary);
	}
	.button-args {
		grid-area: args;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-dim);
	}
	.button-counts {
		grid-area: counts;
		text-align: right;
		font-family: var(--font-mono);
		font-size: 11px;
	}
	.count-ok { color: var(--green); }
	.count-err { color: var(--red); }
	.count-empty { color: var(--text-dim); }

	.sb-lines {
		position: relative;
		pointer-events: none;
	}
	.lines-svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.lower {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-md);
		margin-bottom: var(--space-md);
	}
	.feed-panel, .inspector-panel { height: 280px; display: flex; flex-direction: column; }

	.feed { flex: 1; overflow-y: auto; padding: var(--space-sm); }
	.feed-line {
		display: grid;
		grid-template-columns: 50px 100px 1fr;
		gap: var(--space-sm);
		padding: 3px 4px;
		font-size: 11px;
		font-family: var(--font-mono);
		color: var(--text-secondary);
	}
	.feed-line.err .feed-summary { color: var(--red); }
	.feed-t { color: var(--text-dim); }
	.feed-agent { color: var(--text-primary); }
	.feed-empty {
		padding: var(--space-md);
		color: var(--text-dim);
		font-size: 12px;
		text-align: center;
	}

	.inspector { flex: 1; overflow-y: auto; padding: var(--space-md); }
	.inspector-empty {
		padding: var(--space-md);
		color: var(--text-dim);
		font-size: 12px;
		text-align: center;
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.kv-grid {
		display: grid;
		grid-template-columns: 90px 1fr;
		gap: 5px var(--space-sm);
		font-size: 12px;
		margin-bottom: var(--space-md);
	}
	.kv-grid .k {
		font-family: var(--font-mono);
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-secondary);
	}
	.kv-grid .v.mono { font-family: var(--font-mono); }
	.kv-grid .v.small-list { font-size: 10px; word-break: break-all; }

	.inspector h4 {
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-secondary);
		margin: var(--space-md) 0 var(--space-sm);
	}
	.history { display: flex; flex-direction: column; gap: 2px; }
	.hist-line {
		display: grid;
		grid-template-columns: 50px 110px 80px 1fr;
		gap: var(--space-sm);
		padding: 2px 0;
		font-size: 11px;
		font-family: var(--font-mono);
	}
	.hist-t { color: var(--text-dim); }
	.hist-action { color: var(--text-primary); }
	.hist-outcome { font-family: var(--font-mono); font-size: 10px; text-transform: uppercase; }
	.hist-note { color: var(--text-secondary); font-style: italic; }
	.hist-empty {
		color: var(--text-dim);
		font-size: 12px;
		text-align: center;
		padding: var(--space-md);
	}

	.backend-panel { margin-bottom: 0; }
	.backend-grid {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		gap: var(--space-md);
		padding: var(--space-md);
	}
	.backend-grid h4 {
		font-family: var(--font-mono);
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--text-secondary);
		margin: 0 0 var(--space-sm);
	}
	.bd-list {
		max-height: 200px;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.bd-row { font-size: 11px; color: var(--text-secondary); }
	.bd-row.mono { font-family: var(--font-mono); }
</style>
