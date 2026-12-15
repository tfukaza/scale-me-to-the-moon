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
		enabled,
		stamp,
	}: {
		sockets: readonly Socket[];
		pad: number;
		pins: readonly number[];
		place: (index: number, value: number) => void;
		unit: number;
		enabled: boolean;
		stamp?: ModuleFrame['sockets'][number]['stamp'];
	} = $props();
	const rows = $derived(
		sockets.flatMap((s, index) =>
			s.pad === pad && s.symbols ? [{ index, title: s.title, keys: s.symbols }] : [],
		),
	);
	const px = (n: number) => n * unit + 'px';
</script>

<div class="stamps" role="group" aria-label="Filter stamps sent to B">
	{#each rows as row, r}
		{@const reading = stamp?.loaded === (r === 0)}
		<div class="rail">
			<div class="tray" class:reading title={row.title}>
				<i class:loaded={r === 0}></i>
			</div>
			{#each row.keys as key, k}
				{@const bit = 1 << k}
				{@const [x, y, w, h] = frames[key.part][5]}
				{@const name = row.title + ' · ' + key.name}
				<button
					data-reading={(reading && stamp?.part === key.part) || undefined}
					data-stamp={row.index + '-' + bit}
					aria-label={name}
					title={name}
					disabled={!enabled}
					aria-pressed={!!(pins[row.index] & bit)}
					onclick={() => place(row.index, pins[row.index] ^ bit)}
				>
					<i style:width={px(w)} style:height={px(h)} style:background-position={px(-x) + ' ' + px(-y)}></i>
				</button>
			{/each}
			<b aria-hidden="true">→ B</b>
		</div>
	{/each}
</div>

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
	button,
	.tray {
		width: max(39px, calc(36 * var(--art-unit)));
		height: max(36px, calc(32 * var(--art-unit)));
	}
	button {
		cursor: pointer;
		touch-action: manipulation;
		padding: 0;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
	}
	button[aria-pressed='true'] {
		background: #285249;
		border-color: var(--lunar-mint);
		border-bottom: 3px solid var(--lunar-mint);
	}
	button[aria-pressed='false']:not([data-reading]) i {
		opacity: 0.56;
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
	button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	b {
		color: var(--lunar-mint);
		padding-inline: 4px;
		font: var(--game-label);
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
