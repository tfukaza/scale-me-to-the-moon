<script lang="ts">
	import type { Check, OrderCard, Socket } from './types';
	import type { ModuleFrame } from './module-trace';
	import { passes } from './playback';
	import bank from './switchbank.json';
	import { ghosts } from './parts.json';

	let {
		card,
		pins,
		place,
		activity,
		reduced,
		worker,
		cpuLease,
	}: {
		card: OrderCard;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		activity?: ModuleFrame;
		reduced: boolean;
		worker?: number;
		cpuLease?: Check;
	} = $props();

	type Module = NonNullable<Socket['module']>;
	interface Mount extends Module {
		index: number;
		pad: number;
	}
	interface Part {
		id: string;
		name: string;
		face: number;
	}

	const sockets: Mount[] = $derived(
		card.sockets.flatMap(({ module, pad }, index) => (module ? [{ ...module, index, pad }] : [])),
	);
	const paths = $derived(sockets.filter((s) => s.input === 'loaded' || s.input === 'empty'));
	const gate = $derived(sockets.find((s) => s.input === 'return'));
	const routes = $derived(sockets.filter((s) => s.input === 'blueprint' || s.input === 'package'));
	const cpus = $derived(sockets.filter((s) => s.input === 'cpu'));
	const hosts = $derived([...new Set(cpus.map((s) => s.pad))]);
	const gateState = $derived(gate && activity?.sockets[gate.index]);

	// Echo is interchangeable between both pallet lanes. The four CPU bays
	// similarly take the same parts, independent of their translated labels.
	function key(m: Mount, value: number) {
		if (!value && (m.input === 'loaded' || m.input === 'empty')) return 'echo';
		return m.input + '/' + value;
	}
	function part(m: Mount, value: number): Part {
		return {
			id: key(m, value),
			name: m.parts[value],
			face: m.sprites[value],
		};
	}
	const rack = $derived.by(() => {
		const parts = new Map<string, Part>();
		for (const mount of sockets) {
			if (routes.includes(mount)) continue;
			mount.parts.forEach((_, index) => {
				const piece = part(mount, index);
				parts.set(piece.id, piece);
			});
		}
		return [...parts.values()];
	});
	function position(m: Mount, p: Part) {
		return m.parts.findIndex((_, value) => key(m, value) === p.id);
	}
	let deck = $state<HTMLElement>();
	let picked = $state.raw<Part>();
	let hint = $state.raw<Part>();
	let hovering = $state(-1);
	let target = $state.raw<Mount>();
	let notice = $state('');
	const token = 'application/x-moon-module';
	function reset() {
		picked = target = undefined;
		hint = undefined;
		hovering = -1;
		notice = '';
	}
	$effect(() => {
		void card;
		reset();
	});
	function install(m: Mount, p: Part) {
		const value = position(m, p);
		if (value < 0) {
			notice = 'Choose a lit socket';
			return;
		}
		reset();
		place(m.index, value);
	}
	function select(p: Part) {
		if (target) {
			if (position(target, p) >= 0) return install(target, p);
			notice = 'Choose a lit part';
			return;
		}
		const repeat = picked?.id === p.id;
		reset();
		if (!repeat) picked = p;
	}
	function choose(m: Mount) {
		if (picked) return install(m, picked);
		const repeat = target?.index === m.index;
		reset();
		if (!repeat) target = m;
	}
	function lift(e: DragEvent, p: Part) {
		reset();
		picked = p;
		if (e.dataTransfer) {
			e.dataTransfer.setData(token, p.id);
			e.dataTransfer.effectAllowed = 'copy';
		}
	}
	function route(m: Mount, host: number) {
		// Both is round-robin. Unplugging one side leaves the other live.
		const current = pins[m.index];
		reset();
		if (current === host) {
			notice = 'Connect ' + m.parts[1 - host] + ' first';
			return;
		}
		place(m.index, current === 2 ? 1 - host : 2);
	}
	function crop(frame: number[]) {
		const [x, y, w, h] = frame;
		return (
			'width:calc(' +
			w +
			' * var(--art-unit)); height:calc(' +
			h +
			' * var(--art-unit)); background-position:calc(-' +
			x +
			' * var(--art-unit)) calc(-' +
			y +
			' * var(--art-unit))'
		);
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') reset();
		if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !deck?.contains(document.activeElement)) return;
		const piece = rack[Number(e.key) - 1];
		if (piece) {
			e.preventDefault();
			select(piece);
		}
	}}
/>

{#snippet chip(p: Part, stock = false, phase = 0)}
	{#if p.id === 'cpu/0'}
		<span class="vacant" aria-hidden="true">{stock ? '−' : '+'}</span>
	{:else}
		<i class="chip" style={crop(bank[p.face][phase])} aria-hidden="true"></i>
	{/if}
	{#if stock || p.id !== 'cpu/0'}
		<kbd aria-hidden="true">{rack.findIndex((item) => item.id === p.id) + 1}</kbd>
	{/if}
{/snippet}

{#snippet bay(m: Mount)}
	{@const mounted = part(m, pins[m.index])}
	{@const fits = picked && position(m, picked) >= 0}
	{@const preview = fits && hovering === m.index ? picked : undefined}
	{@const label = card.pads[m.pad].name + ' · ' + card.sockets[m.index].title + ' · ' + mounted.name}
	{@const state = activity?.sockets[m.index]}
	{@const phase = state?.phase ?? 0}
	{@const queued = state?.queued ?? 0}
	{@const note = activity?.hosts[m.pad].offline ? 'Offline' : state?.blocked ? 'Reply blocked' : phase ? 'Working' : worker === m.index ? 'Selected receipt' : ''}
	{@const status = note + (queued ? ' · ' + queued + ' queued' : '')}
	<button
		class="bay"
		data-working={phase || undefined}
		data-queued={queued || undefined}
		data-selected={worker === m.index || undefined}
		class:refused={state?.blocked}
		class:available={fits}
		class:hint={!picked && !target && hint && position(m, hint) >= 0}
		class:dim={picked && !fits}
		class:empty={mounted.id === 'cpu/0'}
		data-module-pad={m.pad}
		data-module-slot={m.index}
		aria-pressed={target?.index === m.index}
		aria-label={label + (status ? ' · ' + status : '')}
		title={label + (status ? ' · ' + status : '') + ' · ' + card.sockets[m.index].help}
		onclick={() => choose(m)}
		onpointerenter={() => (hovering = m.index)}
		onpointerleave={() => (hovering = -1)}
		ondragleave={() => (hovering = -1)}
		ondragover={(e) => {
			if (fits) {
				e.preventDefault();
				hovering = m.index;
			}
		}}
		ondrop={(e) => {
			e.preventDefault();
			if (picked && e.dataTransfer?.getData(token) === picked.id) install(m, picked);
		}}
	>
		{@render chip(preview ?? mounted, false, preview || !phase ? 0 : reduced ? 2 : phase)}
		{#if queued && state}
			<span class="pile" aria-hidden="true">
				{#each state.parcels as key}
					<i style:background-position-x={'calc(-' + (key * 44 + 12) + ' * var(--art-unit))'}></i>
				{/each}
				{#if queued > 3}+{/if}
			</span>
		{/if}
		{#if fits && mounted.id !== 'cpu/0'}<b aria-hidden="true">{picked?.id === 'cpu/0' ? '−' : '+'}</b>{/if}
	</button>
{/snippet}

{#if sockets.length}
	<section aria-label="Node.js modules" class="deck" bind:this={deck}>
		<div class="workbench">
			{#if gate}
				<div class="circuit">
					{#each paths as m}
						<div class="path" class:lit={!!activity?.sockets[m.index].phase}>
							<i aria-hidden="true" class="tray" class:loaded={m.input === 'loaded'} title={card.sockets[m.index].title}></i>
							<span class="lead" aria-hidden="true"></span>
							{@render bay(m)}
						</div>
					{/each}
					<div class="join" aria-hidden="true"></div>
					<div class="exit" class:lit={!!gateState?.phase} class:refused={gateState?.blocked}>
						<span class="lead" aria-hidden="true"></span>
						<div class="outlet">
							<span>{card.sockets[gate.index].title}</span>
							{@render bay(gate)}
						</div>
						<span class="lead" class:closed={!pins[gate.index]} aria-hidden="true"></span>
						<i class="ticket" class:stopped={!pins[gate.index]} aria-hidden="true"></i>
					</div>
				</div>
			{:else if hosts.length}
				<div class="router">
					{#each hosts as pad, host}
						{@const jobs = cpus.filter((s) => s.pad === pad)}
						{@const linked = routes.some((m) => pins[m.index] === host || pins[m.index] === 2)}
						{@const station = activity?.hosts[pad]}
						<div class="host" data-offline={station?.offline || undefined}
							class:refused={station?.refused} class:returning={station?.returning}>
							<div class="links">
								{#each routes as m}
									{@const state = pins[m.index]}
									{@const live = state === host || state === 2}
									{@const signal = activity?.sockets[m.index]}
									<button
										class="route"
										class:live
										class:sending={signal?.destinations.includes(pad)}
										class:refused={live && signal?.blocked}
										data-module-pad={m.pad}
										data-route={m.input}
										data-host={m.parts[host]}
										aria-label={card.sockets[m.index].title + ' to ' + card.pads[pad].name}
										aria-pressed={live}
										aria-disabled={state === host}
										title={card.sockets[m.index].help}
										onclick={() => route(m, host)}
									>
										{#if host === 0}<span>{card.sockets[m.index].title}</span>{/if}
										{#if m.input === 'blueprint'}
											<i class="print" style={crop(ghosts[0])} aria-hidden="true"></i>
										{:else}
											<i class="box" aria-hidden="true"></i>
										{/if}
										<b aria-hidden="true">{live && signal?.blocked ? '×' : live ? '✓' : '+'}</b>
									</button>
								{/each}
							</div>
							<span class="lead" class:closed={!linked} aria-hidden="true"></span>
							<strong title={card.pads[pad].name + (station?.offline ? ' · Offline' : station?.refused ? ' · Unsupported' : '')}>{routes[0].parts[host]}</strong>
							<div class="processors">
								{#each jobs as m}
									{@render bay(m)}
								{/each}
							</div>
							<span class="lead outbound" aria-hidden="true"></span>
							<i class="ticket" class:stopped={!linked} aria-hidden="true"></i>
						</div>
					{/each}
				</div>
			{/if}
			<div class="kit">
				<div class="caption">
					<strong>Node.js{#if cpuLease} · <span class:excess={!passes(cpuLease)}>CPU {cpuLease.value}/{cpuLease.target}</span>{/if}</strong>
					<span role="status">{notice || (picked ? (picked.id === 'cpu/0' ? 'Clear a socket' : 'Fit ' + picked.name) : target ? card.sockets[target.index].title : '')}</span>
				</div>
				<div class="tools">
					{#each rack as piece, i}
						{@const fits = target && position(target, piece) >= 0}
						<button
							class="part"
							draggable="true"
							data-module-part={piece.name}
							class:available={fits}
							class:dim={target && !fits}
							class:gate={gate && position(gate, piece) === 0}
							title={piece.name + ' · ' + (i + 1)}
							aria-keyshortcuts={String(i + 1)}
							aria-pressed={picked?.id === piece.id}
							onmouseenter={() => (hint = piece)}
							onmouseleave={() => (hint = undefined)}
							onfocus={() => (hint = piece)}
							onblur={() => (hint = undefined)}
							onclick={() => select(piece)}
							ondragstart={(e) => lift(e, piece)}
							ondragend={reset}
						>
							{@render chip(piece, true)}
							<span>{piece.name}</span>
						</button>
					{/each}
				</div>
			</div>
		</div>
	</section>
{/if}

<style>
	.deck {
		container-type: inline-size;
		font: var(--game-label);
		background: var(--lunar-inset);
		border-block: 2px solid var(--lunar-edge);
	}
	.workbench, .path, .exit, .host, .tools, .links, .processors, .caption, button {
		display: flex;
		align-items: center;
	}
	.workbench {
		justify-content: center;
		gap: 28px;
		padding: 6px 12px;
	}
	.circuit {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20px auto;
		row-gap: 5px;
		flex: 1;
		max-width: 360px;
	}
	.path { grid-column: 1; }
	.join {
		grid-column: 2;
		grid-row: 1 / 3;
		height: 50%;
		align-self: center;
		border: 2px solid var(--lunar-rim);
		border-left: none;
	}
	.exit {
		grid-column: 3;
		grid-row: 1 / 3;
	}
	.outlet { position: relative; }
	.outlet > span, .route > span {
		position: absolute;
		bottom: calc(100% + 3px);
		color: var(--lunar-muted);
		font: var(--game-label);
		white-space: nowrap;
		width: 100%;
		text-align: center;
	}
	.stopped, .dim { opacity: .45; }
	.lead {
		height: 2px;
		background: var(--lunar-rim);
		color: var(--lunar-cyan);
		min-width: 22px;
		flex: 1;
		position: relative;
	}
	.lead::after {
		content: '';
		position: absolute;
		right: 1px;
		top: -4px;
		border: 5px solid transparent;
		border-left-color: currentColor;
		border-right: none;
	}
	.outbound { flex: 0 0 22px; }
	.closed { color: var(--lunar-coral); background: transparent; }
	.closed::after {
		content: '×';
		top: -9px;
		right: 4px;
		border: none;
	}
	.tools, .processors, .links { gap: 5px; }
	.kit { border-left: 1px solid var(--lunar-track); padding-left: 26px; }
	.caption {
		justify-content: space-between;
		color: var(--lunar-muted);
		margin-bottom: 5px;
		gap: 8px;
	}
	strong { color: var(--lunar-light); font-weight: 400; white-space: nowrap; }
	.caption span { text-align: right; color: var(--lunar-mint); }
	button {
		position: relative;
		box-sizing: border-box;
		font: inherit;
		padding: 2px 4px;
		min-height: 44px;
		justify-content: center;
		color: var(--lunar-light);
		background: var(--lunar-raised);
		border: 2px solid var(--lunar-edge);
		cursor: pointer;
		touch-action: manipulation;
	}
	button > * { pointer-events: none; }
	.part {
		flex-direction: column;
		gap: 2px;
		width: 76px;
		min-height: 58px;
		cursor: grab;
		border-top-color: var(--lunar-rim);
		border-bottom: 4px solid var(--lunar-track);
	}
	.router + .kit .part { width: 94px; }
	.part.gate { margin-left: 8px; }
	.part:active { cursor: grabbing; }
	.bay {
		width: 74px;
		background: var(--lunar-night);
		border-color: var(--lunar-track);
		border-bottom-color: var(--lunar-rim);
	}
	kbd, b {
		position: absolute;
		top: 2px;
		right: 3px;
		font: var(--game-label);
		font-size: 11px;
		color: var(--lunar-cyan);
	}
	kbd {
		min-width: 12px;
		line-height: 12px;
		background: var(--lunar-night);
		border: 1px solid var(--lunar-edge);
	}
	.bay b { right: auto; left: 3px; color: var(--lunar-mint); }
	.bay.empty { border-style: dashed; border-color: var(--lunar-rim); }
	.bay.hint { border-color: var(--lunar-cyan); }
	.vacant { font-size: 18px; line-height: 23px; color: var(--lunar-muted); }
	.router {
		display: grid;
		gap: 5px;
		padding-top: 19px;
		flex: 1;
		max-width: 420px;
	}
	.host strong { margin: 0 10px; }
	.route { width: 78px; border-bottom: 4px solid var(--lunar-track); }
	.route:not(.live) i { opacity: .65; }
	.route.live { background: #284437; border-color: #62886f; border-bottom-color: var(--lunar-mint); }
	.live b { color: var(--lunar-mint); }
	/* The socket is live only during service. The corner on a receipt stays
	   separate so stepping a completed job never suggests more CPU work. */
	.bay[data-working], .route.sending {
		background: #234650;
		border-color: #8fd8ec;
		border-bottom-color: #d0f0f4;
	}
	.bay[data-selected]::after {
		content: '';
		position: absolute;
		left: 2px;
		bottom: 2px;
		width: 8px;
		height: 8px;
		border-left: 3px solid var(--lunar-light);
		border-bottom: 3px solid var(--lunar-light);
	}
	.bay[data-selected]:not([data-working]) { border-color: var(--lunar-sand); }
	.pile {
		position: absolute;
		left: 0;
		bottom: 1px;
		display: flex;
		flex-direction: column-reverse;
		color: #ddd6ad;
	}
	.pile i {
		width: calc(20 * var(--art-unit));
		height: calc(17 * var(--art-unit));
		margin-top: calc(-9 * var(--art-unit));
		background-position-y: calc(-308 * var(--art-unit));
	}
	.bay[data-queued] .chip { left: calc(3 * var(--art-unit)); }
	.lit .lead, .host:has(.sending) .lead:not(.outbound) {
		background: #8fd8ec;
		color: #8fd8ec;
	}
	.returning .outbound, .exit.lit .lead:last-of-type {
		background: var(--lunar-mint);
		color: var(--lunar-mint);
	}
	.ticket { opacity: .55; }
	.returning .ticket, .lit .ticket { opacity: 1; }
	.host strong { position: relative; }
	.host[data-offline] .processors, .host[data-offline] .ticket { opacity: .42; }
	.host[data-offline] .lead { background: transparent; color: var(--lunar-coral); }
	.host[data-offline] strong, .host.refused strong, .caption .excess {
		color: var(--lunar-coral);
	}
	.host[data-offline] strong::after, .host.refused strong::after {
		content: '×';
		position: absolute;
		top: 100%;
		left: 0;
		color: var(--lunar-coral);
	}
	.host.refused .processors { outline: 2px solid var(--lunar-coral); }
	button.refused, .route.live.refused {
		border-color: var(--lunar-coral);
		background: #47292b;
	}
	.route.refused b, .exit.refused .closed { color: var(--lunar-coral); }
	button.available { border-color: var(--lunar-mint); background: #21383a; }
	button[aria-pressed='true']:not(.route) { border-color: var(--lunar-light); background: #355664; }
	button:hover, button:focus-visible { outline: 2px solid var(--lunar-cyan); outline-offset: 0; }
	i {
		flex: none;
		display: block;
		position: relative;
		background: url(/machines/pallet-yard.png) no-repeat;
		background-size: calc(288 * var(--art-unit)) auto;
		image-rendering: pixelated;
	}
	.chip {
		background-image: url(/machines/pallet-switchbank.png);
		background-size: calc(192 * var(--art-unit)) auto;
	}
	.print {
		background-image: url(/machines/pallet-parts.png);
		background-size: calc(128 * var(--art-unit)) auto;
	}
	.tray, .box, .ticket {
		width: calc(36 * var(--art-unit));
		height: calc(36 * var(--art-unit));
		background-position: calc(-4 * var(--art-unit)) calc(-260 * var(--art-unit));
	}
	.box, .tray.loaded::before {
		background-position: calc(-4 * var(--art-unit)) calc(-224 * var(--art-unit));
	}
	.tray.loaded::before {
		content: '';
		position: absolute;
		inset: 0;
		top: calc(-8 * var(--art-unit));
		background-image: inherit;
		background-repeat: no-repeat;
		background-size: inherit;
	}
	.ticket {
		width: calc(16 * var(--art-unit));
		height: calc(22 * var(--art-unit));
		background-position: calc(-67 * var(--art-unit)) calc(-339 * var(--art-unit));
	}
	.box {
		height: calc(24 * var(--art-unit));
		background-position-y: calc(-235 * var(--art-unit));
	}
	@container (max-width: 815px) {
		.workbench { flex-direction: column; gap: 4px; padding: 5px 4px; }
		.kit, .router, .circuit { width: 100%; }
		.kit { max-width: 420px; padding-left: 0; border-left: none; }
		.tools button { flex: 1; }
	}
	@container (max-width: 460px) {
		.workbench { font-size: 11px; }
		.host strong { margin: 0 6px; }
		.caption { margin-bottom: 3px; }
		kbd, b { right: 1px; font-size: 10px; }
		kbd { min-width: 10px; line-height: 10px; }
		.bay { width: 17cqi; }
		.route { width: 17.5cqi; }
		.route > span { font-size: 11px; }
		.router { padding-top: 16px; }
		.processors, .links, .tools { gap: 3px; }
		.lead { min-width: 12px; }
		.outbound { flex-basis: 12px; }
		.part { min-height: 51px; }
		.part.gate { margin-left: 3px; }
	}
	@container (max-width: 355px) {
		.route > span, .caption { font-size: 10px; }
		.host strong { margin-inline: 4px; }
		.processors .bay { width: 16cqi; }
	}
</style>
