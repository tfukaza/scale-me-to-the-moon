<script lang="ts">
	import { allows, type ClusterProfile } from './cluster-profiles';
	import PixelIcon from '../factory/PixelIcon.svelte';
	const can = (key: string) => allows(profile, key);
	import MachineBadge from '../factory/MachineBadge.svelte';
	import {
		area,
		free,
		workload,
		type Infrastructure,
		type Region,
		type HostPlan,
		type Image,
		type Area,
	} from '../game/infrastructure/plan';

	import type { InfrastructureFrame } from '../game/infrastructure/runtime';
	import { stackNames } from '../technologies';
	import { newRegion, wan } from './infrastructure';
	let {
		profile,
		quick = $bindable(),
		starter,
		plan,
		frame,
		region,
		selected = $bindable(),
		tab = $bindable(),
		edit,
		join,
		paint,
		tool = $bindable(),
		focus,
		notice = $bindable(),
		draw,
		regions,
	}: {
		starter: Infrastructure;
		profile?: ClusterProfile;
		quick: boolean;
		plan: Infrastructure;
		frame: InfrastructureFrame;
		region: Region;
		selected: string;
		tab: string;
		edit: (apply: () => void) => void;
		join: (id: string) => void;
		paint: (rect: Area) => void;
		tool: string;
		focus: (id: string) => void;
		notice: string;
		regions: boolean;
		draw: () => void;
	} = $props();
	const rates = $derived(frame.prices);
	let hosts = $derived(plan.hosts.filter((h) => h.region === region.id));
	let groups = $derived(plan.workloads.filter((w) => w.region === region.id));
	let h = $derived(hosts.find((h) => h.id === selected) ?? hosts[0]);
	let w = $derived(groups.find((g) => g.id === selected) ?? groups[0]);
	let reading = $derived(frame.groups.find((g) => g.id === w?.id));
	let node = $derived(frame.nodes.find((n) => n.id === h?.id));
	let width = $state(2),
		height = $state(2);
	$effect(() => {
		if (tool) {
			width = 2;
			height = 2;
		} else if (h) {
			width = h.width;
			height = h.height;
		}
	});
	const images: readonly Image[] = $derived(profile?.images ?? ['nodejs', 'ffmpeg', 'postgresql', 'otel']);
	function create(image: Image) {
		let i = 1;
		while (plan.workloads.some((g) => g.id === image + i)) i++;
		const spec = workload(image + i, region.id, image);
		edit(() => plan.workloads.push(spec));
		selected = spec.id;
	}
	function addRegion() {
		const r = newRegion(['East', 'North', 'South'].find((id) => !plan.regions.some((r) => r.id === id))!);
		delete r.control;
		edit(() => plan.regions.push(r));
		focus(r.id);
	}
	function autoPlace() {
		const control = tool === 'control';
		for (let y = 0; y < 10; y++)
			for (let x = 0; x < 14; x++) {
				const box = { x, y, width: control ? 3 : width, height: control ? 3 : height };
				if (free(plan, region.id, box)) {
					paint(box);
					return;
				}
			}
		notice = 'No clear space of that size.';
	}
	function resize(host: HostPlan) {
		const box = { ...host, width, height };
		if (!free(plan, region.id, box, h.id)) {
			notice = 'Check the new footprint. It crosses another machine or the platform edge.';
			return;
		}
		edit(() => Object.assign(host, { width, height }));
	}
	function numberInput(el: HTMLInputElement, value: number, save: (v: number) => void) {
		if (!el.value || !el.validity.valid) {
			el.value = String(value);
			return;
		}
		save(el.valueAsNumber);
	}

	function set(obj: object, key: string, value: string | number | boolean) {
		edit(() => {
			Object.assign(obj, { [key]: value });
			if (key === 'purchase' && value === 'owned' && 'start' in obj && obj.start === 'automatic')
				obj.start = 'always';
			if (
				can('max') &&
				key === 'replicas' &&
				typeof value === 'number' &&
				'max' in obj &&
				typeof obj.max === 'number'
			)
				obj.max = Math.max(value, obj.max);
		});
	}
</script>

{#snippet count(label: string, obj: object, key: string, value: number, min = 1, max = 40)}{#if can(key)}
		<div class="stepper">
			<PixelIcon name={key === 'units' ? 'Cpu' : key === 'replicas' ? 'Layers3' : 'Timer'} /><span>{label}</span>
			<button aria-label={'Decrease ' + label} disabled={value <= min} onclick={() => set(obj, key, value - 1)}
				>−</button
			>
			<input
				aria-label={label}
				type="number"
				{min}
				{max}
				{value}
				onchange={(e) => numberInput(e.currentTarget, value, (v) => set(obj, key, v))}
			/>
			<button aria-label={'Increase ' + label} disabled={value >= max} onclick={() => set(obj, key, value + 1)}
				>+</button
			>
		</div>
	{/if}{/snippet}
{#snippet choice(label: string, obj: object, key: string, value: string, items: string[])}{#if can(key)}
		<label
			>{label}<select aria-label={label} {value} onchange={(e) => set(obj, key, e.currentTarget.value)}>
				{#each items as item}<option value={item}>{item || 'Any pool'}</option>{/each}
			</select></label
		>
	{/if}{/snippet}
{#snippet toggle(label: string, obj: object, key: string, value: boolean)}{#if can(key)}
		<label
			>{label}<input
				type="checkbox"
				checked={value}
				onchange={(e) => set(obj, key, e.currentTarget.checked)}
			/></label
		>
	{/if}{/snippet}
{#snippet size()}
	<div class="row">
		<label>Width <input type="number" min="1" max="14" bind:value={width} /></label>
		<label>Depth <input type="number" min="1" max="10" bind:value={height} /></label>
	</div>
{/snippet}
<div class="inspector-body">
	{#if notice}<p class="alert">{notice}</p>{/if}
	{#if quick && tab === 'Workloads' && w}
		<h2><MachineBadge kind="app" art={w.image} />{stackNames[w.image]} · {reading?.ready}/{reading?.desired}</h2>
		<small>{w.standalone ? 'Standalone' : w.controller} · {w.id}</small>
		{@render count('Units per Pod', w, 'units', w.units, 1, 140)}
		{#if w.image === 'postgresql'}{@render toggle('Persistent volume', w, 'volume', w.volume)}
		{:else if w.controller !== 'DaemonSet' && !w.standalone}
			{@render count(w.controller === 'Deployment' ? 'Replicas' : 'Parallelism', w, 'replicas', w.replicas)}
			{#if w.controller === 'Deployment'}{@render toggle('Autoscale Pods', w, 'autoscale', w.autoscale)}
				{#if w.autoscale}{@render count('Maximum replicas', w, 'max', w.max, w.replicas)}{/if}{/if}
			{#if w.controller === 'CronJob'}{@render count('Repeat every (s)', w, 'every', w.every, 1, 60)}{/if}
		{/if}
		{#if w.rollAt}{@render count('New version', w, 'nextVersion', w.nextVersion, 1, 3)}{/if}
		{#if w.image === 'nodejs' && (!profile || !can('links'))}{@render count(
				'Traffic weight',
				w,
				'weight',
				w.weight,
				0,
				100,
			)}{/if}
		{#if reading?.pending}<p class="alert">{reading.pending} Pending · {reading.reason}</p>{/if}
		<div class="meter" aria-hidden="true">
			{#each frame.nodes as n}{#if n.phase === 'ready' && n.size > 0 && !n.managed}
					<span
						title={n.id}
						style:flex={n.size}
						style:background={'linear-gradient(90deg,var(--lunar-mint) ' +
							(n.used / n.size) * 100 +
							'%,var(--lunar-edge) 0)'}
					></span>{/if}{/each}
		</div>
		<small>{frame.used} / {frame.capacity} units · All regions</small>
	{:else if quick && tab === 'Hosts' && h && !tool}
		<h2><PixelIcon name="Server" />{h.id} · {node?.used}/{area(h)} · {node?.phase}</h2>
		{@render choice(
			'Purchase',
			h,
			'purchase',
			h.purchase,
			Object.keys(rates).filter((k) => k !== 'managed'),
		)}
		{@render choice('Zone', h, 'zone', h.zone, ['A', 'B', 'C'])}
		{@render choice(
			'Provision',
			h,
			'start',
			h.start,
			h.purchase === 'owned' ? ['always', 'scheduled'] : ['always', 'scheduled', 'automatic'],
		)}
		{#if can('joined')}<button disabled={!region.control} onclick={() => join(h.id)}
				>{h.joined ? 'Disconnect' : 'Connect'}</button
			>{/if}
		{#if can('width')}<small>Drag the white corner to resize</small>{/if}
	{:else if quick && tab === 'Regions'}
		<h2><PixelIcon name="Radio" />{region.id} · Fiber</h2>
		{#if can('links')}{@render count(region.id + ' weight', region, 'weight', region.weight, 0, 100)}{/if}
		{@render count('Address TTL (s)', plan, 'ttl', plan.ttl, 0, 60)}
		{@render count('Managed pool cap (cr)', region, 'managed', region.managed, 0, 300)}
	{:else if tab === 'Queue'}
		<h2>RabbitMQ</h2>
		<p>{frame.waiting} queued · {frame.completed} done · {frame.retries} retries</p>
	{:else if tab === 'Overview'}
		<h2>{region.id} · {region.control ? 'Control plane' : 'Standalone'}</h2>
		{#each frame.groups as g}
			{@const spec = groups.find((s) => s.id === g.id)}
			{#if spec}
				<button
					class="item"
					onclick={() => {
						selected = g.id;
						tab = 'Workloads';
					}}
				>
					<MachineBadge kind="app" art={spec.image} /><span
						>{g.id} · v{g.version}<small>{spec.standalone ? 'Standalone' : spec.controller}</small></span
					>
					<b>{g.ready}/{g.desired} ready</b>
				</button>
				{#if g.pending}<p class="alert">{g.pending} Pending · {g.reason}</p>{/if}
			{/if}
		{:else}<p>Choose Workloads to deploy an image.</p>{/each}
		<h3>Capacity</h3>
		{#each frame.nodes as n}
			{#if n.region === region.id}
				<button
					class="item"
					onclick={() => {
						selected = n.id;
						tab = n.managed ? 'Regions' : 'Hosts';
					}}
				>
					<span>{n.id}<small>{n.phase}</small></span>
					<b>{n.used}{n.managed ? ' units' : ' / ' + n.size}</b>
				</button>
			{/if}
		{/each}
		{#if !quick}<h3>Ledger · credits</h3>
			<p>
				Purchase {frame.purchase} · Running {frame.rent} · Managed {frame.managed} · Storage {frame.storage} · Transfer
				{frame.transfer} · Circuits {plan.links.length}
			</p>
			<p>Idle capacity accounts for {frame.idle} of the running bill.</p>{:else if can('deploy')}<button
				onclick={() => {
					quick = false;
					tab = 'Workloads';
				}}>Deploy image</button
			>{/if}
	{:else if tab === 'Workloads'}
		<div class="row">
			{#each groups as g}
				<button aria-pressed={g === w} onclick={() => (selected = g.id)}>{g.id}</button>
			{/each}
		</div>
		{#if w}
			<h2>
				<MachineBadge kind="app" art={w.image} />{stackNames[w.image]} · {reading?.ready}/{reading?.desired} ready
			</h2>
			{#if reading?.pending}<p class="alert">{reading.pending} Pending · {reading.reason}</p>{/if}
			<p>
				{w.image === 'ffmpeg'
					? 'One file per Pod. Four units double encoding speed.'
					: w.image === 'nodejs'
						? `88 requests/s per unit. Listens on the ${w.service} Service.`
						: w.image === 'postgresql'
							? 'Single writer · 60 queries/s per unit. Attach a disk in Storage.'
							: 'Collects logs for Pods on the same host.'}
			</p>
			{@render count('Units per Pod', w, 'units', w.units, 1, 140)}
			{#if can('controller') && w.image === 'ffmpeg' && !w.standalone}
				{@render choice('Controller', w, 'controller', w.controller, ['Deployment', 'Job', 'CronJob'])}
			{/if}
			{#if w.controller === 'Deployment' && !w.standalone}
				{@render count(w.autoscale ? 'Minimum replicas' : 'Replicas', w, 'replicas', w.replicas)}
				{@render toggle('Autoscale Pods', w, 'autoscale', w.autoscale)}
				{#if w.autoscale}
					{@render count('Maximum replicas', w, 'max', w.max, w.replicas)}
					<p>
						{w.image === 'ffmpeg' ? 'One copy per active or queued job.' : 'Target 66 requests/s per unit.'} Scale down
						after four quiet seconds.
					</p>
				{/if}
			{:else if w.controller === 'Job' || w.controller === 'CronJob'}
				{@render count('Parallelism', w, 'replicas', w.replicas)}
				{@render count('Completions', w, 'completions', w.completions, 1, 100)}
				{#if w.controller === 'CronJob'}{@render count('Repeat every (s)', w, 'every', w.every, 1, 60)}{/if}
			{:else}<p>{w.standalone ? 'Standalone process' : w.controller}</p>{/if}
			{#if can('version')}<details open={!!w.rollAt}>
					<summary>Image &amp; release</summary>
					{@render count('Version', w, 'version', w.version, 1, 3)}
					{#if w.controller === 'Deployment' && !w.standalone}
						{@render count('Roll out at (s)', w, 'rollAt', w.rollAt, 0, 60)}
						{#if w.rollAt}{@render count('New version', w, 'nextVersion', w.nextVersion, 1, 3)}{/if}
					{/if}
					<p>
						Startup 1 s. v1 and v2 pass readiness. v3 fails. Set the rollout time to zero to keep the initial
						image.
					</p>
				</details>
			{/if}{#if can('spread') || can('prefer') || can('selector')}<details open>
					<summary>Placement &amp; policies</summary>
					{#if !w.standalone}
						{@render choice('Spread', w, 'spread', w.spread, ['host', 'zone', 'pack'])}
						{@render choice('Prefer', w, 'prefer', w.prefer, ['any', 'owned', 'cloud', 'managed'])}
						{#if can('requiredHost')}<label
								>Require host<select
									aria-label="Require host"
									value={w.requiredHost ?? ''}
									onchange={(e) => set(w, 'requiredHost', e.currentTarget.value)}
								>
									<option value="">Any connected host</option>
									{#each hosts as target}
										{#if target.joined || w.requiredHost === target.id}
											<option value={target.id}>{target.id}{target.joined ? '' : ' · disconnected'}</option>
										{/if}
									{/each}
								</select></label
							>{/if}
						{@render choice('Require pool', w, 'selector', w.selector, ['', 'general', 'render', 'database'])}
						{@render toggle('Tolerate dedicated hosts', w, 'tolerate', w.tolerate)}
						<p>A toleration permits placement. A pool requirement restricts it.</p>
					{/if}
					{@render toggle('Require GPU', w, 'gpu', w.gpu)}
					{@render toggle('Logging sidecar · +1 unit', w, 'sidecar', w.sidecar)}
					{#if !profile && hosts.some((h) => !h.joined)}
						<label
							>Run on<select
								value={w.standalone ?? ''}
								onchange={(e) =>
									edit(() => {
										w.standalone = e.currentTarget.value || undefined;
										if (w.standalone) delete w.requiredHost;
									})}
							>
								<option value="">Cluster</option>{#each hosts as target}{#if !target.joined}<option
											value={target.id}>{target.id} · standalone</option
										>{/if}{/each}
							</select></label
						>
					{/if}
				</details>
			{/if}{#if w.image === 'postgresql'}{@render toggle('Persistent volume', w, 'volume', w.volume)}{/if}
			{#if profile && w.image === 'nodejs' && !can('links')}{@render count(
					'Traffic weight',
					w,
					'weight',
					w.weight,
					0,
					100,
				)}{/if}
			{#if can('remove')}{#if can('service') && w.image !== 'otel'}
					<details open={!!w.calls || groups.length > 1}>
						<summary>Service &amp; traffic</summary>
						<label
							>{w.image === 'ffmpeg' ? 'Queue' : 'Service'}<input
								value={w.service}
								maxlength="24"
								onchange={(e) => set(w, 'service', e.currentTarget.value.trim() || w.service)}
							/></label
						>
						{#if can('calls') && w.image === 'nodejs'}
							{@render count('Traffic weight', w, 'weight', w.weight, 0, 100)}
							<label
								>Calls<input
									placeholder="Optional"
									value={w.calls}
									maxlength="40"
									onchange={(e) => set(w, 'calls', e.currentTarget.value.trim())}
								/></label
							>
							<p>Use a Service name or East/edition. Copies sharing a Service divide its traffic.</p>
						{/if}
					</details>
				{/if}
				<button class="remove" onclick={() => edit(() => plan.workloads.splice(plan.workloads.indexOf(w), 1))}
					>Remove {w.id}</button
				>
			{/if}
		{/if}{#if can('deploy')}<h3>Deploy image</h3>
			<div class="row">
				{#each images as img}<button disabled={plan.workloads.length >= 40} onclick={() => create(img)}
						>+ {stackNames[img]}</button
					>{/each}
			</div>
		{/if}{:else if tab === 'Hosts'}{#if can('build')}
			<h2>Build in {region.id}</h2>
			<div class="row">
				{#each profile ? ['Owned host', 'Cloud host'] : ['Owned host', 'Cloud host', 'control'] as t}
					<button
						disabled={t === 'control' && !!region.control}
						aria-pressed={tool === t}
						onclick={() => {
							tool = tool === t ? '' : t;
							notice = '';
							if (tool) draw();
						}}>{t === 'control' ? 'Control plane' : t}</button
					>
				{/each}
			</div>
		{/if}{#if tool}
			<p>
				{tool === 'control'
					? 'Choose a clear three by three site.'
					: 'Drag across clear tiles. Each tile supplies one unit.'}
			</p>
			{#if tool !== 'control'}{@render size()}{/if}
			<button onclick={autoPlace}>Place in free space</button> <button onclick={() => (tool = '')}>Cancel</button>
		{:else}
			{#if can('joined')}<p>Right-drag a receiver to the radio mast or use Connect.</p>{/if}
			<div class="row">
				{#each hosts as n}<button aria-pressed={n === h} onclick={() => (selected = n.id)}>{n.id}</button>{/each}
			</div>
			{#if h}
				<h2>{h.id} · {node?.used}/{area(h)} · {node?.phase}</h2>
				{#if can('joined')}<button disabled={!region.control} onclick={() => join(h.id)}
						>{h.joined ? 'Disconnect' : 'Connect'}</button
					>
				{/if}{@render choice(
					'Purchase',
					h,
					'purchase',
					h.purchase,
					Object.keys(rates).filter((k) => k !== 'managed'),
				)}
				<p>
					{h.purchase === 'owned' ? '0.5 cr/unit upfront + ' : ''}{rates[h.purchase] / 100} cr/unit/s{h.gpu
						? ' × 2 for GPU'
						: ''}. {h.purchase === 'reserved'
						? 'Guaranteed supply.'
						: h.purchase === 'committed'
							? 'Discounted for the full run, even when idle.'
							: h.purchase === 'spot'
								? 'May be reclaimed.'
								: ''}
				</p>
				{@render choice(
					'Provision',
					h,
					'start',
					h.start,
					h.purchase === 'owned' ? ['always', 'scheduled'] : ['always', 'scheduled', 'automatic'],
				)}
				{#if h.start === 'scheduled'}
					{@render count('Start at (s)', h, 'from', h.from, 0, 60)}
					{@render count('Stop at (s)', h, 'until', h.until, 1, 60)}
				{/if}
				<p>
					{h.start === 'always' ? 'Ready at the start.' : (h.purchase === 'owned' ? '8' : '3') + ' s to start.'}
					{h.start === 'automatic' ? 'Releases after four idle seconds.' : ''}
				</p>
				{@render choice('Zone', h, 'zone', h.zone, ['A', 'B', 'C'])}
				{@render choice('Pool label', h, 'pool', h.pool, ['general', 'render', 'database'])}
				{@render choice('Taint', h, 'taint', h.taint, ['None', 'NoSchedule', 'NoExecute'])}
				{#if h.taint !== 'None'}
					{@render count('Apply taint at (s)', h, 'taintAt', h.taintAt ?? 0, 0, 60)}
					<p>NoSchedule blocks new placements. NoExecute also evicts existing Pods without a toleration.</p>
				{/if}
				{@render toggle('GPU hardware', h, 'gpu', h.gpu)}
				{#if node?.pods.length}
					<h3>Running on {h.id}</h3>
					{#each node.pods as p}
						<small
							>#{p.id}
							{p.group} v{p.version} · {p.phase} · {p.units}
							{p.units === 1 ? 'unit' : 'units'}
							{p.restarts ? '↻ ' + p.restarts : ''}</small
						>
					{/each}
				{/if}
				{#if can('width')}<details>
						<summary>Resize or release</summary>
						{@render size()}
						<p>
							{width * height} units · {((width * height * rates[h.purchase] * (h.gpu ? 2 : 1)) / 100).toFixed(2)} cr/s.
							Rebuilds {node?.pods.length} Pods with 1 s startup. {Math.max(0, (node?.used ?? 0) - width * height)} excess
							units need another host.
						</p>
						<button onclick={() => resize(h)}>Resize</button
						>{#if !profile || !starter.hosts.some((a) => a.id === h.id)}
							<button
								class="remove"
								onclick={() =>
									edit(() => {
										plan.hosts.splice(plan.hosts.indexOf(h), 1);
										for (const g of groups) {
											if (g.standalone === h.id) delete g.standalone;
											if (g.requiredHost === h.id) delete g.requiredHost;
										}
									})}>Release</button
							>
						{/if}
					</details>{/if}
			{/if}
			{#if !profile && region.control}<button
					class="remove"
					onclick={() =>
						edit(() => {
							delete region.control;
							for (const n of hosts) n.joined = false;
						})}>Remove control plane</button
				>{/if}
		{/if}
	{:else if tab === 'Storage'}
		<h2>Volumes in {region.id}</h2>
		<p>Disks bind to the first writer’s zone. One writer can mount a disk at a time. Rent is 0.02 cr/s.</p>
		{#each groups.filter((g) => g.image === 'postgresql') as db}
			{@const volume = frame.groups.find((g) => g.id === db.id)?.volume}
			<h3>{db.id}</h3>
			{@render toggle('Persistent volume', db, 'volume', db.volume)}
			<p>
				{volume
					? 'Zone ' +
						volume.zone +
						' · ' +
						volume.size +
						'/' +
						volume.capacity +
						' records · ' +
						(volume.attached ? 'Pod #' + volume.attached : 'Detached')
					: db.volume
						? 'Waiting for first placement.'
						: 'Temporary Pod storage.'}
			</p>
		{:else}<p>Deploy PostgreSQL in Workloads first.</p>{/each}
		<p>{frame.writes} writes confirmed · {frame.reads} correct reads</p>
	{:else}
		<h2>{region.id} · Public fiber</h2>
		{@render count('Managed pool cap (cr)', region, 'managed', region.managed, 0, 300)}
		<p>
			Zero disables managed compute. Rent is {rates.managed / 100} cr/unit/s. GPU, dedicated disks and per-host agents
			need a host.
		</p>
		{#if regions}
			{@render choice('DNS policy', plan, 'routing', plan.routing, ['weighted', 'failover'])}
			{@render count('Address TTL (s)', plan, 'ttl', plan.ttl, 0, 60)}
			{#each plan.regions as r}
				{@render count(r.id + ' weight', r, 'weight', r.weight, 0, 100)}
			{/each}
			<p>Zero excludes a region. Failover uses the first healthy region in list order.</p>
			{#if !profile}<button disabled={plan.regions.length >= 4} onclick={addRegion}>+ Region</button>{/if}
			<h3>Private network</h3>
			{#each plan.regions as other}
				{#if other !== region}
					{@const l = plan.links.find(
						(l) => (l.a === region.id && l.b === other.id) || (l.a === other.id && l.b === region.id),
					)}
					{#if l}
						<p>
							{l.a} ↔ {l.b} · 1 cr + {l.price} cr per crossing · {frame.links[plan.links.indexOf(l)]
								? 'Online'
								: 'Offline'}
						</p>
						{@render count('One way (ms)', l, 'latencyMs', l.latencyMs, 1, 500)}
						{@render count('Packets/s', l, 'perSecond', l.perSecond, 1, 10000)}
						<button onclick={() => edit(() => plan.links.splice(plan.links.indexOf(l), 1))}
							>Disconnect {other.id}</button
						>
					{:else}
						<button onclick={() => edit(() => plan.links.push(wan(region.id, other.id)))}
							>Link to {other.id} · 1 cr</button
						>
					{/if}
				{/if}
			{/each}
		{/if}{/if}
</div>

<style>
	.stepper,
	.meter {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: 10px 0;
	}
	.stepper span {
		flex: 1;
	}
	.stepper input[type='number'] {
		width: 56px;
		text-align: center;
		appearance: textfield;
	}
	.stepper input::-webkit-inner-spin-button {
		appearance: none;
	}
	.meter span {
		height: 7px;
	}
</style>
