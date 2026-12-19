<script lang="ts" module>
	import type { Fitted, Socket } from './types';
	import { part } from './cluster-deck';

	/** A loan switch only belongs on a worker wired to the broker.
	 * Read the fitting keys, never a station name or a translated caption. */
	export function poolControl(fitted: Fitted | undefined, slots: readonly number[], sockets: readonly Socket[]) {
		if (fitted?.lanes && slots.length === 1 && 'reserved' in part(sockets[slots[0]], 0))
			return { dial: slots[0] };
		if (!fitted?.sources || !fitted.tier) return;
		let loan: number | undefined, dial: number | undefined;
		for (const slot of slots) {
			const choice = part(sockets[slot], 0);
			if ('lend' in choice || 'borrow' in choice) loan = slot;
			if ('extra' in choice) dial = slot;
		}
		if (loan !== undefined) return { loan, dial, count: fitted.tier, sources: fitted.sources };
	}
</script>

<script lang="ts">
	let { pool, left, top, unit, compact, split, helping, pins, sockets, place, inspect }: {
		pool: NonNullable<ReturnType<typeof poolControl>>;
		left: number;
		top: number;
		unit: number;
		compact: boolean;
		split: boolean;
		helping: boolean;
		pins: readonly number[];
		sockets: readonly Socket[];
		place: (index: number, value: number) => void;
		inspect: (index: number) => void;
	} = $props();

	const broker = $derived(pool.loan === undefined);
	const dial = $derived(pool.dial);
	const loan = $derived(pool.loan);
	const lane = $derived(!split ? 'Shared' : pool.sources?.[0] === 1 ? 'Priority' : 'Normal');
	const enabled = $derived(pool.sources?.length === 2);
	const capacity = $derived(pool.count + ' ' + lane);
	// When the two machines are one above the other, leave the lower
	// machine's workbench free. Put the switch beside the upper machine.
	const beside = $derived(dial === undefined);
	const x = $derived(beside ? left + (compact ? -1 : 1) * (48 + Math.ceil(48 * unit)) : left);
	const y = $derived(beside ? top - Math.max(60, Math.round(86 * unit)) - 22 : top + 24);
</script>

<div class="pool-target" class:broker class:rent={!broker && dial !== undefined}
	style:--mount-x={x + 'px'} style:top={y + 'px'}>
	{#if dial !== undefined}
		{@const socket = sockets[dial]}
		<button class="nudge" aria-label={'Decrease ' + socket.title} data-decrease={dial}
			disabled={!pins[dial]} onclick={() => place(dial, pins[dial] - 1)}>
			−{#if !broker}<small>Return</small>{/if}
		</button>
	{/if}

	{#if loan !== undefined && split}
		{@const socket = sockets[loan]}
		{@const state = socket.options[pins[loan]]}
		<button class="policy" aria-label={socket.title + ' · ' + state} aria-pressed={enabled}
			title={capacity + (pool.count === 1 ? ' slot. ' : ' slots. ') + socket.help}
			class:helping onclick={() => place(loan, 1 - pins[loan])}>
			<span class="toggle">{capacity}<i aria-hidden="true"></i></span>
			<span>Idle · {state}</span>
		</button>
	{:else if dial !== undefined}
		{@const socket = sockets[dial]}
		{@const state = socket.options[pins[dial]]}
		<button class="reading" aria-label={socket.title + ' · ' + state}
			title={socket.help} onclick={() => inspect(dial)}>
			<span>{broker ? 'Reserve' : capacity}</span>
			<span>{state}</span>
		</button>
	{:else}
		<span class="shared">{capacity}</span>
	{/if}

	{#if dial !== undefined}
		{@const socket = sockets[dial]}
		<button class="nudge" aria-label={'Increase ' + socket.title} data-increase={dial}
			disabled={pins[dial] + 1 >= socket.options.length} onclick={() => place(dial, pins[dial] + 1)}>
			+{#if !broker}<small>Rent</small>{/if}
		</button>
	{/if}
</div>

<style>
	.pool-target {
		position: absolute;
		z-index: 1;
		display: flex;
		align-items: center;
		transform: translateX(-50%);
		left: clamp(42px, var(--mount-x), 100% - 42px);
	}
	/* Both rows fit at the same height on a 320 px floor. */
	.broker { left: clamp(74px, var(--mount-x), 100% - 244px); }
	.rent { left: clamp(232px, var(--mount-x), 100% - 86px); }
	button, .shared {
		box-sizing: border-box;
		background: #14202a;
		color: var(--lunar-light);
		font: var(--game-label);
		font-size: 11px;
		white-space: nowrap;
	}
	button {
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		width: 80px;
		height: 44px;
		gap: 3px;
		border: 1px solid var(--lunar-rim);
		padding: 1px;
		cursor: pointer;
		touch-action: manipulation;
	}
	.shared { padding: 4px 7px; color: var(--lunar-muted); }
	.nudge { width: 44px; font-size: 16px; line-height: 1; }
	.nudge small { font-size: 11px; }
	.broker .reading { width: 56px; }
	.reading span + span, .policy[aria-pressed=true] span + span { color: var(--lunar-mint); }
	.toggle { display: flex; align-items: center; justify-content: space-between; width: 73px; }
	.toggle i { width: 15px; height: 8px; background: #435968; }
	.toggle i::after { content: ''; display: block; width: 7px; height: 8px; background: var(--lunar-muted); }
	[aria-pressed=true] i::after { margin-left: auto; background: var(--lunar-mint); }
	.policy.helping { border-color: var(--lunar-sand); background: #3c3222; }
	.policy.helping .toggle i::after { background: var(--lunar-sand); }
	button:disabled { color: var(--lunar-rim); cursor: default; }
	button:hover:enabled, button:focus-visible { border-color: var(--lunar-light); }
</style>
