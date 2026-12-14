<script lang="ts">
	import '../../../factory.css';
	import { onMount } from 'svelte';
	import { crateSheets, type CrateKind } from '$lib/factory/lunar-crates';
	const modemPoses = [
		{
			title: 'Crane',
			file: 'crane',
			detail:
				'Twin optical cables run from the winding drums over the boom and down to Earth. The crane lifts the cables and lets them settle again.',
		},
		{
			title: 'Telegraph',
			file: 'client',
			detail:
				'A telegraph key rocks above two coils as the register feeds punched tape. Three vents on the right let heat escape from the motor.',
		},
	];
	const machines = [
		{ title: 'Modem', file: 'crane', detail: '' },
		{ title: 'RabbitMQ', file: 'rabbitmq', detail: '' },
		{
			title: 'Celery',
			file: 'celery',
			detail:
				'A lift raises a crate to the rollers. Inside the C-shaped frame, a crank pin slides through a slot to lower the stamp. The finished crate tips into the chute.',
		},
		{
			title: 'Node.js',
			file: 'nodejs2',
			scene: 'guestbook',
			detail:
				'A lift raises a crate through the hatch. The fork carries it around six ports and returns it to the lift for the descent.',
		},
		{
			title: 'PostgreSQL',
			file: 'postgresql',
			scene: 'guestbook',
			detail: '',
		},
		{
			title: 'SQLite',
			file: 'sqlite',
			scene: 'sqlite',
			detail:
				'A small ledger clips onto the server rim. The quill writes a line for each entry and sweeps back over the paper on a read.',
		},
	];
	let machine = $state(machines[2]);
	let position = $state(0);
	onMount(() => {
		const model = new URL(window.location.href).searchParams.get('model');
		const modem = modemPoses.findIndex((p) => p.file === model);
		if (modem >= 0) {
			machine = machines[0];
			position = modem;
			return;
		}
		const pose = rabbitPoses.findIndex((p) => p.file === model);
		machine = pose >= 0 ? machines[1] : (machines.find((m) => m.file === model) ?? machines[2]);
		if (pose >= 0) position = pose;
	});
	const rabbitPoses = [
		{
			title: 'Idle',
			file: 'rabbitmq',
			detail:
				'Two pneumatic ears sit above the intake press. The left lift and right chute open into the raised base.',
		},
		{
			title: 'Intake',
			file: 'rabbitIn',
			detail:
				'The left lift raises a crate onto the rollers. The ears retract as the crank lowers the intake press.',
		},
		{
			title: 'FIFO',
			file: 'rabbitOut',
			detail: 'A worker takes a job. The shutter rises and the crate drops into the chute on the right.',
		},
		{
			title: 'Priority',
			file: 'rabbitPriority',
			detail:
				'A raised chassis spans a continuous chute. Two workers take urgent crates from the middle. The rollers lift each crate and retract to let it fall.',
		},
	];
	const elephantPoses = [
		{
			title: 'Idle',
			file: 'postgresIdle',
			detail: 'The drawer is closed. Both ears rest beside the recessed gears that drive the slides.',
		},
		{
			title: 'Write',
			file: 'postgresql',
			detail:
				'The left ear extends as the trunk writes a new entry. Look through the ear to see the toothed rack that moves with the slide.',
		},
		{
			title: 'Read',
			file: 'postgresRead',
			detail:
				'The right ear slides out, exposing two pistons and the gears inside the head. The blue tip scans the record and the drawer closes.',
		},
	];
	const poses = $derived(
		machine.file === 'crane'
			? modemPoses
			: machine.file === 'rabbitmq'
				? rabbitPoses
				: machine.file === 'postgresql'
					? elephantPoses
					: [],
	);
	const selected = $derived(poses[position] ?? machine);
	const samples = [
		['waiting', 'Routine'],
		['urgent', 'Urgent'],
		['delayed', 'Delayed'],
	] as const;
	function showCrate(node: HTMLCanvasElement, kind: CrateKind) {
		crateSheets('study').then((images) => node.getContext('2d')!.drawImage(images[kind], 0, 0));
	}
</script>

<svelte:head><title>{machine.title} · Clockwork study</title></svelte:head>
<main>
	<header>
		<small>LUNAR INDUSTRIAL &nbsp; / &nbsp; STUDY 11</small><a
			href={'/preview/factory-art' +
				(selected.file === 'client'
					? '?modem=telegraph'
					: selected.file === 'rabbitPriority'
						? '?scene=priority'
						: machine.scene
							? '?scene=' + machine.scene
							: '')}
		>
			{selected.file === 'rabbitPriority'
				? 'Watch priority dispatch'
				: machine.scene
					? 'Watch Guestbook'
					: 'Watch Dispatch desk'} →
		</a>
	</header>
	<nav aria-label="Machine" class="catalog">
		{#each machines as option}
			<button
				aria-pressed={machine.file === option.file}
				onclick={() => {
					machine = option;
					position = 0;
				}}
			>
				<img src={'/lunar/' + option.file + '.png'} alt="" />{option.title}
			</button>
		{/each}
	</nav>
	<div class="sheet">
		<article>
			<h1>{machine.title}</h1>
			{#if poses.length}
				<nav aria-label="Mechanism position">
					{#each poses as option, index}
						<button aria-pressed={position === index} onclick={() => (position = index)}>
							{option.title}
						</button>
					{/each}
				</nav>
			{/if}
			<p aria-live="polite">{selected.detail}</p>
			<img src={'/lunar/' + selected.file + '.png'} alt={machine.title + ' mechanism'} />
		</article>
		<aside>
			<h2>Optical link</h2>
			<p>A green pulse travels up from Earth and onto the factory floor. Blue pulses carry replies back down.</p>
			<img src="/lunar/fiber.png" alt="Curved optical cable with glass core, ribbed jacket and metal connectors" />
			<h2>Queue crates</h2>
			<div class="samples">
				{#each samples as [id, label]}
					<figure>
						<canvas use:showCrate={id} width="192" height="192" aria-label={label + ' crate'}></canvas>
						<figcaption>{label}</figcaption>
					</figure>
				{/each}
			</div>
			<p>
				Eight places wrap around RabbitMQ on its 3×3 foundation. Extra jobs appear in the count on the front edge.
			</p>
		</aside>
	</div>
</main>

<style>
	nav {
		display: flex;
		gap: 6px;
		margin-top: 12px;
	}
	.catalog {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		max-width: 1160px;
		margin: 16px auto 0;
	}
	.catalog button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 6px 3px;
	}
	.catalog img {
		width: 50px;
		height: 50px;
	}
	@media (max-width: 1050px) {
		.catalog {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	@media (max-width: 550px) {
		.catalog button {
			font-size: 12px;
			flex-direction: column;
			gap: 4px;
		}
		.catalog img {
			width: 42px;
			height: 42px;
		}
	}
	button {
		padding: 7px 12px;
		font: 14px var(--mono);
		cursor: pointer;
		background: #1b2732;
		color: #e3e8ef;
		border: 1px solid #526475;
	}
	button[aria-pressed='true'],
	button:hover {
		background: #f3ab80;
		color: #192028;
	}
	article p {
		min-height: 3em;
	}

	main {
		position: fixed;
		inset: 0;
		overflow: auto;
		background: #111922;
		color: #eee8d9;
		font: 16px/1.5 var(--mono);
		padding: clamp(16px, 4vw, 62px);
	}
	header,
	.sheet {
		max-width: 1160px;
		margin: auto;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 12px;
		padding-bottom: 18px;
		border-bottom: 1px solid #455360;
	}
	small {
		color: #f3ab80;
		letter-spacing: 0.08em;
	}
	a {
		color: #9ed9cd;
	}
	.sheet {
		display: grid;
		grid-template-columns: 1.6fr 1fr;
		gap: 5vw;
		padding-top: 28px;
	}
	article,
	aside {
		min-width: 0;
	}
	h1,
	h2,
	p,
	figure {
		margin: 0;
	}
	h1,
	h2 {
		font-size: clamp(22px, 2.5vw, 34px);
		line-height: 1.25;
	}
	p {
		margin-top: 10px;
		color: #b0bdc6;
		font-size: 14px;
	}
	img {
		display: block;
		width: 100%;
		image-rendering: auto;
	}
	article img {
		margin-top: 0;
		max-width: min(74vh, 100%);
		margin-inline: auto;
	}
	.samples {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 18px;
		padding: 24px 0;
	}
	figure {
		text-align: center;
		background: #1b2732;
		padding: 8px 8px 16px;
		font-size: 14px;
	}
	figure canvas {
		display: block;
		width: 100%;
		max-width: 155px;
		margin: 0 auto 10px;
	}
	@media (max-width: 720px) {
		.sheet {
			grid-template-columns: 1fr;
		}
		aside {
			border-top: 1px solid #455360;
			padding-top: 22px;
		}
	}
</style>
