<script lang="ts">
	let { title = false, smallMoon = false, paused = false }: {
		title?: boolean;
		smallMoon?: boolean;
		paused?: boolean;
	} = $props();
</script>

<div class="orbit" class:title class:paused aria-hidden="true">
	{#each [3.1, 4.3, 3.7, 5.1, 4.7] as period, i}
		{@const seconds = period * (title ? 1 : 1.5)}
		<i class="glint" style:background-image={`url('/glints-${i}.png')`}
			style:--seconds={seconds}
			style:--offset={i * 1.37 / seconds}></i>
	{/each}
	<div class="moon" class:small={smallMoon}></div>
	<div class="probe voyager"></div>
	<div class="probe survey"></div>
	<div class="probe relay"></div>
	<div class="probe shuttle"></div>
</div>

<style>
	.orbit {
		--unit: var(--world-unit, var(--art-unit, 1px));
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		container-type: size;
		image-rendering: pixelated;
		--pass: 50;
		--rotation: 360;
		--shine: .68;
	}
	.title { --pass: 18; --rotation: 180; --shine: 1; }
	.glint {
		position: absolute;
		inset: 0;
		background-size: calc(960 * var(--unit)) calc(640 * var(--unit));
		/* Two glints per cycle give the longer half-frame periods a whole
		   frame count. Offset their light without staggering frame times. */
		animation: scene-cycle calc(2s * var(--seconds)) steps(calc(2 * var(--seconds) * var(--animation-fps))) infinite;
		--phase: mod(2 * var(--scene-phase) + var(--offset), 1);
		/* Ease from dark at 48% to full at 70% and back to dark. */
		--light: clamp(0, min((var(--phase) - .48) / .22, (1 - var(--phase)) / .30), 1);
		opacity: calc(var(--shine) * (.5 - .5 * cos(180deg * var(--light))));
	}
	.moon {
		--diameter: calc(189 * var(--unit));
		--x: calc(91cqw - var(--diameter));
		--y: 7cqh;
		position: absolute;
		width: var(--diameter);
		height: var(--diameter);
		transform: translate(round(nearest, var(--x), var(--unit)), round(nearest, var(--y), var(--unit)));
		will-change: transform;
	}
	/* Overpaint by one unit to avoid CSS-pixel rounding at the last atlas
	   column. Clip in local coordinates to preserve the outermost pixels. */
	.moon::before {
		content: '';
		display: block;
		width: calc(var(--diameter) + var(--unit));
		height: calc(var(--diameter) + var(--unit));
		clip-path: inset(0 var(--unit) var(--unit) 0);
		background: url('/lunar-cycle.png') 0 0 / calc(16 * var(--diameter)) calc(16 * var(--diameter)) repeat;
		/* Choose both atlas coordinates from one held frame. */
		animation: scene-cycle calc(1s * var(--rotation)) steps(calc(var(--rotation) * var(--animation-fps))) infinite;
		--cell: round(down, 256 * var(--scene-phase), 1);
		background-position-x: calc(-1 * var(--diameter) * mod(var(--cell), 16));
		background-position-y: calc(-1 * var(--diameter) * round(down, var(--cell) / 16, 1));
	}
	.moon.small { --diameter: calc(99 * var(--unit)); }
	.moon.small::before { background-image: url('/lunar-small.png'); }
	.title .moon {
		--x: calc(50cqw - var(--diameter) / 2);
		--y: calc(18cqh - var(--diameter) / 2);
	}
	@keyframes flyby { to { --flight: 1; } }
	.probe {
		--span: calc(140 * var(--unit));
		/* Each probe flies for 22% of the loop. Keep the four launches
		   one pass apart on a common frame boundary. */
		--progress: min(1, mod(var(--flight) + (.16 - var(--slot)) / 4, 1) / .22);
		--path: var(--progress);
		--altitude: 5cqh;
		--drift: 12cqh;
		position: absolute;
		width: var(--span);
		height: calc(84 * var(--unit));
		transform: translate(
			round(nearest, (100cqw + var(--span)) * var(--path) - var(--span), var(--unit)),
			round(nearest, var(--altitude) + var(--drift) * var(--path), var(--unit))
		);
		will-change: transform;
		background: 0 0 / calc(16 * var(--span)) 100% no-repeat;
		/* The bearing repeats independently of the pass across the sky. */
		background-position-x: calc(-1 * var(--span) * round(down, 16 * var(--scene-phase), 1));
		animation: flyby calc(4s * var(--pass)) steps(calc(4 * var(--pass) * var(--animation-fps))) infinite,
			scene-cycle calc(1s * var(--cycle)) steps(calc(var(--cycle) * var(--animation-fps))) infinite;
		opacity: .76;
	}
	.title .probe { opacity: 1; }
	.voyager {
		background-image: url('/probe-voyager.png');
		--slot: 0;
		--cycle: 3.6;
	}
	.survey {
		background-image: url('/probe-survey.png');
		--slot: 1;
		--cycle: 3;
		--path: calc(1 - var(--progress));
		--altitude: 53cqh;
	}
	.relay {
		background-image: url('/probe-relay.png');
		--slot: 2;
		--cycle: 3.2;
		--altitude: 29cqh;
		--drift: -10cqh;
	}
	.shuttle {
		background-image: url('/orbital-shuttle.png');
		--slot: 3;
		--cycle: 2;
		--altitude: 48cqh;
		--drift: 20cqh;
	}
	.title .voyager { --altitude: 3cqh; --drift: 6cqh; }
	.title .relay { --altitude: 10cqh; --drift: -8cqh; }
	.title .survey { --altitude: 63cqh; --drift: 7cqh; }
	.title .shuttle { --altitude: 58cqh; --drift: 17cqh; }
	.paused > *, .paused .moon::before { animation-play-state: paused; }
	@media (prefers-reduced-motion: reduce) {
		.probe { display: none; animation: none; }
		.title .voyager {
			display: block;
			transform: translate(round(nearest, max(0px, 14cqw - var(--span) / 2), var(--unit)), 0);
		}
		.glint { animation: none; opacity: .35; }
		.moon::before { animation: none; }
		.moon:not(.small)::before {
			background: url('/orbital-moon.png') 0 0 / var(--diameter) var(--diameter) no-repeat;
		}
	}
</style>
