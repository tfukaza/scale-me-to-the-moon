<script lang="ts">
	import TrafficKey from './TrafficKey.svelte';
	import { onMount } from 'svelte';
	import { machineSprite } from './machine-sprites';
	import type { FloorFrame, FloorNode, FloorRoute } from './floor-renderer';
	import { maxScalingSlots } from './scaling';
	import type { ScalingPolicy, ScalingTrial } from './scaling';

	type Group = 'app' | 'replica';
	type Snapshot = ReturnType<ScalingTrial['snapshot']>;
	let {
		policy,
		snap,
		database,
		running,
		speed,
		clock,
		drawing,
		select,
		place,
	}: {
		policy: ScalingPolicy;
		snap: Snapshot;
		database: boolean;
		running: boolean;
		speed: number;
		/** The simulated time the floor plays packets at, when the host paces it. Defaults to the trial's own clock. */
		clock?: { readonly playhead: number; readonly previous: number };
		drawing: Group | null;
		select: (group: Group) => void;
		place: (group: Group, slots: number) => void;
	} = $props();
	const width = 760;
	const cellW = 132,
		cellH = 96;
	const origin = { app: { x: 205, y: 70 }, replica: { x: 570, y: 70 } };
	const fixed = { client: { x: 83, y: 170 }, primary: { x: 460, y: 170 } };
	const visibleSlots = $derived(drawing ? maxScalingSlots : Math.max(policy.app.rows, policy.replica.rows));
	const height = $derived(Math.max(380, origin.app.y + visibleSlots * cellH + 40));
	let layer: HTMLDivElement;

	let previewSlots = $state(1);
	const groups = $derived<Group[]>(database ? ['app', 'replica'] : ['app']);
	const xpos = (x: number) => (100 * x) / width + '%';
	const ypos = (y: number) => (100 * y) / height + '%';
	function geometry(group: Group, slot: number) {
		return {
			x: origin[group].x + cellW / 2,
			y: origin[group].y + slot * cellH + 64,
		};
	}
	const frame = $derived.by((): FloorFrame => {
		const nodes: FloorNode[] = [{ ...fixed.client, fullPad: true, id: 'client', kind:'client', active:snap.demand > 0, sprite: machineSprite('client') }];
		if (database)
			nodes.push({
				...fixed.primary,
				id: 'primary', kind:'primary', active:snap.primaryRequests > 0, smoking:snap.primaryOverloaded,
				sprite: machineSprite('primary', policy.primaryLevel, 'postgresql'),
			});
		const routes: FloorRoute[] = [];
		const flow = new Map<string, number>();
		const replyFlow = new Map<string, number>();
		/** A cable named as the trial's packets cross it (`client>app0`, `apps>primary`), drawn through `pts`. */
		function wire(id: string, pts: { x: number; y: number }[], count: number, replies: number) {
			let length = 0;
			for (let i = 1; i < pts.length; i++) length += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
			routes.push({ id, pts, length, down: false, mismatch: '' });
			flow.set(id, count);
			replyFlow.set(id, replies);
		}
		const service = { x: origin.app.x, y: fixed.client.y };
		const storage = { x: origin.app.x + cellW, y: service.y };
		if (database) wire('apps>primary', [storage, { x: fixed.primary.x, y: storage.y }, fixed.primary], snap.primaryRequests, snap.primaryReplies);
		for (const group of groups) {
			const members = group === 'app' ? snap.apps : snap.replicas;
			for (const c of members) {
				const pos = geometry(group, c.slot);
				const id = group + c.slot;
				nodes.push({ ...pos, id, kind:group, smoking:c.overloaded, active:c.requests > 0 || c.replies > 0, instancePhase:c.readinessFailed?'failed':c.phase, sprite: machineSprite(group,1,group==='app'?'pod':'postgresql-replica') });
				if (group === 'app') wire('client>' + id, [fixed.client, service, { x: service.x, y: pos.y }, pos], c.requests, c.replies);
				else wire('apps>' + id, [storage, { x: storage.x, y: pos.y }, pos], c.requests, c.replies);
			}
		}
		return { nodes, routes, flow, replyFlow, directCanvas: true, traffic: snap.traffic, clock, frame: { left: 0, top: 0, width, height }, speed, paused: !running };
	});
	onMount(() => {
		const controller = new AbortController();
		void import('./floor-renderer').then(({drawFloor}) => drawFloor(layer, () => frame, controller.signal));
		return () => controller.abort();
	});
	function measure(event: PointerEvent) {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const coveredSlots = Math.ceil(((event.clientY - box.top) / box.height) * maxScalingSlots);
		previewSlots = Math.max(1, Math.min(maxScalingSlots, coveredSlots));
	}
</script>

<div class="floor-scroll"><div class="floor" style:width={'calc('+width+' * var(--art-unit,1px))'} style:height={'calc('+height+' * var(--art-unit,1px))'}>
	<div class="grid"></div>
	<div class="key"><TrafficKey /></div>
	{#each groups as group}
		{#if policy[group].columns}
			<div
				class="boundary"
				style:left={xpos(origin[group].x)}
				style:top={ypos(origin[group].y)}
				style:width={xpos(cellW)}
				style:height={ypos(cellH * policy[group].rows)}
			></div>
		{/if}
	{/each}
	<div class="render" bind:this={layer}></div>

	<span class="caption" style:left={xpos(fixed.client.x)} style:top={ypos(200)}>Readers</span>
	{#if database}<span class="caption" style:left={xpos(fixed.primary.x)} style:top={ypos(200)}
			>PostgreSQL primary v{snap.primaryVersion} · {snap.primaryRequests} req/s</span
		>{/if}
	{#each groups as group}
		<button
			class="group-label"
			style:left={xpos(origin[group].x)}
			style:top={ypos(origin[group].y - 36)}
			onclick={() => select(group)}>{group === 'app' ? 'App server' : 'PostgreSQL read replicas'} ↗</button
		>
		{#each group === 'app' ? snap.apps : snap.replicas as c (c.slot)}
			{@const point = geometry(group, c.slot)}
			<button
				style:width={xpos(130)}
				style:height={ypos(cellH)}
				class="member"
				class:changing={c.phase !== 'ready'}
				onclick={() => select(group)}
				style:left={xpos(point.x)}
				style:top={ypos(point.y - 64)}
			>
				<span
					>{c.phase === 'ready'
						? (group === 'replica' ? 'Primary v' + c.version + ' · ' : '') + c.requests + ' req/s'
						: c.phase === 'draining'
							? 'Draining'
							: (group === 'replica' ? 'Sync ' : 'Boot ') + c.remaining + 's'}</span
				>
			</button>
		{/each}
		{#if drawing === group}
			<button
				class="draw"
				aria-label="Draw group footprint or press Enter for six slots"
				style:left={xpos(origin[group].x)}
				style:top={ypos(origin[group].y)}
				style:width={xpos(cellW)}
				style:height={ypos(cellH * maxScalingSlots)}
				onpointerdown={(e) => {
					e.currentTarget.setPointerCapture(e.pointerId);
					measure(e);
				}}
				onpointermove={(e) => measure(e)}
				onpointerup={(e) => {
					measure(e);
					place(group, previewSlots);
				}}
				onclick={(e) => {
					if (e.detail === 0) place(group, maxScalingSlots);
				}}
			>
				<span
					style:height={(previewSlots / maxScalingSlots) * 100 + '%'}>{previewSlots} {previewSlots === 1 ? 'slot' : 'slots'}</span
				>
			</button>
		{/if}
	{/each}
</div></div>

<style>
	.floor-scroll { overflow:auto; max-width:100%; border:1px solid var(--edge); background:var(--lunar-panel); }
	.floor {
		position: relative;
		container-type: inline-size;
		isolation: isolate;
		background: var(--lunar-panel);
		overflow: hidden;
		margin-inline:auto;
	}
	.key { position:absolute; bottom:8px; left:8px; z-index:1; background:var(--lunar-panel); }
	.grid {
		position: absolute;
		inset: 0;
		background: var(--lunar-raised) url('/lab-plate.png') repeat;
		background-size:calc(32 * var(--art-unit,1px));
		image-rendering:pixelated;
	}
	.render {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.render :global(canvas) {
		image-rendering:pixelated;
		display: block;
		width: 100%;
		height: 100%;
	}
	.boundary {
		position: absolute;
		background: color-mix(in srgb, var(--lunar-stone) 8%, transparent);
		border: 1px dashed var(--lunar-stone);
	}
	.caption,
	.group-label,
	.member,
	.draw {
		font: 500 clamp(9px, 1.65cqw, 14px) var(--mono);
	}
	.caption {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
	}
	.group-label {
		position: absolute;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
		color: var(--ink);
		padding: 0.2em 0.5em;
	}
	.member {
		position: absolute;
		width: 10.8%;
		height: 18%;
		transform: translateX(-50%);
		background: transparent;
		display: grid;
		align-items: end;
		justify-content: center;
		padding: 0;
	}
	.member span {
		background: var(--lunar-raised);
		color: var(--lunar-text);
		white-space: nowrap;
		padding: 1px 3px;
	}
	.member.changing span {
		background: #42332b;
		color: #fcba86;
	}
	.draw {
		touch-action: none;
		position: absolute;
		display: block;
		padding: 0;
		border: 1px dashed var(--orange);
		background: color-mix(in srgb, var(--lunar-panel) 56%, transparent);
		cursor: crosshair;
		color: white;
	}
	.draw span {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		display: grid;
		place-items: center;
		background: #b8996a35;
		border: 1px solid var(--orange);
		pointer-events: none;
	}
</style>
