<script lang="ts">
	let { title = false, smallMoon = false, paused = false }: {
		title?: boolean;
		smallMoon?: boolean;
		paused?: boolean;
	} = $props();
</script>

<div class="orbit" class:title class:paused aria-hidden="true">
	{#each [3.1, 4.3, 3.7, 5.1, 4.7] as period, i}
		<i class="glint" style:background-image={`url('/glints-${i}.png')`}
			style:animation-duration={period * (title ? 1 : 1.5) + 's'}
			style:animation-delay={-i * 1.37 + 's'}></i>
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
		--pass: 50s;
		--rotation: 360s;
		--shine: .68;
	}
	.title { --pass: 18s; --rotation: 180s; --shine: 1; }
	.glint {
		position: absolute;
		inset: 0;
		background-size: calc(960 * var(--unit)) calc(640 * var(--unit));
		animation: glimmer ease-in-out infinite;
	}
	@keyframes glimmer {
		0%, 48%, 100% { opacity: 0; }
		70% { opacity: var(--shine); }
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
		animation: longitude calc(var(--rotation) / 16) steps(16) infinite,
			row var(--rotation) steps(16) infinite;
	}
	.moon.small { --diameter: calc(99 * var(--unit)); }
	.moon.small::before { background-image: url('/lunar-small.png'); }
	.title .moon {
		--x: calc(50cqw - var(--diameter) / 2);
		--y: calc(18cqh - var(--diameter) / 2);
	}
	@keyframes longitude { to { background-position-x: calc(-16 * var(--diameter)); } }
	@keyframes row { to { background-position-y: calc(-16 * var(--diameter)); } }
	.probe {
		--span: calc(140 * var(--unit));
		--path: var(--flight);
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
		animation: flyby calc(4 * var(--pass)) calc((var(--slot) - .16) * var(--pass)) linear infinite,
			mechanism var(--cycle) steps(16) infinite;
		opacity: .76;
	}
	.title .probe { opacity: 1; }
	.voyager {
		background-image: url('/probe-voyager.png');
		--slot: 0;
		--cycle: 3.6s;
	}
	.survey {
		background-image: url('/probe-survey.png');
		--slot: 1;
		--cycle: 3s;
		--path: calc(1 - var(--flight));
		--altitude: 53cqh;
	}
	.relay {
		background-image: url('/probe-relay.png');
		--slot: 2;
		--cycle: 3.2s;
		--altitude: 29cqh;
		--drift: -10cqh;
	}
	.shuttle {
		background-image: url('/orbital-shuttle.png');
		--slot: 3;
		--cycle: 2s;
		--altitude: 48cqh;
		--drift: 20cqh;
	}
	.title .voyager { --altitude: 3cqh; --drift: 6cqh; }
	.title .relay { --altitude: 10cqh; --drift: -8cqh; }
	.title .survey { --altitude: 63cqh; --drift: 7cqh; }
	.title .shuttle { --altitude: 58cqh; --drift: 17cqh; }
	/* Cycle the baked bearing angles independently of the pass across the sky. */
	@keyframes mechanism { to { background-position-x: calc(-16 * var(--span)); } }
	@keyframes flyby {
		0% { --flight: 0; }
		22%, 100% { --flight: 1; }
	}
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
