<script lang="ts">
	import type { RunEvidence } from '../game/model-run';
	import type { Scorecard } from '../factory/scorecard';
	import ClientInspector from '$lib/ui/ClientInspector.svelte';
	let {
		tables,
		id,
		live = false,
		card,
		previous,
	}: {
		tables?: readonly RunEvidence[];
		id: string;
		live?: boolean;
		card?: Scorecard;
		previous?: Scorecard;
	} = $props();
	const api = $derived(tables?.[3]?.rows[0]);
	const rows = $derived(tables?.[1]?.rows ?? []);
	const files = $derived(tables?.[0]?.rows ?? []);
	const people = $derived(tables?.[0]?.clients);
	const panel = $derived(id === 'upload-status');
	const video = $derived(id === 'async-receipt');
	const fields = ['Status requests', 'Rejected uploads', 'Peak API queue', 'Worst polling delay (ms)'];
</script>

{#if people?.length}
	<details class="viewers">
		<summary>Customers · {people.length}</summary>
		<ClientInspector {people} />
	</details>
{/if}

{#if api}
	<section aria-label="Upload diagnostics">
		{#if live}
			<strong>Node.js · {api[6]} RPS</strong>
			<p>{api[0]} queued · {api[1]} rejected · {api[2]}/{api[7]} worker slots busy</p>
			{#if panel}<p>This second · {api[8]} GET · {api[9]} POST</p>{/if}
			{#if video}<p>API buffers · {api[3]} MiB held · {api[4]} MiB peak · {api[5]} writes</p>{/if}
			{#if files[0]}<p>
					{files[0][0]} · {files[0][5] !== '—'
						? 'Completed'
						: files[0][8] !== '—'
							? 'Running'
							: files[0][4] === '503'
								? '503'
								: files[0][3] !== '—'
									? 'Acknowledged'
									: files[0][1]}
				</p>{/if}
		{:else}
			{#if panel}
				<h3>API load · {api[6]} requests/s</h3>
				<p><i></i> Status GET &nbsp; <i class="post"></i> Upload POST &nbsp; │ Capacity</p>
				{#each rows as row}
					<div class="sample" title={row[3] + ' served · ' + row[5] + ' peak queue · ' + row[6] + ' CPU'}>
						<span>{row[0]}s</span>
						<div class="traffic-strip">
							<i style:width={row[8] + '%'}></i><i class="post" style:width={row[9] + '%'}></i><b
								style:left={row[10] + '%'}
							></b>
						</div>
						<span>{row[1]} + {row[2]}</span>
						<span class:miss={row[4] !== '0'}>{row[4]} refused</span>
					</div>
				{/each}
				<details>
					<summary>Throughput, queue and CPU</summary>
					{#each rows as r}<p>{r[0]}s · {r[3]} served · {r[5]} peak queue · {r[6]} CPU</p>{/each}
				</details>
			{/if}
			{#if video}<p>Peak buffer memory · {api[4]} MiB / 8 MiB · {api[5]} storage writes</p>{/if}
			<h3>Request timeline</h3>
			{#each files as f, i (f[0])}
				<details open={i === 0}>
					<summary
						>{f[0]} · {f[1]} · {f[4] === '503'
							? '503'
							: f[4] === 'Disconnected'
								? 'Disconnected'
								: 'Ack latency ' + f[9]}</summary
					>
					{#if f[4] === '503'}
						<p>POST /uploads rejected at {f[2]}. No job was created.</p>
					{:else if f[4] === 'Disconnected'}
						<p>Transfer interrupted. No job was created.</p>
					{:else}
						<p>Final byte {f[2]} · API wait {f[7]} · Ack {f[3]}</p>
						<p>Running {f[8]} → Completed {f[5]}</p>
						{#if id !== 'buffer-admission'}<p>All dashboards {f[6]} · Polling delay {f[10]} · {f[11]} GETs</p>{/if}
						<p>First poll · {f[4]}</p>
					{/if}
					{#if id !== 'buffer-admission' && f[11] !== '0'}
						<details>
							<summary>First dashboard’s responses</summary>
							<p>{tables?.[2]?.rows[i]?.[1]}</p>
						</details>
					{/if}
				</details>
			{/each}
			{#if previous && card}
				<details>
					<summary>Compare attempts · previous → current</summary>
					<p>{previous.design} → {card.design}</p>
					{#each fields as field}
						<p>
							{field} · {previous.rows.find((r) => r.id === field)?.value} → {card.rows.find((r) => r.id === field)
								?.value}
						</p>
					{/each}
				</details>
			{/if}
		{/if}
	</section>
{/if}

<style>
	section {
		font-size: 12px;
		line-height: 1.5;
		overflow-wrap: anywhere;
		text-align: left;
	}
	p {
		margin: 4px 0;
	}
	h3 {
		margin: 8px 0;
	}
	details {
		padding: 5px 0;
		border-top: 1px solid var(--lunar-edge);
	}
	summary {
		cursor: pointer;
	}
	.viewers {
		margin-bottom: 6px;
		padding: 0;
		border-top: none;
		border-bottom: 1px solid var(--lunar-edge);
	}
	.viewers > summary {
		padding: 8px 0;
		font: var(--game-label);
		color: var(--lunar-sand);
	}
	.sample {
		display: grid;
		grid-template-columns: 2em 1fr 5.5em 7em;
		gap: 5px;
		align-items: center;
		font-variant-numeric: tabular-nums;
	}
	.traffic-strip {
		width: 100%;
		display: flex;
		position: relative;
		background: color-mix(in srgb, currentColor 10%, transparent);
	}
	i {
		display: inline-block;
		width: 10px;
		height: 10px;
		background: #598fc1;
	}
	.post {
		background: #bf853e;
	}
	b {
		position: absolute;
		top: -2px;
		bottom: -2px;
		border-left: 2px solid currentColor;
	}
	.miss {
		color: var(--lunar-red, #d96a50);
	}
</style>
