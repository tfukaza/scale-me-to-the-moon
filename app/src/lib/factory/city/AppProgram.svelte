<script lang="ts">
	import RoofTools from './RoofTools.svelte';
	import PixelIcon from '../PixelIcon.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { starterProgram } from './application-roof';
	import { defaultRoof } from '../../game/resources/node-program';
	import { isSplitter, tileOwners, type Direction, type Grid } from '../../game/resources/module-grid';
	import { appRoute, handles, installedEndpoints, setHandler } from './app-program';
	import { verbs, type Operation } from './operations';
	import type { Unit } from './network';
	import type { CitySample } from './state';
	import type { CityWorld } from './world';
	import type { LaunchTrace } from './launch-trace';
	import { trafficGroups } from './score';

	type Instructions = Pick<Unit, 'cacheMedia' | 'operations'>;
	let { unit, world, trace, revision, cursor, current, select, index, viewTurn, outlet = $bindable(), install, locate, carry, carrying, copyToPeers, change, fit, refit, follow, edited }: {
		unit: Unit;
		world: CityWorld;
		edited: boolean;
		fit: (gateway: string, op: Operation) => void;
		refit: (source: Operation) => void;
		trace: LaunchTrace;
		revision: number;
		cursor: number;
		current: Operation;
		index: number;
		viewTurn: Direction;
		outlet?: 'found' | 'miss';
		install: (grid: Grid) => void;
		copyToPeers: () => void;
		select: (op: Operation) => void;
		locate: () => void;
		carry: () => void;
		carrying: boolean;
		change: (patch: Instructions, peers?: Operation) => void;
		follow: (sample: CitySample) => void;
	} = $props();
	const endpoints = $derived(installedEndpoints(world.s.traffic?.map(row => row.operation) ?? []));
	const groups = $derived([...new Set(endpoints.map(op => trafficGroups[op]))]);
	const grid = $derived(unit.programs?.[current]);
	const waitingForLane = $derived.by(() => {
		cursor;
		revision;
		const kind = grid?.[index]?.kind;
		return grid && (kind === 'merge' || kind === 'pack') ? world.waitingForLane(unit.id, current, grid, index) : 0;
	});
	const size = $derived.by(() => { revision; return unit.roofSize ?? defaultRoof; });
	const route = $derived(appRoute(unit, world.s, current));
	const banks = $derived.by(() => {
		revision;
		return world.endpointBanks(unit, current);
	});
	const sqlLeads = $derived.by(() => {
		revision;
		return {
			writer: world.net.targets(unit.id, 'writer').map(node => ({ id: node.id, dataset: world.s.dbs[node.id]?.dataset })),
			reader: world.net.targets(unit.id, 'reader').map(node => ({ id: node.id, dataset: world.s.copies[node.id]?.dataset })),
			inbox: world.net.targets(unit.id, 'chat').map(node => node.id),
		};
	});
	const latest = $derived.by(() => {
		revision;
		cursor;
		const socket = current === 'linked-write' && grid && tileOwners(grid, size.width)?.[index];
		if (typeof socket === 'number' && grid?.[socket]?.kind === 'read') {
			const write = trace.latestWriteAt(unit.id, socket);
			if (write) return write;
		}
		return trace.latest(unit.id, current);
	});
	const olderPage = $derived.by(() => {
		revision;
		cursor;
		return current === 'feed' ? trace.olderPageAt(unit.id) : undefined;
	});
	const installed = $derived(endpoints.filter(op => handles(unit, op)));
	const imports = $derived.by(() => {
		revision;
		return world.handlerImports(unit, current);
	});
	const rollout = $derived.by(() => {
		revision;
		return world.handlerRollout(unit.id, current);
	});
</script>

<div class="program">
	<div class="endpoint">
		<details>
			<summary>{verbs[current]}</summary>
			<small>{installed.length}/{endpoints.length} endpoints fitted</small>
			{#each groups as group}
				{@const members = endpoints.filter(op => trafficGroups[op] === group)}
				<button class="game-key" aria-pressed={trafficGroups[current] === group}
					onclick={() => select(members.find(op => handles(unit, op)) ?? members[0])}>
					{group} {members.filter(op => installed.includes(op)).length}/{members.length}
				</button>
			{/each}
			<hr />
			{#each endpoints.filter(op => trafficGroups[op] === trafficGroups[current]) as op}
				<button class="game-key" aria-pressed={op === current} onclick={() => select(op)}>
					{verbs[op]}{handles(unit, op) ? '' : ' · Off'}
				</button>
			{/each}
			{#if route.enabled}
				<button class="game-key" onclick={() => change({ operations: setHandler(unit, current, false) })}>Remove endpoint</button>
			{/if}
		</details>
		{#if grid}
			<HelpTip text="Center roof" hold>
				{#snippet target(id)}
					<button class="game-key center" onclick={locate} aria-label="Center roof" aria-describedby={id}>
						<PixelIcon name="Crosshair" />
					</button>
				{/snippet}
			</HelpTip>
		{/if}
	</div>
	{#if !route.enabled}
		<button class="game-key" onclick={() => change({operations:setHandler(unit, current, true)})}>Fit endpoint</button>
	{/if}
	{#each imports as saved}
		<button class="game-key" title="Replace this handler with the saved fittings. Undo restores the current handler."
			onclick={() => refit(saved.source)}>
			Refit saved {saved.source === 'briefing' ? 'briefing' : saved.source === 'replica' ? 'replica read'
				: saved.source === 'feed' ? 'posts' : 'article'} · {saved.size.width}×{saved.size.height}
		</button>
	{/each}
	{#if grid}
		{#if outlet}<p role="status">Choose the next socket for {isSplitter(grid[index])
			? outlet === 'found' ? 'Lane 1' : 'Lane 2' : outlet === 'found' ? 'Yes' : 'No'}.</p>{/if}
		{#key current + ':' + index}
			<RoofTools bind:outlet {grid} {size} {viewTurn} {current} {index} {route} {install} {waitingForLane} {sqlLeads} schema={world.s.layout.linkedSchema} />
		{/key}
	{/if}
	{#if grid || banks.length || (olderPage && olderPage !== latest)}
		<details class="management">
			<summary>Manage handler</summary>
			{#if grid}
				<p>Roof {size.width}×{size.height}</p>
				{#if current === 'play'}<button class="game-key" onclick={() => change({cacheMedia: !route.edge})}>{route.edge ? 'Bypass local copy' : 'Cache preview'}</button>{/if}
				<button class="game-key" onclick={() => install(starterProgram(route, size, current))}>Reset handler</button>
				{#if route.enabled}
					<button class="game-key" aria-pressed={carrying} onclick={carry}>Carry handler</button>
					{#if rollout.wired.length}<button class="game-key" title="Use roofs with the named routes installed. A cut or read hold can still stop a Call." onclick={copyToPeers}>
						Copy handler to {rollout.wired.length} {rollout.missing.length ? 'wired ' : ''}{rollout.wired.length === 1 ? 'peer' : 'peers'}
					</button>{/if}
					{#if rollout.missing.length}
						<details>
							<summary>{rollout.missing.length} {rollout.missing.length === 1 ? 'roof needs' : 'roofs need'} a route</summary>
							{#each rollout.missing as { host, leads } (host)}
								<p>{host} → {leads.join(', ')}</p>
							{/each}
						</details>
					{/if}
				{/if}
			{/if}
			{#each banks as bank}
				<p>{bank.gateway} · {bank.reachable}/{bank.total} reachable handlers</p>
				{#if bank.missing.length > 1}
					<button class="game-key" onclick={() => fit(bank.gateway, current)}>Fit endpoint on {bank.missing.length} more here</button>
				{/if}
			{/each}
			{#if olderPage && olderPage !== latest}
				<button class="game-key" onclick={() => follow(olderPage)}>Older page #{olderPage.id}</button>
			{/if}
		</details>
	{/if}
	{#if latest}
		<button class="game-key last" onclick={() => latest && follow(latest)}>
			<PixelIcon name="Replay" />
			<span>{latest.mutation?.retention && latest.edit?.name ? latest.edit.name + ' save' : edited ? 'Prior call' : 'Last call'}
				#{latest.id} · {latest.quality} · {latest.ms} ms</span>
		</button>
	{/if}
</div>

<style>
	.program { display: grid; gap: 4px; }
	.endpoint { display: flex; align-items: flex-start; gap: 4px; }
	.endpoint details { flex: 1; min-width: 0; }
	.endpoint summary { font-weight: bold; }
	.management { border-top: 1px solid var(--lunar-edge); }
	summary { cursor: pointer; padding: 7px 4px; }
	small { display: block; margin: 4px; }
	button { margin: 2px 0; min-height: 28px; font: inherit; }
	.center { display: grid; place-items: center; min-width: 28px; padding: 0; }
	.last { display: flex; align-items: center; gap: 4px; text-align: left; }
	p { margin: 4px 0; line-height: 1.4; }
	hr { border: 0; border-top: 1px solid var(--lunar-edge); }
</style>
