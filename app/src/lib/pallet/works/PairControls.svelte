<script lang="ts" module>
	import type { PairedTrace } from './paired-trace';
	import type { Socket } from './types';
	import { part } from './cluster-deck';

	const policies = ['sync', 'decline', 'promote', 'fence'] as const;
	interface Switch { rule: typeof policies[number]; index: number }

	/** Match the installed hardware. A roof may own confirmation itself. */
	export function pairControls(slots: readonly number[], sockets: readonly Socket[]) {
		const switches: Switch[] = [];
		for (const index of slots) {
			const socket = sockets[index];
			if (socket.options.length !== 2) continue;
			const setting = part(socket, 0);
			const rule = policies.find(key => key in setting);
			if (rule) switches.push({ rule, index });
		}
		if (switches.length) return switches;
	}
</script>

<script lang="ts">
	let { switches, pair, time, left, top, unit, compact, replica, pins, sockets, place }: {
		switches: readonly Switch[];
		pair?: PairedTrace;
		time: number;
		left: number;
		top: number;
		unit: number;
		compact: boolean;
		replica: boolean;
		pins: readonly number[];
		sockets: readonly Socket[];
		place: (index: number, value: number) => void;
	} = $props();

	// On tall decks keep the replica controls level with the shelf, out
	// of the playback bar. Avoid the first bend where the fiber leaves SQL.
	const beside = $derived(compact && replica && switches.length === 2);
	const single = $derived(switches.length === 1 && switches[0].rule === 'decline');
	const small = $derived(compact && unit <= .55);
	const between = $derived(small && !replica);
	const stack = $derived(compact && !replica && switches.length === 2);
	const gap = $derived(beside ? 2 * Math.min(left - 110, Math.max(50, Math.ceil((small ? 110 : 74) * unit))) : 4);
	const half = $derived(single ? 45 : stack ? 53 : 53 * switches.length + gap * (switches.length - 1) / 2);
	const x = $derived(replica ? left : between ? left - Math.ceil(76 * unit) - half
		: compact ? left + 24 : left + Math.min(0, Math.floor(103 * unit) - half - 32));
	const y = $derived(beside ? top - Math.round((small ? 84 : 100) * unit) - 22
		: between ? Math.max(0, top - Math.round(70 * unit) - (stack ? 64 : 22)) : top + 23);

	// The tape is sampled in place. Keep the switch and its hit area still
	// as the current writer and the remaining time on the old lease change.
	const cut = $derived.by(() => { void time; return pair?.cut; });
	const state = $derived.by(() => { void time; return pair?.state; });
	const lease = $derived.by(() => { void time; return Math.ceil(pair?.leaseLeft ?? 0); });
	const overlap = $derived(state === 'promoted' && lease > 0);
</script>

<div class="site-rules" class:single class:stack style:--x={x + 'px'} style:--half={half + 'px'}
	style:top={y + 'px'} style:gap={gap + 'px'}>
	{#each switches as { rule, index }}
		{@const socket = sockets[index]}
		{@const option = socket.options[pins[index]]}
		{@const down = rule === 'decline' && cut}
		{@const takeover = rule === 'promote' && state && state !== 'writer'}
		{@const timer = rule === 'fence' && state && state !== 'writer'}
		<button data-rule={rule} aria-label={socket.title + ' · ' + option} title={socket.help}
			aria-pressed={pins[index] === 1} onclick={() => place(index, 1 - pins[index])}
			class:active={down || takeover || (timer && lease > 0)} class:unsafe={timer && overlap}>
			<span>{down ? 'Link cut' : takeover ? (state === 'lost' ? 'Writer lost' : 'New writer')
				: timer ? (lease ? (overlap ? 'Overlap ' : 'Lease ') + lease + ' ms' : 'Expired lease')
				: socket.title}<i aria-hidden="true"></i></span>
			<span>{option}</span>
		</button>
	{/each}
</div>

<style>
	.site-rules {
		position: absolute;
		z-index: 1;
		display: flex;
		transform: translateX(-50%);
		left: clamp(var(--half), var(--x), 100% - var(--half));
		pointer-events: none;
	}
	button {
		pointer-events: auto;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		width: 106px;
		height: 44px;
		padding: 2px;
		box-sizing: border-box;
		background: #14202a;
		border: 1px solid var(--lunar-rim);
		color: var(--lunar-light);
		font: var(--game-label);
		font-size: 11px;
		gap: 3px;
		white-space: nowrap;
		cursor: pointer;
		touch-action: manipulation;
	}
	.single button { width: 90px; }
	.stack { flex-direction: column; }
	span:first-child { display: flex; gap: 4px; align-items: center; color: var(--lunar-muted); }
	i { width: 15px; height: 8px; background: #435968; }
	i::after { content: ''; display: block; width: 7px; height: 8px; background: var(--lunar-muted); }
	[aria-pressed=true] i::after { margin-left: auto; background: var(--lunar-mint); }
	[aria-pressed=true] span + span { color: var(--lunar-mint); }
	.active { border-color: var(--lunar-sand); }
	.active span:first-child { color: var(--lunar-sand); }
	.unsafe { border-color: var(--lunar-coral); }
	.unsafe span:first-child { color: var(--lunar-coral); }
	button:hover:not(.active), button:focus-visible { border-color: var(--lunar-light); }
</style>
