<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Check, OrderCard } from './types';
	import type { ModuleFrame } from './module-trace';
	import type { geometry } from './floor';
	import StampRack from './StampRack.svelte';
	import {
		isDispatch,
		stampClearance,
		leadMode,
		leadPin,
		swapTools,
		platformMount as mount,
		toolAt,
		type Bay,
		type Platform,
	} from './platform';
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
		cpuLease,
		disabled,
		leadPreview = $bindable(-1),
	}: {
		card: OrderCard;
		hosts: Platform[];
		floor: ReturnType<typeof geometry>;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		rebuild: (pins: readonly number[]) => void;
		activity?: ModuleFrame;
		worker?: number;
		cpuLease?: Check;
		disabled: boolean;
		leadPreview: number;
	} = $props();

	type Tool = ReturnType<typeof toolAt>;
	interface Part {
		id: Tool;
		name: string;
	}
	const readers = $derived(hosts.some((h) => h.bays[0].module.input === 'read-cpu'));
	const hasWiring = $derived(hosts.some((h) => h.bays.some((b) => b.patch >= 0)));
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
	const unit = $derived(floor.unit);
	const px = (n: number) => n * unit + 'px';
	// Keep adjoining targets distinct even on fractional-density handsets.
	const body = $derived(Math.min(mount.body * unit, mount.output * unit - 38));
	// Let the touch area extend outboard on a one-device-pixel floor.
	const bayX = $derived(Math.max(23, mount.spacing * unit));
	const jackX = $derived(Math.max(34, mount.spacing * unit));
	const reply = $derived(mount.reply * unit);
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
	let target = $state.raw<Bay>();
	let source = $state.raw<Bay>();
	let wiring = $state(false);
	let notice = $state('');
	let hint = $state('');
	const token = 'application/x-moon-module';
	const title = (b: Bay) => card.pads[b.pad].name + ' · ' + card.sockets[b.index].title;
	const name = (b: Bay) =>
		isDispatch(b.module.input) && pins[b.index] !== 3
			? 'Router · ' + b.module.parts[pins[b.index]]
			: b.module.parts[pins[b.index]];
	const outlet = (b: Bay) => (b.unplug === 0 ? card.sockets[b.peer].title : 'module or reply');
	const loose = (b: Bay) => leadMode(b, pins[b.patch]) === 'open';
	const canWire = (b: Bay) =>
		b.patch >= 0 || (isDispatch(b.module.input) && toolAt(b, pins[b.index]) !== 'empty');
	function describeLead(b: Bay, origin: string) {
		const pin = pins[b.patch];
		if (b.unplug !== 0) return origin + ' → ' + card.sockets[b.patch].options[pin];
		if (loose(b)) return origin + ' · ' + card.sockets[b.patch].options[pin];
		return origin + (pin === b.link ? ' → ' : ' ← ') + outlet(b);
	}
	const lead = (b: Bay) => describeLead(b, title(b));
	const movable = (b: Bay) =>
		b.module.input === 'cpu' || b.module.input === 'stamp-cpu' || b.module.input === 'read-cpu';
	function position(b: Bay, p: Part) {
		if (isDispatch(b.module.input)) {
			if (p.id === 'empty') return 3;
			if (p.id === 'router') return pins[b.index] === 3 ? 4 : pins[b.index];
			return -1;
		}
		return b.module.parts.findIndex((_, value) => toolAt(b, value) === p.id);
	}
	function accepts(b: Bay) {
		if (picked) return position(b, picked) >= 0;
		if (wiring) return source ? source.peer === b.index : canWire(b);
		return target?.module.input === b.module.input && movable(b) && target !== b;
	}
	function reset() {
		picked = target = source = undefined;
		wiring = false;
		leadPreview = -1;
		notice = hint = '';
	}
	$effect(() => {
		void card;
		void pins;
		void disabled;
		reset();
	});
	function install(b: Bay, p: Part) {
		const value = position(b, p);
		if (value < 0) {
			notice = 'Choose a lit bay';
			return;
		}
		reset();
		place(b.index, value);
	}
	function select(p: Part) {
		if (source && p.id === 'empty') return install(source, p);
		if (target) return install(target, p);
		const repeat = picked?.id === p.id;
		reset();
		if (!repeat) picked = p;
	}
	function start(b: Bay) {
		if (!canWire(b)) {
			notice = 'Choose an output';
			return;
		}
		const repeat = source?.index === b.index;
		reset();
		if (!repeat) {
			source = b;
			wiring = true;
			leadPreview = b.index;
		}
	}
	function patch(host: number, bay?: Bay) {
		if (!source) return;
		const index = source.patch;
		const next = leadPin(source, pins[index], bay);
		if (host !== source.pad || next === undefined) {
			notice = 'Choose a lit socket';
			return;
		}
		reset();
		place(index, next);
	}
	function swap(a: Bay, b: Bay) {
		const next = swapTools(pins, a, b);
		reset();
		if (next) rebuild(next);
	}
	function choose(b: Bay) {
		if (picked) return install(b, picked);
		if (wiring) {
			if (!source || b.index === source.index) return start(b);
			return patch(b.pad, b);
		}
		if (isDispatch(b.module.input) && canWire(b)) return start(b);
		if (target && accepts(b)) return swap(target, b);
		const repeat = target?.index === b.index;
		reset();
		if (!repeat) target = b;
	}
	function lift(e: DragEvent, p: Part | Bay, wire = false) {
		reset();
		if ('id' in p) picked = p;
		else if (wire) start(p);
		else target = p;
		if (e.dataTransfer) {
			e.dataTransfer.setData(token, 'fit');
			e.dataTransfer.effectAllowed = 'copyMove';
			if (!('id' in p)) {
				const icon = deck?.querySelector<HTMLElement>(
					wire ? '.wire' : '[data-module-part="' + name(p) + '"] i',
				);
				if (icon) e.dataTransfer.setDragImage(icon, icon.offsetWidth / 2, icon.offsetHeight / 2);
			}
		}
	}
	function drop(e: DragEvent, b?: Bay, pad?: number) {
		e.preventDefault();
		if (e.dataTransfer?.getData(token) !== 'fit') return;
		if (b) choose(b);
		else if (pad !== undefined) patch(pad);
	}
	function purpose(id: Tool) {
		if (!readers) return '';
		return id === 'clone' ? 'Clone · crew box' : id === 'filter' ? 'Filter · workshops' : '';
	}
	function describe() {
		if (notice) return notice;
		if (picked) return purpose(picked.id) || (picked.id === 'empty' ? 'Clear a bay' : 'Fit ' + picked.name);
		if (source && readers) return 'Chain to fill gaps · or Reply';
		if (source)
			return (
				card.sockets[source.index].title +
				' → ' +
				(isDispatch(source.module.input) ? 'A / B' : outlet(source))
			);
		if (wiring) return 'Choose a source';

		if (target?.unplug === 0) return 'Swap bays · wire at jack';
		if (target)
			return (
				purpose(toolAt(target, pins[target.index])) ||
				name(target) + (target.patch >= 0 ? ' · Move or replace' : ' · Replace')
			);
		if (readers && !hint) {
			const bays = hosts[0].bays;
			const start = bays.find((b) => pins[b.patch] === b.link && toolAt(b, pins[b.index]) !== 'empty');
			if (start) {
				const peer = bays[0] === start ? bays[1] : bays[0];
				if (pins[peer.patch] === peer.link) return 'Loop · no Reply';
				if (loose(peer) || toolAt(peer, pins[peer.index]) === 'empty') return 'Chain · no Reply';
				return name(start) + ' → ' + name(peer) + ' · fill gaps';
			}
		}
		return hint;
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
	{#each hosts as host}
		{@const { pad, gate } = host}
		{@const p = floor.positions[pad]}
		{@const state = activity?.hosts[pad]}
		{@const returning = gate >= 0 ? activity?.sockets[gate]?.phase : state?.returning}
		{#if p}
			<div
				class="host"
				class:refused={state?.refused}
				data-offline={state?.offline || undefined}
				inert={disabled || (isDispatch(source?.module.input) && host.bays[0].module.input === 'cpu')}
				style:left={px(p.x)}
				style:top={px(p.y)}
			>
				{#each host.bays as b, side}
					{@const i = b.index}
					{@const current = activity?.sockets[i]}
					{@const pos = (side ? bayX : -bayX) + 'px'}
					{@const fits = accepts(b)}
					{@const dispatch = isDispatch(b.module.input)}
					{@const vacant = toolAt(b, pins[i]) === 'empty'}
					{@const status = state?.offline
						? 'Offline'
						: current?.blocked
							? 'Blocked'
							: current?.phase
								? 'Working'
								: worker === i
									? 'Selected receipt'
									: ''}
					{@const label =
						title(b) +
						' · ' +
						name(b) +
						(status ? ' · ' + status : '') +
						(current?.queued ? ' · ' + current.queued + ' queued' : '')}
					<button
						class="bay"
						style:left={pos}
						style:top={body + 'px'}
						class:available={fits}
						class:vacant
						class:blocked={current?.blocked}
						data-module-pad={pad}
						data-module-slot={i}
						data-working={(!vacant && current?.phase) || undefined}
						data-queued={current?.queued || undefined}
						data-selected={worker === i || undefined}
						aria-label={label}
						aria-pressed={target === b || source === b}
						title={label + ' · ' + card.sockets[i].help}
						draggable={canWire(b) && !vacant}
						ondragstart={(e) => lift(e, b, wiring || dispatch)}
						ondragend={reset}
						ondragover={(e) => {
							if (fits) e.preventDefault();
						}}
						ondrop={(e) => drop(e, b)}
						onmouseenter={() => (hint = b.patch >= 0 ? describeLead(b, name(b)) : name(b))}
						onmouseleave={() => (hint = '')}
						onclick={() => choose(b)}
					>
						{#if vacant}<strong aria-hidden="true">+</strong>{/if}
						{#if dispatch && b.module.outputs}
							<span class="inlet" class:sending={current?.destinations.length} aria-hidden="true">
								{#if b.module.input === 'blueprint'}
									<i
										class="print"
										style:width={px(gw)}
										style:height={px(gh)}
										style:background-position={px(-gx) + ' ' + px(-gy)}
									></i>
								{:else}<i class="box"></i>{/if}
								<span
									>{#if pins[i] === 0 || pins[i] === 2}<b
											class:live={current?.destinations.includes(b.module.outputs[0])}>A</b
										>{/if}{#if pins[i] === 2}+{/if}{#if pins[i] === 1 || pins[i] === 2}<b
											class:live={current?.destinations.includes(b.module.outputs[1])}>B</b
										>{/if}{#if pins[i] > 2}×{/if}</span
								>
							</span>
						{/if}
						{#if source && fits}<span
								>{pins[source.patch] === source.link
									? 'Unplug'
									: source.unplug === 0 && pins[source.patch]
										? 'Reverse'
										: name(b)}</span
							>{/if}
					</button>
				{/each}
				{#each host.bays as b, side}
					{#if b.patch >= 0}
						<button
							class="jack"
							class:loose={loose(b)}
							class:available={wiring && !source}
							class:blocked={activity?.sockets[b.index].blocked}
							style:left={(side ? jackX : -jackX) + 'px'}
							style:top={px(mount.output)}
							data-output={b.index}
							data-lead={pins[b.patch]}
							data-connected={(b.unplug === 1
								? pins[b.patch] !== b.unplug && toolAt(b, pins[b.index]) !== 'empty'
								: pins[b.patch] === b.link) || undefined}
							aria-label={lead(b)}
							aria-pressed={source === b}
							title={lead(b) + ' · Wire to ' + outlet(b)}
							draggable="true"
							ondragstart={(e) => lift(e, b, true)}
							ondragend={reset}
							onmouseenter={() => (hint = lead(b))}
							onmouseleave={() => (hint = '')}
							ondragover={(e) => {
								if (source && source !== b && source.pad === b.pad) e.preventDefault();
							}}
							ondrop={(e) => drop(e, b)}
							onclick={() => {
								if (source && source !== b && source.pad === b.pad) patch(b.pad, b);
								else start(b);
							}}
						>
							{#if loose(b) && (b.unplug !== 0 || toolAt(b, pins[b.index]) === 'filter')}<span>×</span>{/if}
						</button>
					{/if}
				{/each}
				{#if gate >= 0 || host.bays[0].module.input === 'cpu' || host.bays[0].module.input === 'read-cpu'}
					<button
						class="reply"
						style:top={reply + 'px'}
						data-module-slot={gate >= 0 ? gate : undefined}
						data-working={returning || undefined}
						data-reply={pad}
						class:available={source?.pad === pad}
						aria-label={card.pads[pad].name +
							' · Reply' +
							(gate >= 0 ? ' · ' + card.sockets[gate].options[pins[gate]] : '')}
						title={gate >= 0 ? 'Toggle reply' : 'Reply to the crew'}
						ondragover={(e) => {
							if (source?.pad === pad) e.preventDefault();
						}}
						ondrop={(e) => drop(e, undefined, pad)}
						onclick={() => {
							if (source) patch(pad);
							else if (gate >= 0) {
								reset();
								place(gate, 1 - pins[gate]);
							} else {
								reset();
								wiring = true;
							}
						}}
					>
						{#if source?.pad === pad}<span>{pins[source.patch] === 0 ? 'Unplug' : 'Reply'}</span>{/if}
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
					class:available={target && position(target, part) >= 0}
					title={(purpose(part.id) || part.name) + ' · ' + (i + 1)}
					onmouseenter={() => (hint = purpose(part.id))}
					onmouseleave={() => (hint = '')}
					aria-keyshortcuts={String(i + 1)}
					aria-pressed={picked?.id === part.id}
					onclick={() => select(part)}
					ondragstart={(e) => lift(e, part)}
					ondragend={reset}
				>
					{#if part.id === 'empty'}<strong>−</strong>
					{:else}<i class="chip" style:background-position-x={px(-40 * images[part.id])}></i>{/if}
					<kbd aria-hidden="true">{i + 1}</kbd>
					<span>{part.name}</span>
				</button>
			{/each}
			{#if hasWiring}
				<button
					class="part wire"
					aria-label="Wire modules"
					title={readers
						? 'Chain to fill remaining spaces, or wire both to Reply'
						: 'Connect an output to the next module or reply'}
					aria-pressed={wiring}
					onclick={() => {
						const on = !wiring;
						const bay = target;
						reset();
						if (on && bay && canWire(bay)) start(bay);
						else wiring = on;
					}}
				>
					<PixelIcon name="Cable" size={22} /><span>Wire</span>
				</button>
			{/if}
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
	.bay {
		width: max(44px, calc(74 * var(--art-unit)));
		height: max(38px, calc(54 * var(--art-unit)));
		cursor: grab;
	}
	.bay.vacant {
		cursor: pointer;
	}
	.bay[draggable='false'] {
		cursor: pointer;
	}
	.vacant strong {
		background: var(--lunar-inset);
		border: 1px dashed var(--lunar-rim);
		color: var(--lunar-mint);
		font-size: 16px;
		padding: 2px 6px;
	}
	.jack,
	.reply {
		width: clamp(32px, calc(40 * var(--art-unit)), 50px);
		height: clamp(32px, calc(34 * var(--art-unit)), 48px);
		cursor: crosshair;
	}
	.jack.loose span {
		color: var(--lunar-coral);
		background: var(--lunar-night);
	}
	.blocked,
	.refused .bay {
		outline: 2px solid var(--lunar-coral);
	}
	.bay[data-selected]::after {
		content: '';
		position: absolute;
		width: 10px;
		height: 10px;
		left: 0;
		bottom: 0;
		border-left: 3px solid var(--lunar-light);
		border-bottom: 3px solid var(--lunar-light);
	}
	.bay.available > span:not(.inlet),
	.reply.available span {
		position: absolute;
		top: -1px;
		left: 50%;
		transform: translate(-50%, -100%);
		padding: 2px 5px;
		color: var(--lunar-mint);
		background: var(--lunar-night);
		font-size: 11px;
	}
	.reply.available span {
		top: 100%;
		transform: translateX(-50%);
		z-index: 1;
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
	}
	.part.wire {
		cursor: crosshair;
	}
	.part.wire :global(svg),
	.part strong {
		margin-bottom: 6px;
	}
	.chip {
		width: calc(40 * var(--art-unit));
		height: calc(44 * var(--art-unit));
		background-image: url(/machines/pallet-platform-stock.png);
		background-size: calc(240 * var(--art-unit)) auto;
	}
	button.available {
		outline: 2px dashed var(--lunar-mint);
		background-color: #79e6b21a;
	}
	button:hover,
	button:focus-visible {
		outline: 2px solid var(--lunar-cyan);
	}
	button[aria-pressed='true'] {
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
		.readers .part.wire :global(svg),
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
