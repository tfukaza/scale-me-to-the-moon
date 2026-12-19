<script lang="ts">
	import { constructionProfile, clusterProfiles, allows, restoreMission, permitted, type ClusterProfile } from './cluster-profiles';
	import PixelIcon from '../factory/PixelIcon.svelte';
	import { read, write } from './progress';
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
	import { constructionGoal, score, type ClusterChapter } from './infrastructure';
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
	const building = untrack(() => chapter.tier === 'Senior');
	const goal = untrack(() => constructionGoal(chapter, index));
	const { demand, targets } = goal;
	const missionKey = building
			? 'infrastructure:v2:' + untrack(() => chapter.id)
			: 'infrastructure:v1:' + goal.id,
		freeKey = 'cluster-free:v1:' + goal.id;
	let freePlay = $state(false),
		resume = $state(false),
		quick = $state(true),
		panel = $state(true),
		left = $state(false);
	let profile = $state.raw<ClusterProfile | undefined>(
		untrack(() => (building ? constructionProfile(chapter.id) : clusterProfiles[chapter.id])),
	);
	const can = (key: string) => allows(profile, key);
	const href = untrack(() => chapterHref(chapter, id));
	let legacy = $state.raw<Infrastructure>();
	let mission = structuredClone(goal.starter);
	function save() {
		if (freePlay) write(freeKey, JSON.stringify(plan));
		else progress.write(missionKey, JSON.stringify(plan));
	}
	function load(raw: string | null) {
		try {
			const data = JSON.parse(raw ?? 'null');
			if (validPlan(data)) return data;
		} catch {
			return undefined;
		}
	}
	function reset() {
		edit(() => (plan = structuredClone(freePlay ? mission : goal.starter)));
		focus(plan.regions[0].id);
		initialFocus();
	}
	function initialFocus() {
		pick(profile?.focus[id] ?? plan.workloads[0]?.id ?? 'control');
	}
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
	let stage: HTMLElement;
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
			label: f.target + ' · ' + f.kind + (f.kind === 'crash' || f.kind === 'delete' ? '' : ' until ' + f.until + ' s'),
		})),
	].sort((a, b) => a.at - b.at);
	const tabs = $derived([
		'Overview',
		'Workloads',
		'Hosts',
		...(can('volume') ? ['Storage'] : []),
		...(can('links') || can('managed') ? ['Regions'] : []),
	]);
	const passed = (s: InfrastructureFrame) => score(s, targets).every((t) => t.pass);
	const pages = [
		{ title: goal.title, paragraphs: [goal.story], action: 'Next' },
		{ title: 'How it works', paragraphs: [goal.lesson], action: 'Next' },
		{
			title: 'Your goal',
			paragraphs: [
				summary + ' in ' + demand.duration + ' seconds.',
				...(building ? ['Use Hosts to place and connect machines, then Workloads to deploy images. The public service is web. FFmpeg consumes video. Your design carries forward.'] : [goal.experiment]),
				'Measure replays the same demand from the start.',
			],
			action: 'Open floor',
		},
	];
	onMount(() => {
		const search = new URLSearchParams(location.search);
		freePlay = search.get('mode') === 'free';
		if (!freePlay && search.has('restart')) restartCompleted(chapter);
		progress = playthrough(chapter);
		if (!freePlay) rememberChapter(chapter, id);
		const saved = load(progress.read(missionKey) ?? (building ? progress.read('infrastructure:v1:'+id) : null));
		let sandbox = load(read(freeKey));
		if (saved && profile) {
			if (permitted(saved, goal.starter, profile)) mission = saved;
			else {
				write(freeKey + ':legacy', JSON.stringify(saved));
				if (!sandbox) {
					sandbox = saved;
					write(freeKey, JSON.stringify(saved));
				}
				mission = restoreMission(goal.starter, saved, profile);
				progress.write(missionKey, JSON.stringify(mission));
				notice = 'Previous design saved for free play. Mission controls restored.';
			}
		}
		legacy = load(read(freeKey + ':legacy'));
		resume = !!sandbox;
		if (freePlay) profile = undefined;
		plan = structuredClone(freePlay && sandbox ? sandbox : mission);
		if (freePlay) save();
		regionId = plan.regions[0].id;
		resetRun();
		initialFocus();
		reading = !freePlay && (!progress.read(missionKey + (building ? ':'+id : '') + ':intro') || search.has('lesson'));
		hint = false;
		loaded = true;
	});
	function finishStory() {
		reading = false;
		if (!freePlay) progress.write(missionKey + (building ? ':'+id : '') + ':intro', '1');
	}
	function resetRun() {
		designTime = performance.now();
		presentation = designTime;
		playhead = 0;
		running = false;
		clock.reset();
		run = new InfrastructureRun(plan, demand);
		frame = run.snapshot();
	}
	function edit(apply: () => void) {
		if (measuring) return;
		const saved = structuredClone(plan);
		apply();
		if (!permitted(plan, goal.starter, profile)) {
			plan = saved;
			resetRun();
			notice = 'Check the host footprint and setting ranges.';
			return;
		}
		notice = '';
		previous = saved;
		plan = structuredClone(plan);
		resetRun();
		save();
	}
	function undo() {
		if (!previous) return;
		plan = previous;
		previous = undefined;
		resetRun();
		notice = '';
		tool = '';
		save();
	}
	function focus(id: string) {
		if (quick) panel = false;
		regionId = id;
		selected = '';
		tool = '';
		notice = '';
	}
	function openTab(value: string) {
		tab = value;
		quick = false;
		panel = true;
		tool = '';
		notice = '';
	}
	function pick(id: string, x?: number) {
		selected = id;
		panel = !!id;
		quick = true;
		left = x !== undefined && x > innerWidth * 0.58;
		tab =
			id === 'fiber'
				? 'Regions'
				: id === 'queue'
					? 'Queue'
					: id === 'control'
						? 'Overview'
						: plan.workloads.some((w) => w.id === id)
							? 'Workloads'
							: 'Hosts';
	}
	function join(id: string) {
		if (!can('joined')) return;
		const h = plan.hosts.find((h) => h.id === id);
		if (!h || !region.control) return;
		edit(() => {
			h.joined = !h.joined;
			if (h.joined) for (const w of plan.workloads) if (w.standalone === h.id) delete w.standalone;
		});
		pick(id);
	}
	function paint(box: Area) {
		if (!can('build')) return;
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
			notice = 'Placed ' + h.id + '. Connect the receiver to the control plane.';
		}
		pick(selected);
		tool = '';
	}
	function practice() {
		if (run.engine.done) resetRun();
		running = true;
	}
	let presentation = $state(0),
		playhead = $state(0);
	let designTime = -Infinity;
	const live = {
		present(now: number) {
			if (running || measuring || now - designTime < 950 || playhead !== clock.playhead) {
				presentation = now;
				playhead = clock.playhead;
			}
		},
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
			if (!freePlay && passed(history[0])) {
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
			showBuild: can('build') || can('deploy'),
			tier: chapter.tier,
			map,
			build: can('build') ? () => openTab('Hosts') : can('deploy') ? () => openTab('Workloads') : undefined,
			undo: previous ? undo : undefined,
			result: last ? () => (showResult = true) : undefined,
		}}
		dismiss={() => {
			if (tool) {
				tool = '';
				return true;
			}
			if (panel) {
				panel = false;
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
					<span>{freePlay ? 'Free play · Ungraded' : chapter.title}　/　{goal.title}</span>
					<a data-sveltekit-reload href={freePlay ? href : href + (href.includes('?') ? '&' : '?') + 'mode=free'}
						>{freePlay ? 'Return to mission' : resume ? 'Resume free play' : 'Open in free play'}</a
					>
					<button
						onclick={() => {
							review = true;
							reading = true;
						}}>Review lesson</button
					>
					{#if freePlay && legacy}<button
							onclick={() => {
								const backup = legacy;
								if (backup) edit(() => (plan = structuredClone(backup)));
								focus(plan.regions[0].id);
							}}>Restore original</button
						>{/if}<button onclick={reset}>{freePlay ? 'Reset from mission' : 'Reset design'}</button>
				</header>
				<div class="targets">
					{#each checks as c}<div>
							<small>{c.label} {c.goal}</small><b class:ok={c.pass && frame.now > 0}>{c.value}</b>
						</div>{/each}
					<div><small>Elapsed</small><b>{Math.floor(frame.now / 100) / 10} / {demand.duration} s</b></div>
				</div>
				<div class="layout">
					<div class="map" bind:this={stage}>
						<div class="line strip">
							<button onclick={() => openTab('Overview')}><PixelIcon name="Layers3" /> Cluster settings</button>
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
											{presentation}
											playhead={measuring ? frame.now : Math.max(frame.now, playhead)}
											{frame}
											tool={site === region ? tool : ''}
											{selected}
											{paint}
											allowResize={can('width')}
											allowConnect={can('joined')}
											resize={(h, box) => edit(() => Object.assign(h, box))}
											pick={(id, x) => {
												regionId = site.id;
												pick(id, x);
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
								<span class:warning={!frame.links[i]}>{l.a} ━ WAN ━ {l.b} {frame.links[i] ? 'Online' : 'Offline'}</span>
								{l.latencyMs} ms · {l.perSecond}/s · {frame.crossings} crossings total
							</div>
						{/each}
						<div class="line strip readings">
							<span>{frame.used}/{frame.capacity} units</span><span>{frame.ready}/{frame.desired} ready</span>
							{#if frame.pending}<button
									class="warning"
									onclick={() => {
										const g = frame.groups.find((g) => g.pending);
										if (g) {
											regionId = plan.workloads.find((w) => w.id === g.id)!.region;
											pick(g.id);
										}
									}}>{frame.pending} Pending</button
								>{/if}
							{#if demand.jobs}<span>RabbitMQ　{frame.waiting} queued · {frame.completed} done</span>{/if}
							{#if demand.requests}<span>{frame.served}/{frame.total} replies</span>{/if}
							{#if demand.records}<span>{frame.writes} writes · {frame.reads} recovered</span>{/if}
						</div>
						<div class="brief">
							{#if hint}<p>{goal.story}</p>{/if}
							<div class="line">
								<button aria-pressed={hint} onclick={() => (hint = !hint)}
									>{hint ? 'Hide experiment' : 'Try an experiment'}</button
								>
								{#each timeline as e}<small class:ok={frame.now >= e.at * 1000}>{e.at}s　{e.label}</small>{/each}
							</div>
							{#if hint}<p class="hint">{goal.experiment}</p>{/if}
						</div>
					</div>
					{#if panel && !measuring}<aside class:quick class:left aria-label="Cluster controls">
							<button
								class="close"
								aria-label="Close controls"
								onclick={() => {
									panel = false;
									tool = '';
								}}>×</button
							>{#if !quick}
								<nav>
									{#each tabs as name}<button aria-pressed={tab === name} onclick={() => openTab(name)}>{name}</button
										>{/each}
								</nav>{/if}
							<ClusterInspector
								{profile}
								bind:quick
								starter={goal.starter}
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
								regions={can('links')}
							/>
							{#if quick}<button
									class="more"
									onclick={() => openTab(tab === 'Queue' ? 'Overview' : tabs.includes(tab) ? tab : 'Overview')}
									>More settings ›</button
								>{:else}<small class="note">Editing restarts practice.</small>{/if}
						</aside>{/if}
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
				hint = false;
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
			title={freePlay ? 'Free play results' : passed(last) ? 'Targets met' : 'Review the run'}
			subtitle={goal.title + ' · ' + demand.duration + ' s'}
			icon="Crosshair"
			dismiss={() => (showResult = false)}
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
				{#if !passed(last) && !freePlay}<button onclick={() => {showResult=false; recap=true;}}>Explain result</button>{/if}
				<button class="primary" onclick={() => {showResult=false; recap=!freePlay && passed(last);}}>Continue</button>
			</div>
		</GameWindow>
	{/if}
	{#if recap && last}
		<GameWindow open title={passed(last) ? 'What you learned' : 'What happened'} subtitle={chapter.title} icon="BookOpen" dismiss={() => (recap = false)}>
			<p>{passed(last) ? next ? goal.lesson : chapter.recap : last.peakPending ? 'Some Pods could not start. Check capacity, placement and startup time.' : goal.lesson}</p>
				{#each last.groups as g}{#if g.reason}<p>{g.id} · {g.reason}</p>{/if}{/each}
			{#if !passed(last)}<button onclick={() => recap=false}>Back to board</button>
			{:else if next}<a class="primary" href={chapterHref(chapter,next)}>Next goal</a>
			{:else}<a class="primary" href={tierDesk(chapter.tier)}>Back to Scenarios</a>{/if}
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
		/* Keep the native floor out of a separately composited scrolling layer at fit zoom. */
		max-height: max(calc(420 * var(--art-unit)), 62dvh);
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
		background-color: var(--lunar-inset);
		border: 1px solid var(--lunar-edge);
		padding: 8px;
		max-width: 100%;
	}
	.workspace :global(select) { padding-inline-end: var(--ui-select-arrow); }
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
	.layout {
		display: block;
		position: relative;
	}
	header {
		margin-bottom: 10px;
	}
	.targets div {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 6px 12px;
	}
	.targets b {
		margin: 0;
	}
	.line button {
		display: flex;
		align-items: center;
		gap: 7px;
	}
	aside {
		position: absolute;
		right: clamp(10px, calc(50% - 640px), 100px);
		top: 60px;
		width: min(425px, 95%);
		max-height: min(65dvh, 520px);
		z-index: 3;
		border: 1px solid var(--lunar-muted);
	}
	aside.quick {
		width: 300px;
		top: 100px;
	}
	aside.left {
		left: 10px;
		right: auto;
	}
	.close {
		float: right;
		margin: 6px;
		position: relative;
		z-index: 2;
	}
	.more {
		margin: 0 12px 12px;
	}
	.note {
		display: block;
	}
	.surface {
		min-height: min(52dvh, 480px);
	}
	@media (max-width: 1150px) {
		aside,
		aside.quick,
		aside.left {
			position: fixed;
			bottom: calc(var(--dock-clearance, 95px) + 8px);
			top: auto;
			right: 8px;
			left: auto;
			max-height: 45dvh;
		}
		.surface {
			min-height: 0;
		}
		.targets div {
			padding: 5px;
		}
		.line {
			gap: 5px;
		}
	}
</style>
