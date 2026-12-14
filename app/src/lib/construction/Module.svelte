<script lang="ts">
	import type { Operation } from './kit';
	let { op, lit = false, phase = 0 }: { op: Operation; lit?: boolean; phase?: number } = $props();
	let canvas: HTMLCanvasElement;
	let reduce = $state(false);
	$effect(() => {
		const m = matchMedia('(prefers-reduced-motion: reduce)');
		function sync() {
			reduce = m.matches;
		}
		sync();
		m.addEventListener('change', sync);
		return () => m.removeEventListener('change', sync);
	});
	const glyph: Record<Operation, number[]> = {
		small: [31, 31, 14, 4, 4],
		large: [31, 31, 14, 4, 4],
		valid: [1, 3, 22, 28, 8],
		expand: [17, 10, 4, 4, 4],
		follow: [4, 4, 4, 10, 17],
		ack: [1, 3, 22, 28, 8],
		send: [4, 2, 31, 2, 4],
		read: [14, 17, 18, 13, 1],
		copy: [30, 18, 31, 9, 15],
		once: [14, 10, 31, 27, 31],
		pair: [10, 10, 0, 10, 10],
		group: [14, 17, 14, 31, 31],
		append: [4, 4, 31, 4, 4],
	};
	$effect(() => {
		const c = canvas.getContext('2d')!;
		c.imageSmoothingEnabled = false;
		c.clearRect(0, 0, 48, 36);
		function rect(x: number, y: number, w: number, h: number, color: string) {
			c.fillStyle = color;
			c.fillRect(x, y, w, h);
		}
		const ink = '#0c161d',
			rim = '#8fa9b4',
			shell = '#476170',
			metal = '#bed1d4',
			signal = lit ? '#a3dfad' : '#f0bf76';
		rect(0, 24, 48, 9, ink);
		rect(0, 25, 48, 2, rim);
		for (let x = 1; x < 48; x += 5) rect(x, 28, 3, 3, shell);
		rect(6, 7, 36, 28, ink);
		rect(9, 4, 30, 3, ink);
		rect(8, 8, 32, 23, shell);
		rect(10, 6, 28, 4, metal);
		rect(8, 10, 32, 2, rim);
		rect(9, 29, 30, 2, '#2d404e');
		rect(12, 2, 23, 3, ink);
		rect(14, 1, 19, 2, signal);
		rect(12, 10, 23, 18, ink);
		rect(14, 12, 19, 14, '#233845');
		for (let y = 0; y < 5; y++)
			for (let x = 0; x < 5; x++) if (glyph[op][y] & (16 >> x)) rect(18 + x * 2, 14 + y * 2, 2, 2, signal);
		for (let i = 0; i < 3; i++) rect(36, 14 + i * 4, 3, 2, i === 0 ? signal : ink);
		if (lit) {
			const x = reduce ? 20 : Math.floor(phase) % 40;
			rect(x, 24, 8, 8, ink);
			rect(x + 1, 25, 6, 6, signal);
			rect(x + 3, 25, 2, 3, metal);
		}
	});
</script>

<canvas bind:this={canvas} width="48" height="36" aria-hidden="true"></canvas>

<style>
	canvas {
		width: calc(48 * var(--art-unit));
		height: calc(36 * var(--art-unit));
		image-rendering: pixelated;
		display: block;
		margin: auto;
	}
</style>
