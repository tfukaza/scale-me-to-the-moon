<script lang="ts">
	import type { Point } from '../game/polyline';
	import { linePods, type LineState, type ServiceLine } from '../game/infrastructure/service-line';
	import { database, readProgram, replica, type Wiring, type Service } from './layout';
	import {
		bays,
		fit,
		label,
		nextAge,
		memoryLabel,
		sockets,
		tables,
		title,
		type Draft,
		type Read,
		copyAge,
		sourceName,
		sameFittings,
		type Table,
		type Bay,
	} from './template';
	import { centres, type CameraPosition } from './floor';

	let {
		draft = $bindable(),
		read,
		live,
		ordinal,
		availability,
		seat,
		position,
		size,
		line,
		network,
		now,
		close,
	}: {
		draft: Draft;
		read?: Read;
		live?: LineState;
		ordinal?: number;
		availability: (id: number) => string;
		seat: Point;
		position: CameraPosition;
		size: { w: number; h: number };
		line: ServiceLine;
		network: Wiring;
		now: number;
		close: (apply?: boolean) => void;
	} = $props();
	const memorySocket = sockets[2];
	const services = ['api', 'render'] as const;
	const installed = $derived(readProgram(network.plan));
	const clipChanged = $derived(
		!!draft.routes[draft.service].coalesce !== !!installed[draft.service].coalesce,
	);
	const ramChanged = $derived(draft.routes[draft.service].maxAgeMs !== installed[draft.service].maxAgeMs);
	const edited = $derived(changed('api') || changed('render'));
	const pods = $derived(linePods(line, now, draft.service));
	const active = $derived(draft.routes[draft.service]);

	const unit = $derived(position.unit);
	// At minimum zoom the primary's caption can cover the front socket.
	const compact = $derived(size.h * position.unit <= 510);
	// The two Send lifts share a row on screen, though their strips face
	// opposite ways. Keep the front controls below both drag targets.
	const sideY = $derived(y(seat) + ((sockets[0].y + sockets[1].y) / 2 - 11) * unit);
	const sideHeight = $derived(Math.max(58, 76 * unit));
	const front = $derived(y(seat) + (memorySocket.y - 13) * unit);
	const frontTop = $derived(Math.max(front, sideY + sideHeight / 2));
	const frontHeight = $derived(Math.max(44, front + 50 * unit + 32 - frontTop));
	const sideCaption = $derived(unit < (size.h > size.w ? 1 : 0.5));
	function x(at: Point) {
		return (Math.round(size.w / 2) + position.x + at.x) * position.unit;
	}
	function y(at: Point) {
		return (Math.round(size.h / 2) + position.y + at.y) * position.unit;
	}
	function change(service: Service) {
		notice = '';
		draft = { ...draft, service, bay: 'fallback' };
	}
	let lifting: { pointer: number; x: number; y: number } | undefined;
	let suppressClick = false;
	let notice = $state('');
	let brief = $state('');
	function place(table: Table) {
		if (draft.bay === 'fallback' && table === active.first) {
			brief = 'Already reading ' + label[table] + ' first';
			notice = 'Choose a different table. ' + label[table] + ' is already first.';
			return;
		}
		notice = '';
		draft = fit(draft, table);
	}
	function lift(e: PointerEvent & { currentTarget: HTMLButtonElement }) {
		if (!e.isPrimary || e.button !== 0 || lifting) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		lifting = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
		suppressClick = false;
	}
	function dropTarget(e: PointerEvent): Bay | undefined {
		const bay = document
			.elementFromPoint(e.clientX, e.clientY)
			?.closest('[data-bay]')
			?.getAttribute('data-bay');
		return bay === 'first' || bay === 'fallback' ? bay : undefined;
	}
	function carry(e: PointerEvent) {
		if (
			lifting?.pointer !== e.pointerId ||
			(!draft.carrying && Math.hypot(lifting.x - e.clientX, lifting.y - e.clientY) < 6)
		)
			return;
		draft = {
			...draft,
			bay: dropTarget(e) ?? draft.bay,
			carrying: { x: Math.round(e.clientX / unit), y: Math.round(e.clientY / unit) },
		};
	}
	function end(e: PointerEvent, table?: Table) {
		if (lifting?.pointer !== e.pointerId) return;
		lifting = undefined;
		if (!draft.carrying) return;
		suppressClick = true;
		const bay = dropTarget(e);
		draft = { ...draft, bay: bay ?? draft.bay, carrying: undefined };
		if (bay && table) place(table);
	}
	function splitReads() {
		if (!active.fallback) return;
		const balance = !active.balance;
		draft = { ...draft, routes: { ...draft.routes, [draft.service]: { ...active, balance } } };
		brief = balance ? 'Alternate reads per Pod' : 'Second reader only if down';
		notice = balance
			? 'Each Pod takes turns reading ' + label[active.first] + ' and ' + label[active.fallback] +
				'. B can be behind a save.'
			: 'Use ' + label[active.first] + ' while it’s up. A busy reader can still refuse a call.';
	}
	function remove() {
		notice = '';
		draft = {
			...draft,
			bay: 'fallback',
			routes: { ...draft.routes, [draft.service]: { ...active, fallback: undefined, balance: false } },
		};
	}
	function changed(service: Service) {
		return !sameFittings(installed[service], draft.routes[service]);
	}
	function shareReads() {
		const coalesce = !active.coalesce;
		draft = { ...draft, routes: { ...draft.routes, [draft.service]: { ...active, coalesce } } };
		brief = coalesce ? 'Same Pod · share a pending read' : 'Each miss sends a read';
		notice = coalesce
			? 'On one Pod, crews asking for the same drawing share a read until it returns.'
			: 'Clip removed. Each miss sends its own read.';
	}
	function turnClock() {
		const age = nextAge(active.maxAgeMs);
		draft = { ...draft, routes: { ...draft.routes, [draft.service]: { ...active, maxAgeMs: age } } };
		brief = age ? 'Keep a copy for ' + age / 1000 + ' s per Pod' : 'No copy after reply';
		notice = age
			? (draft.service === 'api' ? 'Opens' : 'Prints') +
				' reuse a Pod’s copy for ' +
				age / 1000 +
				' s. A new save can leave it stale.'
			: active.coalesce
				? 'Only requests that overlap can share a read. No copy stays in RAM.'
				: 'RAM removed. Each ' + (draft.service === 'api' ? 'open' : 'print') + ' reads the table again.';
	}
</script>

<div class="bench desktop-panel" aria-label="Pod template" role="group">
	<div class="rail">
		<h1>Pod template</h1>
		{#each services as service}
			<button
				aria-pressed={draft.service === service}
				aria-label={title[service] + ' program'}
				onclick={() => change(service)}
			>
				{title[service]}{changed(service) ? ' *' : ''}
			</button>
		{/each}
	</div>
	<div class="counts" aria-live="polite">
		{#if notice && compact}
			{brief}
		{:else if live && compact}
			Pod {live.pod} · {#if live.waiting}{live.waiting} sharing
			{:else if live.memory}RAM {memoryLabel(live, now, true)}
			{:else}{live.fetching || 0} in flight{/if}
		{:else if read && compact}
			#{ordinal} · Pod {read.pod} · {sourceName(read)}
			{read.source === 'memory' ? copyAge(read) + ' old' : ''}
		{:else}{pods.ready} ready{pods.starting ? ' · ' + pods.starting + ' starting' : ''}<span>
				{' '}· {draft.service === 'api' ? 'Opens' : 'Prints'} · {active.maxAgeMs
					? 'local RAM'
					: 'no cache'}</span
			>{/if}
	</div>
	{#each bays as bay, i}
		{@const at = sockets[i]}
		{@const source = active[bay]}
		<button
			class="socket"
			data-bay={bay}
			class:missing={!source}
			style:left={x(seat) + (i ? 1 : -1) * Math.max(51, Math.abs(at.x) * unit) + 'px'}
			style:top={sideY + 'px'}
			style:height={sideHeight + 'px'}
			style:width={Math.max(75, 82 * unit) + 'px'}
			aria-pressed={draft.bay === bay}
			aria-label={!source ? 'Add reader' : bay === 'first' ? 'First read' : active.balance ? 'Alternate read' : 'Fallback read'}
			onclick={() => {
				notice = '';
				draft = { ...draft, bay };
			}}
		>
			<span>{#if source}{bay === 'first' ? 'First' : active.balance ? 'Then' : 'If down'} {label[source]}{:else}Add reader{/if}</span>
		</button>
	{/each}

	<button
		class="socket memory"
		class:missing={!active.maxAgeMs}
		class:changed={ramChanged}
		style:left={x(seat) - 42 + 'px'}
		style:top={frontTop + 'px'}
		style:width="82px"
		style:height={frontHeight + 'px'}
		aria-label={'RAM ' +
			(active.maxAgeMs ? active.maxAgeMs / 1000 + ' s' : 'off') +
			' · Change how long each Pod keeps its own drawing'}
		title="Change how long each Pod keeps its own drawing"
		onclick={turnClock}
	>
		<span>RAM {active.maxAgeMs ? active.maxAgeMs / 1000 + ' s' : '+'}{ramChanged ? ' *' : ''}</span>
	</button>
	<button
		class="socket memory clip"
		class:missing={!active.coalesce}
		class:changed={clipChanged}
		style:left={x(seat) + 55 + 'px'}
		style:top={frontTop + 'px'}
		style:width="108px"
		style:height={frontHeight + 'px'}
		aria-label="Share reads"
		aria-pressed={!!active.coalesce}
		title="Clip matching requests together while this Pod waits for one table read"
		onclick={shareReads}
	>
		<span>{active.coalesce ? 'Shared reads' : 'Share reads +'}{clipChanged ? ' *' : ''}</span>
	</button>
	{#each tables as table}
		{@const i = table === 'db' ? database : replica}
		{@const target = centres[i]}
		{@const built = !!network.plan[i]}
		<button
			class="table"
			class:mirror={table === 'replica'}
			class:beside={table === 'db' && sideCaption}
			class:underRail={table === 'db' && y(target) - 39 * unit - Math.max(24, 68 * unit) < 85}
			aria-label={'Use ' + (table === 'db' ? 'primary A' : 'standby B')}
			style:left={x(target) + 'px'}
			style:top={y(target) - 39 * unit + 'px'}
			style:width={Math.max(48, 104 * unit) + 'px'}
			style:height={Math.max(48, 136 * unit) + 'px'}
			disabled={!built}
			onpointerdown={lift}
			onpointermove={carry}
			onpointercancel={(e) => end(e)}
			onpointerup={(e) => end(e, table)}
			onclick={(e) => {
				if (!suppressClick || e.detail === 0) place(table);
				suppressClick = false;
			}}
		>
			<span
				>{label[table]} · {built
					? availability(i) || (table === 'db' ? 'Primary' : 'Standby')
					: 'Unbuilt'}</span
			>
		</button>
	{/each}
	<div class="finishBar">
		<div class="tip" aria-live="polite">
			{#if notice}{notice}
			{:else if live}
				Pod {live.pod}{#if live.memory}{' '}· RAM {memoryLabel(live, now)}{/if}
				{#if live.waiting}
					· {live.waiting} sharing this read
				{:else if !live.memory}
					· {live.fetching || 0} in flight{/if}
			{:else if read}
				#{ordinal} · Pod {read.pod} · {sourceName(read)}
				{#if read.source === 'memory'}
					v{read.version} · {copyAge(read)} old at read
				{:else if read.source === 'shared'}
					· Waited for the same drawing
				{:else if active.balance}
					· Split reads
				{:else if active.fallback === read.source}
					· First reader unavailable
				{:else if active.maxAgeMs}
					· RAM miss
				{:else}
					· No local copy{/if}
			{:else if !network.plan[replica]}Build Standby B on the floor for a second read source.
			{:else if active.balance && active.fallback}Each Pod alternates between {label[active.first]} and {label[active.fallback]}. If one is down, the other takes all reads.
			{:else if draft.bay === 'first' && active.fallback}Tap {label[active.fallback]} to swap the read order. Saves
				still go to A.
			{:else if draft.bay === 'first'}Tap the table to read first. Saves always go to A.
			{:else if active.fallback}Each Pod reads {label[active.first]}. If it’s down, read {label[
					active.fallback
				]}. Tables stay shared.
			{:else}Fit a second reader for failover or to split reads.
			{/if}
		</div>
		<div class="rail">
			<button onclick={() => close(false)}>{edited ? 'Cancel' : 'Back'}</button>
			{#if active.fallback}
				<button onclick={splitReads} aria-pressed={!!active.balance}
					title="Alternate reads between the two ready tables on each Pod">Split reads</button>
				<button aria-label={active.balance ? 'Lift alternate' : 'Lift fallback'} onclick={remove}
					>Lift {label[active.fallback]}</button>
			{/if}
			<button class="deploy" disabled={!edited} onclick={() => close(true)}
				>{ordinal ? 'Deploy + replay' : 'Deploy'}</button
			>
		</div>
	</div>
</div>

<style>
	.bench {
		position: absolute;
		inset: 0;
		pointer-events: none;
		user-select: none;
		font: var(--game-label);
	}
	.rail,
	.counts,
	.finishBar,
	.table,
	.socket {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
	}
	.rail,
	.counts,
	.tip {
		background: var(--face);
		border: var(--edge);
		width: max-content;
		max-width: calc(100% - 12px);
	}
	.rail {
		display: flex;
		align-items: center;
		top: var(--gap);
		pointer-events: auto;
	}
	.rail h1 {
		padding: 0 14px;
		font-size: 15px;
	}
	.rail button {
		height: 44px;
		padding: 0 14px;
		border-left: var(--edge);
	}
	.counts {
		top: calc(var(--gap) + 45px);
		padding: 6px 10px;
		color: var(--lunar-sand);
	}
	.bench .table,
	.bench .socket,
	.bench .table:hover:enabled,
	.bench .socket:hover:enabled {
		pointer-events: auto;
		-webkit-tap-highlight-color: transparent;
		display: flex;
		transform: translate(-50%, -50%);
		background: transparent;
		border: 0;
		padding: 0;
	}
	.socket span,
	.table span {
		border: 1px solid var(--lunar-edge);
		padding: 6px 7px;
		background: var(--face);
		color: var(--lunar-light);
		white-space: nowrap;
		position: absolute;
		bottom: 100%;
	}
	.bench .table {
		touch-action: none;
	}
	.table span {
		border-color: #81b5d0;
	}
	.beside span {
		right: 100%;
		bottom: auto;
		top: 50%;
		transform: translateY(-50%);
	}
	.underRail span {
		left: 100%;
		right: auto;
		bottom: auto;
		top: 50%;
		transform: translateY(-50%);
	}
	.mirror span {
		top: 100%;
		bottom: auto;
	}
	.socket[aria-pressed='true'] span,
	.table:enabled:hover span,
	.socket:hover span {
		color: white;
		background: var(--desktop-title);
		border-color: var(--lunar-mint);
	}
	.missing span {
		border-style: dashed;
	}
	.bench .memory,
	.bench .memory:hover:enabled {
		transform: translateX(-50%);
	}
	.memory span {
		bottom: 0;
		border-color: var(--lunar-mint);
		color: var(--lunar-mint);
	}
	.clip span {
		color: var(--lunar-sand);
		border-color: var(--lunar-sand);
	}
	.memory.changed span {
		border-color: var(--lunar-amber);
		color: var(--lunar-amber);
	}
	.memory[aria-pressed='true'] span {
		background: var(--desktop-title);
		color: white;
		border-color: var(--lunar-sand);
	}
	.memory:hover span,
	.memory:focus-visible span {
		background: var(--desktop-title);
		color: white;
		border-color: var(--lunar-mint);
	}
	.finishBar {
		bottom: var(--gap);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		width: min(490px, 100%);
	}
	.finishBar .rail {
		position: static;
		transform: none;
	}
	.finishBar .tip {
		padding: 7px 10px;
		text-align: center;
		line-height: 1.45;
		text-wrap: balance;
	}
	.finishBar .deploy:enabled {
		background: #205c4c;
		color: #ccffe6;
	}
	@media (max-width: 540px) {
		.rail h1,
		.rail button {
			font-size: 12px;
			padding: 0 9px;
		}
		.bench {
			font-size: 12px;
		}
	}
	@media (max-height: 510px) {
		.mirror span {
			right: 35%;
		}
		.bench > .rail,
		.finishBar {
			left: 6px;
			transform: none;
			top: 5px;
			bottom: auto;
		}
		.finishBar {
			top: auto;
			bottom: 5px;
		}
		.counts {
			top: 5px;
			left: auto;
			right: 6px;
			transform: none;
		}
		.finishBar .tip {
			display: none;
		}
		.bench {
			font-size: 12px;
		}
		.rail button {
			padding: 0 8px;
		}
	}
	@media (max-height: 510px) and (max-width: 565px) {
		.counts span {
			display: none;
		}
		.finishBar {
			left: 0;
			width: 90%;
		}
	}
</style>
