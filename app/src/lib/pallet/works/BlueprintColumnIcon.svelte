<script module lang="ts">
	import { blueprintTypes } from './blueprint-catalog';
	import sprites from './blueprint-columns.json';
	import type { Value } from '$lib/game/resources/rows';
	import type { Glyph } from '$lib/factory/pixel-glyphs';

	const labels = new Map([
		['id', 'ID'],
		['engine_id', 'Engine ID'],
		['chamberA', 'Chamber A'],
		['chamberB', 'Chamber B'],
	]);
	export function blueprintColumnLabel(column: string) {
		return labels.get(column) ?? column.charAt(0).toUpperCase() + column.slice(1).replaceAll('_', ' ');
	}

	const kinds = new Map([
		['engine_id', 'engine'],
		['engines', 'engine'],
		['plans', 'plan'],
		...[...blueprintTypes.rocket, ...blueprintTypes.engine].map(slot => [slot.name, slot.kind] as const),
	]);
	const fields = new Map<string, Glyph>([
		['id', 'Tag'],
		['owner', 'Users'],
		['name', 'Pencil'],
		['saved', 'Clock3'],
	]);
	const frames = new Map<string, Readonly<Record<string, number>>>(Object.entries(sprites.frames));

	function frameFor(column: string, variant?: Value) {
		const kind = kinds.get(column);
		const set = kind && frames.get(kind);
		if (!set) return;
		if (kind === 'pipe' || kind === 'valve') {
			const bands = typeof variant === 'string' && / × ([1-3])$/.exec(variant);
			return set[bands ? bands[1] : '0'];
		}
		return (typeof variant === 'string' && Object.hasOwn(set, variant)) ? set[variant] : set.Standard;
	}
</script>

<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	let { column, variant, size = 28, artworkScale }: { column: string; variant?: Value; size?: number; artworkScale?: number } = $props();
	const frame = $derived(frameFor(column, variant));
	const span = $derived(artworkScale === undefined ? size + 'px' : `calc(36 * ${artworkScale} * var(--art-unit))`);
</script>

{#if frame !== undefined}
	<span class="part" aria-hidden="true" style:--size={span}
		style:--columns={sprites.count} style:--frame={frame}></span>
{:else}
	<span class="field" aria-hidden="true" style:--size={size + 'px'}>
		<PixelIcon name={fields.get(column) ?? 'Tag'} size={Math.floor(size * 0.64)} />
	</span>
{/if}

<style>
	.part, .field {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: var(--size);
		height: var(--size);
	}
	.part {
		background-image: url('/machines/blueprint-columns.png');
		background-repeat: no-repeat;
		background-size: calc(var(--columns) * var(--size)) var(--size);
		background-position: calc(-1 * var(--frame) * var(--size)) 0;
		image-rendering: pixelated;
	}
</style>
