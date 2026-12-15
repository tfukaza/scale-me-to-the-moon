<script lang="ts">
	import type { OrderCard, Socket } from './types';
	import bank from './switchbank.json';
	import { ghosts } from './parts.json';

	let {
		card,
		pins,
		place,
	}: {
		card: OrderCard;
		pins: readonly number[];
		place: (index: number, value: number) => void;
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
	const occupied = $derived(cpus.filter((s) => pins[s.index] > 0).length);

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
	let picked = $state.raw<Part>();
	let target = $state.raw<Mount>();
	let notice = $state('');
	const token = 'application/x-moon-module';
	function reset() {
		picked = target = undefined;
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
		if (target && position(target, p) >= 0) return install(target, p);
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
			notice = 'Connect the other host first';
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
	}}
/>

{#snippet chip(p: Part)}
	{#if p.id === 'cpu/0'}
		<span class="vacant" aria-hidden="true">+</span>
	{:else}
		<i class="chip" style={crop(bank[p.face][0])} aria-hidden="true"></i>
	{/if}
	<span>{p.name}</span>
{/snippet}

{#snippet bay(m: Mount)}
	{@const mounted = part(m, pins[m.index])}
	{@const fits = picked && position(m, picked) >= 0}
	<button
		class="bay"
		class:available={fits}
		class:empty={mounted.id === 'cpu/0'}
		data-module-pad={m.pad}
		data-module-slot={m.index}
		aria-pressed={target?.index === m.index}
		aria-label={card.pads[m.pad].name + ' · ' + card.sockets[m.index].title + ' · ' + mounted.name}
		title={card.sockets[m.index].help}
		onclick={() => choose(m)}
		ondragover={(e) => {
			if (fits) e.preventDefault();
		}}
		ondrop={(e) => {
			e.preventDefault();
			if (picked && e.dataTransfer?.getData(token) === picked.id) install(m, picked);
		}}
	>
		{@render chip(mounted)}
	</button>
{/snippet}

{#if sockets.length}
	<section aria-label="Node.js modules" class="deck">
		<div class="workbench">
			{#if gate}
				<div class="circuit">
					{#each paths as m}
						{@const loaded = m.input === 'loaded'}
						<div class="path">
							<span class="source">
								<i aria-hidden="true" class="tray" class:loaded></i>
								{loaded ? 'Loaded' : 'Empty'}
							</span>
							<span class="lead" aria-hidden="true"></span>
							{@render bay(m)}
						</div>
					{/each}
					<div class="join" aria-hidden="true"></div>
					<div class="exit">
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
						<div class="host">
							<div class="links">
								{#each routes as m}
									{@const state = pins[m.index]}
									{@const live = state === host || state === 2}
									<button
										class="route"
										class:live
										data-module-pad={m.pad}
										data-route={m.input}
										data-host={m.parts[host]}
										aria-label={card.sockets[m.index].title + ' to ' + card.pads[pad].name}
										aria-pressed={live}
										aria-disabled={state === host}
										title={card.sockets[m.index].help}
										onclick={() => route(m, host)}
									>
										{#if m.input === 'blueprint'}
											<i class="print" style={crop(ghosts[0])} aria-hidden="true"></i>
										{:else}
											<i class="box" aria-hidden="true"></i>
										{/if}
										<span>{card.sockets[m.index].title}</span>
										<b aria-hidden="true">{live ? '✓' : '+'}</b>
									</button>
								{/each}
							</div>
							<span class="lead" aria-hidden="true"></span>
							<span class="label">
								<span>{card.pads[pad].name}</span>
								<b>{routes[0].parts[host]}</b>
							</span>
							<div class="processors">
								{#each jobs as m}
									{@render bay(m)}
								{/each}
							</div>
							<span class="lead outbound" aria-hidden="true"></span>
							<i class="ticket" aria-hidden="true"></i>
						</div>
					{/each}
				</div>
			{/if}
			<div class="kit">
				<div class="caption">
					<strong
						>{hosts.length
							? 'Node.js · ' + occupied + (occupied === 1 ? ' CPU' : ' CPUs')
							: 'Node.js'}</strong
					>
					<span role="status"
						>{notice ||
							(picked ? 'Fit to a lit socket' : target ? 'Choose a lit part' : 'Drag or tap a part')}</span
					>
				</div>
				<div class="tools">
					{#each rack as piece}
						<button
							class="part"
							draggable="true"
							data-module-part={piece.name}
							class:available={target && position(target, piece) >= 0}
							title={piece.name}
							aria-pressed={picked?.id === piece.id}
							onclick={() => select(piece)}
							ondragstart={(e) => lift(e, piece)}
							ondragend={reset}
						>
							{@render chip(piece)}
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
	.workbench,
	.path,
	.exit,
	.host,
	.source,
	.tools,
	.links,
	.processors,
	.caption,
	button {
		display: flex;
		align-items: center;
	}
	.workbench {
		padding: 7px 12px;
		justify-content: center;
		gap: 24px;
	}
	.circuit {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18px auto;
		row-gap: 6px;
		flex: 1;
		max-width: 520px;
	}
	.path {
		grid-column: 1;
	}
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
	.outlet {
		position: relative;
	}
	.outlet > span {
		position: absolute;
		bottom: calc(100% + 2px);
		width: 100%;
		color: var(--lunar-muted);
		text-align: center;
	}
	.stopped {
		opacity: 0.35;
	}
	.source {
		gap: 5px;
		width: calc(36 * var(--art-unit) + 58px);
	}
	.lead {
		height: 2px;
		background: var(--lunar-rim);
		color: var(--lunar-cyan);
		min-width: 16px;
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
	.outbound {
		flex: 0 0 16px;
	}
	.closed {
		color: var(--lunar-coral);
		background: transparent;
	}
	.closed::after {
		content: '×';
		top: -9px;
		right: 4px;
		border: none;
	}
	.tools,
	.processors,
	.links {
		gap: 5px;
	}
	.kit {
		border-left: 1px solid var(--lunar-track);
		padding-left: 20px;
	}
	.caption {
		justify-content: space-between;
		color: var(--lunar-muted);
		margin-bottom: 5px;
		gap: 12px;
	}
	strong {
		color: var(--lunar-light);
		font-weight: 400;
		white-space: nowrap;
	}
	.caption span {
		text-align: right;
	}
	button {
		box-sizing: border-box;
		font: inherit;
		padding: 3px 6px;
		height: 42px;
		gap: 5px;
		justify-content: center;
		color: var(--lunar-light);
		background: var(--lunar-raised);
		border: 2px solid var(--lunar-edge);
		cursor: pointer;
		touch-action: manipulation;
	}
	.part {
		cursor: grab;
	}
	.part:active {
		cursor: grabbing;
	}
	.bay {
		background: var(--lunar-night);
		width: 104px;
		border-color: var(--lunar-rim);
	}
	.bay.empty {
		border-style: dashed;
	}
	.vacant {
		color: var(--lunar-muted);
		width: calc(21 * var(--art-unit));
	}
	.router {
		display: grid;
		gap: 6px;
		flex: 1;
		max-width: 680px;
	}
	.label {
		margin: 0 9px;
		white-space: nowrap;
	}
	.label b {
		display: none;
	}
	.route {
		color: var(--lunar-muted);
		font-size: 12px;
	}
	.route.live {
		background: #284437;
		border-color: #62886f;
	}
	b {
		display: inline-block;
		width: 13px;
		font-weight: 400;
	}
	.live b {
		color: var(--lunar-mint);
	}
	.processors .bay {
		width: 118px;
	}
	button.available {
		border-color: var(--lunar-mint);
	}
	button[aria-pressed='true']:not(.route) {
		border-color: var(--lunar-light);
		background: #355664;
	}
	button:hover,
	button:focus-visible {
		outline: 2px solid var(--lunar-cyan);
		outline-offset: 0;
	}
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
	.tray,
	.box,
	.ticket {
		width: calc(36 * var(--art-unit));
		height: calc(36 * var(--art-unit));
		background-position: calc(-4 * var(--art-unit)) calc(-260 * var(--art-unit));
	}
	.box,
	.tray.loaded::before {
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
		background-position: calc(-67 * var(--art-unit)) calc(-332 * var(--art-unit));
	}
	.box {
		height: calc(24 * var(--art-unit));
		background-position-y: calc(-235 * var(--art-unit));
	}
	@container (min-width: 926px) and (max-width: 1090px) {
		.workbench {
			padding-inline: 5px;
			gap: 10px;
		}
		.kit {
			padding-left: 9px;
		}
		button {
			padding: 3px;
			font-size: 12px;
		}
		.route {
			gap: 2px;
		}
		.processors .bay {
			width: 103px;
		}
	}
	@container (max-width: 925px) {
		.workbench {
			flex-direction: column;
			gap: 6px;
		}
		.kit,
		.router,
		.circuit {
			width: 100%;
		}
		.kit {
			max-width: 600px;
			padding-left: 0;
			border-left: none;
		}
		.tools button {
			flex: 1;
		}
	}
	@container (max-width: 680px) {
		.workbench {
			padding: 6px 3px;
			font-size: 11px;
		}
		.bay {
			width: 81px;
		}
		.source {
			gap: 0;
			width: calc(36 * var(--art-unit) + 46px);
		}
		.circuit {
			grid-template-columns: minmax(0, 1fr) 9px auto;
		}
		.lead {
			min-width: 11px;
		}
		.tools,
		.processors,
		.links {
			gap: 3px;
		}
		.processors .bay,
		.outlet .bay,
		.route,
		.tools .part {
			flex-direction: column;
			padding: 2px;
			height: 49px;
			gap: 1px;
			font-size: 11px;
		}
		.label {
			white-space: normal;
			width: 45px;
			margin: 0 3px;
			text-align: center;
		}
		.outbound {
			flex-basis: 12px;
		}
		.processors .bay {
			width: 72px;
		}
		.route {
			position: relative;
			width: 62px;
		}
		.route b {
			position: absolute;
			top: 0;
			right: 0;
		}
	}
	@container (max-width: 382px) {
		.label {
			width: 16px;
		}
		.label span {
			display: none;
		}
		.label b {
			display: block;
		}
	}
	@container (max-width: 350px) {
		.processors .bay {
			width: 64px;
			font-size: 10px;
		}
		.route {
			width: 53px;
			font-size: 10px;
		}
		.label {
			margin-inline: 2px;
		}
		.caption {
			gap: 3px;
			font-size: 10px;
		}
		.host .outbound {
			flex-basis: 10px;
		}
		.bay {
			width: 72px;
		}
		button {
			padding-inline: 1px;
			gap: 2px;
		}
	}
</style>
