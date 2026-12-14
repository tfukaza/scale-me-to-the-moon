<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { PaceClock } from '../game/pace';
	import { host, free, validPlan, type Infrastructure, type Area } from '../game/infrastructure/plan';
	import { InfrastructureRun, type InfrastructureFrame } from '../game/infrastructure/runtime';
	import { pixelDensity } from '../factory/pixel-density';
	import RegionFloor from '../factory/RegionFloor.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import GameShell from '../ui/GameShell.svelte';
	import StoryWindow from './StoryWindow.svelte';
	import ClusterInspector from './ClusterInspector.svelte';
	import { score, type ClusterChapter } from './infrastructure';
	import { chapterHref } from './chapters';
	import { tierDesk } from './availability';
	import {
		nextChapterWorkload,
		passedChapterWorkloads,
		playthrough,
		rememberChapter,
		restartCompleted,
		workloadPassKey,
	} from './chapter-progress';
	import '../../routes/factory.css';
	let { chapter, id }: { chapter: ClusterChapter; id: string } = $props();
	const index = untrack(() => chapter.workloads.indexOf(id));
	const goal = untrack(() => chapter.goals[index]);
	const { demand, targets } = goal;
	const key = 'infrastructure:v1:' + goal.id;
	let progress = untrack(() => playthrough(chapter));
	const clock = new PaceClock();
	let plan = $state.raw(structuredClone(goal.starter));
	let previous = $state.raw<Infrastructure>();
	let run = untrack(() => new InfrastructureRun(plan, demand));
	let frame = $state.raw(run.snapshot());
	let running = $state(false),
		speed = $state(1),
		measuring = $state(false),
		loaded = $state(false);
	let selected = $state(''),
		tab = $state('Overview'),
		tool = $state(''),
		notice = $state(''),
		zoom = $state(1);
	let reading = $state(false),
		review = $state(false),
		hint = $state(false);
	let regionId = $state(untrack(() => goal.starter.regions[0].id)),
		showResult = $state(false),
		recap = $state(false),
		next = $state<string>();
	let inspector: HTMLElement, stage: HTMLElement;
	let details = $state(true);
	let networkView = $state(untrack(() => goal.starter.regions.length > 1));
	const map = {
		dismissCable: () => false,
		resetTool: () => {
			tool = '';
		},
		controls: {
			get active() {
				return tool ? 'build' : 'select';
			},
			get details() {
				return details;
			},
			toggleDetails() {
				details = !details;
			},
			placementError: '',
			toolHint: '',
			get canZoomIn() {
				return zoom < 2;
			},
			get canZoomOut() {
				return zoom > 1;
			},
			zoomBy(direction: number) {
				zoom = Math.max(1, Math.min(2, zoom + direction));
			},
			fitNetwork() {
				zoom = 1;
				networkView = plan.regions.length > 1;
			},
		},
	};
	let history = $state.raw<InfrastructureFrame[]>([]);
	const last = $derived(history[0]);
	const region = $derived(plan.regions.find((r) => r.id === regionId) ?? plan.regions[0]);
	const checks = $derived(score(frame, targets));
	const summary = untrack(() => score(frame, targets))
		.map((t) => t.label + ' ' + t.goal)
		.join(' · ');
	const timeline = [
		...(demand.requests ?? []).map((w) => ({
			at: w.at,
			label: w.rate + ' requests/s · ' + w.deadline + ' ms deadline',
		})),
		...(demand.jobs ?? []).map((j) => ({ at: j.at, label: j.count + ' × ' + j.workMs / 1000 + ' s video' })),
		...(demand.records ?? []).map((j) => ({ at: j.at, label: j.action + ' record ' + j.key })),
		...(demand.faults ?? []).map((f) => ({
			at: f.at,
			label:
				f.target + ' · ' + f.kind + (f.kind === 'crash' || f.kind === 'delete' ? '' : ' until ' + f.until + ' s'),
		})),
	].sort((a, b) => a.at - b.at);
	const tabs = ['Overview', 'Workloads', 'Hosts', 'Storage', 'Regions'];
	const passed = (s: InfrastructureFrame) => score(s, targets).every((t) => t.pass);
	const pages = [
		{ title: goal.title, paragraphs: [goal.story], action: 'Next' },
		{ title: 'How it works', paragraphs: [goal.lesson], action: 'Next' },
		{
			title: 'Your goal',
			paragraphs: [
				summary + ' in ' + demand.duration + ' seconds.',
				goal.experiment,
				'Measure replays the same demand from the start.',
			],
			action: 'Open floor',
		},
	];
	onMount(() => {
		if (new URLSearchParams(location.search).has('restart')) restartCompleted(chapter);
		progress = playthrough(chapter);
		rememberChapter(chapter, id);
		try {
			const data = JSON.parse(progress.read(key) ?? 'null');
			if (validPlan(data)) {
				plan = data;
				resetRun();
			}
		} catch {
			notice = 'The saved layout could not be read. Loaded the starter.';
		}
		reading = !progress.read(key + ':intro') || new URLSearchParams(location.search).has('lesson');
		hint = chapter.type === 'Tutorial';
		loaded = true;
	});
	function finishStory() {
		reading = false;
		progress.write(key + ':intro', '1');
	}
	function resetRun() {
		running = false;
		clock.reset();
		run = new InfrastructureRun(plan, demand);
		frame = run.snapshot();
	}
	function edit(apply: () => void) {
		if (measuring) return;
		const saved = structuredClone(plan);
		apply();
		if (!validPlan(plan)) {
			plan = saved;
			resetRun();
			notice = 'Check the host footprint and setting ranges.';
			return;
		}
		notice = '';
		previous = saved;
		plan = structuredClone(plan);
		resetRun();
		progress.write(key, JSON.stringify(plan));
	}
	function undo() {
		if (!previous) return;
		plan = previous;
		previous = undefined;
		resetRun();
		notice = '';
		tool = '';
		progress.write(key, JSON.stringify(plan));
	}
	function focus(id: string) {
		regionId = id;
		selected = '';
		tool = '';
		notice = '';
	}
	function openTab(value: string) {
		tab = value;
		tool = '';
		notice = '';
		if (innerWidth < 850) inspector?.scrollIntoView({ block: 'start' });
	}
	function pick(id: string) {
		selected = id;
		openTab(id === 'fiber' ? 'Regions' : id === 'control' ? 'Workloads' : 'Hosts');
	}
	function join(id: string) {
		const h = plan.hosts.find((h) => h.id === id);
		if (!h || !region.control) return;
		edit(() => {
			h.joined = !h.joined;
			if (h.joined) for (const w of plan.workloads) if (w.standalone === h.id) delete w.standalone;
		});
		pick(id);
	}
	function paint(box: Area) {
		if (!free(plan, region.id, box) || !Number.isInteger(box.width) || !Number.isInteger(box.height)) {
			notice = 'Choose whole, clear tiles on this platform.';
			return;
		}
		if (tool === 'control') {
			edit(() => (region.control = { x: box.x, y: box.y }));
			selected = 'control';
		} else {
			let i = 1;
			while (plan.hosts.some((h) => h.id === 'H' + i)) i++;
			const h = host('H' + i, region.id, box, tool === 'Owned host' ? 'owned' : 'on-demand');
			h.joined = false;
			edit(() => plan.hosts.push(h));
			selected = h.id;
			notice = 'Placed ' + h.id + '. Connect its beacon or run standalone software.';
		}
		tab = 'Hosts';
		tool = '';
	}
	function practice() {
		if (run.engine.done) resetRun();
		running = true;
	}
	const live = {
		active: () => running,
		pace: () => 1,
		traffic: () => run.traffic,
		busy: () => true,
		now: () => run.now,
		advance(target: number) {
			run.advanceTo(target);
			if (run.engine.done) running = false;
			return run.now;
		},
		changed() {
			if (!measuring) frame = run.snapshot();
		},
	};
	function* measure() {
		measuring = true;
		const trial = new InfrastructureRun(plan, demand);
		let finished = false;
		try {
			for (let second = 1; second <= demand.duration; second++) {
				trial.advanceTo(second * 1000);
				frame = trial.snapshot();
				yield { elapsed: second, total: demand.duration, stage: goal.title, planned: timeline, stepSeconds: 1 };
			}
			finished = true;
			run = trial;
			history = [trial.snapshot(), ...history].slice(0, 4);
			if (passed(history[0])) {
				progress.write(workloadPassKey(id), '1');
				next = nextChapterWorkload(chapter, id, [...passedChapterWorkloads(chapter), id]);
			}
			showResult = true;
		} finally {
			measuring = false;
			if (!finished) frame = run.snapshot();
		}
	}
</script>

<div class="game-session" use:pixelDensity>
	<GameShell
		title={chapter.title}
		mode={chapter.tier}
		state={running ? 'Practice' : 'Planning'}
		objective={goal.story + ' ' + summary}
		controls={goal.lesson}
		time={frame.now / 1000 + ' s'}
		bind:speed
		bind:running
		{live}
		{clock}
		toggle={practice}
		speeds={[1, 2, 4, 8]}
		{measure}
		measureClock={() => frame.now}
		measureDisabled={!loaded}
		showScenarioOnStart={false}
		factoryDock={{
			tier: chapter.tier,
			map,
			build: () => openTab('Hosts'),
			undo: previous ? undo : undefined,
			result: last ? () => (showResult = true) : undefined,
		}}
		dismiss={() => {
			if (tool) {
				tool = '';
				return true;
			}
			return false;
		}}
	/>
	<main class="mode-workspace">
		<div class="mode-content">
			<div class="workspace">
				<header class="line">
					<a href={tierDesk(chapter.tier)}>← Scenarios</a>
					<span>{chapter.tier} / {chapter.type} · Goal {index + 1} of {chapter.goals.length}</span>
					<button
						onclick={() => {
							review = true;
							reading = true;
						}}>Review lesson</button
					>
					<button
						onclick={() => {
							edit(() => (plan = structuredClone(goal.starter)));
							focus(goal.starter.regions[0].id);
						}}>Reset design</button
					>
				</header>
				<div class="title">
					<h1>{chapter.title}</h1>
					<span>{goal.title}</span>
				</div>
				<div class="targets">
					{#each checks as c}<div>
							<small>{c.label} {c.goal}</small><b class:ok={c.pass && frame.now > 0}>{c.value}</b>
						</div>{/each}
					<div><small>Elapsed</small><b>{Math.floor(frame.now / 100) / 10} / {demand.duration} s</b></div>
				</div>
				<div class="layout">
					<div class="map" bind:this={stage}>
						<div class="line strip">
							{#each frame.districts as d}
								<button aria-pressed={region.id === d.id} onclick={() => focus(d.id)}
									>{d.id} · {d.up ? (d.fiber ? 'Fiber online' : 'Fiber down') : 'Offline'}</button
								>
							{/each}
							{#if plan.regions.length > 1}<button class="right" onclick={() => (networkView = !networkView)}
									>{networkView ? 'Focus region' : 'All regions'}</button
								>{/if}
						</div>
						{#if tool}<div class="callout">
								Place {tool} · drag over clear tiles <button onclick={() => (tool = '')}>Cancel</button>
							</div>{/if}
						{#if notice}<div class="callout" role="status">{notice}</div>{/if}
						<div class="platforms" class:multi={networkView && plan.regions.length > 1}>
							{#each networkView ? plan.regions : [region] as site (site.id)}
								<div class="site">
									{#if plan.regions.length > 1 && networkView}<button
											aria-pressed={site === region}
											onclick={() => focus(site.id)}
											>{site.id} · {frame.districts.find((d) => d.id === site.id)?.served} replies</button
										>{/if}
									<div class="surface">
										<RegionFloor
											{plan}
											region={site}
											{frame}
											tool={site === region ? tool : ''}
											{selected}
											{paint}
											pick={(id) => {
												regionId = site.id;
												pick(id);
											}}
											join={(id) => {
												regionId = site.id;
												join(id);
											}}
											{zoom}
											{details}
										/>
									</div>
								</div>
							{/each}
						</div>
						{#each plan.links as l, i}
							<div class="line strip">
								<span class:warning={!frame.links[i]}
									>{l.a} ━ WAN ━ {l.b} {frame.links[i] ? 'Online' : 'Offline'}</span
								>
								{l.latencyMs} ms · {l.perSecond}/s · {frame.crossings} crossings total
							</div>
						{/each}
						<div class="line strip readings">
							<span>{frame.used}/{frame.capacity} units</span><span>{frame.ready}/{frame.desired} ready</span>
							<span class:warning={frame.pending > 0}>{frame.pending} Pending</span>
							{#if demand.jobs}<span>RabbitMQ　{frame.waiting} queued · {frame.completed} done</span>{/if}
							{#if demand.requests}<span>{frame.served}/{frame.total} replies</span>{/if}
							{#if demand.records}<span>{frame.writes} writes · {frame.reads} recovered</span>{/if}
						</div>
						<div class="brief">
							<p>{goal.story}</p>
							<div class="line">
								<button aria-pressed={hint} onclick={() => (hint = !hint)}
									>{hint ? 'Hide experiment' : 'Try an experiment'}</button
								>
								{#each timeline as e}<small class:ok={frame.now >= e.at * 1000}>{e.at}s　{e.label}</small>{/each}
							</div>
							{#if hint}<p class="hint">{goal.experiment}</p>{/if}
						</div>
					</div>
					<aside bind:this={inspector}>
						<nav>
							{#each tabs as name}<button aria-pressed={tab === name} onclick={() => openTab(name)}>{name}</button
								>{/each}
						</nav>
						<ClusterInspector
							{plan}
							{region}
							{frame}
							bind:tab
							bind:selected
							bind:notice
							bind:tool
							draw={() => {
								if (innerWidth < 850) stage.scrollIntoView();
							}}
							{edit}
							{paint}
							{join}
							{focus}
							regions={chapter.tier !== 'Junior' || goal.starter.regions.length > 1}
						/>
						<button class="return" onclick={() => stage.scrollIntoView()}>↑ Floor</button>
						<small class="note">Editing restarts practice. Measure runs the saved design from 0 s.</small>
					</aside>
				</div>
			</div>
		</div>
	</main>
	{#if reading}
		<StoryWindow
			{pages}
			subtitle={chapter.title}
			reviewing={review}
			finish={() => {
				hint = true;
				finishStory();
			}}
			independent={chapter.type === 'Campaign'
				? () => {
						hint = false;
						finishStory();
					}
				: undefined}
		/>
	{/if}
	{#if showResult && last}
		<GameWindow
			open
			result
			title={passed(last) ? 'Targets met' : 'Review the run'}
			subtitle={goal.title + ' · ' + demand.duration + ' s'}
			icon="Crosshair"
			dismiss={() => {
				showResult = false;
				if (passed(last) && !next) recap = true;
			}}
		>
			<div class="results">
				{#each score(last, targets) as row, i}
					<p class:ok={row.pass}>
						{row.pass ? '✓' : '×'}
						{row.label}
						{row.value}
						{row.goal}
						{#if history[1]}<small>Previous　{score(history[1], targets)[i].value}</small>{/if}
					</p>
				{/each}
				<p>Peak Pending {last.peakPending} · Replacements {last.replacements} · Restarts {last.crashes}</p>
				{#each last.groups as g}{#if g.reason}<p>{g.id} · {g.reason}</p>{/if}{/each}
				{#if demand.jobs}<p>
						{last.completed}
						{last.completed === 1 ? 'video' : 'videos'} · First {last.first ? last.first / 1000 + ' s' : '—'} · {last.retries}
						retries
					</p>{/if}
				{#if demand.requests}<p>
						Replies by region　{last.districts.map((d) => d.id + ' ' + d.served).join(' · ')}
					</p>
					<p>
						By version　{Object.entries(last.versions)
							.map(([v, n]) => 'v' + v + ' ' + n)
							.join(' · ') || '—'}
					</p>{/if}
				<p>Idle spend {last.idle} cr · {last.crossings} WAN crossings</p>
				<p>
					{passed(last)
						? chapter.recap
						: last.peakPending
							? 'Some Pods could not start. Inspect the capacity, placement rules and startup time in Overview.'
							: goal.lesson}
				</p>
				{#if passed(last) && next}
					<a class="primary" href={chapterHref(chapter, next)}>Next goal →</a>
				{:else}
					<button
						class="primary"
						onclick={() => {
							showResult = false;
							recap = passed(last);
						}}>{passed(last) ? 'Worth knowing' : 'Edit design'}</button
					>
				{/if}
			</div>
		</GameWindow>
	{/if}
	{#if recap}
		<GameWindow
			open
			title="Worth knowing"
			subtitle={chapter.title}
			icon="BookOpen"
			dismiss={() => (recap = false)}
		>
			<p>{chapter.recap}</p>
			<a class="primary" href={tierDesk(chapter.tier)}>Back to Scenarios</a>
		</GameWindow>
	{/if}
</div>

<style>
	/* Start the scroll layer at the display origin so Chromium does not
	   resample a pixel-aligned canvas at fractional DPR. */
	.mode-content {
		inset: 0 0 calc(var(--dock-clearance, 95px) + 8px);
		padding: var(--hud-gap);
	}
	.workspace,
	.results {
		font: var(--game-label);
		color: var(--lunar-text);
	}
	.workspace {
		max-width: 1320px;
		margin: auto;
		padding: 6px 0 26px;
	}
	.line,
	.title,
	.workspace :global(.row),
	nav {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}
	.line {
		gap: 12px;
	}
	header span {
		flex: 1;
		color: var(--lunar-muted);
	}
	.title {
		margin: 16px 0;
		gap: 15px;
		color: var(--lunar-amber);
	}
	.title span {
		background: var(--lunar-inset);
		padding: 4px 8px;
	}
	h1 {
		font: var(--game-title);
		color: var(--lunar-sand);
		margin: 0;
	}
	.workspace :global(h2) {
		display: flex;
		align-items: center;
		gap: 8px;
		font: var(--game-reading);
		color: var(--lunar-sand);
		margin: 14px 0 8px;
	}
	.workspace :global(h3) {
		font: var(--game-label);
		text-transform: uppercase;
		color: var(--lunar-sand);
		letter-spacing: 0.05em;
		margin: 18px 0 8px;
	}
	.workspace :global(p),
	.results p {
		line-height: 1.65;
		margin: 10px 0;
	}
	.workspace :global(small),
	.results small {
		color: var(--lunar-muted);
		display: block;
		font-size: 12px;
	}
	.targets {
		display: flex;
		gap: 1px;
		flex-wrap: wrap;
		margin-bottom: 12px;
		background: var(--lunar-edge);
		border: 1px solid var(--lunar-edge);
	}
	.targets div {
		background: var(--lunar-panel);
		padding: 10px 15px;
		flex: 1 0 auto;
	}
	.targets b {
		display: block;
		color: var(--lunar-light);
		font: var(--game-reading);
		margin-top: 3px;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(350px, 32%);
		gap: 12px;
		align-items: start;
	}
	aside,
	.map {
		min-width: 0;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
	}
	aside {
		max-height: calc(100dvh - 175px);
		overflow: auto;
	}
	nav {
		padding: 10px;
		background: var(--lunar-raised);
		position: sticky;
		top: 0;
		z-index: 1;
	}
	.workspace :global(.inspector-body) {
		padding: 6px 16px 16px;
	}
	.platforms {
		background: var(--orbital-scene);
		image-rendering: pixelated;
	}
	.multi {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 318px), 1fr));
	}
	.site {
		min-width: 0;
		text-align: center;
	}
	.surface {
		overflow: auto;
		max-height: 55dvh;
		display: flex;
	}
	.strip,
	.brief,
	.callout,
	.note {
		padding: 10px 14px;
	}
	.callout {
		color: var(--lunar-amber);
		background: var(--lunar-night);
	}
	.readings {
		background: var(--lunar-raised);
		justify-content: space-between;
	}
	.hint,
	.workspace :global(.alert),
	.warning {
		color: var(--lunar-amber);
	}
	.workspace :global(button),
	.workspace :global(input),
	.workspace :global(select) {
		font: var(--game-label);
		color: var(--lunar-light);
		background: var(--lunar-inset);
		border: 1px solid var(--lunar-edge);
		padding: 8px;
		max-width: 100%;
	}
	.workspace :global(button) {
		cursor: pointer;
	}
	.workspace :global(button:disabled) {
		opacity: 0.5;
		cursor: default;
	}
	.workspace :global(button:hover),
	.workspace :global(button[aria-pressed='true']) {
		border-color: var(--lunar-mint);
		color: var(--lunar-mint);
		background: #1b3836;
	}
	.workspace :global(.item),
	.workspace :global(label) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin: 7px 0;
	}
	.workspace :global(.item) {
		width: 100%;
		text-align: left;
		padding: 10px;
	}
	.workspace :global(.item span:not(.machine-badge)) {
		flex: 1;
	}
	.workspace :global(input[type='number']) {
		width: 80px;
	}
	.workspace :global(input:not([type='number'])) {
		max-width: 55%;
	}
	.workspace :global(input[type='checkbox']) {
		accent-color: var(--lunar-mint);
		width: 20px;
		height: 20px;
	}
	.workspace :global(details) {
		margin: 10px 0;
		border-top: 1px solid var(--lunar-edge);
		padding-top: 10px;
	}
	.workspace :global(summary) {
		cursor: pointer;
		color: var(--lunar-sand);
	}
	.workspace :global(.remove) {
		color: var(--lunar-coral);
		margin-top: 8px;
	}
	.workspace a,
	.ok,
	.targets b.ok,
	.workspace small.ok {
		color: var(--lunar-mint);
	}
	.right {
		margin-left: auto;
	}
	.return {
		display: none;
	}
	@media (max-width: 849px) {
		.layout {
			grid-template-columns: 1fr;
		}
		aside {
			max-height: none;
		}
		.return {
			display: block;
			margin: 10px;
		}
		.surface {
			max-height: none;
		}
		.targets div {
			padding: 7px;
		}
		.line {
			gap: 7px;
		}
		header span {
			flex-basis: 100%;
			order: -1;
		}
	}
</style>
