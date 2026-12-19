<script lang="ts">
	import { projectionSize } from './screening-booth';
	import { onMount } from 'svelte';
	import type { YardArt } from '../scene';
	import { alignedSpan, pixelDensity } from '../../factory/pixel-density';
	import { clusterDeck, part } from './cluster-deck';
	import { kitLabel, type AssemblyWindow } from './assembly-trace';
	import { filmPod } from './pod-rack';
	import { tryFit, type Detent, type PodPreview } from './pod-gauge';
	import PodGaugeTargets from './PodGaugeTargets.svelte';
	import PodTargets from './PodTargets.svelte';
	import AssemblyTrip from './AssemblyTrip.svelte';
	import QueueSelector from './QueueSelector.svelte';
	import LeaseTape from './LeaseTape.svelte';
	import type { ReadWindow } from './read-trace';
	import type { Receipt } from './types';
	import ReadTrip from './ReadTrip.svelte';
	import type { Playback } from './playback';

	let { play, art, time, seek, reduced = false, onindex, onalign, onwatch, onservice, focus, readFocus, onreader, previous }: {
		play: Playback;
		art?: YardArt;
		time: number;
		reduced?: boolean;
		seek: (time: number) => void;
		onindex: (slot: number, index: number) => void;
		onalign: (deck: HTMLCanvasElement, pitch: number) => void;
		onwatch: (window: AssemblyWindow) => void;
		onservice: () => void;
		focus?: AssemblyWindow;
		previous?: Receipt;
		readFocus?: ReadWindow;
		onreader: (window: ReadWindow) => void;
	} = $props();

	let stacked = $state(false);
	const model = $derived(clusterDeck(play, stacked));
	const card = $derived(play.shift.card);
	const { w, h } = $derived(model.bounds);
	const room = $derived(model.room);
	const line = $derived(play.assembly);
	const proof = $derived.by(() => { void time; void focus; return line?.replayFilm; });
	const stamped = $derived(model.panelSeats?.find(s => s.ordinal === 1));
	const screened = $derived.by(() => { void time; return line?.screened; });
	function project() {
		const window = line?.project(play.pace);
		if (window) onwatch(window);
	}
	const app = $derived(card.pads[model.template].name);
	let canvas = $state<HTMLCanvasElement>()!;
	let field: HTMLDivElement;
	let surface: HTMLDivElement;
	let tiny = $state(false);
	let ghost = $state.raw<PodPreview>();
	let second = $state(false);
	let precise = $state(false);
	let inspected = $state<{ pad: number; slot: number }>();
	let hover = $state.raw<{ pad: number; slot: number }>();
	function pointStamp(choice?: Detent) {
		hover = choice ? { pad: model.template, slot: model.request!.cells.findIndex(c => c.slot === choice.count - 1) } : undefined;
	}
	const pins = $derived(ghost?.pins ?? play.pins);
	const renderer = $derived(canvas && art && model.renderer(canvas.getContext('2d')!, art));
	const switches = $derived(card.sockets.map((socket, index) => ({
		socket, index, key: Object.keys(part(socket, 0))[0],
		second: model.panelSeats ? !socket.podControl : socket.pad !== model.template,
	})));
	const policy = $derived.by(() => {
		const settings: Record<string, unknown> = {};
		for (const { index, socket } of switches) Object.assign(settings, part(socket, pins[index]));
		return settings;
	});

	// The workbench only needs switches without a physical control on
	// this particular deck. The optional button bank also supports keyboard
	// and touch users who prefer discrete choices to the stamp gesture.
	const exposed = $derived(switches.filter(({ key }) =>
		key === 'max' ? policy.autoscale :
			(key === 'from' || key === 'until') ? policy.start === 'scheduled' : true));
	const rental = $derived(model.request?.axis === 'minimum' &&
		['start', 'from', 'until'].every(k => switches.some(s => s.key === k)));
	const readers = $derived(play.reads && !play.reads.mixed ? play.reads : undefined);
	const unrouted = $derived(time && readers?.unrouted);
	const governor = $derived(model.levers.find(l => l.key === 'autoscale'));
	const ceiling = $derived(governor && exposed.find(s => s.key === 'max'));
	const shortcut = $derived(exposed.filter(({ socket, index, key }) =>
		(!rental || !['start', 'from', 'until'].includes(key)) &&
		!model.levers.some(l => l.index === index) && index !== ceiling?.index &&
		index !== model.request?.index && index !== model.size?.index &&
		!model.panelSeats?.some(s => s.slot === index) &&
		!model.hosts.some(h => h.tap?.index === index || h.seats?.some(s => s.slot === index))));
	// The two rows mirror the physical detents. A stamp on a small screen
	// can be less than a finger-width away from its neighbour.
	const dials = $derived(model.request && model.size && model.peer < 0 && !shortcut.length
		? [switches[model.request.index], switches[model.size.index]] : undefined);
	function option(index: number, value: number) {
		return card.sockets[index].options[value];
	}

	// The same replay feeds both views. Read placements at its cursor,
	// including exact seeks and the unscheduled first frame of an edit.
	function controller(pad: number, at: number) {
		return ghost?.templates[pad] ?? (at ? play.stations[pad].pods :
			play.receipt.fitted?.[pad].controller?.[0]);
	}
	function placement(pad: number, at: number) {
		return ghost?.hosts[pad]?.reservation ?? (at ? play.stations[pad].reservation :
			play.receipt.fitted?.[pad].host?.placements[0]);
	}
	const pods = $derived(controller(model.template, time));
	const peer = $derived(model.peer < 0 ? undefined : controller(model.peer, time));
	const detail = $derived.by(() => {
		if (!inspected) return;
		const { pad, slot } = inspected;
		const state = placement(pad, time);
		const host = model.hosts.find(h => h.pad === pad);
		if (state && host) return host.rack.describe(state, slot, time);
	});
	const wanted = $derived(model.request ? model.request.stops[pins[model.request.index]] : 0);
	const depth = $derived.by(() => {
		void time;
		return model.broker?.line.depth;
	});
	// App workers can occupy the adjacent rack at the same instant.
	// Count only real service on the rack with the hardware dial.
	const workPad = $derived(model.hosts.find(h => h.seats)?.pad ?? model.hosts[0].pad);
	const working = $derived.by(() => {
		void time;
		return play.stations[workPad].worker?.busy ?? 0;
	});
	const shipped = $derived.by(() => {
		void time;
		return play.assembly?.completed;
	});
	const moving = $derived.by(() => {
		void time;
		return play.assembly?.moving ?? 0;
	});
	$effect(() => {
		void card;
		second = false;
		hover = undefined;
		ghost = undefined;
		inspected = undefined;
	});
	function preview(choice?: Detent) {
		if (choice && time > 0 && time < play.receipt.duration) seek(time);
		ghost = choice ? tryFit(play, choice, time === play.receipt.duration ? 0 : time, model.camera, model.bases) : undefined;
	}
	function choose(index: number, value: number) {
		ghost = undefined;
		inspected = undefined;
		if (value !== play.pins[index]) onindex(index, value);
	}
	function inspect(pad: number, slot: number) {
		if (room && line) {
			const pod = placement(pad, time)?.pods.find(p => p.offset === slot);
			const step = pod && play.stations[pad].worker?.slots[pod.slot];
			const job = step && line.owner(step);
			if (job) {
				inspected = undefined;
				return onwatch(line.inspect(job, time));
			}
		}
		const contact = readers?.atCell(pad, slot, time);
		if (contact) {
			inspected = undefined;
			return onreader(contact);
		}
		if (time > 0 && time < play.receipt.duration) seek(time);
		inspected = inspected?.pad === pad && inspected.slot === slot ? undefined : { pad, slot };
	}

	onMount(() => {
		const viewport = field.closest('main');
		function align() {
			const dpr = devicePixelRatio || 1;
			// Stack the same pair of racks on a short, narrow apron instead of
			// squeezing only the crane or clipping the controller's key.
			stacked = !!room && surface.parentElement!.clientWidth < projectionSize(false).playable - 48;
			const pitch = Math.max(1, Math.round(surface.getBoundingClientRect().width / w * dpr)) / dpr;
			tiny = pitch < 0.74;
			const width = alignedSpan(w, pitch), height = alignedSpan(h, pitch);
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
				renderer?.(time, reduced, ghost, hover ?? inspected);
			}
			canvas.style.width = width * pitch + 'px';
			canvas.style.height = height * pitch + 'px';
			surface.style.left = surface.style.top = '';
			const bounds = surface.getBoundingClientRect();
			const step = alignedSpan(1, dpr);
			const snap = (n: number) => Math.round(n / step) * step - n;
			surface.style.left = snap(bounds.x + scrollX) + 'px';
			surface.style.top = snap(bounds.y + scrollY + (viewport?.scrollTop ?? 0)) + 'px';
			onalign(canvas, pitch);
		}
		const observer = new ResizeObserver(align);
		observer.observe(field);
		observer.observe(surface);
		// The running brief can move the deck without changing its size.
		const header = viewport?.querySelector('.brief')?.parentElement;
		if (header) observer.observe(header);
		window.addEventListener('resize', align);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', align);
		};
	});
	$effect(() => {
		// A different kit can be selected without moving the replay clock.
		void focus;
		void readFocus;
		renderer?.(time, reduced, ghost, hover ?? inspected);
	});
</script>

<div class="cluster" class:cinema={!!room} class:stacked={room?.compact} class:fed={!!model.rail && !dials} class:press={!!dials} class:rental use:pixelDensity>
	<div class="bench" bind:this={field}>
		<div class="viewport">
			<div class="surface" class:tiny bind:this={surface} style:--width={w} style:--height={h} style:--playable={room?.playable ?? (model.size || peer ? w : w - 36)}>
				<canvas bind:this={canvas} width={w} height={h} aria-hidden="true"></canvas>
				{#if room && line}
					<button class="screen" disabled={!proof}
						aria-label={proof ? 'Project ' + kitLabel(proof) : 'Waiting for film'}
						style:left={room.screen.x / w * 100 + '%'} style:top={(room.screen.y - 86) / h * 100 + '%'}
						onclick={project}>
						<span>{proof ? '▶ ' : ''}Films {screened}/{line.films}</span>
					</button>
				{/if}
				{#if model.rail}
					<div class="tag broker" style:left={room ? room.inlet.x / w * 100 + '%' : model.rail.rows[0].rail.x / w * 100 + '%'} style:top="0%">RabbitMQ · {depth}<span>{' waiting'}</span></div>
					{#if play.assembly}
						<QueueSelector {play} {time} {onwatch} {canvas} {model} />
					{/if}
				{/if}
				{#if model.request}
					<PodGaugeTargets gauge={model.request} pin={pins[model.request.index]} place={choose} {preview} onpoint={pointStamp} />
				{:else if model.panelSeats}
					<PodTargets seats={model.panelSeats} {pins} sockets={card.sockets} place={choose} legends={!!room} />
					{#if room && stamped}
						{@const slot = stamped.slot}
						<button class="stamp-count" title="Drag across the sockets to set parallel Pods"
							style:left={(room.motor.x - 32) / w * 100 + '%'} style:top={(room.motor.y + 40) / h * 100 + '%'}
							onclick={() => choose(slot, (pins[slot] + 1) % card.sockets[slot].options.length)}>
							Pods × {card.sockets[slot].options[pins[slot]]} ↻
						</button>
					{/if}
				{/if}
				{#each model.levers as lever}
					{@const i = lever.index}
					{@const next = 1 - pins[i]}
					{@const label = card.sockets[i].title}
					<button class="lever" title={card.sockets[i].help} data-policy={i}
						style:left={lever.x / w * 100 + '%'} style:top={lever.y / h * 100 + '%'}
						aria-label={label + ' · ' + option(i, pins[i]) + ' → ' + option(i, next)}
						onclick={() => choose(i, next)}>
						<span>{option(i, pins[i])} ↻</span>
					</button>
				{/each}
				{#if governor && ceiling}
					{@const i = ceiling.index}
					{@const next = (pins[i] + 1) % ceiling.socket.options.length}
					<button class="cap" title={ceiling.socket.help} data-policy={i}
						style:left={governor.x / w * 100 + '%'} style:top={(governor.y + 20) / h * 100 + '%'}
						aria-label={ceiling.socket.title + ' · ' + option(i, pins[i]) + ' → ' + option(i, next)}
						onclick={() => choose(i, next)}>
						<span>Max {option(i, pins[i])} ↻</span>
					</button>
				{/if}
				<div class="tag" class:controller={!!room} style:left={room ? (room.motor.x + (room.compact ? -40 : 14)) / w * 100 + '%' : model.levers.length ? '50%' : dials ? '16%' : peer ? '19%' : model.rail ? '82%' : model.size ? '65%' : '18%'} style:top={room ? Math.max(0, room.motor.y - (room.compact ? 112 : 130)) / h * 100 + '%' : model.levers.length ? '51%' : dials ? '55%' : peer ? '58%' : model.rail ? '5%' : '12%'}>
					{app}{#if !room}<small>{#if governor}
						{#if pods && pods.desired !== wanted}{wanted} → {pods.desired} Pods
						{:else}{wanted} base {wanted === 1 ? 'Pod' : 'Pods'}{/if}
					{:else}{pods?.desired ?? wanted} requested{/if}</small>
					{#if pods?.blocked?.by === 'taint'}<small class="warning">Key required</small>{/if}
					{/if}
					{#if model.size && !dials}
						{@const units = model.size.stops[pins[model.size.index]]}
						<small>{units} {units === 1 ? 'slot' : 'slots'} / Pod</small>
					{/if}
				</div>
				{#if peer}
					<div class="tag" class:warning={peer.pending} style:left="75%" style:top="6%">
						{card.pads[model.peer].name}<small>{peer.desired} requested · {peer.pending} pending</small>
					</div>
				{/if}
				{#each model.hosts as host}
					{@const slot = placement(host.pad, time)}
					{@const tap = host.tap}
					{@const traffic = readers?.hosts.get(host.pad)}
					{@const routed = time && traffic?.routed}
					{@const lost = time && traffic?.lost}
					{#if host.sizing}
						<PodGaugeTargets gauge={host.sizing} pin={pins[host.sizing.index]} place={choose} {preview} />
					{:else if slot}
						{#each host.rack.slots as cell}
							<button class="contact" class:pressHead={room && slot.pods.some(p => filmPod(p, cell.slot))}
								aria-label={'Inspect ' + host.name + ' slot ' + (cell.slot + 1)}
								aria-pressed={inspected?.pad === host.pad && inspected.slot === cell.slot}
								style:left={cell.x / w * 100 + '%'} style:top={cell.y / h * 100 + '%'}
								style:width={2 * host.rack.radius / w * 100 + '%'}
								onfocus={e => { if (e.currentTarget.matches(':focus-visible')) hover = { pad: host.pad, slot: cell.slot }; }}
								onblur={() => hover = undefined}
								onpointerenter={e => { if (e.pointerType === 'mouse') hover = { pad: host.pad, slot: cell.slot }; }}
								onpointerleave={() => hover = undefined}
								onclick={() => inspect(host.pad, cell.slot)}></button>
						{/each}
					{/if}
					{#if host.seats}
						<PodTargets seats={host.seats} {pins} sockets={card.sockets} place={choose} legends={!!room} />
					{/if}
					{#if tap && tap.index >= 0}
						<button class="breaker" title={tap.title} aria-label={tap.title}
							style:left={tap.x / w * 100 + '%'} style:top={tap.y / h * 100 + '%'}
							style:width={tap.width / w * 100 + '%'} style:height={tap.height / h * 100 + '%'}
							onclick={() => choose(tap.index, tap.next)}></button>
					{/if}
					{@const late = time >= play.receipt.duration && play.stations[host.pad].worker?.active?.attempt}
					<div class="tag host" class:apps={room && !host.seats} class:warning={slot?.phase === 'offline' || slot?.waiting || late}
						style:left={model.size ? '25%' : host.center.x / w * 100 + '%'} style:top={room ? (host.center.y + (host.seats ? 86 : 65)) / h * 100 + '%' : model.size ? '82%' : '85%'}>
						{host.name} · {slot?.used ?? 0}/{host.host.capacity} {room ? 'assigned' : 'slots'}
						{#if rental && tap} · {tap.zone}{tap.index >= 0 ? ' ↻' : ''}{/if}
						{#if late && late.due > time && !(dials && slot?.waiting)}
							<small>{Math.ceil(late.due - time)} ms still due</small>
						{:else if pods?.blocked?.by === 'gpu' && pods.blocked.host === host.pad}
							<small class="warning">Needs GPU</small>
						{:else if slot?.waiting}
							<small>Needs {slot.waiting.units} · {slot.waiting.free} free</small>
						{:else if slot && slot.phase !== 'ready'}
							<small>{slot.phase === 'starting' ? 'Booting' : slot.phase === 'idle' ? 'Idle' : 'Offline'}{#if routed && !ghost}{' · ' + routed + ' routed'}{/if}</small>
						{:else if slot?.draining}
							<small>{slot.draining} draining</small>
						{:else if readers && time && !ghost}
							<small>{routed ?? 0} routed{#if lost}{' · '}<span class="warning">{lost} missed</span>{/if}</small>
						{:else if tap && !rental}
							<small>Zone {tap.zone}</small>
						{:else if host.seats && !room}
							<small>{#each host.seats as seat, i}{i ? ' · ' : ''}{card.sockets[seat.slot].options[pins[seat.slot]]}{/each}</small>
						{:else if dials && host.sizing}
							{@const units = host.sizing.stops[pins[host.sizing.index]]}
							<small>{units} {units === 1 ? 'slot' : 'slots'} / Pod</small>
						{/if}
					</div>
				{/each}
			</div>
		</div>
		<section class="controls" class:grouped={!model.size} aria-label="Cluster controls">
			<div class="state">
				{#if dials}<span>Pods</span>{/if}
				<strong class:idle={room && !pods?.ready}>{peer ? app + ' · ' : room ? 'Render · ' : model.panelSeats ? 'Job · ' : ''}{pods?.ready ?? 0} ready</strong>
				{#if pods?.starting}<span>{pods.starting} starting</span>{/if}
				{#if pods?.pending}<span class="warning">{pods.pending} pending</span>{/if}
				{#if room && !ghost}<span>{working} working</span>{/if}
				{#if unrouted}<span class="warning">{unrouted} unrouted</span>{/if}
				{#if rental}{@render settings()}{/if}
			</div>
			{#if peer}
				<div class="state">
					<strong>{card.pads[model.peer].name} · {peer.ready} ready</strong>
					{#if peer.starting}<span>{peer.starting} starting</span>{/if}
					{#if peer.pending}<span class="warning">{peer.pending} pending</span>{/if}
				</div>
			{/if}
			{#if dials && model.broker}
				<div class="flow">
					<span>{shipped !== undefined ? 'Kits' : 'Jobs'}</span>
					{#if ghost}
						<span>Release to apply</span>
					{:else}
						<span>{depth} waiting</span>
						{#if moving}<span>{moving} moving</span>{/if}
						{#if !moving || working}<span>{working} working</span>{/if}
						{#if shipped !== undefined}<span>{shipped} shipped</span>{/if}
					{/if}
				</div>
			{/if}
			{#if precise || dials}
				{#if !model.size}
					<div class="options tabs">
						<button aria-pressed={!second} onclick={() => second = false}>{model.panelSeats ? 'Render' : 'Pods'}</button>
						<button aria-pressed={second} onclick={() => second = true}>{model.panelSeats ? 'Apps' : 'Hosts'}</button>
					</div>
				{/if}
				{#each dials ?? exposed as { socket, index, second: extra }}
					{@const gauge = socket.podGauge}
					{@const label = gauge?.axis === 'units' ? 'Slots per Pod' : gauge?.axis === 'copies' ? 'Request Pods' : socket.title}
					<div class="row" class:inactive={second !== extra} class:compact={!gauge && socket.options.length < 3} role="group" aria-label={dials ? label : socket.title}>
						<span>{label}</span>
						<div class="options">
							{#each socket.options as _, value}
								<button aria-pressed={pins[index] === value} title={socket.help}
									onclick={() => choose(index, value)}>
									{option(index, value)}
								</button>
							{/each}
						</div>
					</div>
				{/each}
			{:else if shortcut.length}
				<div class="levers">
					{#each shortcut as { socket, index }}
						{@const next = (pins[index] + 1) % socket.options.length}
						<button data-policy={index} title={socket.help}
							aria-label={socket.title + ' · ' + option(index, pins[index]) + ' → ' + option(index, next)}
							onclick={() => choose(index, next)}>
							<small>{socket.title}</small>
							<span>{option(index, pins[index])} ↻</span>
						</button>
					{/each}
				</div>
			{/if}
			{#if model.broker && !model.rail && !dials}
				<div class="flow">
					<span>RabbitMQ · {depth} waiting</span>
					{#if model.size}<span>{working} working</span>{/if}
				</div>
			{/if}
			{#if room && !precise && (detail || pods?.blocked)}
				<p class:warning={!detail}>{#if detail}{detail}
					{:else if pods?.blocked?.by === 'gpu'}FFmpeg needs a GPU. Tap the host chip.
					{:else if pods?.blocked?.by === 'taint'}Reserved host. The key adds a toleration to the Job.
					{:else}{pods?.reason}{/if}</p>
			{/if}
			{#if play.assembly && (!room || !precise)}
				<AssemblyTrip {play} {time} {onwatch} {onservice} {focus} {previous} recovery={!!room && !inspected} />
			{/if}
			{#if readers && !detail && !play.assembly}
				{#if !precise}<ReadTrip trace={readers} {time} {previous} focus={readFocus} {onreader} />{/if}
			{:else if !play.assembly}
			<p class:warning={!detail && !!pods?.pending}>{#if detail}
				{detail}
			{:else if model.panelSeats && pods?.pending && pods.reason}
				{#if pods.blocked?.by === 'taint'}
					{pods.reason} · This host is reserved. The Job needs a toleration.
				{:else if pods.blocked?.by === 'gpu'}
					{pods.reason} · Free CPU slots can’t run this Pod.
				{:else}{pods.reason}{/if}
			{:else if pods?.pending}
				{model.size ? 'Each waiting Pod needs its full set of slots on one host.' : 'A pending Pod needs a free slot on a ready host.'}
			{:else if peer}
				Each {card.pads[model.peer].name} Pod reserves {play.receipt.fitted?.[model.peer].fixedPods?.units} slots.
			{:else if model.size}
				Drag the stamps to request Pods. Drag across the host to size each worker.
			{:else if model.panelSeats}
				Tap a host slot to inspect its container. Readers, exports and loggers share the app host.
			{:else}
				Drag the stamps to request Pods. Tap a host’s power plug to change its zone.
			{/if}</p>
			{/if}
			{#if rental && !precise}<LeaseTape {play} {time} {seek} onindex={choose} />{/if}
			{#if !dials && !rental}{@render settings()}{/if}
			{#snippet settings()}
				<button class="precision" aria-expanded={precise} onclick={() => precise = !precise}>
					{precise ? '− Hide settings' : '+ All settings'}
				</button>
			{/snippet}
		</section>
	</div>
</div>

<style>
	.cluster { container: cluster / inline-size; color: var(--lunar-light); font: var(--game-label); }
	.bench {
		--room: calc(100dvh - 150px);
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(286px, 27%, 336px);
		align-items: center;
		gap: 10px;
		min-height: var(--room);
	}
	.viewport { container-type: inline-size; min-width: 0; overflow: clip; }
	.surface {
		--art-unit: max(var(--physical-pixel), round(down, min(3px, 100cqw / var(--playable), var(--room) / var(--height)), var(--physical-pixel)));
		width: calc(var(--art-unit) * var(--width));
		height: calc(var(--art-unit) * var(--height));
		position: relative;
		/* The short two-host layout has clear sky beyond both hosts.
		   Fit the whole rack in the long single-host layout. */
		margin-inline: calc((100cqw - var(--width) * var(--art-unit)) / 2);
	}
	canvas { display: block; position: absolute; inset: 0; image-rendering: pixelated; }
	.tag {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
		padding: 3px 6px;
		background: var(--lunar-night);
		color: var(--lunar-sand);
		pointer-events: none;
		font-size: clamp(11px, 1.7cqw, 15px);
		text-align: center;
	}
	.tag.host { color: var(--lunar-light); }
	.cinema.fed .viewport { padding-block: 14px 34px; }
	.cinema.fed .tag.broker { transform: translateX(-50%); }
	.cinema .tag.controller { padding-inline: 3px; }

	.cinema .tiny .tag.host:not(.apps) { transform: translateX(-65%); }
	.cinema .tiny .tag.apps { transform: translateX(-37%); }
	.cinema .tiny .stamp-count { transform: translateX(-72%); }
	.cinema .tiny .screen span { left: calc(50% + 63 * var(--art-unit) - 95px); }
	/* In the narrow arrangement the app rack occupies the lower left.
	   Let the render caption wrap beside it, clear of all four slots. */
	.stacked .surface .tag.host:not(.apps) {
		transform: translateX(-50%);
		width: min(44cqw, 168 * var(--art-unit));
		white-space: normal;
	}
	.stacked .tiny .screen span { left: calc(50% - 20 * var(--art-unit)); }
	@media (min-width: 1220px) and (min-height: 716px) and (max-height: 767px) {
		.cinema.fed .viewport { padding-block: 0 32px; }
		.cinema .surface { --room: calc(100dvh - 108px); }
		.cinema .tag.apps { transform: translate(-50%, -16%); }
	}
	@container (max-width: 520px) {
		.cinema .tag.broker span { display: none; }
		.cinema .tag.host { padding: 3px; }
		.cinema:not(.stacked) .tag.apps { transform: translateX(-61%); }
		.cinema .screen span { margin-top: -10px; }
	}
	.screen {
		position: absolute;
		transform: translateX(-50%);
		width: calc(100 * var(--art-unit));
		height: calc(110 * var(--art-unit));
		background: transparent;
		border: 0;
		cursor: pointer;
	}
	.screen:disabled { cursor: default; }
	.screen span, .stamp-count {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
		padding: 4px;
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-panel);
		color: var(--lunar-mint);
		font: var(--game-label);
		font-size: clamp(11px, 1.6cqw, 14px);
	}
	.screen span { top: calc(-45 * var(--art-unit)); left: 50%; }
	.screen:disabled span { color: var(--lunar-sand); border-color: transparent; background: var(--lunar-night); }
	.stamp-count { cursor: pointer; }
	.screen:enabled:hover span, .stamp-count:hover { border-color: var(--lunar-mint); }
	.fed .viewport { padding-block: 8px; }
	.fed .tag.broker { transform: translate(-50%, -20%); }
	@container (max-width: 600px) {
		.fed .tag:not(.host) { font-size: 11px; }
	}
	.tag small { display: block; font-size: .9em; }
	.surface .lever, .surface .cap {
		background: transparent; position: absolute; padding-inline: 0; padding-top: 0; border: 0;
		color: var(--lunar-light); font: var(--game-label);
		font-size: clamp(11px, 1.2cqw, 14px); cursor: pointer;
		min-width: 44px; min-height: 44px; white-space: nowrap; touch-action: manipulation;
	}
	.surface .lever {
		transform: translate(-50%, calc(-100% + 14 * var(--art-unit)));
		padding-bottom: calc(42 * var(--art-unit));
		min-width: calc(48 * var(--art-unit));
	}
	.lever span, .cap span {
		display: inline-block; padding: 4px 6px; color: var(--lunar-mint);
		border: 1px solid var(--lunar-edge); background: var(--lunar-panel);
	}
	.cap { transform: translateX(-50%); }
	.lever:hover span, .cap:hover span { border-color: var(--lunar-mint); }
	.breaker { position: absolute; padding: 0; background: transparent; border: 0; }
	.breaker:hover, .breaker:focus-visible { outline: 1px solid var(--lunar-mint); }
	.contact {
		position: absolute;
		transform: translate(-50%, -50%);
		aspect-ratio: 12 / 7;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
	}
	/* The spool rises above the socket. Leave adjacent machines exposed
	   by limiting the extension to one column pitch on the rack. */
	.contact.pressHead {
		aspect-ratio: auto;
		height: calc(64 * var(--art-unit));
		transform: translate(-50%, -72%);
		clip-path: polygon(25% 0, 75% 0, 75% 58%, 100% 72%, 50% 100%, 0 72%, 25% 58%);
	}
	.controls {
		display: grid;
		gap: 9px;
		padding: 12px;
		background: var(--lunar-inset);
		border: 1px solid var(--lunar-edge);
	}
	.state, .flow { display: flex; gap: 9px; align-items: center; justify-content: space-between; }
	.state { padding-bottom: 8px; border-bottom: 1px solid var(--lunar-edge); color: var(--lunar-sand); }
	.state strong { color: var(--lunar-mint); font-weight: normal; }
	.state strong.idle { color: var(--lunar-muted); }
	.warning, .tag.warning { color: #ffbf88; }
	.flow { color: var(--lunar-sand); font-size: 12px; }
	.row { display: grid; gap: 4px; }
	.row.compact { align-items: center; grid-template-columns: 32% minmax(0, 1fr); }
	.levers { display: grid; gap: 4px; grid-template-columns: repeat(3, minmax(0,1fr)); }
	.levers button, .precision {
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
		min-height: 44px;
		color: var(--lunar-light);
		cursor: pointer;
		font: var(--game-label);
		font-size: 12px;
		padding: 3px;
	}
	.levers button small { color: var(--lunar-muted); font-size: 11px; display: block; }
	.levers button span { display: block; color: var(--lunar-mint); }
	.levers button:hover, .precision:hover { border-color: var(--lunar-mint); }
	.rental .state { gap: 3px; border: 0; padding: 0; font-size: 12px; }
	.rental .precision { min-height: 44px; }
	.precision { min-height: 36px; background: transparent; }
	.options { display: flex; gap: 4px; }
	.options.tabs { display: none; }
	.options button {
		flex: 1 0 0;
		min-width: 0;
		min-height: 44px;
		padding: 4px 2px;
		font: var(--game-label);
		font-size: 12px;
		color: var(--lunar-light);
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
		cursor: pointer;
	}
	.options button:hover, button:focus-visible { border-color: var(--lunar-light); }
	.options button[aria-pressed=true] { border-color: var(--lunar-mint); color: var(--lunar-mint); background: #1d3635; }
	.press .controls { gap: 4px; padding: 5px; font-size: 12px; }
	.press .state, .press .flow { border: 0; padding: 0; min-height: 16px; gap: 5px; }
	.press .state > :first-child, .press .flow > :first-child { width: 12%; }
	.press .flow { padding-bottom: 3px; border-bottom: 1px solid var(--lunar-edge); white-space: nowrap; gap: 3px; }
	.press .row { grid-template-columns: minmax(0, 1fr) minmax(228px, 76%); align-items: center; }
	.press .options { gap: 2px; }
	.press .options button { font-size: 13px; }
	.press .row > span { color: var(--lunar-sand); }
	.press .viewport { padding-block: 24px 9px; }
	.press .broker { transform: translate(-50%, calc(5 * var(--art-unit) - 100%)); }
	@container cluster (max-width: 547px) {
		/* Use the outer gutters before dropping a whole pixel of zoom. */
		.press .viewport { margin-inline: -1vw; }
		/* Keep the two rows of decisions in reach above the transport.
		   Leave enough room for a legible 2x rack even on a short phone. */
		.press .bench { --room: max(232px, 100dvh - 480px); }
		@media (max-height: 740px) {
			.press .row { order: -1; }
			.press .viewport { padding-block: 19px 5px; }
		}
	}
	@container cluster (min-width: 548px) {
		.press .bench {
			grid-template-columns: minmax(0, 1fr) clamp(308px, 32%, 360px);
			gap: 4px;
		}
	}
	@media (max-width: 959px) and (max-height: 520px) {
		.press .bench { --room: max(216px, 100dvh - 150px); }
	}
	/* Retain the view switch on a shallow landscape phone. Dock the
	   readings beneath the host, leaving the full button heights intact. */
	@media (min-width: 560px) and (max-width: 959px) and (max-height: 389px) {
		.press .bench { position: relative; --room: max(180px, 100dvh - 200px); }
		.press .viewport { margin-bottom: 42px; }
		.press .state, .press .flow {
			position: absolute;
			box-sizing: border-box;
			left: 0;
			width: calc(100% - 312px);
			padding: 2px 4px;
			background: var(--lunar-inset);
		}
		.press .state { bottom: 21px; }
		.press .flow { bottom: 0; font-size: clamp(11px, 2vw, 12px); }
		.press .flow > :first-child { width: auto; }
	}
	p { margin: 0; min-height: 2.8em; color: var(--lunar-muted); font-size: 12px; }
	@media (min-width: 960px) {
		/* Leave the mission card above the switches. The full rail belongs
		   to the open machine, even when the goal text expands. */
		.fed .bench, .press .bench, .rental .bench { grid-template-columns: 366px minmax(0, 1fr); }
		.fed .viewport, .press .viewport, .rental .viewport { grid-column: 2; grid-row: 1; }
		.fed .controls, .press .controls, .rental .controls { grid-column: 1; grid-row: 1; margin: 130px 8px 0; }
		.rental .controls { gap: 5px; padding: 6px; }
		.press .bench { --room: calc(100dvh - 157px); }
		.press .viewport { padding-block: 22px 3px; }
	}
	@media (max-width: 959px) {
		.bench { --room: max(452px, 100dvh - 282px); }
	}
	@media (max-width: 959px) and (max-height: 520px) {
		.rental .bench { --room: max(200px, 100dvh - 124px); }
		.cinema.fed .bench { --room: calc(100dvh - 100px); grid-template-columns: minmax(0, 1fr) 254px; gap: 6px; }
		.cinema.fed .viewport { padding-block: 0 6px; }
		.cinema.fed .controls { padding: 6px; gap: 4px; }
		.cinema.fed .tag { font-size: 11px; }
	}
	@container cluster (max-width: 665px) {
		.bench { grid-template-columns: minmax(0, 1fr); min-height: 0; gap: 5px; }
		.controls { padding: 6px; gap: 5px; font-size: 12px; }
		.row, .row.compact { grid-template-columns: 28% minmax(0, 1fr); align-items: center; }
		.options button { font-size: 11px; }
		.options.tabs { display: flex; }
		.grouped .row.inactive { display: none; }
		.cinema .bench { --room: max(318px, 100dvh - 420px); }
		.stacked .bench { --room: max(380px, 100dvh - 420px); }
		.cinema .controls p { margin-block: 0; min-height: 0; }
	}
	@container cluster (min-width: 548px) and (max-width: 959px) {
		.rental .bench { grid-template-columns: minmax(0, 1fr) 310px; gap: 3px; }
		.rental .controls { gap: 4px; padding: 5px; font-size: 12px; }
	}
</style>
