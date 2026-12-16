<script lang="ts">
	import type { Check, OrderCard } from './types';
	import type { ModuleFrame } from './module-trace';
	import type { sitePlan } from './construction';
	import type { ChamberTarget } from './chamber-targets';
	import { registerChambers, toolCenter } from './chamber-mounts';
	import StampRack from './StampRack.svelte';
	import { accessLayout } from './access-layout';
	import {
		isDispatch,
		stampClearance,
		platformMount as mount,
		tierRise,
		toolAt,
		type Bay,
		type Platform,
	} from './platform';
	import { deckTiles, placementPlan, placeTool, type MountRoute, type Tile } from './placement';
	import { chambers } from './platform-art';
	import type { PlacementPreview, MountMark } from './platform-floor';
	import { passes } from './playback';
	import { ghosts } from './parts.json';

	let {
		card,
		hosts,
		moduleTargets,
		floor,
		pins,
		place,
		rebuild,
		activity,
		cue,
		worker,
		lowerWorker,
		cpuLease,
		disabled,
		close,
		leadPreview = $bindable(-1),
		preview = $bindable(),
		selection = $bindable(),
	}: {
		card: OrderCard;
		hosts: Platform[];
		floor: ReturnType<typeof sitePlan>;
		moduleTargets: ReadonlyMap<number, readonly ChamberTarget[]>;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		rebuild: (pins: readonly number[]) => void;
		activity?: ModuleFrame;
		cue?: string;
		worker?: number;
		lowerWorker?: boolean;
		cpuLease?: Check;
		disabled: boolean;
		close?: () => void;
		leadPreview: number;
		preview?: PlacementPreview;
		selection?: string;
	} = $props();

	type Tool = ReturnType<typeof toolAt>;
	interface Part {
		id: Tool;
		name: string;
	}
	interface Spot {
		host: Platform;
		tile: Tile;
		selector: string;
		bay?: Bay;
		tool: Tool;
		name: string;
	}
	const readers = $derived(hosts.some((h) => h.bays[0].module.input === 'read-cpu'));
	const policy = $derived(card.sockets.findIndex((s) => s.accessPolicy));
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
				const selector = '[data-module-pad="' + host.pad + '"][data-tile="' + i + '"]';
				return { host, bay, tool, tile: i as Tile, name, selector };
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
	// Rasterize stock at the board pitch. A zoomed floor needs fewer art
	// pixels to fill the same 44px button. No per-frame work is needed.
	function stockIcon(canvas: HTMLCanvasElement, id: Tool) {
		const cutaway = chamberStock && id !== 'store' && id !== 'echo' && id !== 'empty';
		const cell = cutaway ? chambers[id] : images[id];
		canvas.width = Math.min(40, Math.round(40 / unit));
		canvas.height = Math.min(44, Math.round(44 / unit));
		canvas.style.width = px(canvas.width);
		canvas.style.height = px(canvas.height);
		const sheet = new Image();
		sheet.onload = () => {
			const c = canvas.getContext('2d')!;
			c.imageSmoothingEnabled = false;
			c.drawImage(sheet, 40 * cell, 0, 40, 44, 0, 0, canvas.width, canvas.height);
		};
		sheet.src = cutaway ? '/machines/pallet-cutaway-stock.png' : '/machines/pallet-platform-stock.png';
		return () => {
			sheet.onload = null;
		};
	}
	let deck = $state<HTMLElement>();
	let picked = $state.raw<Part>();
	let tip = $state.raw<Part>();
	let target = $state.raw<Spot>();
	let pointer = $state<string>();
	let focus = $state<string>();
	const hover = $derived.by(() => {
		const selector = pointer ?? focus;
		if (!selector || disabled) return;
		for (const { spots } of decks) {
			const spot = spots.find((s) => s.selector === selector);
			if (spot) return spot;
		}
	});
	let notice = $state('');
	const token = 'application/x-moon-module';
	$effect(() => {
		selection = picked?.name ?? (target ? target.host.pad + '/' + target.tile : undefined);
	});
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
		tip = picked = target = pointer = undefined;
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
	// Compute all valid destinations once per selection. Touch has no hover
	// phase, so the open mounts show the resulting routes before a tap.
	const choices = $derived.by(() => {
		const options = new Map<Spot, { pins: number[]; label: string; route?: MountRoute }>();
		if (disabled || (!target && !picked)) return options;
		for (const { spots, movable } of decks) {
			if (!movable) continue;
			for (const spot of spots) {
				const next = project(spot);
				if (!next) continue;
				const to = target?.tool === 'empty' ? target : spot;
				const plan = placementPlan(to.host, next);
				const label = routeLabel(to.host, next, plan.label);
				options.set(spot, { pins: next, label, route: plan.routes[to.tile] });
			}
		}
		return options;
	});
	const proposed = $derived(hover && choices.get(hover));
	$effect(() => {
		// A receipt identifies a socket, not necessarily its original tile.
		// Editing takes precedence over a receipt from the previous run.
		const selected = !lowerWorker && !target && !picked ? worker : undefined;
		if (selected === undefined && (disabled || (!target && !picked && !pointer && !focus && !cue))) {
			preview = undefined;
			return;
		}
		const marks = new Map<number, MountMark[]>();
		const routes = new Map<number, (MountRoute | undefined)[]>();
		// An empty seat can be picked first. Its preview still belongs on
		// the receiving seat, even when hovering over the donor machine.
		const receiving = target?.tool === 'empty' ? target : hover;
		for (const { host, spots, movable } of decks) {
			const editing = !disabled && !(leadPreview >= 0 && movable);
			const tiles = spots.map((spot): MountMark => {
				if (editing) {
					if (spot === target || cue === spot.selector) return 'selected';
					if (spot === hover || focus === spot.selector) return 'hover';
					if (!proposed && (movable ? choices.has(spot) : accepts(spot))) return 'available';
				}
				if (selected !== undefined && spot.bay?.index === selected) return 'selected';
			});
			if (editing && host.gate >= 0) {
				if (cue === '[data-reply]') tiles[2] = 'selected';
				else if (pointer === 'reply' || focus === 'reply') tiles[2] = 'hover';
			}
			if (tiles.some(Boolean)) marks.set(host.pad, tiles);
			if (!movable) continue;
			routes.set(
				host.pad,
				spots.map((spot) => {
					if (proposed) return spot === receiving ? proposed.route : undefined;
					return spot.tool === 'empty' ? choices.get(spot)?.route : undefined;
				}),
			);
		}
		preview = marks.size ? { marks, routes, pins: proposed?.pins } : undefined;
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
			const icon = deck?.querySelector<HTMLElement>('[data-tool="' + id + '"] canvas');
			if (icon) e.dataTransfer.setDragImage(icon, icon.offsetWidth / 2, icon.offsetHeight / 2);
		}
	}
	function drop(e: DragEvent, spot: Spot) {
		e.preventDefault();
		if (e.dataTransfer?.getData(token) === 'fit' && accepts(spot)) choose(spot);
	}
	function purpose(id: Tool) {
		if (policy >= 0) {
			if (id === 'filter') return 'Filter · check access';
			if (id === 'clone') return 'Clone · saved answers';
		}
		if (id === 'echo') return 'Echo · return unchanged';
		if (id === 'store') return 'Store · save kit';
		if (id === 'clone') return readers ? 'Clone · crew box' : 'Clone · copy stored kit';
		if (id === 'filter') {
			if (readers) return 'Filter · live launches';
			return stampRouter ? 'Filter · mark for B' : 'Filter · find blueprints';
		}
		if (id === 'assemble') return 'Assembler · pack parts';
		return '';
	}
	function routeLabel(host: Platform, layout: readonly number[], label: string) {
		if (host.bays[0].module.input !== 'access-cpu') return label;
		const { filter, clone, checkHits } = accessLayout(host, layout);
		if (filter && clone) return label + (checkHits ? ' · Check every read' : ' · Hits skip Filter');
		if (filter) return label + ' · Bypass Redis';
		if (clone) return label + ' · No access check';
		return label;
	}
	function describe() {
		if (notice) return notice;
		if (leadPreview >= 0) return card.sockets[leadPreview].title + ' → A / B';
		if (proposed) return proposed.label;
		if (picked) {
			if (picked.id === 'empty') return 'Clear a mount';
			if (decks.some((d) => d.movable) && !(picked.id === 'router' && !stampRouter)) {
				const tool = readers || policy >= 0 ? purpose(picked.id) : picked.name;
				const openFront = decks.some((d) => d.movable && !d.full && d.spots[2].tool === 'empty');
				return openFront ? tool + ' · Chain at front' : tool;
			}
			return purpose(picked.id) || 'Fit ' + picked.name;
		}
		if (tip) return purpose(tip.id) || (tip.id === 'empty' ? 'Clear a mount' : tip.name);
		if (target?.tool === 'empty')
			return decks.some((d) => d.host === target?.host && d.movable && d.full)
				? 'Move a module here'
				: 'Choose a module';
		if (target && target.host.bays[0].patch >= 0) {
			const { label, routes } = placementPlan(target.host, pins);
			if (policy >= 0 && routes.length) return routeLabel(target.host, pins, label);
			if (routes.length) return label + (routes[2] ? ' · Move or swap' : ' · Chain at front');
		}
		if (target)
			return (
				purpose(target.tool) ||
				target.name + (target.host.bays[0].patch >= 0 ? ' · Move or swap' : ' · Replace')
			);
		if (hover?.tool === 'empty' && hover.host.bays[0].patch >= 0)
			return hover.tile === 2 ? 'Front · receives from side' : 'Side · feeds front';
		if (hover && policy >= 0) return routeLabel(hover.host, pins, placementPlan(hover.host, pins).label);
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
		{@const filter = host.bays.find((b) => toolAt(b, pins[b.index]) === 'filter')}
		{@const stacked = scale >= 0 && !!pins[scale]}
		{@const p = floor.positions[pad]}
		{@const state = activity?.hosts[pad]}
		{#if p}
			{@const seats = registerChambers(floor.camera, floor.bases[pad])}
			<div
				class="host"
				style:--pitch={unit}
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
					{@const plan = choices.get(spot)}
					{@const fits = movable ? !!plan : accepts(spot)}
					{@const dispatch = isDispatch(b?.module.input)}
					{@const vacant = tool === 'empty'}
					{@const hit = !vacant && movable ? moduleTargets.get(pad)?.[tile] : undefined}
					{@const seat = seats[tile]}
					{@const origin = vacant ? seat.cross : seat.position}
					{@const status = state?.offline
						? 'Offline'
						: current?.blocked
							? 'Blocked'
							: current?.reply?.copy
								? 'Returning copy'
								: current?.readerStage
									? current.readerStage === 'prep' ? 'Preparing lookup' : 'Packing result'
								: current?.phase
									? state?.readerPhase !== undefined ? 'Reading' : 'Working'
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
						{@attach hit?.attach}
						class:shaped={!!hit}
						style:left={movable ? px(origin.x - p.x) : (tile ? bayX : -bayX) + 'px'}
						style:top={movable ? px(origin.y - p.y - (vacant ? 0 : toolCenter)) : body + 'px'}
						class:movable
						class:tiny={movable && tile === 2 && unit < 0.5}
						class:available={fits}
						class:vacant
						class:blocked={current?.blocked && !current.interlock}
						data-interlock={current?.interlock || undefined}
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
						data-reader-cpu={current?.readerStage}
						data-returning={current?.reply ? (current.reply.copy ? 'copy' : 'reply') : undefined}
						data-queued={current?.queued || undefined}
						data-selected-floor={i !== undefined && worker === i
							? lowerWorker
								? 'lower'
								: 'top'
							: undefined}
						data-selected={(i !== undefined && worker === i) || undefined}
						data-mount-route={vacant && plan?.route ? plan.route : undefined}
						aria-label={plan ? label + ' · Place ' + plan.label : label}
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
								pointer = spot.selector;
							}
						}}
						ondragleave={() => {
							if (pointer === spot.selector) pointer = undefined;
						}}
						ondrop={(e) => drop(e, spot)}
						onpointermove={() => (pointer = spot.selector)}
						onpointerleave={() => (pointer = undefined)}
						onfocus={(e) => (focus = e.currentTarget.matches(':focus-visible') ? spot.selector : undefined)}
						onblur={() => (focus = undefined)}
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
						class:blocked={activity?.sockets[gate]?.blocked}
						style:top={px(mount.reply)}
						data-module-slot={gate}
						data-working={activity?.sockets[gate]?.phase || undefined}
						data-reply={pad}
						aria-label={card.pads[pad].name + ' · Reply · ' + card.sockets[gate].options[pins[gate]]}
						title="Toggle reply"
						onpointermove={() => (pointer = 'reply')}
						onpointerleave={() => (pointer = undefined)}
						onfocus={(e) => (focus = e.currentTarget.matches(':focus-visible') ? 'reply' : undefined)}
						onblur={() => (focus = undefined)}
						onclick={() => {
							reset();
							place(gate, 1 - pins[gate]);
						}}
					>
					</button>
				{:else if policy >= 0 && host.bays[0].module.input === 'access-cpu' && filter}
					{@const socket = card.sockets[policy]}
					{@const value = pins[policy]}
					{@const next = (value + 1) % socket.options.length}
					{@const label = 'Filter · ' + socket.options[value] + ' → ' + socket.options[next]}
					<button
						class="access"
						class:checking={activity?.sockets[filter.index]?.phase}
						data-access-policy={policy}
						aria-label={label}
						title={label}
						style:top={'calc(' + px(mount.label) + ' + 46px)'}
						onclick={() => {
							reset();
							place(policy, next);
						}}
					>
						{socket.options[value]}{#if !disabled}<span aria-hidden="true">›</span>{/if}
					</button>
				{:else if filter?.module.input === 'stamp-cpu'}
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
							{disabled}
							armed={target?.bay === filter || spots.some((s) => s.tool === 'router')}
							outputs={filter.module.outputs}
							stamp={activity?.sockets[filter.index]?.stamp}
						/>
					</div>
				{/if}
			</div>
		{/if}
	{/each}

	<div class="kit" data-stock inert={disabled}>
		<div class="caption">
			{#if cpuLease}
				<strong class:excess={!passes(cpuLease)}>CPU {cpuLease.value}/{cpuLease.target}</strong>
			{/if}
			<span
				role="status"
				class:visible={!disabled && (tip || picked || hover || target || notice || leadPreview >= 0)}
				>{describe()}</span
			>
		</div>
		<div class="tools">
			{#if close}
				<button class="part" data-close-stock aria-label="Back to construction" title="Back to construction"
					onclick={close}>‹</button>
			{/if}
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
					aria-label={part.name}
					aria-keyshortcuts={String(i + 1)}
					aria-pressed={picked?.id === part.id}
					onmouseenter={() => (tip = part)}
					onmouseleave={() => (tip = undefined)}
					onfocus={() => (tip = part)}
					onblur={() => (tip = undefined)}
					onclick={() => select(part)}
					ondragstart={(e) => lift(e, part)}
					ondragend={reset}
				>
					{#if part.id === 'empty'}<strong>−</strong>
					{:else}<canvas aria-hidden="true" {@attach (canvas) => stockIcon(canvas, part.id)}></canvas>{/if}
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
	.host[inert], .host[inert] * { pointer-events: none; }
	.host,
	.host button {
		position: absolute;
	}
	.host button {
		transform: translate(-50%, -50%);
		scroll-margin-block: 92px 120px;
	}
	.host .access {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: min(104px, 32vw);
		height: 36px;
		padding-inline: 8px;
		border: 1px solid var(--lunar-rim);
		background: var(--lunar-raised);
	}
	.access span {
		font-size: 18px;
		color: var(--lunar-mint);
	}
	.access.checking {
		border-color: var(--lunar-mint);
	}
	.host[inert] .access {
		justify-content: center;
		background: var(--lunar-inset);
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
	/* Keep the three tools in one stacking context. The same rear and
	   front pieces that painted the floor pick through each opening. */
	.host { isolation: isolate; }
	.host .bay.movable.shaped {
		transform: none;
		clip-path: none;
		pointer-events: none;
		width: calc(78 * var(--art-unit));
		height: calc(78 * var(--art-unit));
		margin: calc(-39 * var(--art-unit));
	}
	.bay.movable.vacant {
		height: max(42px, calc(48 * var(--art-unit)));
		clip-path: polygon(50% 0, 100% 43%, 100% 57%, 50% 100%, 0 57%, 0 43%);
	}
	/* The hit regions stay transparent. The canvas marks the actual plate. */
	.host .bay,
	.host .reply {
		outline: none;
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
	.host[data-offline] .tier .steps i {
		background: var(--lunar-edge);
		border-color: var(--lunar-inset);
	}
	.steps i.chosen {
		outline: 2px solid var(--lunar-light);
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
	.part {
		display: flex;
		align-items: center;
	}
	.kit {
		position: fixed;
		inset-inline: 0;
		bottom: 6px;
		z-index: 3;
		box-sizing: border-box;
		margin-inline: auto;
		width: max-content;
		height: 52px;
		gap: 6px;
		padding-inline: 4px;
		border: 1px solid var(--lunar-rim);
		border-top: 2px solid var(--lunar-stone);
		border-bottom: 3px solid var(--lunar-inset);
		background: var(--lunar-panel) url('/hud-finish.png') left top / 8px 64px repeat-x;
	}
	.caption {
		display: contents;
	}
	.caption strong {
		font-weight: 400;
		white-space: nowrap;
		color: var(--lunar-light);
	}
	.caption .excess {
		color: var(--lunar-coral);
	}
	.caption span {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		bottom: calc(100% + 6px);
		width: max-content;
		max-width: calc(100vw - 32px);
		pointer-events: none;
		padding: 2px 6px;
		border: 1px solid var(--lunar-rim);
		background: var(--lunar-panel);
		color: var(--lunar-mint);
	}
	.caption span:not(.visible) {
		clip-path: inset(50%);
	}
	.tools {
		gap: 4px;
	}
	.part {
		width: 48px;
		height: 44px;
		justify-content: center;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-edge);
		border-top-color: var(--lunar-rim);
		cursor: grab;
	}
	.part strong {
		font-size: 22px;
		font-weight: 400;
	}
	.part canvas {
		flex: none;
		image-rendering: pixelated;
	}
	.part.available {
		outline: 2px dashed var(--lunar-mint);
		background-color: #79e6b21a;
	}
	button:is(.part, .tier, .access):is(:hover, :focus-visible) {
		outline: 2px solid var(--lunar-cyan);
	}
	.part[aria-pressed='true'] {
		outline: 2px solid var(--lunar-light);
		background-color: #82daf121;
	}
	@media (max-width: 810px) {
		.kit {
			bottom: 60px;
			height: 48px;
			border-block-width: 1px 2px;
		}
		.caption span {
			bottom: calc(100% + 3px);
			padding-block: 1px;
		}
		.part {
			width: 44px;
		}
	}
</style>
