<script lang="ts">
	import { kindArt } from './machine-sprites';
	import { serviceArt, type ServiceArt } from './service-art';
	import { isStackArt, stackArt, stackTiers } from './stack-art';
	let { kind, level = 1, art }: { kind: string; level?: number; art?: ServiceArt } = $props();
	const families = ['client', 'app', 'cache', 'primary', 'replica', 'router', 'balance'];
	const model = $derived(art ?? kindArt[kind]);
	const stack = $derived(isStackArt(model));
	const row = $derived(isStackArt(model) ? stackArt.indexOf(model) : model ? serviceArt.indexOf(model)
		: families.indexOf(kind));
	const columns = $derived(isStackArt(model) ? stackTiers(model) : art || row === 0 ? 1 : 4);
	const column = $derived(Math.max(0, Math.min(columns - 1, Math.floor(level) - 1)));
</script>

<span aria-hidden="true" class="machine-badge" class:service={!!art && !stack} class:stack
	style:--column={column} style:--row={row} style:--rows={stack ? stackArt.length : art ? serviceArt.length : families.length}></span>

<style>
	.machine-badge {
		--cell: calc(24 * var(--art-unit, 1px));
		display: inline-block;
		width: var(--cell);
		height: var(--cell);
		flex: none;
		background: url('/machines/control-atlas.png') no-repeat;
		background-size: calc(4 * var(--cell)) calc(var(--rows) * var(--cell));
		background-position: calc(-1 * var(--column) * var(--cell)) calc(-1 * var(--row) * var(--cell));
		image-rendering: pixelated;
	}
	.stack { background-image: url('/machines/stack/badges.png'); }
	.service {
		background-image: url('/machines/service-atlas.png');
		background-size: var(--cell) calc(var(--rows) * var(--cell));
	}
</style>
