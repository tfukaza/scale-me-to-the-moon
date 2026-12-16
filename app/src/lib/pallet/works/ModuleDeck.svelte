<script lang="ts">
	import type { Check, OrderCard } from './types';
	import type { ModuleFrame } from './module-trace';
	import type { geometry } from './floor';
	import StampRack from './StampRack.svelte';
	import {
		isDispatch,
		mounts,
		stampClearance,
		platformMount as mount,
		tierRise,
		toolAt,
		type Bay,
		type Platform,
	} from './platform';
	import { deckTiles, placeTool, type Tile } from './placement';
	import { chambers } from './platform-art';
	import type { PlacementPreview, MountMark } from './platform-floor';
	import { passes } from './playback';
	import { ghosts } from './parts.json';

	let {
		card,
		hosts,
		floor,
		pins,
		place,
		rebuild,
		activity,
		worker,
		lowerWorker,
		cpuLease,
		disabled,
		leadPreview = $bindable(-1),
		preview = $bindable(),
	}: {
		card: OrderCard;
		hosts: Platform[];
		floor: ReturnType<typeof geometry>;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		rebuild: (pins: readonly number[]) => void;
		activity?: ModuleFrame;
		worker?: number;
		lowerWorker?: boolean;
		cpuLease?: Check;
		disabled: boolean;
		leadPreview: number;
		preview?: PlacementPreview;
	} = $props();

	type Tool = ReturnType<typeof toolAt>;
	interface Part {
		id: Tool;
		name: string;
	}
	interface Spot {
		host: Platform;
		tile: Tile;
		bay?: Bay;
		tool: Tool;
		name: string;
	}
	const readers = $derived(hosts.some((h) => h.bays[0].module.input === 'read-cpu'));
	const rack = $derived.by(() => {
		const parts = new Map<Tool, Part>();
		let router = false;
		for (const host of hosts)
			for (const bay of host.bays) {
				if (isDispatch(bay.module.input)) {
					router = true;
					continue;
				}
				bay.module.parts.forEach((name, value) => {
					const id = toolAt(bay, value);
					parts.set(id, { id, name });
				});
			}
		if (router) parts.set('router', { id: 'router', name: 'Router' });
		return [...parts.values()];
	});
	const tiles = ['Left', 'Right', 'Front'];
	const decks = $derived(
		hosts.map((host) => {
			const movable = host.bays[0].patch >= 0;
			const cells = movable ? deckTiles(host, pins) : host.bays;
			const spots = cells.map((bay, i): Spot => {
				const tool = bay ? toolAt(bay, pins[bay.index]) : 'empty';
				const part = bay?.module.parts[pins[bay.index]] ?? 'Empty';
				const name = tool === 'router' && isDispatch(bay?.module.input) ? 'Router · ' + part : part;
				return { host, bay, tool, tile: i as Tile, name };
			});
			const side = spots.find((s) => s.tile !== 2 && s.tool !== 'empty');
			const front = movable && spots[2].tool !== 'empty' ? spots[2] : undefined;
			const chain = front && side ? side.name + ' → ' + front.name : '';
			return { host, movable, spots, chain, full: spots.filter((s) => s.tool !== 'empty').length === 2 };
		}),
	);
	const chamberStock = $derived(decks.some((d) => d.movable));
	const stampRouter = $derived(hosts.some((h) => h.bays[0].module.input === 'stamp-cpu'));
	const unit = $derived(floor.unit);
	const px = (n: number) => n * unit + 'px';
	const body = $derived(Math.min(mount.body * unit, -38));
	const bayX = $derived(Math.max(30, mount.spacing * unit));
	const [gx, gy, gw, gh] = ghosts[0];
	const images: Record<Tool, number> = {
		filter: 0,
		assemble: 1,
		store: 2,
		clone: 3,
		echo: 4,
		router: 5,
		empty: -1,
	};
	let deck = $state<HTMLElement>();
	let picked = $state.raw<Part>();
	let target = $state.raw<Spot>();
	let hover = $state.raw<Spot>();
	let notice = $state('');
	const token = 'application/x-moon-module';
	const tileTitle = (spot: Spot) =>
		card.pads[spot.host.pad].name +
		' · ' +
		(spot.bay ? card.sockets[spot.bay.index].title + ' · ' : '') +
		tiles[spot.tile] +
		' · ' +
		spot.name;

	function position(b: Bay, p: Part) {
		if (isDispatch(b.module.input)) {
			if (p.id === 'empty') return 3;
			if (p.id === 'router') return pins[b.index] === 3 ? 4 : pins[b.index];
			return -1;
		}
		return b.module.parts.findIndex((_, value) => toolAt(b, value) === p.id);
	}
	function project(spot: Spot, part = picked) {
		if (spot.host.bays[0].patch < 0) return;
		const source = part?.id ?? target;
		if (!source || (typeof source !== 'string' && source.host.bays[0].patch < 0)) return;
		// Tap an empty seat first, then the machine to move there.
		if (typeof source !== 'string' && source.tool === 'empty') {
			if (spot.tool === 'empty') return;
			return placeTool(pins, source.host, source.tile, spot);
		}
		return placeTool(pins, spot.host, spot.tile, source);
	}
	function accepts(spot: Spot) {
		if (spot.host.bays[0].patch >= 0) return !!project(spot);
		return !!(picked && spot.bay && position(spot.bay, picked) >= 0);
	}
	function reset() {
		picked = target = hover = undefined;
		leadPreview = -1;
		notice = '';
	}
	$effect(() => {
		void card;
		void pins;
		void disabled;
		reset();
	});
	// Preview a physical layout on the floor. Simulated work stays on
	// the installed equipment until a valid drop commits the whole move.
	const nextLayout = $derived(hover && project(hover));
	$effect(() => {
		if (disabled || (!target && !picked && !hover)) {
			preview = undefined;
			return;
		}
		const marks = new Map<number, MountMark[]>();
		for (const { host, spots, movable } of decks) {
			if (!movable) continue;
			marks.set(
				host.pad,
				spots.map((spot) =>
					spot === target ? 'selected' : spot === hover ? 'hover' : accepts(spot) ? 'available' : undefined,
				),
			);
		}
		preview = { marks, pins: nextLayout };
	});
	function install(spot: Spot, p: Part) {
		if (spot.host.bays[0].patch >= 0) {
			const next = project(spot, p);
			if (next) {
				reset();
				rebuild(next);
			} else if (spot.tool === p.id) reset();
			else if (spot.tool === 'empty' && decks.some((d) => d.host === spot.host && d.full)) {
				// Do not leave a replacement armed after a refused third CPU.
				take(spot);
				notice = '2 CPUs · Tap one to move';
			} else {
				reset();
				notice = 'Choose a different module';
			}
			return;
		}
		if (!spot.bay) return;
		const value = position(spot.bay, p);
		if (value < 0) {
			notice = 'Choose a lit mount';
			return;
		}
		reset();
		place(spot.bay.index, value);
	}
	function select(p: Part) {
		if (target) return install(target, p);
		const repeat = picked?.id === p.id;
		reset();
		if (!repeat) picked = p;
	}
	function take(spot: Spot) {
		reset();
		target = spot;
		if (spot.bay && isDispatch(spot.bay.module.input) && spot.tool !== 'empty') leadPreview = spot.bay.index;
	}
	function choose(spot: Spot) {
		if (picked) return install(spot, picked);
		if (target === spot) return reset();
		if (target) {
			const next = project(spot);
			if (next) {
				reset();
				rebuild(next);
				return;
			}
		}
		take(spot);
	}
	function lift(e: DragEvent, p: Part | Spot) {
		if ('id' in p) {
			reset();
			picked = p;
		} else take(p);
		if (e.dataTransfer) {
			e.dataTransfer.setData(token, 'fit');
			e.dataTransfer.effectAllowed = 'copyMove';
			const id = 'id' in p ? p.id : p.tool;
			const icon = deck?.querySelector<HTMLElement>('[data-tool="' + id + '"] i');
			if (icon) e.dataTransfer.setDragImage(icon, icon.offsetWidth / 2, icon.offsetHeight / 2);
		}
	}
	function drop(e: DragEvent, spot: Spot) {
		e.preventDefault();
		if (e.dataTransfer?.getData(token) === 'fit' && accepts(spot)) choose(spot);
	}
	function purpose(id: Tool) {
		if (!readers) return '';
		return id === 'clone' ? 'Clone · crew box' : id === 'filter' ? 'Filter · workshops' : '';
	}
	function describe() {
		if (notice) return notice;
		if (leadPreview >= 0) return card.sockets[leadPreview].title + ' → A / B';
		if (hover && nextLayout) {
			const settings = nextLayout;
			const cells = deckTiles(hover.host, settings);
			const names = cells.map((b) =>
				b && toolAt(b, settings[b.index]) !== 'empty' ? b.module.parts[settings[b.index]] : '',
			);
			const side = names[0] || names[1];
			if (names[2] && side) return side + ' → ' + names[2];
			if (names[0] && names[1]) return names[0] + ' + ' + names[1];
			return names[2] || side || 'Clear mount';
		}
		if (picked) {
			if (picked.id === 'empty') return 'Clear a mount';
			if (decks.some((d) => d.movable) && picked.id !== 'router' && !readers)
				return 'Front chains · sides split';
			return purpose(picked.id) || 'Fit ' + picked.name;
		}
		if (target?.tool === 'empty')
			return decks.some((d) => d.host === target?.host && d.movable && d.full)
				? 'Move a module here'
				: 'Choose a module';
		if (target)
			return (
				purpose(target.tool) ||
				target.name + (target.host.bays[0].patch >= 0 ? ' · Move or swap' : ' · Replace')
			);
		if (hover?.tool === 'empty' && hover.host.bays[0].patch >= 0)
			return hover.tile === 2 ? 'Front · receives from side' : 'Side · feeds front';
		if (hover) return purpose(hover.tool) || hover.name;
		const chain = decks.find((d) => d.chain);
		if (chain) return chain.chain;
		if (decks.some((d) => d.movable)) return 'Front chains · sides split';
		return '';
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') reset();
		if (disabled || e.repeat || e.altKey || e.ctrlKey || e.metaKey || !deck?.contains(document.activeElement))
			return;
		const part = rack[Number(e.key) - 1];
		if (part) {
			e.preventDefault();
			select(part);
		}
	}}
/>

<section class="deck" bind:this={deck} aria-label="Node.js modules">
	{#each decks as layout}
		{@const { host, movable, spots } = layout}
		{@const { pad, gate, scale } = host}
		{@const stacked = scale >= 0 && !!pins[scale]}
		{@const p = floor.positions[pad]}
		{@const state = activity?.hosts[pad]}
		{#if p}
			<div
				class="host"
				class:refused={state?.refused}
				data-offline={state?.offline || undefined}
				inert={disabled || (leadPreview >= 0 && movable)}
				style:left={px(p.x)}
				style:top={px(p.y - (stacked ? tierRise : 0))}
				data-floors={scale >= 0 ? (stacked ? 2 : 1) : undefined}
			>
				{#if scale >= 0}
					{@const text =
						card.pads[pad].name + ' · ' + (stacked ? 'Remove lower floor' : 'Copy this floor below')}
					<button
						class="tier"
						data-floor-scale={pad}
						aria-label={text}
						title={text}
						aria-pressed={stacked}
						style:top={'calc(' + px(mount.label + (stacked ? tierRise : 0)) + ' + 13px)'}
						onclick={() => {
							reset();
							place(scale, stacked ? 0 : 1);
						}}
					>
						<span class="steps"
							><i
								class:chosen={stacked &&
									!lowerWorker &&
									spots.some((s) => worker !== undefined && s.bay?.index === worker)}
							></i>{#if stacked}<i
									class:chosen={lowerWorker &&
										spots.some((s) => worker !== undefined && s.bay?.index === worker)}
								></i>{/if}</span
						><strong>{stacked ? '−' : '+'}</strong>
					</button>
				{/if}
				{#each spots as spot}
					{@const { bay: b, tile, tool } = spot}
					{@const i = b?.index}
					{@const current = i === undefined ? undefined : activity?.sockets[i]}
					{@const fits = accepts(spot)}
					{@const dispatch = isDispatch(b?.module.input)}
					{@const vacant = tool === 'empty'}
					{@const status = state?.offline
						? 'Offline'
						: current?.blocked
							? 'Blocked'
							: current?.phase
								? 'Working'
								: i !== undefined && worker === i
									? lowerWorker
										? 'Selected receipt · Lower'
										: 'Selected receipt'
									: ''}
					{@const label =
						tileTitle(spot) +
						(status ? ' · ' + status : '') +
						(current?.queued ? ' · ' + current.queued + ' queued' : '') +
						(layout.chain && !vacant ? ' · ' + layout.chain : '')}
					<button
						class="bay"
						style:left={(tile === 2 ? 0 : tile ? bayX : -bayX) + 'px'}
						style:top={movable ? px(mounts[tile].y - (vacant ? 4 : 18)) : body + 'px'}
						class:movable
						class:tiny={movable && tile === 2 && unit < 0.5}
						class:available={fits}
						class:vacant
						class:blocked={current?.blocked}
						data-module-pad={pad}
						data-module-slot={i}
						data-tile={tile}
						data-lead={b && movable ? pins[b.patch] : undefined}
						data-connected={(b &&
							movable &&
							!vacant &&
							(b.unplug === 1 ? pins[b.patch] !== b.unplug : pins[b.patch] === b.link)) ||
							undefined}
						data-working={(!vacant && current?.phase) || undefined}
						data-queued={current?.queued || undefined}
						data-selected-floor={i !== undefined && worker === i
							? lowerWorker
								? 'lower'
								: 'top'
							: undefined}
						data-selected={(i !== undefined && worker === i) || undefined}
						aria-label={label}
						aria-pressed={target === spot}
						title={label +
							(movable
								? tile === 2
									? ' · Receives from the side'
									: ' · Feeds the front'
								: b
									? ' · ' + card.sockets[b.index].help
									: '')}
						draggable={(movable || dispatch) && !vacant}
						ondragstart={(e) => lift(e, spot)}
						ondragend={reset}
						ondragover={(e) => {
							if (fits) {
								e.preventDefault();
								hover = spot;
							}
						}}
						ondragleave={() => {
							if (hover === spot) hover = undefined;
						}}
						ondrop={(e) => drop(e, spot)}
						onmouseenter={() => (hover = spot)}
						onmouseleave={() => (hover = undefined)}
						onfocus={() => (hover = spot)}
						onblur={() => (hover = undefined)}
						onclick={() => choose(spot)}
					>
						{#if dispatch && b?.module.outputs && i !== undefined}
							<span class="inlet" class:sending={current?.destinations.length} aria-hidden="true">
								{#if b.module.input === 'blueprint'}
									<i
										class="print"
										style:width={px(gw)}
										style:height={px(gh)}
										style:background-position={px(-gx) + ' ' + px(-gy)}
									></i>
								{:else}<i class="box"></i>{/if}
								<span>
									{#if pins[i] === 0 || pins[i] === 2}<b
											class:live={current?.destinations.includes(b.module.outputs[0])}>A</b
										>{/if}{#if pins[i] === 2}+{/if}{#if pins[i] === 1 || pins[i] === 2}<b
											class:live={current?.destinations.includes(b.module.outputs[1])}>B</b
										>{/if}{#if pins[i] > 2}×{/if}
								</span>
							</span>
						{/if}
					</button>
				{/each}
				{#if gate >= 0}
					<button
						class="reply"
						style:top={px(mount.reply)}
						data-module-slot={gate}
						data-working={activity?.sockets[gate]?.phase || undefined}
						data-reply={pad}
						aria-label={card.pads[pad].name + ' · Reply · ' + card.sockets[gate].options[pins[gate]]}
						title="Toggle reply"
						onclick={() => {
							reset();
							place(gate, 1 - pins[gate]);
						}}
					>
					</button>
				{:else if host.bays[0].module.input === 'stamp-cpu'}
					{@const filter = host.bays.find((b) => toolAt(b, pins[b.index]) === 'filter')}
					<div
						class="filter"
						class:above={floor.b.compact}
						style:left={Math.min(0, (floor.b.w - p.x) * unit - 131) + 'px'}
						style:top={floor.b.compact ? px(-stampClearance(unit)) : 'calc(' + px(mount.label) + ' + 30px)'}
					>
						<StampRack
							sockets={card.sockets}
							{pad}
							{pins}
							{unit}
							{place}
							enabled={!!filter}
							stamp={filter && activity?.sockets[filter.index]?.stamp}
						/>
					</div>
				{/if}
			</div>
		{/if}
	{/each}

	<div class="kit" class:readers data-stock inert={disabled}>
		<div class="caption">
			<strong
				>Node.js{#if cpuLease}{' · '}<span class:excess={!passes(cpuLease)}
						>CPU {cpuLease.value}/{cpuLease.target}</span
					>{/if}</strong
			>
			<span role="status">{describe()}</span>
		</div>
		<div class="tools">
			{#each rack as part, i}
				<button
					class="part"
					draggable="true"
					data-module-part={part.name}
					data-tool={part.id}
					class:available={target &&
						(target.host.bays[0].patch >= 0
							? !!project(target, part)
							: target.bay && position(target.bay, part) >= 0)}
					title={(purpose(part.id) || part.name) + ' · ' + (i + 1)}
					aria-keyshortcuts={String(i + 1)}
					aria-pressed={picked?.id === part.id}
					onclick={() => select(part)}
					ondragstart={(e) => lift(e, part)}
					ondragend={reset}
				>
					{#if part.id === 'empty'}<strong>−</strong>
					{:else if chamberStock && part.id !== 'store' && part.id !== 'echo' && (part.id !== 'router' || stampRouter)}
						<i class="chip cutaway" style:background-position-x={px(-40 * chambers[part.id])}></i>
					{:else}<i class="chip" style:background-position-x={px(-40 * images[part.id])}></i>{/if}
					<kbd aria-hidden="true">{i + 1}</kbd>
					<span>{part.name}</span>
				</button>
			{/each}
		</div>
	</div>
</section>

<style>
	.deck {
		display: contents;
		font: var(--game-label);
	}
	button {
		position: relative;
		box-sizing: border-box;
		font: inherit;
		color: var(--lunar-light);
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
	}
	button > * {
		pointer-events: none;
	}
	.host,
	.host button {
		position: absolute;
	}
	.host button {
		transform: translate(-50%, -50%);
		scroll-margin-block: 92px 120px;
	}
	.host .tier {
		left: calc(min(67.5px, 16vw) + 25px);
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 4px;
		width: 44px;
		height: 36px;
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-raised);
	}
	.steps {
		display: grid;
		gap: 2px;
	}
	.steps i {
		width: 14px;
		height: 6px;
		background: #93aab6;
		border-bottom: 2px solid #4a6b7a;
	}
	.tier[aria-pressed='true'] .steps i {
		background: var(--lunar-mint);
	}
	.tier:hover,
	.tier:focus-visible {
		border-color: var(--lunar-mint);
	}
	.bay {
		width: max(44px, calc(74 * var(--art-unit)));
		height: max(40px, calc(46 * var(--art-unit)));
		cursor: grab;
	}
	.bay.movable {
		/* The upper half follows the tool. The lower half follows its
		   mounting diamond, so each steel cross stays reachable. */
		width: max(44px, calc(78 * var(--art-unit)));
		height: max(44px, calc(78 * var(--art-unit)));
		clip-path: polygon(50% 0, 100% 28%, 100% 72%, 50% 100%, 0 72%, 0 28%);
	}
	.bay.movable.vacant {
		height: max(42px, calc(48 * var(--art-unit)));
		clip-path: polygon(50% 0, 100% 43%, 100% 57%, 50% 100%, 0 57%, 0 43%);
	}
	.bay.movable.tiny {
		width: calc(82 * var(--art-unit));
	}
	.bay.vacant {
		cursor: pointer;
	}
	.bay[draggable='false'] {
		cursor: pointer;
	}
	.reply {
		width: clamp(32px, calc(40 * var(--art-unit)), 50px);
		height: clamp(32px, calc(34 * var(--art-unit)), 48px);
		cursor: pointer;
	}
	.blocked,
	.refused .bay {
		outline: 2px solid var(--lunar-coral);
	}
	.host[data-offline] .tier .steps i {
		background: var(--lunar-edge);
		border-color: var(--lunar-inset);
	}
	.steps i.chosen {
		outline: 2px solid var(--lunar-light);
	}
	.bay[data-selected-floor='top']::after {
		content: '';
		position: absolute;
		width: 10px;
		height: 10px;
		left: 0;
		bottom: 0;
		border-left: 3px solid var(--lunar-light);
		border-bottom: 3px solid var(--lunar-light);
	}
	.filter {
		position: absolute;
	}
	.filter.above :global(.stamps) {
		bottom: 0;
	}
	.bay .inlet {
		pointer-events: auto;
		display: flex;
		position: absolute;
		align-items: center;
		justify-content: center;
		left: 50%;
		bottom: calc(50% + 49 * var(--art-unit));
		transform: translateX(-50%);
		gap: 3px;
		min-width: 55px;
		padding: 1px 4px;
		background: var(--lunar-inset);
		border-bottom: 2px solid var(--lunar-rim);
		color: var(--lunar-light);
	}
	.bay .inlet.sending {
		border-color: var(--lunar-mint);
	}
	.inlet b {
		font-weight: 400;
	}
	.inlet .live {
		color: var(--lunar-night);
		background: var(--lunar-mint);
	}
	kbd {
		position: absolute;
		top: 1px;
		right: 2px;
		font: var(--game-label);
		font-size: 11px;
		color: var(--lunar-cyan);
	}

	i {
		display: block;
		image-rendering: pixelated;
		background-repeat: no-repeat;
	}
	.print {
		background-image: url(/machines/pallet-parts.png);
		background-size: calc(128 * var(--art-unit)) auto;
	}
	.box {
		width: calc(36 * var(--art-unit));
		height: calc(24 * var(--art-unit));
		background-image: url(/machines/pallet-yard.png);
		background-size: calc(288 * var(--art-unit)) auto;
		background-position: calc(-4 * var(--art-unit)) calc(-235 * var(--art-unit));
	}
	.kit,
	.tools,
	.part,
	.caption {
		display: flex;
		align-items: center;
	}
	.kit {
		position: sticky;
		bottom: 0;
		background: var(--lunar-inset);
		border-block: 2px solid var(--lunar-edge);
		justify-content: center;
		gap: 10px;
		padding: 5px 6px;
	}
	.caption {
		flex-direction: column;
		align-items: flex-start;
		gap: 5px;
		width: 196px;
	}
	.caption strong {
		font-weight: 400;
		white-space: nowrap;
		color: var(--lunar-light);
	}
	.caption .excess {
		color: var(--lunar-coral);
	}
	.caption span[role] {
		color: var(--lunar-mint);
		font-size: 11px;
		min-height: 15px;
	}
	.tools {
		gap: 5px;
	}
	.part {
		width: 105px;
		gap: 4px;
		flex-direction: column;
		justify-content: flex-end;
		min-height: max(60px, calc(44 * var(--art-unit) + 23px));
		padding-bottom: 4px;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-edge);
		border-top-color: var(--lunar-rim);
		cursor: grab;
	}
	.part strong {
		font-size: 22px;
		font-weight: 400;
		margin-bottom: 6px;
	}
	.chip {
		width: calc(40 * var(--art-unit));
		height: calc(44 * var(--art-unit));
		background-image: url(/machines/pallet-platform-stock.png);
		background-size: calc(240 * var(--art-unit)) auto;
	}
	.chip.cutaway {
		background-image: url(/machines/pallet-cutaway-stock.png);
		background-size: calc(160 * var(--art-unit)) auto;
	}
	button.available:not(.movable) {
		outline: 2px dashed var(--lunar-mint);
		background-color: #79e6b21a;
	}
	button:not(.movable):hover,
	button:not(.movable):focus-visible {
		outline: 2px solid var(--lunar-cyan);
	}
	button:not(.movable):not(.tier)[aria-pressed='true'] {
		outline: 2px solid var(--lunar-light);
		background-color: #82daf121;
	}
	@media (min-width: 751px) {
		.readers .part {
			width: 116px;
			min-height: max(44px, calc(44 * var(--art-unit) + 4px));
			padding: 0;
			flex-direction: row;
			justify-content: center;
		}
		.readers .part strong {
			margin: 0;
		}
	}
	@media (max-width: 750px) {
		.kit {
			flex-direction: column;
			gap: 4px;
			padding: 5px 3px;
		}
		.caption,
		.tools {
			width: 100%;
			max-width: 460px;
			justify-content: space-between;
		}
		.caption {
			flex-direction: row;
			align-items: center;
		}
		.tools {
			gap: 3px;
		}
		.part {
			flex: 1;
			width: auto;
			font-size: 11px;
			gap: 1px;
		}
		.caption strong,
		.caption span[role] {
			font-size: 10px;
		}
		kbd {
			display: none;
		}
	}
	@media (max-width: 740px) and (max-height: 795px) {
		.kit {
			gap: 2px;
			padding-block: 2px;
		}
	}
</style>
