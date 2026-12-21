<script lang="ts">
	// Every loop here is read from `--stage`, the stage time in seconds an ancestor shows (`ui/stage-clock.ts`): the
	// sky plays at the speed of whatever it stands behind, and holds still with it.
	let { title = false }: { title?: boolean } = $props();
</script>

<div class="orbit" class:title aria-hidden="true">
	{#each [3.1, 4.3, 3.7, 5.1, 4.7] as period, i}
		{@const seconds = period * (title ? 1 : 1.5)}
		<i class="glint" style:background-image={`url('/glints-${i}.png')`}
			style:--seconds={seconds}
			style:--offset={i * 1.37 / seconds}></i>
	{/each}
	<div class="moon"></div>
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
		/* Two glints per cycle of twice the period, offset from one another. */
		--scene-phase: mod(var(--stage, 0) / (2 * var(--seconds)), 1);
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
	/* Round only the paint box to whole CSS pixels. Fractional overpaint
	   can resample a repeated atlas at its right and bottom edges. Clip
	   back to the exact art diameter without scaling the texture. */
	.moon::before {
		content: '';
		display: block;
		width: round(up, var(--diameter), 1px);
		height: round(up, var(--diameter), 1px);
		clip-path: inset(0 calc(100% - var(--diameter)) calc(100% - var(--diameter)) 0);
		background: url('/lunar-cycle.png') 0 0 / calc(16 * var(--diameter)) calc(16 * var(--diameter)) repeat;
		/* Choose both atlas coordinates from one phase. */
		--scene-phase: mod(var(--stage, 0) / var(--rotation), 1);
		--cell: round(down, 256 * var(--scene-phase), 1);
		background-position-x: calc(-1 * var(--diameter) * mod(var(--cell), 16));
		background-position-y: calc(-1 * var(--diameter) * round(down, var(--cell) / 16, 1));
	}
	.title .moon {
		--x: calc(50cqw - var(--diameter) / 2);
		/* On short screens let the top edge crop the moon above the lettering. */
		--y: min(18cqh - var(--diameter) / 2, 32cqh - var(--diameter));
	}
	.probe {
		--span: calc(140 * var(--unit));
		/* Each probe flies for 22% of the loop. Keep the four launches
		   one pass apart on a common frame boundary. */
		--flight: mod(var(--stage, 0) / (4 * var(--pass)), 1);
		--scene-phase: mod(var(--stage, 0) / var(--cycle), 1);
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
		/* A ship turns once in `--cycle` seconds, through one pose a frame of the 30 fps clock: `--poses` of them, twelve
		   to a row of its sheet (`tools/art/lunar/bake-orbital.mjs`). The turn repeats independently of the pass. */
		/* `--stage` is written to four decimals, so a frame boundary can fall a hair short of its cell. */
		--cell: mod(round(down, var(--poses) * var(--scene-phase) + .01, 1), var(--poses));
		background: 0 0 / calc(12 * var(--span)) calc(var(--rows) * 84 * var(--unit)) no-repeat;
		background-position:
			calc(-1 * var(--span) * mod(var(--cell), 12))
			calc(-84 * var(--unit) * round(down, var(--cell) / 12, 1));
		opacity: .76;
	}
	.title .probe { opacity: 1; }
	.voyager {
		background-image: url('/probe-voyager.png');
		--slot: 0;
		--cycle: 3.6;
		--poses: 108;
		--rows: 9;
	}
	.survey {
		background-image: url('/probe-survey.png');
		--slot: 1;
		--cycle: 3;
		--poses: 90;
		--rows: 8;
		--path: calc(1 - var(--progress));
		--altitude: 53cqh;
	}
	.relay {
		background-image: url('/probe-relay.png');
		--slot: 2;
		--cycle: 3.2;
		--poses: 96;
		--rows: 8;
		--altitude: 29cqh;
		--drift: -10cqh;
	}
	.shuttle {
		background-image: url('/orbital-shuttle.png');
		--slot: 3;
		--cycle: 2;
		--poses: 60;
		--rows: 5;
		--altitude: 48cqh;
		--drift: 20cqh;
	}
	.title .voyager { --altitude: 3cqh; --drift: 6cqh; }
	.title .relay { --altitude: 10cqh; --drift: -8cqh; }
	.title .survey { --altitude: 63cqh; --drift: 7cqh; }
	.title .shuttle { --altitude: 58cqh; --drift: 17cqh; }
	@media (prefers-reduced-motion: reduce) {
		.probe { display: none; }
		.title .voyager {
			display: block;
			transform: translate(round(nearest, max(0px, 14cqw - var(--span) / 2), var(--unit)), 0);
		}
		.glint { opacity: .35; }
		.moon::before {
			background: url('/orbital-moon.png') 0 0 / var(--diameter) var(--diameter) no-repeat;
		}
	}
</style>
