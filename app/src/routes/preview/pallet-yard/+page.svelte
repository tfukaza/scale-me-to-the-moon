<script lang="ts">
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { PaceClock, webTiming } from '$lib/game/pace';
	import { mountShellLoop } from '$lib/ui/GameShell.svelte';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { describeTray, handoffAt, pickupSnapshot, pickupAt, reviewPickup } from '$lib/pallet/inspection';
	import type { DeliveryPolicy } from '$lib/pallet/receipts';
	import { grippedTurn } from '$lib/pallet/wheel';
	import { bay, board, assets, scene, yardPace, progressPace } from '$lib/pallet/scene';
	import { levels } from '$lib/pallet/levels';
	import {
		type ProgressRun,
		receipts,
		progressPlan,
		reportPlan,
		progressStarter,
		pollIntervals,
		type ProgressDesign,
	} from '$lib/pallet/progress';
	import {
		shop,
		office,
		positions,
		marks,
		readout,
		pollEvidence,
		review,
		resultText,
		runAt,
		type Stop,
	} from '$lib/pallet/progress-review';
	import { stations, progressScene } from '$lib/pallet/progress-scene';
	import {
		Yard,
		machines,
		ticketName,
		names,
		tracks,
		type Side,
		type Ticket,
		type Layout,
		type Machine,
	} from '$lib/pallet/yard';
	let index = $state(0);
	const chapters = [...levels, shop];
	const level = $derived(levels[index] ?? levels[0]);
	let reports = $state(false),
		paper = $state(false);
	let shifts = $state(0);
	let receiptButton = $state<HTMLButtonElement>();
	function closePaper() {
		paper = false;
		receiptButton?.focus({ preventScroll: true });
	}
	const brief = $derived(reports ? office : chapters[index]);
	let progress = $state.raw<ProgressRun>();
	let sample = $state.raw<ReturnType<ProgressRun['snapshot']>>();
	let noReply = $state(false);
	let slowStop = $state<number>();
	let reviewControls = $state<HTMLDivElement>();

	let yard = $state.raw(new Yard(levels[0], structuredClone(levels[0].start)));
	const layout = $derived(yard.layout);
	const dies = ['append', 'group', 'once'] as const;
	const dieNames = { append: 'Blank', group: 'Buyer', once: 'Purchase' };
	const impressions = { append: 'Every delivery', group: 'Once per buyer', once: 'Once per purchase' };
	const sockets: HTMLButtonElement[] = [];
	let liveReceipt = $state('');
	const delivery = $derived(layout.delivery);
	const lanes = $derived(Object.keys(layout.paths) as Ticket[]);
	let host: HTMLDivElement, canvas: HTMLCanvasElement;
	let b = $state(board(960, 490)),
		unit = $state(1),
		art = $state.raw<Awaited<ReturnType<typeof assets>>>(),
		error = $state('');
	const sites = $derived(stations(b));
	let draw = $state.raw<ReturnType<typeof scene> | ReturnType<typeof progressScene>>();
	let open = $state<Side | 'link' | null>(null),
		hint = $state(false),
		running = $state(false),
		speed = $state(1),
		time = $state(0),
		selected = $state(-1);
	const selectedJob = $derived(Math.max(selected, 0));
	const evidence = $derived(sample && !running && !noReply ? pollEvidence(sample, selectedJob) : '');
	$effect(() => {
		// On short phones the extra replay control can fall below the visible area.
		if (evidence && !done) reviewControls?.scrollIntoView({ block: 'nearest' });
	});
	let history: (Layout | ProgressDesign)[] = [];
	let edits = $state(0);
	let cleared = $state<number[]>([]);
	let status = $state.raw(untrack(() => ({ ...yard.result })));
	let grip = $state(-1),
		pickup = $state.raw(untrack(() => pickupSnapshot(yard))),
		flash = $state(false);
	const done = $derived(time >= (progress?.duration ?? level.duration)),
		locked = $derived((time > 0 && !done) || running);
	// A paused wheel edit replays from admission to the same instant.
	const canEdit = $derived(!locked || (!!(level.interval || delivery || progress) && !running));
	const editTime = $derived(
		(locked && (level.interval || delivery || progress)) || (paper && progress) ? time : 0,
	);
	const clock = new PaceClock();
	let reduced = false;
	function refresh() {
		if (progress) {
			time = progress.now;
			sample = progress.snapshot();
			if (time >= progress.duration) {
				running = false;
				if (sample.passed) {
					shifts |= reports ? 2 : 1;
					if (shifts === 3 && !cleared.includes(index)) cleared = [...cleared, index];
				}
			}
			return;
		}
		if (yard.level.interval) {
			grip = grippedTurn(yard);
			pickup = pickupSnapshot(yard);
		}
		const current = yard.routed;
		liveReceipt = current?.receipt ? (current.order.key ? '● ' : '◆ ') + describeTray(yard, current) : '';
		time = yard.engine.now;
		status = { ...yard.result };
		if (yard.engine.done) {
			running = false;
			if (yard.won && !cleared.includes(index)) cleared = [...cleared, index];
		}
	}
	function load(next: Layout | ProgressDesign, at = 0) {
		slowStop = undefined;
		clock.reset(at);
		running = false;
		open = null;
		noReply = false;
		if ('ticket' in next) {
			progress = runAt(next, at, reports ? reportPlan : progressPlan);
			refresh();
			return;
		}
		progress = undefined;
		sample = undefined;
		yard = new Yard(level, structuredClone(next));
		if (at) yard.engine.advanceTo(at);
		refresh();
	}
	function change(next: Layout | ProgressDesign) {
		if (!canEdit) return;
		history.push(progress?.design ?? layout);
		if (history.length > 60) history.shift();
		edits = history.length;
		load(next, editTime);
	}
	function reset() {
		selected = -1;
		history = [];
		edits = 0;
		hint = false;
		paper = false;
		load(brief === shop || brief === office ? progressStarter : level.start);
	}
	function enter(i: number) {
		if (i === index) return;
		reports = false;
		index = i;
		reset();
		resize();
		const url = new URL(location.href);
		url.searchParams.set('level', String(i + 1));
		url.searchParams.delete('shift');
		replaceState(url, page.state);
	}
	function shiftBatch() {
		if (!progress || running) return;
		const design = progress.design;
		reports = !reports;
		const url = new URL(location.href);
		if (reports) url.searchParams.set('shift', '2');
		else url.searchParams.delete('shift');
		replaceState(url, page.state);
		hint = paper = false;
		selected = -1;
		edits = 0;
		history = [];
		load(design);
	}
	function traceSlip(at: number) {
		if (!progress) return;
		closePaper();
		load(progress.design, Math.floor(at) + 1);
	}
	function watch(stop: Stop) {
		if (!progress) return;
		paper = false;
		const { at, missing } = review(progress, selectedJob, stop);
		load(progress.design, at);
		noReply = missing;
	}
	// Use the same playhead and stop on exactly the selected frame. This is
	// a replay of the busy intake, with no new outbound requests or retries.
	function replayIntake() {
		if (!progress || running || done) return;
		const at = progress.now;
		paper = false;
		load(progress.design, Math.max(0, at - 48));
		slowStop = at;
		running = true;
	}
	function shiftAck() {
		if (delivery)
			change({ ...layout, delivery: { ...delivery, ack: delivery.ack === 'commit' ? 'handoff' : 'commit' } });
	}
	function closeDie() {
		open = null;
		sockets[0]?.focus({ preventScroll: true });
	}
	function fitDie(die: DeliveryPolicy['die']) {
		closeDie();
		if (delivery && delivery.die !== die) change({ ...layout, delivery: { ...delivery, die } });
	}
	function install(side: Side, m: Machine) {
		const pads: Layout['pads'] = [...layout.pads];
		pads[side] = m;
		change({ ...layout, pads });
	}
	let dragging: Ticket | undefined;
	function route(side: Side) {
		if (!dragging) return;
		if (layout.paths[dragging] !== side) change({ ...layout, paths: { ...layout.paths, [dragging]: side } });
		dragging = undefined;
	}
	function flip(k: Ticket) {
		change({ ...layout, paths: { ...layout.paths, [k]: layout.paths[k] ? 0 : 1 } });
	}
	function toggleTurn(i: number) {
		const turns = [...(layout.turns ?? [])];
		turns[i] = !turns[i];
		change({ ...layout, turns });
	}
	// Sample a moving target when the pointer goes down. Only a completed tap
	// selects it, so scrolling a narrow floor does not claim a passing tray.
	let pressed = -1;
	function aim(event: PointerEvent) {
		pressed = -1;
		if (!event.isPrimary || event.button !== 0) return;
		const rect = canvas.getBoundingClientRect();
		pressed =
			(draw && 'hit' in draw ? draw : undefined)?.hit(
				((event.clientX - rect.left) * b.w) / rect.width,
				((event.clientY - rect.top) * b.h) / rect.height,
			) ?? -1;
	}
	function inspectPallet(event: MouseEvent, slot = -1) {
		if (event.detail) slot = pressed;
		pressed = -1;
		if (slot < 0) return false;
		selected = selected === slot ? -1 : slot;
		return true;
	}
	function play() {
		paper = false;
		if (done) load(progress?.design ?? layout);
		noReply = false;
		open = null;
		running = !running;
		if (!running) refresh();
	}
	function step() {
		const at = yard.nextPickup;
		if (!Number.isFinite(at)) return;
		running = false;
		yard.engine.advanceTo(pickupAt(at));
		clock.reset(yard.engine.now);
		refresh();
		draw?.(reduced || (!!progress && !running), selected);
	}
	function finish() {
		slowStop = undefined;
		running = false;
		open = null;
		if (progress) progress.advanceTo(progress.duration);
		else yard.engine.advanceTo(level.duration);
		refresh();
		draw?.(reduced || (!!progress && !running), selected);
	}
	function style(x: number, y: number) {
		return 'left:' + Math.round(x * unit) + 'px;top:' + Math.round(y * unit) + 'px';
	}
	function allowed(i: Side) {
		return level.machines.length > 0 && (i === 1 || level.start.pads[0] === 'empty');
	}
	function resize() {
		const dpr = devicePixelRatio || 1;
		const single = !progress && !level.machines.length && level.start.pads[1] === 'empty' && !level.interval;
		// Zoom the entire floor in whole device pixels when the short line fits.
		const close = (single || !!progress) && host.clientWidth >= 800;
		const pitch = close
			? Math.min(Math.round(dpr * 1.65), Math.floor((host.clientWidth * dpr) / 660))
			: Math.round(dpr);
		unit =
			Math.max(
				1,
				Math.min(
					pitch,
					Math.floor((host.clientWidth * dpr) / 355),
					Math.floor(((innerHeight - (close ? 315 : 265)) * dpr) / (progress ? 445 : close ? 340 : 510)),
				),
			) / dpr;
		host.style.setProperty('--art-unit', unit + 'px');
		// Round down to a native span with an integral CSS size, including at fractional DPRs.
		const span = (limit: number) => {
			for (let n = limit; n > limit - 32; n--) if (Math.abs(n * unit - Math.round(n * unit)) < 0.001) return n;
			return limit;
		};
		const w = span(Math.floor(host.clientWidth / unit));
		const compact = w < 660;
		const min = progress ? (compact ? 550 : 445) : single ? (compact ? 425 : 340) : compact ? 475 : 448;
		const max = single ? (compact ? 520 : 440) : compact ? 570 : 610;
		const room = Math.floor((innerHeight - (compact ? 263 : 315)) / unit);
		b = board(w, Math.max(alignedSpan(min, unit), span(Math.min(max, room))), single);
	}
	$effect(() => {
		if (!art) return;
		draw = progress ? progressScene(canvas, b, art, progress) : scene(canvas, b, art, yard);
	});
	$effect(() => {
		draw?.(reduced || (!!progress && !running), selected);
	});
	onMount(() => {
		const q = matchMedia('(prefers-reduced-motion: reduce)');
		const motion = () => {
			reduced = q.matches;
			draw?.(reduced || (!!progress && !running), selected);
		};
		motion();
		q.addEventListener('change', motion);
		const obs = new ResizeObserver(resize);
		obs.observe(host);
		// A fractional line of text or a centered margin can put the raster
		// between device pixels. Move the deck and its hit targets together.
		let dx = 0,
			dy = 0;
		function registerDeck() {
			const box = canvas.getBoundingClientRect();
			const step = alignedSpan(1, devicePixelRatio || 1);
			const snap = (n: number) => Math.round(n / step) * step - n;
			dx = snap(box.left + scrollX - dx);
			dy = snap(box.top + scrollY - dy);
			host.style.left = dx + 'px';
			host.style.top = dy + 'px';
		}
		const registration = new ResizeObserver(registerDeck);
		window.addEventListener('resize', registerDeck);
		registration.observe(canvas);
		registration.observe(host.parentElement!);
		window.addEventListener('resize', resize);
		const start = Number(new URLSearchParams(location.search).get('level'));
		if (chapters[start - 1]) {
			index = start - 1;
			reports = chapters[index] === shop && new URLSearchParams(location.search).get('shift') === '2';
			reset();
		}
		resize();
		assets()
			.then((a) => (art = a))
			.catch(() => (error = 'Could not load the machinery. Reload to retry.'));
		const loop = mountShellLoop(
			{
				active: () => running,
				pace: () => (slowStop !== undefined ? webTiming.pace : progress ? progressPace : yardPace),
				speed: () => speed,
				traffic: () => undefined,
				busy: () => true,
				advance: (t) => {
					if (progress) {
						progress.advanceTo(Math.min(slowStop ?? t, t));
						if (slowStop !== undefined && t >= slowStop) {
							slowStop = undefined;
							running = false;
							refresh();
						}
					} else yard.engine.advanceTo(t);
					draw?.(reduced || (!!progress && !running), selected);
					return progress?.now ?? yard.engine.now;
				},
				changed: refresh,
			},
			clock,
		);
		return () => {
			loop.stop();
			obs.disconnect();
			registration.disconnect();
			window.removeEventListener('resize', registerDeck);
			q.removeEventListener('change', motion);
			window.removeEventListener('resize', resize);
		};
	});
</script>

<svelte:head><title>Pallet Yard · Scale Me to the Moon</title></svelte:head>
<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape' && paper) closePaper();
		if (event.key === 'Escape' && delivery && open === 0) closeDie();
	}}
/>
<main use:pixelDensity>
	<header>
		<h1><span>◈</span> Pallet Yard</h1>
		<a class="works" href="/preview/pallet-works">44 chapters →</a>
		<nav aria-label="Level">
			{#each chapters as l, i}
				<button class:active={index === i} aria-pressed={index === i} aria-label={l.title} onclick={() => enter(i)}
					>{cleared.includes(i) ? '✓' : i + 1}<span>{l.title}</span></button
				>{/each}
		</nav>
	</header>
	<div class="brief">
		<div>
			<h2>0{index + 1} · {brief.title}</h2>
			{brief.intro}
		</div>
		<button onclick={() => (hint = !hint)}>{hint ? 'Close' : 'Hint'}</button>
	</div>
	{#if hint}<p class="hint">{brief.hint}</p>{/if}
	<div class="field" bind:this={host}>
		<div class="world" class:compact={b.compact} style:width={b.w * unit + 'px'} style:height={b.h * unit + 'px'}>
			<canvas
				bind:this={canvas}
				aria-label={progress
					? 'Clients poll Node.js to read job cards from PostgreSQL while Celery prints.'
					: 'Fiber links carry requests and replies between the crane, sorter and warehouses'}
			></canvas>
			{#if !art}<div class="loading">{error || 'Lowering the crane…'}</div>{/if}
			{#if progress}
				{@const design = progress.design}
				{@const advancePoll = () =>
					change({
						...design,
						interval:
							pollIntervals[(pollIntervals.findIndex((v) => v === design.interval) + 1) % pollIntervals.length],
					})}
				{@const shiftTicket = () =>
					change({
						...design,
						ticket: design.ticket === 'early' ? 'queued' : design.ticket === 'queued' ? 'done' : 'early',
					})}
				{@const link = () => change({ ...design, linked: !design.linked })}
				{#each [{ point: sites.db, act: () => (paper = !paper), name: 'Inspect PostgreSQL receipts' }, { point: sites.client, act: advancePoll, name: 'Change client polling interval' }, { point: sites.api, act: shiftTicket, name: 'Move ID dispenser' }, { point: sites.worker, act: link, name: 'Toggle Celery updates' }] as { point, act, name }}
					<button
						class="hit"
						disabled={!canEdit}
						style={style(point.x, point.y - 36)}
						aria-label={name}
						onclick={act}
					></button>
				{/each}
				{#if evidence && !done && progress.intake.refused.length}
					<button
						class="hit eject"
						aria-label="Replay the Node.js intake"
						title="Slow replay"
						style={style(sites.api.x - 65, sites.api.y - 12)}
						onclick={replayIntake}
					></button>
				{/if}
				<div class="pin task ledger" style={style(sites.db.x - (b.compact ? 24 : 0), sites.db.y + 34)}>
					<button
						bind:this={receiptButton}
						disabled={!canEdit}
						aria-expanded={paper}
						onclick={() => (paper = !paper)}>Receipts ▾</button
					>
				</div>
				{#if paper && sample}
					{@const slips = receipts(sample.jobs[selectedJob])}
					<div
						class="paper"
						style:left={b.compact ? '7px' : Math.max(8, Math.round((sites.db.x - 90) * unit) - 244) + 'px'}
						aria-label="PostgreSQL receipts"
						role="group"
					>
						<div>
							<b>PostgreSQL · {sample.retained} filed</b><button aria-label="Close receipts" onclick={closePaper}
								>×</button
							>
						</div>
						<div>
							{#each marks as mark, i}
								<button
									disabled={slowStop !== undefined && selectedJob !== i}
									aria-pressed={selectedJob === i}
									onclick={() => (selected = i)}>{mark} Job {i + 1}</button
								>
							{/each}
						</div>
						{#each slips as slip}
							<button class="slip" onclick={() => traceSlip(slip.at)}>
								<span>{marks[selectedJob]} {slip.state === 'Completed' ? 'Done' : slip.state}</span>
								<span>{Math.ceil(slip.at)} ms ▸</span>
								<small
									>{slip.source === 'api' ? 'Node.js' : 'Celery'}{done && !slip.seen
										? ' · Client missed this'
										: ''}</small
								>
							</button>
						{:else}<p>No receipt on file yet.</p>{/each}
						{#if time}<small>Replay from the start with</small>{/if}
						<div class="settings">
							<button
								aria-pressed={!design.ledger}
								onclick={() => {
									if (design.ledger) change({ ...design, ledger: false });
								}}>Replace</button
							>
							<button
								aria-pressed={!!design.ledger}
								onclick={() => {
									if (!design.ledger) change({ ...design, ledger: true });
								}}>Append</button
							>
						</div>
						<small
							>{design.ledger
								? 'File a new receipt for every change.'
								: 'Keep only the latest receipt for each job.'}</small
						>
					</div>
				{/if}
				<div class="pin task" style={style(sites.client.x, sites.client.y + 34)}>
					<button disabled={!canEdit} onclick={advancePoll}>Poll {design.interval} ms</button>
				</div>
				<div class="pin task" style={style(sites.api.x, sites.api.y + 32)}>
					<button disabled={!canEdit} onclick={shiftTicket}>ID · {positions[design.ticket]}</button>
				</div>
				<div class="pin task wire" style={style(sites.worker.x, sites.worker.y + 29)}>
					<button class:empty={!design.linked} aria-pressed={design.linked} disabled={!canEdit} onclick={link}
						>{design.linked ? '✓ Write status' : '+ Write status'}</button
					>
				</div>
			{:else}
				{#if locked}
					<button
						class="track"
						onpointerdown={aim}
						tabindex="-1"
						aria-hidden="true"
						onclick={(event) => inspectPallet(event)}
					></button>
				{/if}
				{#each yard.trays as job, i}
					{@const origin = bay(b, i)}
					<button
						class="dockslot"
						onpointerdown={aim}
						style={style(origin[0], origin[1] - 12)}
						style:width={36 * unit + 'px'}
						style:height={36 * unit + 'px'}
						aria-label={'Inspect pallet ' + job.id}
						aria-pressed={selected === i}
						onclick={(e) => inspectPallet(e, i)}
					></button>
				{/each}

				{#each [0, 1] as n}
					{@const side = n as Side}
					{#if !side || level.machines.length}
						{@const kind = layout.pads[side]}
						{@const sideName = side ? 'B' : 'A'}
						<button
							class="hit"
							aria-label={delivery
								? 'Inspect stamp press'
								: (allowed(side) ? 'Build on pad ' : 'Inspect pad ') + sideName}
							disabled={delivery ? !canEdit : locked}
							style={style(b.store + (delivery ? 18 : 0), b.rows[side] - 30)}
							ondragover={(e) => e.preventDefault()}
							ondrop={(e) => {
								e.preventDefault();
								route(side);
							}}
							onclick={() => {
								if (delivery || allowed(side)) open = open === side ? null : side;
								else hint = !hint;
							}}
						></button>
						<div
							class="pin station"
							class:lower={side === 1}
							class:above={!side && b.compact}
							style={style(
								b.store,
								!side && b.compact ? Math.max(33 / unit, b.rows[side] - 134) : b.rows[side] + 38,
							)}
						>
							<button
								bind:this={sockets[side]}
								class:empty={kind === 'empty'}
								aria-label={delivery
									? 'Stamp die ' + dieNames[delivery.die]
									: sideName + ' · ' + (kind === 'empty' ? '+ Build' : machines[kind])}
								aria-expanded={open === side}
								disabled={delivery ? !canEdit : locked || !allowed(side)}
								onclick={() => (open = open === side ? null : side)}
								>{#if delivery}<span class="letter">Die</span><span>{dieNames[delivery.die]} ▾</span>
								{:else}<span class="letter">{sideName}</span><span
										>{kind === 'empty' ? '+ Build' : machines[kind]}</span
									>{/if}</button
							>
							{#if open === side && delivery}
								<div class="pick dies">
									{#each dies as die}<button
											aria-label={dieNames[die]}
											aria-describedby={'effect-' + die}
											aria-pressed={delivery.die === die}
											onclick={() => fitDie(die)}
											>{dieNames[die]}<small id={'effect-' + die}>{impressions[die]}</small></button
										>{/each}
								</div>
							{:else if open === side}
								<div class="pick">
									{#each level.machines as m}<button onclick={() => install(side, m)}>{machines[m]}</button>{/each}
									{#if kind !== 'empty'}<button onclick={() => install(side, 'empty')}>Remove</button>{/if}
								</div>
							{/if}
						</div>
					{/if}
				{/each}
				{#if level.links.length}
					<div
						class="pin link"
						style={style(b.compact ? b.store + 4 : b.link - Math.round(50 / unit), b.mid - 28)}
					>
						<button
							disabled={locked}
							class:empty={layout.track === 'none'}
							aria-expanded={open === 'link'}
							onclick={() => (open = open === 'link' ? null : 'link')}
							>{layout.track === 'none' ? '+ Link' : tracks[layout.track]}</button
						>
						{#if open === 'link'}<div class="pick">
								{#each level.links as k}<button onclick={() => change({ ...layout, track: k })}>{tracks[k]}</button
									>{/each}<button onclick={() => change({ ...layout, track: 'none' })}>Cut</button>
							</div>{/if}
					</div>
				{/if}
				<button
					class="hit"
					aria-label={delivery ? 'Move ACK punch' : level.interval ? 'Step RabbitMQ' : 'Inspect sorter'}
					class:tower={level.interval}
					disabled={!!level.interval && !pickup.available}
					onpointerdown={aim}
					style={style(b.gate, b.mid - (level.interval ? 69 : 32))}
					onclick={(event) => {
						if (locked && inspectPallet(event)) return;
						if (level.interval) return step();
						if (delivery) return shiftAck();
						flash = !flash;
						hint = flash;
					}}
				></button>
				<div
					class="pin gate"
					class:wheel={level.interval}
					class:ack={delivery}
					class:flash={flash && !level.interval && !delivery}
					style={style(b.gate, b.mid + (level.interval ? 42 : 39))}
				>
					{#if delivery}
						<button
							aria-label={delivery.ack === 'handoff' ? 'ACK before write' : 'ACK after write'}
							disabled={!canEdit}
							onclick={shiftAck}
						>
							{#if delivery.ack === 'handoff'}<b>ACK</b> → Write{:else}Write → <b>ACK</b>{/if}
						</button>
					{:else if level.interval}
						{#each layout.turns ?? [] as rush, i}
							<button
								class:clamped={!running && locked && grip === i}
								class:lower={rush}
								disabled={!canEdit}
								aria-label={'Turn ' + (i + 1) + ' ' + (rush ? 'Rush' : 'Regular')}
								onclick={() => toggleTurn(i)}><span>{i + 1}</span> {rush ? '●' : '◆'}</button
							>
						{/each}
						<small><span>↑ ● Rush</span> <span>↓ ◆ Regular</span></small>
						<div class="pickup">
							<span>{pickup.label}</span>
							<button onclick={step} disabled={!pickup.available} aria-label="Next pickup">Step ▸</button>
						</div>
					{:else}
						{#each lanes as k}
							<button
								draggable={!locked}
								ondragstart={(e) => {
									dragging = k;
									e.dataTransfer?.setData('text/plain', k);
								}}
								ondragend={() => (dragging = undefined)}
								class:lower={layout.paths[k]}
								disabled={locked}
								aria-label={names[k] + ' ' + (layout.paths[k] ? '↘ B' : '↗ A')}
								onclick={() => flip(k)}
								><span>{names[k]}</span><span class="go">{layout.paths[k] ? '↘ B' : '↗ A'}</span></button
							>
						{/each}
					{/if}
				</div>
			{/if}
		</div>
	</div>
	<section>
		<div class="play">
			<button class="run" disabled={!art} onclick={play}
				>{running ? 'Pause' : done ? 'Replay' : time ? 'Resume' : '▶ Run'}</button
			>
			<button disabled={done} onclick={finish}>Finish</button>
			<button onclick={() => (speed = speed === 1 ? 2 : speed === 2 ? 4 : 1)}>{speed}×</button>
			<button
				disabled={!canEdit || !edits}
				onclick={() => {
					load(history.pop()!, editTime);
					edits--;
				}}>Undo</button
			>
			<button onclick={reset}>Restart</button>
		</div>
		{#if progress && sample}
			<div class="slots" aria-label="Print jobs">
				{#each marks as mark, i}
					<button
						class:failed={done && !!progress.issue(sample.jobs[i])}
						class:ok={done && !progress.issue(sample.jobs[i])}
						aria-label={'Follow ' + mark}
						disabled={slowStop !== undefined && selectedJob !== i}
						aria-pressed={selectedJob === i}
						class:current={selectedJob === i}
						onclick={() => {
							selected = i;
							noReply = false;
						}}>{mark}</button
					>
				{/each}
			</div>
			<strong>{Math.floor(time)} ms · {sample.polls} {sample.polls === 1 ? 'poll' : 'polls'}</strong>
		{:else}
			<div class="slots" aria-label="Delivery tickets">
				{#each yard.trays as t, i}
					{@const arrived = time >= t.end && t.stage === 'done'}
					{@const dropped = time >= (t.droppedAt ?? Infinity)}
					<button
						class:ok={arrived && !t.reason}
						class:failed={(arrived && !!t.reason) || dropped}
						class:current={selected === i}
						aria-label={'Ticket ' + t.id}
						aria-pressed={selected === i}
						onclick={() => (selected = selected === i ? -1 : i)}
					>
						{arrived || dropped
							? t.droppedAt !== undefined
								? '✕'
								: t.reason === 'Late'
									? '◷'
									: t.reason
										? '×'
										: '✓'
							: t.order.urgent
								? '!'
								: t.order.editor
									? 'E'
									: t.order.write
										? '↓'
										: '↑'}{t.order.key === 0 ? '◆' : '●'}
					</button>
				{/each}
			</div>
			<strong>{status.good}/{level.orders.length} · {Math.floor(time)} ms</strong>
		{/if}
	</section>
	{#if progress && sample}
		{@const task = sample.jobs[selectedJob]}
		<div class="notice" aria-live="polite">
			{#if done && sample.passed}
				<span>✓ {brief.lesson}</span><button class="run" onclick={shiftBatch}
					>{reports ? 'Print shop' : 'Next shift →'}</button
				>
			{:else if done}<span
					class:bad={!!progress.issue(task) ||
						!!(progress.plan.pollBudget && sample.polls > progress.plan.pollBudget)}
					>{resultText(progress, selectedJob)}</span
				>
			{:else if noReply}No more replies for {marks[selectedJob]}. Try another job or change the floor.
			{:else if slowStop !== undefined}Slow replay · Follow {marks[selectedJob]} at Node.js until {Math.floor(
					slowStop,
				)} ms.
			{:else if evidence}<span class:bad={task.latest?.refusedBy}>{evidence}</span>
			{:else if time}{readout(sample, selectedJob)}
			{:else if reports}The office needs proof of each step. Tap Receipts at PostgreSQL to see what survives.
			{:else}Tap the crane to set polling, Node.js to move the ID dispenser, or Celery to wire updates.
			{/if}
		</div>
		{#if !running}
			<div class="analysis checks" bind:this={reviewControls}>
				<button onclick={() => watch('first')}>First check</button>
				<button onclick={() => watch('printed')}>Print ready</button>
				{#if done && task.failures}<button onclick={() => watch('refusal')}>Show refusal</button>{:else}<button
						disabled={done}
						onclick={() => watch('reply')}>Next reply ▸</button
					>{/if}
				{#if done}<span
						>{readout(sample, selectedJob)} · {task.records.length}
						{task.records.length === 1 ? 'receipt' : 'receipts'}</span
					>
				{:else if evidence}
					<button onclick={replayIntake}>Slow replay</button>
				{:else if time}<span>Change the floor to replay to {Math.floor(time)} ms.</span>{/if}
			</div>
		{/if}
	{:else}
		<div class="notice" aria-live="polite">
			{#if selected >= 0 && !done}
				{@const t = yard.trays[selected]}
				Ticket {t.id} · {delivery ? 'Purchase' : ticketName(t.order, !!level.interval)}
				{t.order.key ? '●' : '◆'} · {t.order.limit} ms{!t.order.write && (t.order.min ?? t.order.version) > 1
					? ' · Seal required'
					: ''} · {time < t.order.at ? 'Waiting at dock' : describeTray(yard, t)}
			{:else if done && yard.won}<span>✓ {level.lesson}</span><button
					class="run"
					onclick={() => enter((index + 1) % chapters.length)}>Next level →</button
				>
			{:else if done && selected < 0}<span class="bad"
					>{status.overflow || status.first || 'Unfinished deliveries'}</span
				> Inspect a red ticket or change the floor and run again.
			{:else if done}<span>Inspect another ticket or adjust the floor.</span>
			{:else if level.interval && locked && !running}{pickup.tip}
			{:else if delivery && !time}Tap RabbitMQ to move ACK. Fit a die at PostgreSQL. Each paper stamp is one
				credit.
			{:else if delivery && liveReceipt}{liveReceipt}
			{:else if time}{status.overflow || status.last || 'Follow the first tray from the crane.'}
			{:else}{level.interval
					? 'Tap a slot to change its class. Tap RabbitMQ to step through pickups.'
					: 'Tap + to build. Flip a sign or drag it to a pad.'} Tap a tray or ticket to follow it.{/if}
		</div>
		{#if (level.interval || delivery) && locked && !running}
			<div class="compare">
				{delivery ? 'Change ACK or the die' : 'Flip a slot'} to replay to {Math.floor(time)} ms. Undo to compare.
			</div>
		{/if}
		{#if done && selected >= 0}
			{@const job = yard.trays[selected]}
			<div class="analysis">
				Ticket {job.id} · {delivery ? 'Purchase' : ticketName(job.order, !!level.interval)}
				{job.order.key ? '●' : '◆'} · {job.order.limit} ms allowed · {describeTray(yard, job)}
				{#if job.receipt}
					{@const r = job.receipt}
					{#if Number.isFinite(r.failedAt)}
						<button onclick={() => load(layout, r.failedAt + 42)}
							>{job.order.fault === 'before' ? 'Show crash' : 'Show lost ACK'}</button
						>
					{/if}
					{#if Number.isFinite(r.committedAt)}
						<button onclick={() => load(layout, r.committedAt + 32)}
							>{r.job.attempts > 1 ? 'Show retry' : 'Show stamp'}</button
						>
					{/if}
				{:else if level.interval && job.droppedAt === undefined}
					{@const taken = reviewPickup(yard, job)}
					<button onclick={() => load(layout, pickupAt(taken.dispatched))}
						>{taken === job ? 'Show dispatch' : 'Show missed turn'}</button
					>
				{:else}
					<button onclick={() => load(layout, handoffAt(job))}
						>{job.droppedAt !== undefined ? 'Show drop' : job.order.write ? 'Show write' : 'Show pickup'}</button
					>
				{/if}
			</div>
		{/if}
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		background: #0c151f;
		color: var(--lunar-text);
	}
	.works { color: var(--lunar-amber); font: var(--game-label); }
	main {
		max-width: 1400px;
		margin: auto;
		padding: 14px 2.5vw;
		font: var(--game-reading);
	}
	header,
	.brief,
	section,
	.notice {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
	}
	header {
		border-bottom: 1px solid var(--lunar-track);
		padding-bottom: 8px;
	}
	h1,
	h2 {
		font: var(--game-title);
		color: var(--lunar-sand);
		margin: 0;
	}
	h1 span {
		color: var(--lunar-amber);
	}
	h2 {
		font-size: 18px;
		margin-bottom: 4px;
	}
	nav,
	.play,
	.slots {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}
	nav button {
		background: transparent;
		border-color: transparent;
		color: var(--lunar-muted);
		padding: 6px 8px;
	}
	nav button.active {
		border-color: transparent;
		border-bottom-color: var(--lunar-amber);
	}
	nav span {
		margin-left: 7px;
	}
	button {
		background: #213240;
		color: var(--lunar-light);
		font: var(--game-label);
		border: 2px solid #465e6d;
		padding: 9px 11px;
		cursor: pointer;
	}
	button:hover:enabled,
	button:focus-visible,
	button.active {
		border-color: var(--lunar-amber);
		color: var(--lunar-amber);
	}
	button:disabled {
		cursor: default;
	}
	.brief {
		padding: 11px 0;
	}
	.hint {
		color: var(--lunar-amber);
	}
	.field {
		position: relative;
		background: #0b1825;
		outline: 2px solid #435661;
	}
	.world {
		position: relative;
		margin: auto;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}
	.track {
		position: absolute;
		inset: 0;
		background: transparent;
		border: 0;
		cursor: default;
	}
	.track:hover:enabled {
		background: transparent;
	}
	.hit:disabled {
		pointer-events: none;
	}
	.analysis button {
		margin-left: 6px;
		padding: 5px 8px;
		font-size: 12px;
	}
	.analysis {
		color: var(--lunar-amber);
		margin: 6px 0 12px;
	}
	.dockslot {
		position: absolute;
		transform: translate(-50%, -50%);
		border: 1px solid transparent;
		background: transparent;
		padding: 0;
	}
	.hit {
		position: absolute;
		width: calc(116 * var(--art-unit));
		height: calc(102 * var(--art-unit));
		transform: translate(-50%, -50%);
		border: 2px solid transparent;
		background: transparent;
	}
	.hit.eject {
		width: max(34px, calc(42 * var(--art-unit)));
		height: max(34px, calc(42 * var(--art-unit)));
	}
	.hit.tower {
		height: calc(174 * var(--art-unit));
	}
	.hit:enabled:hover {
		background: #fff1bf16;
		border-style: dashed;
	}
	.pin {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
		font: var(--game-label);
		--route: #9cd4ed;
		--paint: #203b4b;
	}
	.lower {
		--route: #f6b878;
		--paint: #473127;
	}
	.pin button {
		font-size: 12px;
		line-height: 1.15;
		padding: 6px 8px;
		min-height: 28px;
		border: 1px solid transparent;
		color: var(--lunar-light);
		background: #182733;
	}
	.paper {
		position: absolute;
		top: 8px;
		box-sizing: border-box;
		width: 244px;
		padding: 10px;
		display: grid;
		gap: 5px;
		background: var(--lunar-sand);
		color: #17202d;
		border: 3px solid #977459;
		z-index: 4;
		font: var(--game-label);
	}
	.paper div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}
	.paper small,
	.paper p {
		font-size: 12px;
		white-space: normal;
		line-height: 1.4;
		margin: 2px;
	}
	.paper button {
		padding: 6px;
		font-size: 12px;
		background: transparent;
		color: #1b2332;
		border: 1px solid #b39d7e;
		min-height: 30px;
	}
	.paper button:hover,
	.paper button[aria-pressed='true'] {
		background: #204353;
		color: #ffefcc;
	}
	.paper .slip {
		display: grid;
		grid-template-columns: 1fr auto;
		text-align: left;
		align-items: center;
		border: 0;
		border-bottom: 2px dashed #9a886d;
		gap: 2px;
	}
	.paper .slip small {
		grid-column: 1/-1;
		font-size: 11px;
		margin: 0;
	}
	.compact .paper {
		top: auto;
		bottom: 6px;
		gap: 2px;
		width: 226px;
		padding: 6px;
	}
	.compact .paper button {
		padding: 3px 5px;
	}
	.compact .paper small {
		line-height: 1.13;
	}
	.paper .settings button {
		flex: 1;
	}
	.task.ledger button {
		color: #ffedc6;
	}
	.checks {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.checks button {
		margin: 0;
		min-height: 32px;
	}
	.task button {
		border: 1px solid #718693;
		min-height: 32px;
	}
	.task.wire button[aria-pressed='true'] {
		color: var(--lunar-mint, #9de7cf);
	}
	.station > button,
	.link > button {
		display: flex;
		padding: 0;
		align-items: center;
		border-color: #101c25;
	}
	.station > button > span {
		padding: 5px 7px;
	}
	.station .letter {
		color: #13212c;
		background: var(--route);
		align-self: stretch;
		display: grid;
		place-items: center;
	}
	.station.above {
		transform: translate(-50%, -100%);
	}
	.task::before,
	.station::before,
	.gate::before {
		content: '';
		position: absolute;
		width: 6px;
		height: calc(14 * var(--art-unit));
		background: #657987;
		border-inline: 2px solid #182632;
		bottom: 100%;
		left: calc(50% - 5px);
	}
	.above::before {
		bottom: auto;
		top: 100%;
	}
	.link > button {
		padding-inline: 9px;
		color: #a4e7cf;
		border-inline: 3px solid #78b89f;
	}
	.pin .empty {
		background: #302d28;
		color: var(--lunar-amber);
		border: 1px dashed #c79860;
	}
	.gate {
		display: grid;
		grid-template-columns: repeat(2, auto);
		background: #0e1b24;
		border: 1px solid #6a7d84;
		gap: 2px;
		padding: 3px;
	}
	.gate button {
		color: var(--route);
		display: flex;
		align-items: center;
		justify-content: space-between;
		background: var(--paint);
		gap: 6px;
		padding: 4px 6px;
	}
	.gate .go {
		border-left: 1px solid #72828c;
		padding-left: 5px;
	}
	.gate button[draggable='true'] {
		cursor: grab;
	}
	.gate.ack {
		grid-template-columns: 1fr;
	}
	.ack button {
		min-height: 34px;
		gap: 9px;
	}
	.ack b {
		padding: 4px 6px;
		color: #111e26;
		background: var(--lunar-amber);
	}
	.gate.wheel {
		/* A changing ticket number must never move Step out from under the pointer. */
		width: min(220px, 85vw);
		grid-template-columns: repeat(3, 1fr);
	}
	.wheel .clamped {
		border-color: var(--lunar-amber);
	}
	.compare {
		color: var(--lunar-sand);
		font-size: 12px;
	}
	.wheel > button {
		font-size: 16px;
		justify-content: center;
		min-width: 42px;
	}
	.wheel > button span {
		font-size: 11px;
		color: var(--lunar-muted);
	}
	.wheel small {
		grid-column: 1/-1;
		padding: 2px 5px;
		text-align: center;
		font-size: 11px;
	}
	.wheel > button:not(.lower),
	.wheel small span:last-child {
		color: #80ead9;
	}
	.wheel small span:first-child {
		color: #ffb46b;
		margin-right: 5px;
	}
	.pickup {
		display: flex;
		align-items: center;
		justify-content: space-between;
		border-top: 1px solid #43535c;
		gap: 5px;
		grid-column: 1/-1;
		font-size: 11px;
		padding: 3px 0 0 3px;
	}
	.pickup button {
		font-size: 12px;
		color: var(--lunar-sand);
		background: #304553;
	}
	.pickup button:disabled {
		opacity: 0.5;
	}
	.gate.flash button {
		border-color: var(--lunar-amber);
		background: #4f4333;
	}
	.pick {
		position: absolute;
		display: grid;
		gap: 3px;
		bottom: 100%;
		background: #101a21;
		padding: 4px;
		right: 0;
		border: 1px solid #8fa6ab;
	}
	.pick button {
		text-align: left;
		min-height: 34px;
	}
	.above .pick {
		top: 100%;
		bottom: auto;
		left: 0;
		right: auto;
	}
	.pick.dies {
		left: auto;
		right: calc(100% + 4px);
		bottom: 0;
	}
	.above .pick.dies {
		top: 0;
		bottom: auto;
	}
	.pick.dies button[aria-pressed='true'] {
		border-color: var(--lunar-amber);
	}
	.pick.dies small {
		display: block;
		color: #bbcdce;
		font-size: 11px;
		margin-top: 3px;
	}
	.pin:has(.pick) {
		z-index: 5;
	}
	.pin button:hover:enabled,
	.pin button:focus-visible,
	.pin button[aria-expanded='true'] {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	.compact .gate:not(.wheel, .ack) {
		margin-left: -49px;
	}
	.compact .gate:not(.wheel, .ack) button {
		gap: 4px;
		padding: 5px;
	}
	.compact .gate:not(.wheel, .ack)::before {
		left: calc(50% + 44px);
	}
	section {
		margin-top: 14px;
		flex-wrap: wrap;
	}
	strong {
		font: var(--game-label);
		color: #bcd8e2;
	}
	.slots button {
		padding: 6px;
		border-width: 1px;
	}
	.slots .ok,
	.run {
		background: #a5dcaf;
		color: #111e26;
		border-color: #b9f3c6;
	}
	.run:hover:enabled {
		background: #2c4b42;
	}
	.play button:disabled {
		opacity: 0.45;
	}
	.slots .ok:hover,
	.slots .ok:focus-visible {
		color: #11292b;
		outline: 2px solid var(--lunar-sand);
	}
	.slots .failed {
		border-color: #fa9489;
		color: #fa9489;
	}
	.slots .current {
		outline: 2px solid var(--lunar-sand);
	}
	.notice {
		justify-content: start;
		padding: 10px 0;
		color: #c6d1d8;
	}
	.notice .bad {
		color: #ffae91;
	}
	.notice .run {
		margin-left: auto;
		white-space: nowrap;
	}
	.loading {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: #142331;
		z-index: 8;
	}
	@media (max-width: 1560px) {
		nav button:not(.active) span {
			display: none;
		}
	}
	@media (max-width: 700px) {
		main {
			font-size: 13px;
		}
		h1 {
			font-size: 18px;
		}
		nav span {
			display: none;
		}
		nav {
			gap: 2px;
		}
		nav button {
			padding-inline: 5px;
		}
		header {
			gap: 4px;
		}
		header button {
			padding: 5px;
		}
		.notice {
			flex-wrap: wrap;
		}
		.slots button {
			padding: 6px 4px;
		}
		.play button {
			padding: 8px 7px;
		}
		.brief {
			align-items: start;
		}
	}
	@media (max-width: 450px) {
		.checks {
			gap: 4px;
		}
		.checks button {
			padding: 5px;
			font-size: 11px;
		}
	}
	@media (max-width: 370px) {
		h1 {
			font-size: 15px;
			white-space: nowrap;
		}
		nav {
			gap: 1px;
		}
		header button {
			padding-inline: 5px;
		}
		.pin button {
			font-size: 11px;
		}
		.gate:not(.wheel) button {
			padding-inline: 3px;
		}
	}
</style>
