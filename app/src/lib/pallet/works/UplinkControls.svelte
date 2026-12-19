<script lang="ts">
	import type { OpenHost, LineMount } from './roof-yard';

	let { host, mounts, position, change, dismiss }: {
		host: OpenHost;
		mounts: readonly LineMount[];
		position: 'below' | 'sides' | 'stack';
		change: (index: number, value: number) => void;
		dismiss: () => void;
	} = $props();

	function adjust(index: number, delta: number) {
		const { play } = host;
		const count = play.shift.card.sockets[index].options.length;
		dismiss();
		change(index, (play.pins[index] + delta + count) % count);
	}
</script>

<div class="ends" class:beside={position !== 'below'} class:stack={position === 'stack'}>
	{#each mounts as { pad, indices }}
		{@const name = host.play.shift.card.pads[pad].name}
		<div class="flowControls desktop-panel" role="group" aria-label={name}>
			<button class="machine" aria-label={'Inspect ' + name + ' equipment'} data-peer={pad === host.pad ? pad : undefined}
				onclick={() => { dismiss(); host.inspect(pad); }}>{name} ↗</button>
			{#each indices as index}
				{@const port = host.play.shift.card.sockets[index]}
				{@const value = host.play.pins[index]}
				<button aria-label={port.title + ' · ' + port.options[value]}
					data-intake-pad={port.waitingRack ? pad : undefined}
					data-core-pad={port.coreSizes ? pad : undefined} data-core-tile={port.coreSizes ? value + 1 : undefined}
					title={'Change to ' + port.options[(value + 1) % port.options.length] + ' · ' + port.help}
					onkeydown={e => {
						if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
						e.preventDefault();
						e.stopPropagation();
						adjust(index, e.key === 'ArrowLeft' ? -1 : 1);
					}}
					onclick={e => adjust(index, e.shiftKey ? -1 : 1)}>
					{port.title}<span>{port.options[value]} ↻</span>
				</button>
			{/each}
		</div>
	{/each}
</div>

<style>
	.ends {
		display: flex; justify-content: space-between; gap: 4px;
		margin: 0 auto; max-width: 480px;
	}
	.beside {
		position: absolute; top: 57%; left: 50%; transform: translateX(-50%);
		width: calc(var(--deck-span) + 304px); max-width: 100%; pointer-events: none;
	}
	.flowControls {
		display: grid; grid-template-columns: 44fr 56fr; gap: 2px;
		width: 50%; min-width: 0; pointer-events: auto;
	}
	.beside .flowControls { width: 148px; }
	.stack { top: 43%; }
	.stack .flowControls { width: 80px; grid-template-columns: 1fr; }
	button {
		cursor: pointer; min-height: 44px; padding: 1px;
		color: var(--lunar-light); background: var(--lunar-raised); border: 1px solid var(--lunar-edge);
		font: var(--game-label); font-size: 11px;
	}
	button:hover, button:focus-visible { border-color: var(--lunar-mint); }
	.machine { grid-column: 1 / -1; background: var(--lunar-panel); }
	span { display: block; color: var(--lunar-mint); }
</style>
