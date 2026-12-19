<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Sandbox } from './sandbox';
	import { cohortKeys, cohortNames } from './app-growth';
	import { defaultPoolWaitMs, efficientConnectionsPerLevel } from './connection-pool';
	import { compareCampaign } from './link-experiment';
	let {
		sim,
		revision,
		commit,
		step,
	}: { sim: Sandbox; revision: number; commit: () => void; step: () => void } = $props();
	const tabs = [
		{ title: 'Click journeys', icon: 'Route' as const },
		{ title: 'Network links', icon: 'Cable' as const },
		{ title: 'Database pools', icon: 'Database' as const },
		{ title: 'Audience', icon: 'Users' as const },
	] as const;
	let tab = $state<string>('Click journeys'),
		wireId = $state(''),
		dbId = $state(''),
		comparison = $state<ReturnType<typeof compareCampaign>>([]);
	let section: HTMLElement;
	const data = $derived.by(() => {
		revision;
		return {
			links: sim.linkInspectors,
			pools: sim.databasePools,
			journeys: structuredClone(sim.state.journeys.samples),
			pinned: sim.state.journeys.pinned,
			armed: sim.state.journeys.pinNext,
			moods: structuredClone(sim.state.product.cohorts),
			time: sim.state.time,
		};
	});
	const wire = $derived(data.links.find((w) => w.id === wireId) ?? data.links[0]);
	const pool = $derived(data.pools.find((p) => p.id === dbId) ?? data.pools[0]);
	const trace = $derived(data.journeys.find((t) => t.id === data.pinned) ?? data.journeys[0]);
	const clock = (time: number) => Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0');
	export function inspect(kind: 'wire' | 'pool', id: string) {
		if (kind === 'wire') {
			wireId = id;
			tab = 'Network links';
		} else {
			dbId = id;
			tab = 'Database pools';
		}
		section?.scrollIntoView({ block: 'center' });
	}
</script>

<section bind:this={section} class="panel ops" aria-label="Operations bench">
	<div class="panel-title">
		<PixelIcon name="Activity" size={16} />
		<h2>Operations bench</h2>
		<button class="secondary bench-step" aria-label="Advance operations one second" onclick={step}>
			Step 1s
		</button>
	</div>
	<nav aria-label="Operations views">
		{#each tabs as item}<button
				class:active={tab === item.title}
				aria-pressed={tab === item.title}
				onclick={() => (tab = item.title)}
			>
				<PixelIcon name={item.icon} size={14} />{item.title}
			</button>{/each}
	</nav>
	<div class="body">
		{#if tab === 'Click journeys'}
			<div class="tools">
				<label>
					Sampled click <select
						aria-label="Sampled click"
						value={trace?.id}
						disabled={!trace}
						onchange={(e) => {
							sim.pinClick(+e.currentTarget.value);
							commit();
						}}
					>
						{#each data.journeys as t}<option value={t.id}>#{t.id} · wave {t.wave}</option>{/each}
					</select>
				</label>
				<button
					class="secondary"
					disabled={data.armed}
					onclick={() => {
						sim.pinNext();
						commit();
					}}
				>
					<PixelIcon name="Pin" size={13} />{data.armed ? 'Waiting for next click' : 'Pin next click'}
				</button>
			</div>
			{#if trace}<div class="trail">
					<div>
						<strong>Click #{trace.id}</strong><small>
							Wave {trace.wave} · due {clock(trace.deadline)}
						</small>
					</div>
					<div>
						<strong>{trace.redirected ? 'Redirected' : 'Rejected'}</strong><small>
							Visitor · {clock(trace.arrival)}
						</small>
					</div>
					<div>
						<strong>
							{trace.completed !== null
								? trace.completed <= trace.deadline
									? 'On time'
									: 'Delivered late'
								: !trace.redirected
									? 'Missed'
									: data.time >= trace.deadline
										? 'Overdue'
										: 'Pending'}
						</strong><small>
							Advertiser{trace.completed !== null
								? ' · ' + (trace.completed - trace.arrival) + 's to delivery'
								: ''}
						</small>
					</div>
				</div>
				<ol>
					{#each trace.steps as item}<li><time>{clock(item.time)}</time>{item.text}</li>{/each}
				</ol>
			{:else}<p>
					Step one second to sample a visitor. Pin a click to follow its redirect and reporting
					deadline across waves.
				</p>{/if}
		{:else if tab === 'Network links'}
			{#if wire}<div class="tools">
					<label>
						Connection<select value={wire.id} onchange={(e) => (wireId = e.currentTarget.value)}>
							{#each data.links as w}<option value={w.id}>{w.id} → {w.label}</option>{/each}
						</select>
					</label>
					<label>
						Bandwidth<select
							value={wire.bandwidth}
							onchange={(e) => {
								sim.tuneLink(wire.id, 'bandwidth', +e.currentTarget.value);
								commit();
							}}
						>
							{#each [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] as n}<option value={n}>
									{n} events/s
								</option>{/each}
						</select>
					</label>
					<label>
						Send buffer<select
							value={wire.buffer}
							onchange={(e) => {
								sim.tuneLink(wire.id, 'buffer', +e.currentTarget.value);
								commit();
							}}
						>
							{#each [0, 4, 8, 16, 32, 64, 128] as n}<option value={n}>{n} events</option>{/each}
						</select>
					</label>
				</div>
				<div class="trail">
					<div><strong>{wire.down ? 'Down' : 'Online'}</strong><small>{wire.label}</small></div>
					<div>
						<strong>{wire.lastSent} / {wire.bandwidth}</strong><small>Sent last second</small>
					</div>
					{#if 'replies' in wire && wire.replies}
						<div><strong>{wire.replies.lastSent} / {wire.replies.lastDrops}</strong><small>Replies sent / dropped last second</small></div>
					{/if}
					<div>
						<strong>{wire.queued}</strong><small>
							{wire.reporting ? 'In send buffer' : 'Peak send queue'}
						</small>
					</div>
					<div>
						<strong>{wire.lastDrops} / {wire.drops}</strong><small>
							Dropped attempts · last second / lifetime
						</small>
					</div>
				</div>
				{#if wire.reporting}<p>
						The durable queue retries dropped transmissions. Inline redirects need a delivery slot
						in the arrival second.
					</p>{:else}<p>
						Requests wait for a transmission slot. A full buffer or an expired one-second deadline
						drops the attempt.
					</p>{/if}
			{:else}<p>Connect click workers to a reporting store to inspect its link.</p>{/if}
			<button class="secondary" onclick={() => (comparison = compareCampaign())}>
				Compare campaign upgrades
			</button>
			{#if comparison.length}<p>
					Same 384 visitors, two workers, and a burst in the last 12 seconds. The advertiser’s
					deadline is 01:00.
				</p>
				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Design</th><th>Durable slots</th><th>Events/s</th><th>Redirects</th><th>
									On time
								</th><th>Late</th>
							</tr>
						</thead><tbody>
							{#each comparison as r}<tr>
									<th>{r.name}</th><td>{r.buffer}</td><td>{r.rate}</td><td>{r.redirected}</td><td>
										{r.onTime}
									</td><td>{r.late}</td>
								</tr>{/each}
						</tbody>
					</table>
				</div>{/if}
		{:else if tab === 'Database pools'}
			{#if pool}<div class="tools">
					<label>
						Database<select value={pool.id} onchange={(e) => (dbId = e.currentTarget.value)}>
							{#each data.pools as p}<option value={p.id}>{p.label}</option>{/each}
						</select>
					</label>
					<label>
						Connection limit<select
							value={pool.limit}
							onchange={(e) => {
								sim.tunePool(pool.id, +e.currentTarget.value);
								commit();
							}}
						>
							<option value={0}>
								Automatic · {efficientConnectionsPerLevel} per size
							</option>{#each [1, 2, 4, 8, 16, 32, 64] as n}<option value={n}>
									{n} connections
								</option>{/each}
						</select>
					</label>
				</div>
				<div class="trail">
					<div>
						<strong>{pool.occupied} / {pool.capacity}</strong><small>
							Occupied now · peak {pool.peakActive}
						</small>
					</div>
					<div>
						<strong>{pool.waiting}</strong><small>Waiting now · peak {pool.peakWaiting}</small>
					</div>
					<div><strong>{pool.waited}</strong><small>Requests that waited</small></div>
					<div><strong>{pool.timeouts}</strong><small>Pool timeouts</small></div>
				</div>
				<p>
					Last simulated second. A query holds its connection while it waits for a core and runs.
					With more than {efficientConnectionsPerLevel} busy per size, every query slows down. Requests give
					up after {defaultPoolWaitMs} ms of waiting for a connection. Cache hits bypass the database pool.
				</p>
			{:else}<p>Install a primary database or read replica to configure its pool.</p>{/if}
		{:else}<div class="moods">
				{#each cohortKeys as key}{@const m = data.moods[key]}
					<div class="mood">
						<strong>{cohortNames[key]}</strong><span>
							{m.lastOutcome === null
								? 'Awaiting a public wave'
								: m.atRisk
									? 'At risk'
									: 'Retained'}
						</span><meter
							min="0"
							max="100"
							value={m.score}
							aria-label={cohortNames[key] + ' satisfaction'}
						></meter><b>{m.score}/100</b>
						<small>
							{m.history.length
								? 'Recent waves · ' + m.history.join(' → ')
								: 'Initial satisfaction'}
						</small>
					</div>{/each}
			</div>
			<p>
				Each wave updates satisfaction from that group’s own promises. At 40 or below a group
				contributes less to growth. It recovers at 70.
			</p>{/if}
	</div>
</section>

<style>
	.bench-step {
		margin-left: auto;
	}
	.ops {
		margin: 14px 0;
	}
	.ops nav,
	.tools,
	.trail {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.ops nav {
		border-bottom: 1px solid var(--edge);
		padding: 6px 12px;
	}
	.ops nav button,
	.secondary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.ops nav button {
		padding: 6px 9px;
		background: none;
		border: 1px solid transparent;
		border-radius: 4px;
		color: var(--muted);
		cursor: pointer;
	}
	.ops nav button.active {
		border-color: var(--lunar-rim);
		color: var(--lunar-light);
		background: var(--lunar-raised);
	}
	.body {
		padding: 12px 16px;
	}
	.tools {
		align-items: end;
		margin-bottom: 12px;
	}
	.tools label,
	small,
	.mood span,
	.body p {
		font-size: 12px;
		color: var(--muted);
	}
	.tools label {
		display: grid;
		gap: 4px;
	}
	.tools select {
		background-color: var(--base);
		color: var(--ink);
		border: 1px solid var(--edge);
		padding: 6px;
		padding-inline-end: var(--ui-select-arrow);
		border-radius: 4px;
	}
	.trail {
		gap: 0;
		background: var(--lunar-panel);
		border: 1px solid var(--edge);
		border-radius: 4px;
	}
	.trail > div {
		padding: 10px 14px;
		min-width: 110px;
		flex: 1;
	}
	.trail strong,
	.trail small {
		display: block;
	}
	.trail strong,
	.mood b,
	time,
	td {
		font-family: var(--mono);
	}
	.trail small {
		margin-top: 4px;
	}
	.body p {
		margin: 10px 0;
		line-height: 1.5;
	}
	ol {
		list-style: none;
		padding: 0;
		margin: 8px 0 0;
	}
	li {
		padding: 5px 0;
		font-size: 12px;
	}
	time {
		color: var(--lunar-muted);
		margin-right: 12px;
	}
	.table-wrap {
		overflow: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
	}
	td,
	th {
		padding: 6px;
		text-align: left;
		border-bottom: 1px solid var(--edge);
	}
	.moods {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 8px;
	}
	.mood {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: 5px;
		padding: 9px;
		background: var(--lunar-panel);
		border-radius: 4px;
	}
	.mood small {
		grid-column: 1/-1;
	}
	.mood meter {
		width: 100%;
	}
	.mood b,
	.mood strong {
		font-size: 12px;
	}
</style>
