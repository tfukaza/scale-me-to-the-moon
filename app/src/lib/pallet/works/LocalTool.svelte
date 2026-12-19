<script lang="ts">
	import type { YardArt } from '../scene';
	import { localIcon, localArt } from './local-machine';
	import type { LocalBay } from './local-bay';

	let { art, bay, armed, select, drag, shared = false }: {
		art: YardArt;
		bay: LocalBay;
		armed: boolean;
		shared?: boolean;
		select: () => void;
		drag: () => void;
	} = $props();
	const labels = { ffmpeg: 'FFmpeg', sqlite: 'SQLite', celery: 'Celery', blender: 'Blender' };
	const name = $derived(bay.handoff ? bay.handoff.name + ' worker' : labels[bay.machine]);
	const fiber = $derived(bay.cable !== undefined && bay.installed);
	const action = $derived((fiber ? 'Route via RabbitMQ' : (armed ? 'Cancel ' : 'Select ') + name +
		(bay.installed ? ' for removal' : ' for placement')) +
		(shared ? ' · Both hosts' : ''));
	function icon(canvas: HTMLCanvasElement) {
		const c = canvas.getContext('2d')!;
		c.clearRect(0, 0, 48, 40);
		localIcon(c, art.all[localArt], bay.machine);
	}
</script>

<button
	draggable={!fiber}
	data-local-part={bay.machine}
	aria-pressed={armed}
	aria-label={action}
	title={fiber || armed ? action : action + '. Then tap the highlighted socket on the deck.'}
	class:fitted={bay.installed}
	onclick={select}
	ondragstart={(e) => {
		e.dataTransfer?.setData('application/x-local-tool', bay.machine);
		drag();
	}}
>
	<canvas width="48" height="40" {@attach icon}></canvas>
	<span>{name}{shared ? ' ×2' : ''}{#if armed}<small>Tap deck</small>{/if}</span>
	<b aria-hidden="true">{fiber ? '↗' : armed ? '↑' : bay.installed ? '−' : '+'}</b>
</button>
<style>
	button {
		display: flex;
		align-items: center;
		background: var(--lunar-raised);
		color: var(--lunar-light);
		font: var(--game-label);
		cursor: grab;
		padding: 0 7px 0 0;
		gap: 6px;
		border: 1px solid var(--lunar-edge);
	}
	button.fitted { border-color: var(--lunar-mint); }
	button:hover, button:focus-visible, button[aria-pressed='true'] {
		background: #244642;
		border-color: var(--lunar-mint);
	}
	button[draggable='false'] { cursor: pointer; }
	canvas { width: calc(48 * var(--art-unit)); height: calc(40 * var(--art-unit)); image-rendering: pixelated; }
	b { color: var(--lunar-mint); }
	small { display: block; color: var(--lunar-sand); }
</style>
