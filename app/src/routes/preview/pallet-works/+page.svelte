<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { mountShellLoop } from '$lib/ui/GameShell.svelte';
	import { PaceClock } from '$lib/game/pace';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { extras, shifts, syllabus, urlFor, type Shift } from '$lib/pallet/works/catalog';
	import { Playback, comparison, amount, missed, passes, timestamp, goalText } from '$lib/pallet/works/playback';
	import { geometry, worksArt, printFloor } from '$lib/pallet/works/floor';
	import type { Receipt } from '$lib/pallet/works/types';
	import parts from '$lib/pallet/works/switchbank.json';
	const memory = new Map<string, readonly number[]>();
	const clock = new PaceClock();
	let field = $state<HTMLDivElement>()!;
	let canvas: HTMLCanvasElement;
	let panel = $state<'chapters' | 'receipts'>();
	function dismiss() {
		panel = undefined;
	}
	let bench = $state<HTMLElement>();
	let floor = $state(geometry(1024, 800, 1, 3));
	let art = $state.raw<Awaited<ReturnType<typeof worksArt>>>();
	let render = $state.raw<ReturnType<typeof printFloor>>();
	let play = $state.raw(new Playback(shifts[0], shifts[0].card.start));
	let shift = $derived(play.shift),
		card = $derived(shift.card),
		receipt = $derived(play.receipt);
	let running = $state(false),
		time = $state(0),
		speed = $state(1),
		at = $state(-1);
	let source = $state(-1);
	let selected = $state(-1),
		slot = $state(-1),
		hover = $state(-1),
		hint = $state(''),
		reduced = $state(false);
	let search = $state(''),
		rank = $state('New Grad');
	let history: Playback[] = [];
	let undoCount = $state(0);
	let previous = $state.raw<Receipt>();
	let benchmark: Receipt | undefined;
	let completed = $state<string[]>([]);
	let opened = $state(false);
	const base = $derived(shift.bonus ? shifts.find((s) => extras.get(s) === shift)! : shift);
	const extra = $derived(extras.get(base));
	const previousShift = $derived(shift.bonus ? base : shifts[shifts.indexOf(base) - 1]);
	const reusable = $derived.by(() => {
		if (previousShift?.card.id !== card.id || previousShift.card.sockets.length !== card.sockets.length) return;
		if (card.sockets.every((s, i) => s === previousShift.card.sockets[i])) return memory.get(previousShift.key);
	});
	const next = $derived(shifts[shifts.indexOf(base) + 1]);
	const end = $derived(time >= receipt.duration);
	const stamp = $derived(receipt.marks[at]);
	const socket = $derived(card.sockets[slot]);
	// Open parts beside the nearest edge so the selected machine stays visible.
	const above = $derived(floor.b.compact && selected >= 0 && floor.positions[selected]?.y < floor.b.h * 0.46);
	const compared = $derived(comparison(receipt, previous));
	const check = $derived(compared.check);
	const prior = $derived(compared.before);
	const incident = $derived(receipt.marks[play.problem]);
	const inspecting = $derived(!running && !!stamp?.slip && !end);
	let brief = $state<HTMLElement>();
	const groups = $derived(
		syllabus.filter(
			(c) =>
				c.tier === rank &&
				(!search ||
					[c.title, c.id, ...shifts.filter((g) => g.card.id === c.id).map((g) => g.card.title)]
						.join(' ')
						.toLowerCase()
						.includes(search.toLowerCase())),
		),
	);
	function resize() {
		if (!field) return;
		floor = geometry(
			field.clientWidth,
			innerHeight,
			devicePixelRatio || 1,
			card.pads.length,
			card.pads[0].kind === 'client',
		);
		field.style.setProperty('--art-unit', floor.unit + 'px');
	}
	function seek(t: number, index?: number) {
		running = false;
		time = Math.min(receipt.duration, Math.max(0, t));
		at = index ?? play.at(time);
		clock.reset(time);
		play.seek(time, at);
		render?.(time, reduced);
		if (end) benchmark = receipt;
		if (end && play.passed && !completed.includes(shift.key)) completed = [...completed, shift.key];
	}
	function install(p: Playback, t = 0) {
		play = p;
		running = false;
		time = Math.min(t, p.receipt.duration);
		at = t ? p.at(time) : -1;
		clock.reset(time);
		p.seek(time);
		hint = '';
		if (end) benchmark = receipt;
		if (end && play.passed && !completed.includes(shift.key)) completed = [...completed, shift.key];
	}
	function open(s: Shift) {
		dismiss();
		memory.set(shift.key, play.pins);
		selected = slot = -1;
		benchmark = previous = undefined;
		history = [];
		undoCount = 0;
		install(new Playback(s, memory.get(s.key) ?? (s.bonus && base === shift ? play.pins : s.card.start)));
		resize();
		replaceState('/preview/pallet-works' + urlFor(s), page.state);
	}
	function restart(pins: readonly number[] = card.start) {
		history.push(play);
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		install(new Playback(shift, pins));
		selected = slot = -1;
	}
	function focus(i: number) {
		if (running) seek(clock.playhead);
		hint = '';
		if (selected === i) {
			selected = slot = -1;
			return;
		}
		selected = i;
		slot = play.pinsByPad[i][0] ?? -1;
	}
	function fit(i: number) {
		if (slot < 0 || i === play.pins[slot] || i < 0 || i >= socket.options.length) return;
		const pins = [...play.pins];
		pins[slot] = i;
		const fresh = new Playback(shift, pins);
		history.push(play);
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		install(fresh, end ? 0 : time);
	}
	function undo() {
		const last = history.pop();
		if (!last) return;
		undoCount = history.length;
		previous = benchmark;
		install(last, end ? 0 : time);
	}
	function jump(i: number) {
		dismiss();
		if (i < 0) {
			seek(0, -1);
			return;
		}
		if (i >= receipt.marks.length) {
			seek(receipt.duration);
			return;
		}
		seek(receipt.marks[i].at, i);
		if (receipt.marks[i].slip && floor.b.compact) {
			selected = slot = -1;
			brief?.scrollIntoView({ block: 'start' });
		}
	}
	function toggle() {
		if (running) {
			seek(clock.playhead);
			return;
		}
		if (end) seek(0, -1);
		selected = slot = -1;
		running = true;
	}
	function wireSlot(a: number, b: number) {
		return card.sockets.findIndex((s) => (s.pad === a && s.jack === b) || (s.pad === b && s.jack === a));
	}
	function grab(event: DragEvent, i: number) {
		event.dataTransfer?.setData('application/x-factory-lead', String(i));
		source = i;
	}
	function drop(event: DragEvent, i: number) {
		event.preventDefault();
		hover = -1;
		const cable = event.dataTransfer?.getData('application/x-factory-lead');
		if (cable) {
			const j = wireSlot(Number(cable), i);
			source = -1;
			if (j === -1) {
				hint = 'These machines have no matching sockets.';
				return;
			}
			slot = j;
			selected = card.sockets[j].pad;
			fit(play.pins[j] ? 0 : 1);
			selected = slot = -1;
			return;
		}
		const raw = event.dataTransfer?.getData('application/x-factory-part');
		if (!raw || selected < 0) return;
		if (i !== selected) {
			hint = 'Fit this part to ' + card.pads[selected].name + '.';
			return;
		}
		fit(Number(raw));
	}
	function choiceStyle(i: number) {
		const [sx, sy, w, h] = parts[i % parts.length][0];
		return (
			'width:calc(' +
			w +
			' * var(--art-unit));height:calc(' +
			h +
			' * var(--art-unit));background-position:calc(-' +
			sx +
			' * var(--art-unit)) calc(-' +
			sy +
			' * var(--art-unit));'
		);
	}
	$effect(() => {
		if (!art) return;
		render = printFloor(canvas, floor.b, floor.positions, art, play);
	});
	$effect(() => {
		if (!running) {
			play.seek(time, at);
			render?.(time, reduced);
		}
	});
	$effect(() => {
		if (bench && selected >= 0 && !running) {
			void slot;
			bench.scrollIntoView({ block: above ? 'start' : 'nearest' });
		}
	});
	onMount(() => {
		const query = new URLSearchParams(location.search);
		const id = query.get('chapter'),
			goal = Number(query.get('goal')) || 1;
		const first =
			shifts.find((s) => s.card.id === id && s.card.goal === goal) ??
			shifts.find((s) => s.card.id === id) ??
			shifts[0];
		const initial = query.get('extra') === '1' ? (extras.get(first) ?? first) : first;
		install(new Playback(initial, initial.card.start));
		rank = first.rank;
		opened = true;
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const change = () => (reduced = motion.matches);
		change();
		motion.addEventListener('change', change);
		const obs = new ResizeObserver(resize);
		obs.observe(field);
		let dx = 0,
			dy = 0;
		function align() {
			const r = canvas.getBoundingClientRect();
			const step = alignedSpan(1, devicePixelRatio || 1);
			const snap = (n: number) => Math.round(n / step) * step - n;
			dx = snap(r.left + scrollX - dx);
			dy = snap(r.top + scrollY - dy);
			field.style.left = dx + 'px';
			field.style.top = dy + 'px';
		}
		const reg = new ResizeObserver(align);
		reg.observe(canvas);
		reg.observe(field.parentElement!);
		window.addEventListener('resize', resize);
		resize();
		worksArt()
			.then((a) => (art = a))
			.catch((e) => (hint = String(e)));
		const loop = mountShellLoop(
			{
				active: () => running,
				pace: () => play.pace,
				speed: () => speed,
				busy: () => true,
				traffic: () => undefined,
				advance: (t) => {
					const n = Math.min(receipt.duration, t);
					play.seek(n);
					render?.(n, reduced);
					if (n === receipt.duration) seek(n);
					return n;
				},
				changed: () => {
					if (running) {
						time = clock.playhead;
						at = play.at(time);
					}
				},
			},
			clock,
		);
		return () => {
			loop.stop();
			reg.disconnect();
			obs.disconnect();
			window.removeEventListener('resize', resize);
			motion.removeEventListener('change', change);
		};
	});
</script>

<svelte:head><title>{card.title} · Pallet Works</title></svelte:head>
<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && !panel) selected = slot = -1;
	}}
/>
<main use:pixelDensity class:above>
	<header>
		<button
			class="pick"
			onclick={() => {
				if (running) seek(clock.playhead);
				rank = shift.rank;
				search = '';
				panel = 'chapters';
			}}>▦ Chapters</button
		>
		<div class="title">
			<small>{shift.rank} · {shift.chapter}</small>
			<h1>{card.title}</h1>
		</div>
		<nav aria-label="Goals">
			{#each shifts.filter((g) => g.card.id === card.id) as s}
				<button
					class:chosen={s === shift}
					aria-label={'Goal ' + s.card.goal}
					aria-pressed={s === shift}
					onclick={() => open(s)}>{completed.includes(s.key) ? '✓' : s.card.goal}</button
				>
			{/each}
		</nav>
	</header>
	<div class="brief" bind:this={brief}>
		{#if inspecting && stamp && floor.b.compact}
			<p>{stamp.text}</p>
			<button
				onclick={() => {
					seek(receipt.duration);
					field.nextElementSibling?.scrollIntoView({ block: 'nearest' });
				}}>Results</button
			>
		{:else}<p>{card.brief}</p>{/if}
		{#if shift.bonus}<button onclick={() => open(base)}>Original load</button>{/if}
		<button
			onclick={() => {
				if (running) seek(clock.playhead);
				panel = 'receipts';
			}}>Targets</button
		>
	</div>
	<div class="field" bind:this={field} style:height={floor.b.h * floor.unit + 'px'}>
		<canvas
			bind:this={canvas}
			style:width={floor.b.w * floor.unit + 'px'}
			style:height={floor.b.h * floor.unit + 'px'}
			aria-label="Pallet factory"
		></canvas>
		{#if art && opened}
			{#each floor.positions as p, i}
				{@const pad = card.pads[i]}
				{@const pins = play.pinsByPad[i]}
				{@const fixed = !pins.length}
				<button
					class="machine"
					class:here={selected === i || hover === i || (source >= 0 && wireSlot(source, i) >= 0)}
					class:active={stamp?.pad === i && time > 0}
					class:fixed
					aria-label={pad.name + (fixed ? ' · Inspect' : ' · Fit parts')}
					aria-pressed={selected === i}
					data-pad={i}
					style:left={Math.round(p.x * floor.unit) + 'px'}
					style:top={Math.round((p.y + 37) * floor.unit) + 'px'}
					style:width={Math.min(
						Math.max(111, 145 * floor.unit),
						floor.b.compact ? field.clientWidth * 0.43 : field.clientWidth * 0.205,
					) + 'px'}
					onclick={() => focus(i)}
					draggable={!running && card.sockets.some((s) => s.jack !== undefined && (s.pad === i || s.jack === i))}
					ondragstart={(event) => grab(event, i)}
					ondragend={() => (source = -1)}
					ondragover={(e) => {
						e.preventDefault();
						hover = i;
					}}
					ondragleave={() => (hover = -1)}
					ondrop={(e) => drop(e, i)}
				>
					<span>{fixed ? '' : '+ '}{pad.name}</span>
					{#if !fixed}<small>{pins.map((j) => card.sockets[j].options[play.pins[j]]).join(' · ')}</small>{/if}
				</button>
			{/each}
		{:else}<span class="loading">{hint || 'Fitting machines…'}</span>{/if}
	</div>
	{#if selected >= 0}
		<section class="fitter" bind:this={bench}>
			<div class="row">
				<strong>{card.pads[selected].name}</strong>
				{#each play.pinsByPad[selected] as j}
					<button class:chosen={slot === j} aria-pressed={slot === j} data-slot={j} onclick={() => (slot = j)}
						>{card.sockets[j].title}</button
					>
				{/each}
				<button class="close" aria-label="Close parts" onclick={() => (selected = slot = -1)}>×</button>
			</div>
			{#if socket}
				<div class="rack">
					<p>
						{socket.help}{#if socket.jack !== undefined}
							Drag between here and {card.pads[socket.jack].name} to toggle fiber, or tap a part.{/if}
					</p>
					<div class="choices">
						{#each socket.options as label, i}
							<button
								data-part={i}
								draggable="true"
								ondragstart={(e) => {
									e.dataTransfer?.setData('application/x-factory-part', String(i));
								}}
								ondragend={() => (hover = -1)}
								aria-pressed={play.pins[slot] === i}
								class:chosen={play.pins[slot] === i}
								onclick={() => fit(i)}
							>
								<i style={choiceStyle(i)}></i>{label}
							</button>
						{/each}
					</div>
				</div>
			{:else}
				<p>
					{play.stations[selected].last?.text ??
						'Fixed equipment. Follow its first receipt or fit parts on a machine marked +.'}
				</p>
				{@const first = receipt.marks.findIndex((m) => m.pad === selected)}
				{#if first !== -1}<button onclick={() => jump(first)}>First receipt</button>{/if}
			{/if}
		</section>
	{/if}
	<section class="controls">
		<div class="row">
			<button class="play" disabled={!art} onclick={toggle}
				>{running ? 'Pause' : end ? 'Replay' : time ? 'Resume' : '▶ Run'}</button
			>
			<button
				disabled={!art}
				onclick={() => {
					selected = slot = -1;
					seek(receipt.duration);
				}}>Finish</button
			>
			<button aria-label="Speed" onclick={() => (speed = speed === 4 ? 0.25 : speed * 2)}>{speed}×</button>
			<button disabled={!undoCount} onclick={undo}>Undo</button>
			<button onclick={() => restart()}>Reset</button>
			{#if reusable}<button onclick={() => restart(reusable)}>Try prior build</button>{/if}
			<output>{timestamp(time)}</output>
		</div>
		<input
			aria-label="Replay"
			type="range"
			min="0"
			max={receipt.duration}
			step="any"
			value={time}
			oninput={(e) => seek(e.currentTarget.valueAsNumber)}
		/>
		{#if hint}<p role="alert">{hint}</p>{/if}
		{#if end}
			<div class="result" class:passed={play.passed} aria-live="polite">
				<p>
					<strong>{play.passed ? 'Shipment cleared' : 'Try another arrangement'}</strong>
					{goalText(check)} · {prior ? amount(prior.value) + ' → ' : ''}{amount(check.value)}
				</p>
				{#if play.passed && next}<button onclick={() => open(next)}
						>Next {next.card.id === card.id ? 'goal' : 'chapter'} →</button
					>
				{:else if play.problem >= 0}<button onclick={() => jump(play.problem)}
						>{incident?.slip
							? incident.slip.complete
								? 'Trace late reply'
								: 'Trace gap'
							: 'Trace incident'}</button
					>{/if}
			</div>
			{#if compared.wait >= 0 && (compared.delta || play.problem < 0)}
				<div class="row wait">
					<button onclick={() => jump(compared.wait)}>Trace wait</button>{compared.delta ||
						receipt.marks[compared.wait].text}
				</div>
			{/if}
			{#if play.passed}
				<p>{card.lesson}</p>
				{#if play.inspect >= 0}<button onclick={() => jump(play.inspect)}>Inspect return</button>{/if}
				{#if extra && !shift.bonus}
					<button
						onclick={() => {
							if (extra) {
								open(extra);
								brief?.scrollIntoView({ block: 'start' });
							}
						}}>Extra shift · {extra.card.title}</button
					>
				{/if}
				{#if shift.bonus && play.problem >= 0}
					<button onclick={() => jump(play.problem)}>Trace late reply</button>
				{/if}
			{/if}
		{/if}
		<div class="row slip">
			<button aria-label="Previous receipt" disabled={at < 0} onclick={() => jump(at - 1)}>‹</button>
			<button aria-label="Next receipt" disabled={at >= receipt.marks.length - 1} onclick={() => jump(at + 1)}
				>›</button
			>
			<p>
				{#if stamp}<strong>{card.pads[stamp.pad].name} · {timestamp(stamp.at)}</strong> {stamp.text}
				{:else}Tap a + machine, then tap or drag a part to fit it.{#if card.sockets.some((s) => s.jack !== undefined)}
						Drag between machines to connect or cut fiber.{/if}{/if}
			</p>
			<button
				onclick={() => {
					if (running) seek(clock.playhead);
					panel = 'receipts';
				}}>Receipts</button
			>
		</div>
	</section>
	<footer>
		<a href="/preview/pallet-yard">Pallet Yard</a><span>Practice · This page keeps your edits until reload</span>
		<a href={'/preview/backend-construction?chapter=' + card.id + '&compare'}>Original bench</a>
	</footer>
	<GameWindow title="Chapters" icon="BookOpen" open={panel === 'chapters'} {dismiss} closeLabel="Close chapters">
		{#if panel === 'chapters'}
			<div class="row">
				{#each ['New Grad', 'Junior'] as tier}<button
						class:chosen={rank === tier}
						onclick={() => {
							search = '';
							rank = tier;
						}}>{tier}</button
					>{/each}
				<input type="search" aria-label="Find a chapter" placeholder="Find a chapter" bind:value={search} />
			</div>
			{#each groups as c}
				<div class="chapter">
					<button onclick={() => open(shifts.find((s) => s.card.id === c.id)!)}>{c.title}</button>
					<nav aria-label={c.title}>
						{#each shifts.filter((s) => s.card.id === c.id) as g}
							<button
								data-shift={g.key}
								title={g.card.title}
								aria-label={g.card.title}
								class:chosen={base === g}
								onclick={() => open(g)}>{completed.includes(g.key) ? '✓' : g.card.goal}</button
							>
						{/each}
					</nav>
				</div>
			{:else}<p>No match in {rank}.</p>{/each}
		{/if}
	</GameWindow>
	<GameWindow title={card.title} icon="FileText" open={panel === 'receipts'} {dismiss} closeLabel="Close receipts">
		{#if panel === 'receipts'}
			<h3>Shipment targets</h3>
			{#each receipt.checks as c, i}
				<p class="test" class:missed={end && !passes(c)}>
					{goalText(c)}
					{#if end}<b
							>{previous ? amount(previous.checks[i].value) + ' → ' : ''}{amount(c.value)}
							{passes(c) ? '✓' : '×'}</b
						>{/if}
				</p>
			{/each}
			<h3>Receipts · tap to replay</h3>
			{#each receipt.marks as m, i}
				<button class="entry" class:missed={missed(m)} class:chosen={i === at} onclick={() => jump(i)}>
					<small>{timestamp(m.at)} · {card.pads[m.pad].name}</small>{m.text}
				</button>
			{/each}
		{/if}
	</GameWindow>
</main>

<style>
	:global(body) {
		margin: 0;
		background: #0c151f;
		color: var(--lunar-text);
	}
	main {
		max-width: 1340px;
		margin: auto;
		padding: 12px 2vw;
		font: var(--game-reading);
	}
	main.above {
		display: flex;
		flex-direction: column;
	}
	.above header,
	.above .brief {
		order: -2;
	}
	.above .fitter {
		order: -1;
	}
	p,
	h1,
	h3 {
		margin: 0;
	}
	h1,
	h3 {
		font: var(--game-title);
		color: var(--lunar-sand);
	}
	h3 {
		font-size: 18px;
		margin: 18px 0 8px;
	}
	a {
		color: var(--lunar-muted);
	}
	header,
	.row,
	.brief,
	footer,
	.rack,
	.chapter,
	.test,
	.result {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	header {
		padding-bottom: 9px;
		border-bottom: 2px solid var(--lunar-track);
	}
	header,
	footer,
	.brief,
	.rack,
	.chapter,
	.test,
	.result {
		justify-content: space-between;
	}
	button,
	input {
		font: var(--game-label);
		background: #213240;
		color: var(--lunar-light);
		border: 2px solid var(--lunar-edge);
		padding: 8px 11px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button.chosen,
	button:focus-visible {
		border-color: var(--lunar-amber);
		color: var(--lunar-amber);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	.title,
	.slip p {
		flex: 1;
	}
	small,
	footer {
		font: var(--game-label);
		color: var(--lunar-muted);
	}
	nav,
	.choices {
		display: flex;
		gap: 4px;
	}
	nav button {
		min-width: 36px;
	}
	.brief {
		padding: 10px 0;
	}
	.field {
		position: relative;
		overflow: hidden;
	}
	.field canvas {
		display: block;
		image-rendering: pixelated;
	}
	.machine {
		position: absolute;
		transform: translate(-50%, 0);
		padding: 4px 2px;
		line-height: 1.3;
		color: #f7d291;
		background: #142331;
		border: 1px solid #746142;
	}
	.machine:before {
		content: '';
		position: absolute;
		bottom: 100%;
		left: 4%;
		width: 92%;
		height: calc(135 * var(--art-unit));
	}
	.machine small {
		display: block;
		color: #e0e4e8;
		font-size: 12px;
		line-height: 1.25;
		text-wrap: balance;
	}
	.machine.fixed {
		background: #101c27dc;
		color: #c3d0dc;
		border-color: transparent;
	}
	.machine.active {
		border-color: var(--lunar-mint);
	}
	.machine.here {
		background: #4c3c26;
		border-color: var(--lunar-amber);
	}
	.machine.here:before {
		outline: 2px dashed var(--lunar-amber);
		outline-offset: 1px;
	}
	.loading {
		position: absolute;
		left: 10%;
		top: 45%;
	}
	.fitter {
		padding: 12px;
		background: var(--lunar-panel);
		border-top: 2px solid var(--lunar-amber);
	}
	.row,
	.choices {
		flex-wrap: wrap;
		gap: 6px;
	}
	.rack {
		margin-top: 9px;
	}
	.rack p {
		max-width: 54%;
	}
	.choices button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 5px 9px;
	}
	i {
		display: block;
		background: url(/machines/pallet-switchbank.png) no-repeat;
		image-rendering: pixelated;
		background-size: calc(192 * var(--art-unit)) auto;
	}
	.close {
		margin-left: auto;
	}
	.controls {
		margin: 10px 0;
	}
	.play {
		background: #285340;
		border-color: #5faa87;
		min-width: 92px;
	}
	output {
		margin-left: auto;
		color: var(--lunar-sand);
	}
	input[type='range'] {
		display: block;
		width: 100%;
		margin: 4px 0;
		accent-color: #82b3c9;
		cursor: pointer;
		padding: 0;
	}
	.wait {
		margin: 5px 0;
		color: var(--lunar-sand);
	}
	.slip {
		line-height: 1.45;
	}
	.slip button {
		font-size: 15px;
		padding: 6px 12px;
	}
	strong {
		color: var(--lunar-sand);
		font-weight: 400;
	}
	.result {
		padding: 9px 11px;
		background: var(--lunar-panel);
		margin: 4px 0 7px;
		border-left: 4px solid var(--lunar-coral);
	}
	.result strong {
		color: var(--lunar-coral);
		margin-right: 12px;
	}
	.result.passed {
		border-color: var(--lunar-mint);
	}
	.passed strong {
		color: var(--lunar-mint);
	}
	footer {
		border-top: 2px solid var(--lunar-track);
		margin-top: 14px;
		padding: 10px 0;
		flex-wrap: wrap;
	}
	input[type='search'] {
		min-width: 120px;
		flex: 1;
		width: 125px;
	}
	.chapter,
	.test {
		padding: 5px 0;
		border-bottom: 1px solid var(--lunar-track);
	}
	.chapter > button,
	.entry {
		background: transparent;
		border: 1px solid transparent;
		text-align: left;
	}
	.chapter > button {
		flex: 1;
	}
	.entry {
		display: block;
		width: 100%;
		border-top-color: var(--lunar-track);
	}
	.entry small {
		display: block;
		margin-bottom: 4px;
	}
	.missed {
		color: var(--lunar-coral);
	}
	@media (max-width: 740px) {
		main {
			padding: 6px 1vw;
			font-size: 14px;
		}
		header,
		.brief {
			gap: 5px;
		}
		h1 {
			font-size: 17px;
		}
		header small {
			font-size: 11px;
		}
		nav button {
			min-width: 27px;
			padding: 6px;
		}
		button,
		.slip button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.brief {
			padding: 6px 3px;
			line-height: 1.39;
		}
		.machine {
			font-size: 12px;
		}
		.machine small {
			font-size: 11px;
		}
		.row {
			gap: 4px;
		}
		output {
			font: var(--game-label);
			font-size: 11px;
		}
		.play {
			min-width: 67px;
		}
		.rack {
			display: block;
		}
		.rack p {
			max-width: 100%;
			margin-bottom: 7px;
		}
		.fitter {
			padding: 7px;
		}
		footer span {
			order: 3;
		}
	}
</style>
