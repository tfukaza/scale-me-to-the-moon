<script lang="ts">
	import { onMount } from 'svelte';
	import {
		ArrowLeft,
		Cpu,
		FastForward,
		Film,
		Layers3,
		Pause,
		Play,
		RotateCcw,
		Server,
		Timer,
	} from 'lucide-svelte';
	import { RenderFarm, type Policy } from '$lib/factory/video';
	import '../factory.css';
	let workers = $state(2),
		policy = $state<Policy>('Arrival order'),
		farm = $state.raw(new RenderFarm()),
		rev = $state(0),
		run = $state(false),
		previous = $state(''),
		checkpointSaved = false;
	const snap = $derived.by(() => {
		rev;
		return {
			time: farm.time,
			checkpoint: farm.checkpoint,
			jobs: farm.jobs.map((j) => ({ ...j })),
			...farm.counts,
			done: farm.finished,
		};
	});
	function reset() {
		if (farm.checkpoint) {
			previous =
				farm.workers +
				' workers · ' +
				farm.policy +
				' · ' +
				farm.checkpoint.previews +
				' previews, ' +
				farm.checkpoint.hd +
				' HD at 6s';
			localStorage.setItem('moon-video-last', previous);
		}
		run = false;
		farm = new RenderFarm(workers, policy);
		rev++;
		checkpointSaved = false;
	}
	function tick() {
		farm.policy = policy;
		farm.step();
		rev++;
		if (farm.finished) run = false;
		if (farm.checkpoint && !checkpointSaved) {
			checkpointSaved = true;
			localStorage.setItem(
				'moon-video-last',
				workers +
					' workers · ' +
					policy +
					' · ' +
					farm.checkpoint.previews +
					' previews, ' +
					farm.checkpoint.hd +
					' HD at 6s',
			);
		}
	}
	function skip() {
		if (snap.done) return;
		const limit = farm.time < 6 ? 6 : Infinity;
		while (!farm.finished && farm.time < limit) tick();
		run = false;
	}
	onMount(() => {
		previous = localStorage.getItem('moon-video-last') ?? '';
		const t = setInterval(() => {
			if (run) tick();
		}, 250);
		return () => clearInterval(t);
	});
</script>

<svelte:head><title>Premiere night · Scale Me to the Moon</title></svelte:head>
<header class="mast">
	<a class="brand" href="/">
		<img src="/machines/mark.png" alt="" /><strong>Scale Me to the Moon</strong>
	</a><a class="secondary" href="/"><ArrowLeft size={14} /> Workspace</a>
	<div class="saved"><span class="led"></span> SYSTEM ONLINE</div>
</header>
<main class="video">
	<div class="intro">
		<div>
			<div class="eyebrow">
				<span class="bar"></span> CONTRACT 03 <span class="slash">/</span><span>
					MOONLIGHT FESTIVAL
				</span>
			</div>
			<h1>Premiere night</h1>
			<p>
				Eight filmmakers upload together. Deliver playable previews before the festival opens at six
				seconds.
			</p>
		</div>
		<div class="intro-actions">
			<button class="secondary" onclick={reset}><RotateCcw size={14} /> Replay</button><button
				class="primary"
				disabled={snap.done}
				onclick={() => (run = !run)}
			>
				{#if run}<Pause size={14} /> Pause{:else}<Play size={14} />
					{snap.time ? 'Resume' : 'Start batch'}{/if}
			</button>
		</div>
	</div>
	<div class="metrics">
		{#each [{ icon: Timer, title: 'Elapsed', value: snap.time.toFixed(2), unit: 's' }, { icon: Play, title: 'Playable previews', value: snap.previews, unit: '/ 8' }, { icon: Film, title: 'HD renditions', value: snap.hd, unit: '/ 8' }, { icon: Cpu, title: 'Worker lease', value: '$' + workers * 8, unit: '/ hr' }] as m}<div
				class="metric"
			>
				<div class="metric-name"><m.icon size={15} color="#e9ad7c" />{m.title}</div>
				<div class="mrow"><strong>{m.value}</strong><span>{m.unit}</span></div>
			</div>{/each}
	</div>
	<div class="video-layout">
		<section class="panel settings">
			<div class="panel-title">
				<Cpu size={16} />
				<h2>Worker pool</h2>
			</div>
			<div class="config">
				<label>
					Worker count<select disabled={snap.time > 0 || run} bind:value={workers} onchange={reset}>
						{#each [1, 2, 3, 4] as w}<option value={w}>
								{w}
								{w === 1 ? 'worker' : 'workers'} · ${w * 8}/hr
							</option>{/each}
					</select>
				</label><label>
					Scheduling policy<select bind:value={policy}>
						{#each ['Arrival order', 'Previews first', 'HD first'] as p}<option>{p}</option>{/each}
					</select>
				</label>
				<p>
					Each preview takes one worker-second. HD takes four. A busy worker finishes its current
					job before accepting another.
				</p>
				<button class="secondary" disabled={snap.done} onclick={skip}>
					<FastForward size={14} />{snap.time < 6 ? 'Skip to opening' : 'Finish batch'}
				</button>
			</div>
		</section>
		<section class="panel">
			<div class="panel-title">
				<Server size={16} />
				<h2>Render floor</h2>
				<span class="nodecount">{workers} workers</span>
			</div>
			<div class="farm">
				{#each Array.from({ length: workers }, (_, i) => i + 1) as w}{@const job = snap.jobs.find(
						(j) => j.worker === w && j.done === null,
					)}
					<div class="render-machine">
						<img src="/machines/app.png" alt="" /><b>Worker 0{w}</b><span>
							{job ? 'Film ' + job.upload + ' · ' + job.type : 'Idle'}
						</span><progress max={job?.duration ?? 1} value={job ? job.duration - job.left : 0}
						></progress>
					</div>{/each}
			</div>
			<div class="panel-title">
				<Layers3 size={16} />
				<h2>Upload queue</h2>
			</div>
			<div class="queue">
				{#each Array.from({ length: 8 }, (_, i) => i + 1) as i}<div>
						<b>Film 0{i}</b>{#each snap.jobs.filter((j) => j.upload === i) as j}<span
								class:complete={j.done !== null}
								class:busy={j.done === null && j.worker !== null}
							>
								{j.done !== null ? '✓ ' : j.worker !== null ? '› ' : ''}{j.type}
							</span>{/each}
					</div>{/each}
			</div>
		</section>
	</div>
	<section class="panel vid-result">
		<div class="panel-title">
			<Film size={16} />
			<h2>Festival opening</h2>
		</div>
		<div class="resultbody">
			{#if snap.checkpoint}<h3>
					{snap.checkpoint.previews === 8
						? 'Every film had a playable preview.'
						: snap.checkpoint.previews + ' of 8 films were playable at opening.'}
				</h3>
				<p>
					{snap.checkpoint.hd} HD renditions ready at six seconds. Worker pool costs ${workers *
						8}/hr.
				</p>{:else}<p>
					The festival checks every film at 00:06. All eight need a playable preview. The editors
					also track how many HD copies arrive by opening.
				</p>{/if}{#if previous}<small>Previous run · {previous}</small>{/if}
		</div>
	</section>
</main>

<style>
	.video-layout {
		display: grid;
		grid-template-columns: 220px 1fr;
		gap: 15px;
	}
	.config {
		padding: 15px;
	}
	.config label {
		display: block;
		margin: 0 0 15px;
		font-size: 12px;
	}
	.config select {
		width: 100%;
		display: block;
		margin: 6px 0;
		background: #323a3b;
		color: #e1e8de;
		border: 1px solid #515c5a;
		padding: 8px;
		border-radius: 4px;
	}
	.config p,
	.resultbody p {
		color: #acb7b7;
		line-height: 1.6;
		font-size: 13px;
		margin-bottom: 15px;
	}
	.farm {
		min-height: 200px;
		display: flex;
		align-items: center;
		justify-content: space-evenly;
		flex-wrap: wrap;
		gap: 8px;
		background: #20272b radial-gradient(#424a4d 1px, transparent 1px);
		background-size: 16px 16px;
	}
	.render-machine {
		display: flex;
		align-items: center;
		flex-direction: column;
		font-size: 13px;
	}
	.render-machine img {
		width: 115px;
		image-rendering: pixelated;
	}
	.render-machine span,
	.queue b,
	.resultbody small {
		font: 10px var(--mono);
		color: #b5c4ba;
		margin-top: 4px;
	}
	.render-machine progress {
		height: 5px;
		width: 75px;
		margin: 6px 0 12px;
		accent-color: #dbac7e;
	}
	.queue {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 10px;
		padding: 16px;
	}
	.queue > div {
		border: 1px solid var(--edge);
		border-radius: 4px;
		padding: 8px;
	}
	.queue b {
		display: block;
		margin-bottom: 5px;
	}
	.queue span {
		display: inline-block;
		color: #a6b2b2;
		margin: 2px 3px 0 0;
		font: 9px var(--mono);
		padding: 3px 5px;
		border-radius: 2px;
		background: #30383b;
	}
	.queue span.complete {
		color: #badaad;
		background: #34483c;
	}
	.queue span.busy {
		color: #ebbb8e;
		background: #493b30;
	}
	.vid-result {
		margin: 15px 0;
	}
	.resultbody {
		padding: 16px;
	}
	.resultbody p {
		margin: 2px 0;
	}
	.resultbody h3 {
		font-size: 16px;
		margin-bottom: 6px;
	}
	@media (max-width: 700px) {
		.video-layout {
			grid-template-columns: 1fr;
		}
		.config {
			display: flex;
			flex-wrap: wrap;
			gap: 8px;
		}
		.config label {
			flex: 1;
		}
		.config p {
			margin: 0;
		}
		.queue {
			grid-template-columns: repeat(2, 1fr);
		}
		.mast .secondary {
			margin-left: auto;
		}
		.video .intro {
			margin-top: 8px;
		}
	}
</style>
