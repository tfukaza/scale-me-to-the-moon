<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import type { ScenarioRack } from './scenario-deck';
	import { rackReportTimeout } from './monitor';
	import { ClusterDistrict, clusterStartLabel, hostId } from '../floor/cluster-district';
	import { hostSlots, workloadSpec } from '../cluster';
	import { podArt } from '../pod-art';
	import CacheLifetime from '../CacheLifetime.svelte';
	let {
		rack,
		node,
		now,
		revision,
		update,
		prepare,
		select,
		resume,
		legacy = false,
	}: { rack: ScenarioRack; node: string; now: number; revision: number; update: () => void; prepare: () => void; select?: (id: string) => void; resume?: () => void; legacy?: boolean } =
		$props();
	const panels = $derived.by(() => {
		revision;
		const whole = rack.view(),
			machine = rack.view(node);
		return [
			{ view: whole, id: '' },
			...(machine.brief === whole.brief || !node ? [] : [{ view: machine, id: node }]),
		];
	});
	const telemetry = $derived.by(() => {
		revision;
		return rack.lastReport;
	});
	const cluster = $derived.by(() => {
		revision;
		return rack.trial instanceof ClusterDistrict ? rack.trial.frame : null;
	});
	function edit(id: string, label: string, value?: string) {
		if (!rack.apply({ at: rack.save.ticks, node: id, label, value })) return;
		if (label === clusterStartLabel) resume?.();
		update();
	}
</script>

{#if cluster}
	{#if legacy && !cluster.started}<p>The former Kubernetes run is archived. This bay starts with a new cluster.</p>{/if}
	<nav aria-label="Cluster equipment">
		{#each hostSlots as slot}
			<button aria-pressed={node === hostId(slot)} onclick={() => select?.(hostId(slot))}>Node {slot + 1}</button>
		{/each}
		<button aria-pressed={node === 'web'} onclick={() => select?.('web')}>Web</button>
		<button aria-pressed={node === 'render'} onclick={() => select?.('render')}>Render</button>
	</nav>
	<p class="legend pod-legend">
		<span><img src={podArt.web.ready} alt="" width="64" height="56" /> Web app</span>
		<span><img src={podArt.render.ready} alt="" width="64" height="56" /> Render worker</span>
	</p>
	{#if cluster.pending.length}
		<details open>
			<summary>Pending Pods · {cluster.pending.length}</summary>
			{#if cluster.cloudAuto && cluster.hosts.length === hostSlots.length}
				<small>All node positions are occupied.</small>
			{/if}
			<ul>
				{#each cluster.pending as pod (pod.id)}
					<li>
						<strong>{workloadSpec[pod.workload].name} Pod {pod.id} · v{pod.revision}</strong>
						{#each pod.reasons as reason}<small>{reason}</small>{/each}
					</li>
				{/each}
			</ul>
		</details>
	{/if}
{/if}
{#each panels as p}
	<p>{p.view.brief}</p>
	<dl>
		{#each p.view.stats as stat}<div>
				<dt>{stat.label}</dt>
				<dd>{stat.value}{stat.unit ?? ''}</dd>
			</div>{/each}
	</dl>
	{#each p.view.settings as setting}
		{#if setting.kind === 'action'}<button
				disabled={setting.disabled}
				onclick={() => edit(p.id, setting.label)}>{setting.label}</button
			>
		{:else if setting.control === 'cache-ttl'}
			<CacheLifetime value={Number(setting.value)} options={setting.choices.map(option => Number(option.value))}
				disabled={setting.disabled} change={seconds => edit(p.id, setting.label, String(seconds))} />
		{:else}<fieldset>
				<legend>{#if cluster && setting.detail}<HelpTip label={setting.label} text={setting.detail} />{:else}{setting.label}{/if}</legend>{#each setting.choices as c}<button
						disabled={setting.disabled}
						aria-pressed={setting.value === c.value}
						onclick={() => edit(p.id, setting.label, c.value)}>{c.label}</button
					>{/each}
			</fieldset>{/if}
	{/each}
	{#if p.view.detail}<p>{p.view.detail}</p>{/if}
{/each}
{#if rack.spec.id === 'readers' || rack.spec.id === 'editors' || rack.spec.id === 'lease'}
	<p class="legend">
		<i></i>Ready <i class="starting"></i>Starting <i class="draining"></i>Draining
		<i class="failed"></i>Failed
	</p>
{/if}
{#if now - (telemetry ?? 0) > rackReportTimeout}
	<p>Telemetry · no recent report. Bay health is unknown from telemetry.</p>
{:else}
	<p>Telemetry · {telemetry !== null ? 'last delivered at ' + telemetry + ' s' : 'awaiting first report'}</p>
{/if}
<button onclick={prepare}>Pause and reset this scenario</button>

<style>
	.legend {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
	}
	.legend i {
		width: 8px;
		height: 8px;
		display: inline-block;
		background: #93ead7;
	}
	.legend .starting {
		background: #edc479;
	}
	.legend .draining {
		background: #d0a1dc;
	}
	.legend .failed {
		background: #ee8d77;
	}
	.pod-legend { flex-wrap: wrap; gap: 4px 12px; }
	.pod-legend span { display: inline-flex; align-items: center; gap: 4px; }
	.pod-legend img { image-rendering: pixelated; }
	nav { display: flex; flex-wrap: wrap; }
	details { padding: 8px; border: 1px solid var(--lunar-edge); }
	summary { cursor: pointer; }
	ul { padding-left: 18px; margin-bottom: 0; }
	li + li { margin-top: 6px; }
	small { display: block; font-size: 11px; color: var(--lunar-muted); }
	dl div {
		display: flex;
		justify-content: space-between;
		border-bottom: 1px solid var(--lunar-edge);
		padding: 3px 0;
	}
	dd {
		margin: 0;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 8px 0;
	}
	legend {
		font-weight: 600;
	}
	button {
		font: inherit;
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 1px solid var(--lunar-rim);
		padding: 4px 7px;
		margin: 2px;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		background: var(--lunar-rim);
		border-color: var(--lunar-muted);
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
