<script lang="ts">
	import { frames } from './parts.json';
	import type { ModuleFrame } from './module-trace';
	import type { Socket } from './types';
	let {
		sockets,
		pad,
		pins,
		place,
		unit,
		disabled,
		armed,
		outputs,
		stamp,
	}: {
		sockets: readonly Socket[];
		pad: number;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		unit: number;
		disabled: boolean;
		armed: boolean;
		outputs?: readonly [number, number];
		stamp?: ModuleFrame['sockets'][number]['stamp'];
	} = $props();
	const rows = $derived(
		sockets.flatMap((s, index) =>
			s.pad === pad && s.symbols ? [{ index, keys: s.symbols }] : [],
		),
	);
	const px = (n: number) => n * unit + 'px';
	// A pin edit releases the selected module. Keep the other switches
	// reachable until this tray closes, even before fitting a Router.
	let edited = $state(false);
	$effect(() => {
		if (disabled) edited = false;
	});
	const active = $derived(stamp && rows[stamp.loaded ? 0 : 1]);
	const index = $derived(active?.keys.findIndex((key) => key.part === stamp?.part) ?? -1);
	const owner = $derived(stamp?.destination === undefined ? undefined : outputs?.indexOf(stamp.destination));
</script>

{#snippet part(n: number)}
	{@const [x, y, w, h] = frames[n][5]}
	<i style:width={px(w)} style:height={px(h)} style:background-position={px(-x) + ' ' + px(-y)}></i>
{/snippet}

{#if !disabled && (armed || edited)}
	<div class="stamps" role="group" aria-label="Filter · Choose an owner for each stamp">
		{#each rows as row, r}
			{@const operation = r === 0 ? 'Write' : 'Read'}
			<div class="rail" role="group" aria-label={operation}>
				<div class="tray" class:reading={active === row} title={operation}>
					<i class:loaded={r === 0}></i>
				</div>
				{#each row.keys as key, k}
					{@const bit = 1 << k}
					{@const marked = !!(pins[row.index] & bit)}
					{@const name = operation + ' · ' + key.name + ' · Owner ' + (marked ? 'B' : 'A')}
					<button
						data-reading={(active === row && index === k) || undefined}
						data-stamp={row.index + '-' + bit}
						aria-label={name}
						title={name + ' · Switch to ' + (marked ? 'A' : 'B')}
						aria-pressed={marked}
						onclick={() => {
							edited = true;
							place(row.index, pins[row.index] ^ bit);
						}}
					>
						{@render part(key.part)}
						<b class:marked>{marked ? 'B' : 'A'}</b>
					</button>
				{/each}
			</div>
		{/each}
	</div>
{:else if stamp && active && index >= 0}
	{@const label = owner === 0 ? 'A' : owner === 1 ? 'B' : undefined}
	<div
		class="stamps rail live"
		data-reading
		data-stamp={active.index + '-' + (1 << index)}
		data-owner={label}
	>
		<div class="tray"><i class:loaded={stamp.loaded}></i></div>
		{@render part(stamp.part)}
		<b class:marked={owner === 1}>{label ? '→ ' + label : '…'}</b>
	</div>
{/if}

<style>
	.stamps {
		position: absolute;
		width: max-content;
		transform: translateX(-50%);
		padding: 3px;
		background: var(--lunar-inset);
		border: 1px solid var(--lunar-edge);
	}
	.rail,
	.tray,
	button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
	}
	.rail + .rail {
		margin-top: 3px;
	}
	.tray,
	button {
		height: max(36px, calc(32 * var(--art-unit)));
	}
	.tray {
		width: max(39px, calc(36 * var(--art-unit)));
	}
	button {
		width: max(47px, calc(24 * var(--art-unit) + 21px));
		cursor: pointer;
		touch-action: manipulation;
		padding: 0;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
	}
	button[aria-pressed='true'] {
		background: #285249;
		border-color: var(--lunar-mint);
	}
	button[data-reading] {
		outline: 2px solid var(--lunar-light);
		outline-offset: -2px;
	}
	.tray.reading {
		background: #30475b;
	}
	button:hover,
	button:focus-visible {
		outline: 2px solid var(--lunar-cyan);
	}
	b {
		color: var(--lunar-light);
		font: var(--game-label);
	}
	b.marked {
		color: var(--lunar-mint);
	}
	.live {
		width: max(112px, calc(60 * var(--art-unit) + 50px));
		pointer-events: none;
	}
	.live b {
		width: 36px;
		text-align: center;
	}
	i {
		display: block;
		image-rendering: pixelated;
		background: url(/machines/pallet-parts.png) no-repeat;
		background-size: calc(128 * var(--art-unit)) auto;
	}
	.tray i,
	.loaded::before {
		width: calc(36 * var(--art-unit));
		height: calc(32 * var(--art-unit));
		background: url(/machines/pallet-yard.png) no-repeat;
		background-size: calc(288 * var(--art-unit)) auto;
		background-position: calc(-4 * var(--art-unit)) calc(-263 * var(--art-unit));
	}
	.loaded::before {
		content: '';
		display: block;
		position: relative;
		top: calc(-6 * var(--art-unit));
		background-position: calc(-4 * var(--art-unit)) calc(-227 * var(--art-unit));
	}
</style>
