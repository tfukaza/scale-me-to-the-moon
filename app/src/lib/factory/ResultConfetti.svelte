<script lang="ts">
	import { AnimationFrames } from '$lib/ui/animation-frames';

	let { small = false }: { small?: boolean } = $props();
	let canvas: HTMLCanvasElement;

	// Each row is one pixel tall on the low-resolution drawing surface.
	const sprites = [
		[[0, 2], [1, 2], [2, 2]], // folded ribbon
		[[1, 2], [0, 4], [1, 2]], // diamond
		[[0, 2], [0, 2], [0, 2]], // streamer
		[[1, 1], [0, 3], [1, 1]], // glint
	];

	$effect(() => {
		const count = small ? 56 : 248;
		const duration = small ? 1550 : 2650;
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const ctx = canvas.getContext('2d');
		if (!ctx || motion.matches) return;
		const palette = getComputedStyle(canvas);
		const colors = ['mint', 'sand', 'cyan', 'clay', 'amber', 'light'].map(name => palette.getPropertyValue('--lunar-' + name).trim());
		const pieces = Array.from({ length: count }, (_, i) => ({
			side: i % 2,
			x: Math.random() * .07,
			spread: (.09 + Math.random() * .48) * (small ? .6 : 1),
			rise: .27 + Math.random() * .38,
			delay: Math.random() * duration * .23,
			life: duration * (.55 + .22 * Math.random()),
			flutter: Math.random() * 6,
			sprite: sprites[Math.floor(Math.random() * sprites.length)],
			color: colors[Math.floor(Math.random() * colors.length)],
		}));
		const start = performance.now();
		const frames = new AnimationFrames();
		let frame = 0;
		function draw(now: number) {
			if (!ctx) return;
			if (motion.matches || now - start >= duration) {
				ctx.clearRect(0, 0, canvas.width, canvas.height);
				return;
			}
			const at = frames.sample(now);
			if (at === undefined || at < start) {
				frame = requestAnimationFrame(draw);
				return;
			}
			const width = Math.max(1, Math.ceil(canvas.clientWidth / 3));
			const height = Math.max(1, Math.ceil(canvas.clientHeight / 3));
			if (canvas.width !== width) canvas.width = width;
			if (canvas.height !== height) canvas.height = height;
			ctx.clearRect(0, 0, width, height);
			const elapsed = at - start;
			for (const p of pieces) {
				const t = (elapsed - p.delay) / p.life;
				if (t < 0 || t >= 1) continue;
				const flap = Math.floor(t * 9 + p.flutter) % 4;
				const reach = width * (p.x + p.spread * t * (2 - t));
				const x = Math.round((p.side ? width - reach : reach) + 2 * Math.sin(t * 8 + p.flutter));
				const y = Math.round(height * (.62 - 4 * p.rise * t * (1 - t) + .14 * t));
				ctx.fillStyle = p.color;
				ctx.globalAlpha = Math.min(1, (1 - t) * 6);
				for (let row = 0; row < p.sprite.length; row++) {
					const [offset, length] = p.sprite[row];
					if (flap % 2) ctx.fillRect(x, y + row, 1, 1);
					else ctx.fillRect(x + (flap === 0 ? offset : -offset - length), y + row, length, 1);
				}
			}
			frame = requestAnimationFrame(draw);
		}
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	});
</script>

<canvas bind:this={canvas} class="result-confetti" data-burst={small ? 'goal' : 'complete'} aria-hidden="true"></canvas>

<style>
	canvas { position: fixed; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; pointer-events: none; }
	@media (prefers-reduced-motion: reduce) { canvas { display: none; } }
</style>
