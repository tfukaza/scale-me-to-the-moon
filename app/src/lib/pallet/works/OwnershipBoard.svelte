<script lang="ts">
	import type { sitePlan } from './construction';
	import type { Playback } from './playback';
	import { markerPin, ringContact, type Move, type OwnerStations } from './ownership-floor';

	let { play, owners, floor, time, onindex, seek, pause, drag = $bindable() }: {
		play: Playback;
		owners: OwnerStations;
		floor: ReturnType<typeof sitePlan>;
		time: number;
		onindex: (index: number, pin: number) => void;
		seek: (time: number) => void;
		pause: () => void;
		drag?: Move;
	} = $props();

	const trace = $derived(play.migration!);
	const board = $derived(trace.board);
	const sockets = $derived(play.shift.card.sockets);
	const reading = $derived.by(() => { void time; return trace.reading; });
	const inventory = $derived(drag ? trace.plans[drag.slot][drag.pin] : board);
	const router = $derived(floor.bases[owners.router]);
	const unit = $derived(floor.unit);
	const center = $derived(floor.feet[owners.router]);
	const count = $derived(board.fractions.length);
	const sideHeight = $derived(Math.max(92, 70 * unit + 46));
	const jobs = [
		['copy', 'Snapshot'], ['catch', 'Replay'], ['verify', 'Check'], ['switch', 'Switch'],
	] as const;

	let held: { slot: number; id: number; x: number; y: number } | undefined;

	// Keep a full target for the Node.js inspector at the center. When
	// zoomed out, put the grip just outward of its post, still over the
	// post itself. Drag travel stays relative to the original contact.
	function grip(x: number, y: number, side: number) {
		let dx = (x - center.x) * unit;
		let dy = (y - center.y) * unit;
		if (Math.abs(dx) < 45 && Math.abs(dy) < 45) {
			if (Math.abs(dx) >= Math.abs(dy)) dx = Math.sign(dx) * 45;
			else dy = Math.sign(dy) * 45;
		}
		// At minimum zoom, adjacent grips on a common corner each
		// take their own half of the rail. Keep the tap on the post.
		if (unit < 0.8 && Math.abs(dx) >= 45 && Math.abs(dy) < 22) dy = 22 * Math.sign(side - center.y);
		return { x: center.x * unit + dx, y: center.y * unit + dy };
	}
	function cycle(index: number, step = 1) {
		const size = sockets[index].options.length;
		onindex(index, (play.pins[index] + step + size) % size);
	}
	function start(e: PointerEvent, slot: number) {
		if (!e.isPrimary || e.button !== 0 || held) return;
		pause();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		held = { slot, id: e.pointerId, x: e.clientX, y: e.clientY };
	}
	function move(e: PointerEvent) {
		if (!held || e.pointerId !== held.id) return;
		if (!drag && Math.hypot(held.x - e.clientX, held.y - e.clientY) < 5) return;
		const slot = held.slot;
		const pin = markerPin(unit, e, slot, board, held);
		if (drag?.pin !== pin) drag = { slot, pin };
	}
	function release(e: PointerEvent) {
		if (!held || e.pointerId !== held.id) return;
		const index = owners.arcs[held.slot];
		const pin = drag?.pin;
		cancel();
		if (pin === undefined) cycle(index);
		else if (pin !== play.pins[index]) onindex(index, pin);
	}
	function cancel() {
		held = undefined;
		drag = undefined;
	}
</script>

<!-- The router owns the address rail. A projection changes counts only,
	leaving the measured commands and visits intact until release. -->
<div class="totals" style:left={center.x * unit + 'px'} style:top={center.y * unit - sideHeight - 48 + 'px'}>
	{drag ? 'Plan · ' : ''}D{count + 1} · {inventory.moved} moves · Gap {inventory.spread}
</div>
{#each owners.arcs as index, i}
	{@const pin = drag?.slot === i ? drag.pin : play.pins[index]}
	{@const value = sockets[index].options[pin]}
	{@const marker = ringContact(floor.camera, router, (i + board.stops[pin]) / count)}
	{@const side = ringContact(floor.camera, router, (i + 0.5) / count)}
	{@const handle = grip(marker.x, marker.y - (pin ? 12 : 0), side.y)}
	{@const x = center.x * unit + Math.sign(side.x - center.x) * Math.max(113, 132 * unit)}
	{@const y = center.y * unit + Math.sign(side.y - center.y) * sideHeight}
	<button class="label" class:lit={i === drag?.slot} title={sockets[index].help}
		aria-label={'Disk ' + (i + 1) + ' marker · ' + value}
		style:left={'clamp(48px, ' + x + 'px, 100% - 48px)'} style:top={y - 22 + 'px'}
		onclick={() => cycle(index)}
		onkeydown={e => {
			if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				e.preventDefault();
				cycle(index, e.key === 'ArrowLeft' ? -1 : 1);
			}
		}}>
		<strong>D{i + 1} · {value}</strong><span>{inventory.loads[i]} left · {inventory.assigned[i] ? '−' + inventory.assigned[i] : '0'}</span>
	</button>
	<button class="post" aria-label={'Move marker ' + (i + 1)} tabindex="-1"
		style:left={'clamp(22px, ' + handle.x + 'px, 100% - 22px)'} style:top={handle.y - 22 + 'px'}
		onpointerdown={e => start(e, i)} onpointermove={move} onpointerup={release}
		onpointercancel={cancel} onlostpointercapture={cancel}
		onclick={e => { if (!e.detail) cycle(index); }}></button>
{/each}
{#if board.live}
	{#each jobs as [action, job], i}
		{@const index = owners.commands[action]}
		{#if index !== undefined}
			{@const socket = sockets[index]}
			{@const pad = socket.pad}
			{@const point = floor.positions[pad]}
			{@const pin = play.pins[index]}
			{@const cue = trace.commands[i]}
			{@const reached = cue && cue.at <= time}
			{@const y = pad === owners.router
				? center.y * unit + sideHeight + 27
				: (point.y + 37) * unit + 69 + (action === 'verify' ? 47 : 0)}
			<div class="job" class:source={action === 'copy'} role="group" aria-label={socket.title} title={socket.help}
				style:left={action === 'copy' ? 'clamp(56px, ' + point.x * unit + 'px, 100% - 230px)' :
					'clamp(' + (pad === owners.destination ? '230px' : '86px') + ', ' + point.x * unit + 'px, 100% - 86px)'} style:top={y + 'px'}>
				{#if action === 'copy'}
					<button data-owner-pad={pad} onclick={() => cycle(index)}>
						<span>{job} · {cue ? cue.at / 1000 + ' s' : '—'}</span><strong>{socket.options[pin]}</strong>
					</button>
					{#if reading && board.moved}
						{@const landed = trace.copiedAt}
						<button disabled={landed === undefined} aria-label="Jump to last snapshot arrival"
							title="When did the last snapshot row reach its new disk?" onclick={() => landed !== undefined && seek(landed)}>
							<span>{reading.copied}/{board.moved} copied</span>
							<strong>{landed !== undefined && time >= landed ? landed + ' ms' : 'Last row'} ↗</strong>
						</button>
					{/if}
				{:else}
					<button disabled={!pin} aria-label={job + ' earlier'} onclick={() => cycle(index, -1)}>−</button>
					<button class="jump" disabled={!cue} title={'Jump to ' + job} aria-label={'Jump to ' + job}
						data-owner-pad={pad} onclick={() => cue && seek(cue.at)}>
						<span>{job}</span><strong class:miss={reached && !cue?.accepted}>{reached ? (!cue?.accepted ? '× ' : '✓ ') : ''}{socket.options[pin]}</strong>
					</button>
					<button disabled={pin === socket.options.length - 1} aria-label={job + ' later'} onclick={() => cycle(index)}>+</button>
				{/if}
			</div>
		{/if}
	{/each}
{/if}

<style>
	.totals, .label, .post, .job {
		position: absolute;
		transform: translateX(-50%);
		z-index: 2;
	}
	.totals, button {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 2px 5px;
		gap: 3px;
		border: 1px solid var(--lunar-rim);
		background: #14202a;
		color: var(--lunar-light);
		font: var(--game-label);
		font-size: 11px;
		white-space: nowrap;
		box-sizing: border-box;
	}
	.totals { pointer-events: none; color: var(--lunar-sand); }
	button { min-width: 44px; height: 44px; cursor: pointer; touch-action: manipulation; }
	button:disabled { cursor: default; opacity: .5; }
	button:hover:enabled, button:focus-visible, .lit { border-color: var(--lunar-light); }
	.label { width: 96px; }
	.label strong, .job strong { color: var(--lunar-mint); }
	.job .miss { color: var(--lunar-coral); }
	.post { background: transparent; border: none; touch-action: none; cursor: grab; }
	.post:active { cursor: grabbing; }
	.job { display: flex; gap: 2px; }
	.source { flex-direction: column; width: 112px; gap: 3px; }
	.jump { width: 74px; }
</style>
