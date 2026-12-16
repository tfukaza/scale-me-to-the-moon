<script lang="ts">
	import { moveCores } from './cores';
	import type { geometry } from './floor';
	import { mounts, tierRise } from './platform';
	import type { PlacementPreview, MountMark } from './platform-floor';
	import type { Mark, OrderCard, Receipt } from './types';

	let {
		card,
		floor,
		pins,
		receipt,
		receiptWorker,
		cue,
		place,
		rebuild,
		source = $bindable(-1),
		preview = $bindable(),
	}: {
		card: OrderCard;
		floor: ReturnType<typeof geometry>;
		pins: readonly number[];
		receipt: Receipt;
		receiptWorker?: Mark;
		cue?: string;
		place: (i: number, n: number) => void;
		rebuild: (next: readonly number[]) => void;
		source?: number;
		preview?: PlacementPreview;
	} = $props();
	let hover = $state('');
	let focus = $state('');
	let lifted = $state(-1);
	const tile = (pad: number, n: number) => '[data-core-pad="' + pad + '"][data-core-tile="' + n + '"]';
	const intake = (pad: number) => '[data-intake-pad="' + pad + '"]';
	const token = 'application/x-moon-cpu';
	const banks = $derived.by(() => {
		const result = [];
		for (const [i, s] of card.sockets.entries()) {
			const bank = receipt.fitted?.[s.pad]?.cores;
			if (!bank || !s.coreSizes) continue;
			result.push({
				i,
				pad: s.pad,
				position: floor.positions[s.pad],
				count: bank.count,
				stackOnly: bank.stackOnly,
				rack: card.sockets.findIndex((port) => port.pad === s.pad && port.waitingRack),
				places: bank.rack ?? 0,
				name: bank.tool === 'store' ? 'Store' : bank.tool === 'both' ? 'Store + Clone' : 'Clone',
				size: bank.count - (s.coreSizes[pins[i] - 1] ?? 0),
				max: s.coreSizes.length - 1,
			});
		}
		return result;
	});
	const choices = $derived(banks.map(({ i }) => moveCores(card.sockets, pins, source, i)));
	function cancel() {
		source = lifted = -1;
		hover = '';
	}
	function takeCore(i: number, n: number) {
		source = i;
		lifted = n;
	}
	$effect(() => {
		void pins;
		cancel();
	});
	$effect(() => {
		const marks = new Map<number, MountMark[]>();
		for (const [k, b] of banks.entries()) {
			const tiles: MountMark[] = [];
			const offer = choices[k];
			const seat = Math.min(2, b.count);
			const worker = source < 0 && receiptWorker?.pad === b.pad && receiptWorker.until !== undefined
				? receiptWorker.workerSlot
				: undefined;
			for (let n = 0; n < 3; n++) {
				const key = tile(b.pad, n);
				const moving = b.i === source && n < seat && (b.size > 1 || lifted === n);
				if (moving || cue === key || (worker === n && n < seat)) tiles[n] = 'selected';
				else if (hover === key || focus === key) tiles[n] = 'hover';
				else if (offer && n === seat) tiles[n] = 'available';
			}
			if (b.rack >= 0 && source < 0) {
				const key = intake(b.pad);
				if (cue === key) tiles[3] = 'selected';
				else if (hover === key || focus === key) tiles[3] = 'hover';
			}
			if (tiles.some(Boolean)) marks.set(b.pad, tiles);
		}
		preview = marks.size ? { marks } : undefined;
		return () => {
			preview = undefined;
		};
	});
	// Touch scrolling to another platform must keep the picked-up machine.
	function outside(e: Event) {
		if (!(e.target instanceof Element && e.target.closest('[data-core-pad], .prompt button'))) cancel();
	}
	function deposit(next: readonly number[]) {
		cancel();
		rebuild(next);
	}
</script>

<svelte:window
	onclick={outside}
	onkeydown={(e) => {
		if (e.key === 'Escape') cancel();
	}}
/>
{#each banks as b, k}
	{@const p = b.position}
	{@const stacked = b.count > (b.stackOnly ? 1 : 2)}
	{@const dest = choices[k]}
	{@const seat = b.stackOnly ? 2 : Math.min(2, b.count)}
	{@const host = card.pads[b.pad].name}
	{@const lift = stacked ? tierRise : 0}
	{#each mounts as well, n}
		{@const existing = n < (b.stackOnly ? 1 : seat)}
		{@const key = tile(b.pad, n)}
		{@const canLift = existing && banks.some((other) => moveCores(card.sockets, pins, b.i, other.i))}
		{@const arriving = n === seat ? dest : undefined}
		{@const take = existing && canLift && source < 0}
		{@const action = arriving
			? 'Move here'
			: b.i === source
				? 'Cancel move'
				: take
					? 'Move'
					: existing
						? 'Remove'
						: stacked
							? 'Remove lower floor'
							: n === 2
								? 'Copy floor'
								: 'Fit'}
		{@const text = host + ' · ' + action + ' · ' + b.name}
		{#if p && (existing || n === seat) && (n !== 2 || stacked || pins[b.i] < b.max)}
			<button
				type="button"
				class:occupied={existing}
				class:incoming={!!arriving}
				class:moving={b.i === source && existing}
				data-core-pad={b.pad}
				data-core-tile={n}
				title={text}
				aria-label={text}
				disabled={(source >= 0 && b.i !== source && !arriving) ||
					(source < 0 && existing && !take && pins[b.i] === 0)}
				style:left={(p.x + well.x) * floor.unit + 'px'}
				style:top={(p.y + well.y - lift - (existing ? 22 : 4)) * floor.unit + 'px'}
				onpointermove={() => (hover = key)}
				onpointerleave={() => (hover = '')}
				onfocus={(e) => (focus = e.currentTarget.matches(':focus-visible') ? key : '')}
				onblur={() => (focus = '')}
				draggable={canLift}
				ondragstart={(e) => {
					takeCore(b.i, n);
					e.dataTransfer?.setData(token, String(source));
				}}
				ondragend={cancel}
				ondragover={(e) => {
					if (arriving) {
						hover = key;
						e.preventDefault();
					}
				}}
				ondragleave={() => (hover = '')}
				ondrop={(e) => {
					e.preventDefault();
					if (arriving && e.dataTransfer?.getData(token) === String(source)) deposit(arriving);
				}}
				onclick={() => {
					if (arriving) deposit(arriving);
					else if (source >= 0) cancel();
					else if (take) takeCore(b.i, n);
					else place(b.i, pins[b.i] + (existing || stacked ? -1 : 1));
				}}
			>
				{#if arriving}<span>+{card.sockets[b.i].coreSizes![arriving[b.i]] - b.count}</span>
				{:else if b.i === source && existing && lifted === n}<span>−{b.size}</span>
				{:else if n === 2 && source < 0}<span class="tier"><i class:stacked></i>{stacked ? '−' : '+'}</span>
				{:else if (hover === key || focus === key) && source < 0}<span>{action} {b.name}</span>{/if}
			</button>
		{/if}
	{/each}
	{#if b.rack >= 0 && p}
		{@const socket = card.sockets[b.rack]}
		{@const current = pins[b.rack]}
		{@const next = (current + 1) % socket.options.length}
		{@const label = socket.title + ' · ' + socket.options[current] + ' → ' + socket.options[next]}
		<!-- The latch and its pressure keys share one ground-floor control. -->
		<button
			type="button"
			class="intake"
			class:fitted={b.places > 0}
			data-intake-pad={b.pad}
			aria-label={label}
			disabled={source >= 0}
			style:left={(p.x - 93) * floor.unit + 'px'}
			style:top={(p.y - 10) * floor.unit + 'px'}
			style:--places={b.places}
			onpointermove={() => (hover = intake(b.pad))}
			onpointerleave={() => (hover = '')}
			onfocus={(e) => (focus = e.currentTarget.matches(':focus-visible') ? intake(b.pad) : '')}
			onblur={() => (focus = '')}
			onclick={() => place(b.rack, next)}
		>
			{#if !b.places}<i aria-hidden="true">+</i>{/if}
			<span>{next ? socket.title + ' → ' + socket.options[next] : 'Remove rack'}</span>
		</button>
	{/if}
{/each}

<style>
	button {
		position: absolute;
		transform: translate(-50%, -50%);
		width: max(44px, calc(68 * var(--art-unit)));
		height: max(36px, calc(39 * var(--art-unit)));
		background: none;
		border: 0;
		padding: 0;
		color: var(--lunar-light);
		outline: none;
		cursor: pointer;
	}
	button.occupied {
		height: max(40px, calc(56 * var(--art-unit)));
	}
	button.intake {
		width: max(26px, calc(24 * var(--art-unit)));
		height: max(22px, calc(18 * var(--art-unit)));
	}
	/* The fitted keys advance 12 across and 7 down in pallet-intake-rack.js.
	   Leave the area above the rail free for the CPU and floor controls. */
	.intake.fitted::before {
		content: '';
		position: absolute;
		left: 50%;
		top: calc(50% - 8 * var(--art-unit));
		width: calc((12 * var(--places) + 8) * var(--art-unit));
		height: calc((7 * var(--places) + 26) * var(--art-unit));
		--depth: calc(21 * var(--art-unit));
		clip-path: polygon(0 0, 100% calc(100% - var(--depth)), 100% 100%, 0 var(--depth));
	}
	.intake i {
		position: absolute;
		right: 68%;
		top: 82%;
		line-height: 14px;
		width: 15px;
		font-size: 12px;
		font-style: normal;
		background: #152837;
		border: 1px solid #708d9a;
	}
	.intake span {
		display: none;
		top: calc(100% + 20px);
		transform: translateX(-84%);
	}
	.intake:hover span,
	.intake:focus-visible span {
		display: block;
	}
	button[draggable='true'] {
		cursor: grab;
	}
	button:disabled {
		pointer-events: none;
	}
	button:hover,
	button:focus-visible {
		z-index: 1;
	}
	span {
		pointer-events: none;
		position: absolute;
		left: 50%;
		transform: translate(-50%, -50%);
		white-space: nowrap;
		font-size: 12px;
		padding: 2px 4px;
		color: #d7e7eb;
		background: #152837;
		border: 1px solid #708d9a;
	}
	.tier {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.tier i {
		width: 12px;
		height: 5px;
		background: #93aab6;
		border-bottom: 2px solid #4a6b7a;
	}
	.tier i.stacked {
		height: 11px;
		background: linear-gradient(to bottom, var(--lunar-mint) 4px, transparent 4px 6px, var(--lunar-mint) 6px);
	}
	.occupied span {
		top: 0;
	}
	.incoming span {
		border-color: var(--lunar-mint);
		color: var(--lunar-mint);
	}
	.moving span {
		border-color: #d7e7eb;
	}
</style>
