<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import Toolbar from '$lib/ui/kit/Toolbar.svelte';
	import ToolButton from '$lib/ui/kit/ToolButton.svelte';
	import Window from '$lib/ui/kit/Window.svelte';
	import PickerWindow, { type PickerItem } from '$lib/ui/kit/PickerWindow.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import TimeControls from './TimeControls.svelte';
	import Objectives from './Objectives.svelte';
	import { startPaceLoop } from '$lib/ui/pace-loop';
	import { livePace, liveSpeeds } from '$lib/game/pace';
	import { LiveFloor, type FloorCommand } from '$lib/game/live/live-floor';
	import type { LiveSnapshot } from '$lib/game/live/world';
	import { engineKindOf } from '$lib/game/live/floor-board';
	import { buildingDef, portsMatch, type BuildingType } from '$lib/game/placeables/catalog';
	import { playCue, playPull } from '$lib/audio/cues';
	import type { PlaneRecord } from '$lib/game/placeables/defs';
	import { machines } from '$lib/factory/topology';
	import { liveCourse } from '$lib/campaign/live/course';
	import { goalText } from './meter-format';
	import { maxTier, setupOf } from '$lib/campaign/live/level';
	import { buildingAt, cableAt, liveCamera, paintLive, spriteOf, SpriteSheets } from './live-paint';
	import { loadCampaign, storeCampaign, type CampaignSave } from './live-save';

	type Tool = { kind: 'select' } | { kind: 'build'; type: BuildingType } | { kind: 'cable' } | { kind: 'remove' };

	const fromUrl = liveCourse.find(entry => entry.key === page.url.searchParams.get('level'));
	let save: CampaignSave = loadCampaign();
	let current = $state.raw(fromUrl ?? liveCourse.find(entry => !save.completed.includes(entry.key)) ?? liveCourse[0]);
	let seed = 1;
	let introOpen = $state(false);
	let live = $state.raw(open(untrack(() => current), false));
	let snapshot = $state.raw<LiveSnapshot>(untrack(() => live).world.snapshot());
	let paused = $state(false);
	let speed = $state(1);
	let tool = $state<Tool>({ kind: 'select' });
	let selected = $state<string>();
	let hover = $state<string>();
	let pending = $state<string>();
	let ghost = $state<{ type: string; at: PlaneRecord; ok: boolean }>();
	let notice = $state<string>();
	let version = $state(0);
	let pickerOpen = $state(false), levelsOpen = $state(false), logOpen = $state(false), objectivesOpen = $state(true);
	let wonOpen = $state(false);
	let lead = $state<{ from: string; at: { x: number; y: number }; to?: string }>();
	let undo: FloorCommand[][] = [];

	let canvas = $state<HTMLCanvasElement>();
	let size = { w: 0, h: 0, dpr: 1 };
	let zoom = $state(2);
	let pan = { x: 0, y: 0 };
	const sheets = new SpriteSheets(() => {});
	const down = new Set<string>();

	/** Opens `entry`: its saved attempt when there is one, otherwise a new attempt on its starting floor. */
	function open(entry: (typeof liveCourse)[number], fresh: boolean) {
		const attempt = fresh ? undefined : save.attempts[entry.key];
		if (attempt) {
			try {
				seed = attempt.seed;
				return LiveFloor.restore(setupOf(entry.level, seed), attempt.save);
			} catch {
				// An attempt saved by an older floor cannot resume; start the level over.
			}
		}
		seed = fresh ? seed + 1 : 1;
		introOpen = !fresh;
		return LiveFloor.open(setupOf(entry.level, seed));
	}

	function switchTo(entry: (typeof liveCourse)[number], fresh = false) {
		persist();
		current = entry;
		live = open(entry, fresh);
		loop?.clock.reset(live.now);
		snapshot = live.world.snapshot();
		tool = { kind: 'select' };
		selected = pending = ghost = undefined;
		undo = [];
		wonOpen = false;
		levelsOpen = false;
		version++;
		const url = new URL(page.url);
		url.searchParams.set('level', entry.key);
		replaceState(url, {});
		centerView();
	}

	function persist() {
		save.attempts[current.key] = { seed, save: live.checkpoint() };
		storeCampaign(save);
	}

	// One pace loop plays the floor; it reads whichever attempt is open.
	let loop: ReturnType<typeof startPaceLoop> | undefined;
	onMount(() => {
		loop = startPaceLoop({
			active: () => !paused,
			pace: () => livePace,
			speed: () => speed,
			traffic: () => live.world.traffic,
			busy: () => true,
			advance: target => live.advanceTo(target),
			changed: () => {
				snapshot = live.world.snapshot();
				if (snapshot.wonAt !== null && !save.completed.includes(current.key)) {
					save.completed.push(current.key);
					wonOpen = true;
					persist();
				}
			},
			present: draw,
		});
		loop.clock.reset(live.now);
		const saver = setInterval(persist, 5000);
		const hide = () => persist();
		addEventListener('pagehide', hide);
		const resize = new ResizeObserver(fit);
		if (canvas) resize.observe(canvas);
		fit();
		centerView();
		return () => {
			loop?.stop();
			clearInterval(saver);
			removeEventListener('pagehide', hide);
			resize.disconnect();
			persist();
		};
	});

	function fit() {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		size = { w: rect.width, h: rect.height, dpr: devicePixelRatio || 1 };
		canvas.width = Math.round(rect.width * size.dpr);
		canvas.height = Math.round(rect.height * size.dpr);
	}

	/** Fits the floor in the open screen, clear of the objectives panel, at the largest whole zoom that shows it all. */
	function centerView(keepZoom = false) {
		const all = live.floor.buildings();
		if (!all.length) return (pan = { x: 0, y: 0 });
		let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
		for (const b of all) {
			const p = liveCamera.project({ u: b.at.u, v: b.at.v, z: 0 });
			left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
		}
		// Room around the centers for sprites and their footprints.
		left -= 110; right += 110; top -= 110; bottom += 70;
		// Leave room to build beside a small floor: fit at least this much deck.
		const grow = (lo: number, hi: number, min: number) => Math.max(0, min - (hi - lo)) / 2;
		const gw = grow(left, right, 440), gh = grow(top, bottom, 280);
		// Floors grow away from the dock, to the right and down.
		left -= gw * 0.4; right += gw * 1.6; top -= gh * 0.6; bottom += gh * 1.4;
		const panel = size.w > 900 && objectivesOpen ? 360 : 0;
		const room = { w: size.w - panel - 32, h: size.h - 120 };
		if (!keepZoom) zoom = Math.max(1, Math.min(3, Math.floor(Math.min(room.w / (right - left), room.h / (bottom - top)))));
		pan = { x: -((left + right) / 2) * zoom + panel / 2, y: -((top + bottom) / 2) * zoom - 20 };
	}

	function draw(realMs: number) {
		const c = canvas?.getContext('2d');
		if (!c || !loop) return;
		const { w, h, dpr } = size;
		c.setTransform(1, 0, 0, 1, 0, 0);
		c.fillStyle = '#f4f5f7';
		c.fillRect(0, 0, canvas!.width, canvas!.height);
		c.imageSmoothingEnabled = false;
		c.setTransform(dpr * zoom, 0, 0, dpr * zoom, Math.round(dpr * (w / 2 + pan.x)), Math.round(dpr * (h / 2 + pan.y)));
		grid(c);
		const now = loop.clock.playhead;
		paintLive(c, {
			floor: live.floor, board: live.world.board, traffic: live.world.traffic, now,
			down: live.world.downAt(now, down), realMs, selected, hover, pending, ghost, lead, zones: current.level.zones,
		}, sheets);
	}

	function grid(c: CanvasRenderingContext2D) {
		c.strokeStyle = '#e3e5e9';
		c.lineWidth = 1 / zoom;
		c.beginPath();
		for (let i = -20; i <= 40; i++) {
			const a = liveCamera.project({ u: i, v: -20, z: 0 }), b = liveCamera.project({ u: i, v: 40, z: 0 });
			const d = liveCamera.project({ u: -20, v: i, z: 0 }), e = liveCamera.project({ u: 40, v: i, z: 0 });
			c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
			c.moveTo(d.x, d.y); c.lineTo(e.x, e.y);
		}
		c.stroke();
	}

	/** The view point and deck point under the pointer. */
	function pointer(e: PointerEvent) {
		const rect = canvas!.getBoundingClientRect();
		const view = { x: (e.clientX - rect.left - rect.width / 2 - pan.x) / zoom, y: (e.clientY - rect.top - rect.height / 2 - pan.y) / zoom };
		const deck = liveCamera.onPlane(view, 0);
		return { view, deck: { u: deck.u, v: deck.v } };
	}
	const snap = (at: PlaneRecord) => ({ u: Math.round(at.u), v: Math.round(at.v) });

	function say(text: string | undefined) {
		notice = text;
		if (text) setTimeout(() => { if (notice === text) notice = undefined; }, 2500);
	}

	/** Runs player commands now; records how to take them back. */
	function act(commands: FloorCommand[], inverse: FloorCommand[]) {
		for (const command of commands) {
			const reason = live.run(command);
			if (reason) return say(reason);
		}
		undo.push(inverse);
		if (undo.length > 50) undo.shift();
		snapshot = live.world.snapshot();
		version++;
	}

	function place(type: BuildingType, at: PlaneRecord) {
		const result = live.place(type, at);
		if (typeof result === 'string') return say(result);
		undo.push([{ kind: 'remove', id: result.id }]);
		snapshot = live.world.snapshot();
		version++;
	}

	function connect(a: string, b: string) {
		let result = live.connect(a, b);
		if (typeof result === 'string') result = live.connect(b, a);
		if (typeof result === 'string') return say(result);
		undo.push([{ kind: 'disconnect', id: result.id }]);
		version++;
	}

	function disconnect(id: string) {
		const cable = live.floor.cables().find(c => c.id === id);
		if (!cable) return;
		act([{ kind: 'disconnect', id }], [{ kind: 'connect', id, from: cable.from.id, to: cable.to.id, type: cable.type as 'cable' }]);
	}

	function remove(id: string) {
		const building = live.floor.get(id);
		if (!building) return;
		const record = building.toRecord();
		const restore: FloorCommand[] = [{ kind: 'place', id, type: record.type, at: record.at, role: record.role, size: record.size }];
		for (const [key, value] of Object.entries(record.settings ?? {})) restore.push({ kind: 'set', id, key, value });
		for (const c of live.floor.cables()) if (c.from.id === id || c.to.id === id)
			restore.push({ kind: 'connect', id: c.id, from: c.from.id, to: c.to.id, type: c.type as 'cable' });
		act([{ kind: 'remove', id }], restore);
		if (selected === id) selected = undefined;
	}

	function setTier(id: string, tier: number) {
		const building = live.floor.get(id);
		if (!building) return;
		act([{ kind: 'set', id, key: 'level', value: tier }], [{ kind: 'set', id, key: 'level', value: building.setting('level', 1) }]);
	}

	function setAutoscale(id: string, upTo: number) {
		const building = live.floor.get(id);
		if (!building) return;
		act([{ kind: 'set', id, key: 'autoscale', value: upTo }], [{ kind: 'set', id, key: 'autoscale', value: building.setting('autoscale', 0) }]);
	}

	function takeBack() {
		const inverse = undo.pop();
		if (!inverse) return say('Nothing to undo');
		for (const command of inverse) live.run(command);
		snapshot = live.world.snapshot();
		version++;
	}

	/** A press either pans the floor (on empty deck) or pulls a cable out of the building under it. */
	let drag: { x: number; y: number; pan: { x: number; y: number }; moved: boolean; from?: string } | undefined;
	const fits = (a: string, b: string) => {
		const x = live.floor.get(a), y = live.floor.get(b);
		return !!x && !!y && a !== b && (portsMatch(x.def, y.def) || portsMatch(y.def, x.def));
	};
	function onpointerdown(e: PointerEvent) {
		if (e.button !== 0) return;
		canvas!.setPointerCapture(e.pointerId);
		const pulls = tool.kind === 'select' || tool.kind === 'cable';
		const from = pulls ? buildingAt(live.floor, pointer(e).deck)?.id : undefined;
		drag = { x: e.clientX, y: e.clientY, pan: { ...pan }, moved: false, from };
	}
	function onpointermove(e: PointerEvent) {
		const { view, deck } = pointer(e);
		if (drag) {
			const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
			if (drag.moved || Math.hypot(dx, dy) > 4) {
				if (!drag.moved && drag.from) playCue('grab');
				drag.moved = true;
				if (!drag.from) {
					pan = { x: drag.pan.x + dx, y: drag.pan.y + dy };
					return;
				}
				const from = drag.from;
				const to = buildingAt(live.floor, deck, 1, b => fits(from, b.id))?.id;
				if (to && to !== lead?.to) playCue('snap');
				else if (!to) playPull(Math.hypot(dx, dy));
				lead = { from, at: view, to };
				return;
			}
		}
		hover = buildingAt(live.floor, deck)?.id;
		if (tool.kind === 'build') {
			const at = snap(deck), def = buildingDef(tool.type);
			ghost = { type: tool.type, at, ok: !live.floor.occupied({ ...at, z: 0 }, def.footprint) };
		} else ghost = undefined;
	}
	function onpointerup(e: PointerEvent) {
		const pulled = lead, moved = drag?.moved;
		drag = undefined;
		lead = undefined;
		if (pulled) {
			if (pulled.to) {
				connect(pulled.from, pulled.to);
				playCue('connect');
			} else playCue('drop');
			return;
		}
		if (moved) return;
		const { view, deck } = pointer(e);
		const hit = buildingAt(live.floor, deck);
		switch (tool.kind) {
			case 'build': return place(tool.type, snap(deck));
			case 'cable':
				if (!hit) return (pending = undefined);
				if (!pending) return (pending = hit.id);
				if (pending !== hit.id) connect(pending, hit.id);
				pending = undefined;
				return;
			case 'remove': {
				if (hit) return remove(hit.id);
				const cable = cableAt(live.floor, view);
				if (cable) disconnect(cable);
				return;
			}
			default:
				selected = hit?.id;
		}
	}

	function choose(next: Tool) {
		tool = next;
		pending = ghost = undefined;
		if (next.kind !== 'select') selected = undefined;
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === ' ') { paused = !paused; e.preventDefault(); return; }
		const n = Number(e.key);
		if (n >= 1 && n <= liveSpeeds.length) { speed = liveSpeeds[n - 1]; paused = false; return; }
		if (e.key === 'Escape') return choose({ kind: 'select' });
		if (e.key === 'c') return choose({ kind: 'cable' });
		if (e.key === 'x') return choose({ kind: 'remove' });
		if (e.key === 'b') { pickerOpen = true; return; }
		if (e.key === 'z') return takeBack();
		if ((e.key === 'Delete' || e.key === 'Backspace') && selected) remove(selected);
	}

	const items = $derived(current.level.palette.map((type): PickerItem & { type: BuildingType } => {
		const def = buildingDef(type), kind = engineKindOf({ def, role: def.roles[0] });
		const rent = kind ? machines[kind].price : 0;
		const cost = kind ? live.world.price(kind) : 0;
		return { id: type, type, name: def.name, group: def.category,
			description: (cost ? '$' + cost + ' to build · ' : '') + '$' + rent + '/hr rent' + (kind ? ' · ' + machines[kind].capacity + ' req/s per tier' : '') };
	}));

	const inspected = $derived.by(() => {
		void version;
		const building = selected ? live.floor.get(selected) : undefined;
		if (!building) return;
		const kind = engineKindOf(building);
		void snapshot;
		const tier = building.setting('level', 1), upTo = building.setting('autoscale', 0);
		const running = live.world.board.nodes.find(n => n.id === building.id)?.level ?? tier;
		return { building, kind, tier, upTo, running, rent: kind ? machines[kind].price * tier : 0, capacity: kind ? machines[kind].capacity * tier : 0 };
	});

	const next = $derived(liveCourse[liveCourse.indexOf(current) + 1]);
	const toolHint = $derived(tool.kind === 'build' ? 'Click the floor to place ' + buildingDef(tool.type).name + '. Esc to stop.'
		: tool.kind === 'cable' ? (pending ? 'Now click the building to cable it to.' : 'Click the first building, then the second, or pull from one to the other.')
		: tool.kind === 'remove' ? 'Click a building or a cable to remove it.' : '');
</script>

<svelte:window {onkeydown} />

<div class="live-works">
	<canvas bind:this={canvas} class="floor" class:building={tool.kind !== 'select'}
		{onpointerdown} {onpointermove} {onpointerup} onpointerleave={() => (hover = ghost = undefined)}
		aria-label="Factory floor"></canvas>

	{#if objectivesOpen}
		<Objectives level={current.level} chapter={current.chapter.title} {snapshot} onclose={() => (objectivesOpen = false)} />
	{/if}

	{#if snapshot.active.length}
		<div class="ticker desktop-panel" role="status">
			{#each snapshot.active as event}
				<span>⚡ {event.text} · {((event.end - snapshot.now) / 1000).toFixed(2)} s left</span>
			{/each}
		</div>
	{/if}

	{#if notice}<div class="notice desktop-panel" role="alert">{notice}</div>{/if}

	{#if inspected}
		<Window title={inspected.building.def.name} icon="Server" class="inspector" key="live-inspector" onclose={() => (selected = undefined)}>
			<p class="facts">
				{#if inspected.kind}
					Tier {inspected.tier} · {inspected.capacity} req/s · ${inspected.rent}/hr
				{:else}
					Carries no requests.
				{/if}
			</p>
			{#if inspected.kind && inspected.kind !== 'client'}
				<div class="tiers" role="group" aria-label="Tier">
					<button type="button" disabled={inspected.tier <= 1} onclick={() => setTier(inspected.building.id, inspected.tier - 1)}>− Tier</button>
					<button type="button" disabled={inspected.tier >= maxTier} onclick={() => setTier(inspected.building.id, inspected.tier + 1)}>+ Tier</button>
				</div>
			{/if}
			{#if current.level.autoscale && inspected.kind === 'app'}
				{@const scaling = inspected.upTo > inspected.tier}
				<p class="scale">{scaling ? 'Autoscale up to tier ' + inspected.upTo + ' · running at tier ' + inspected.running : 'Autoscale off'}</p>
				<div class="tiers" role="group" aria-label="Autoscale">
					<button type="button" disabled={!scaling} onclick={() => setAutoscale(inspected.building.id, inspected.upTo - 1 > inspected.tier ? inspected.upTo - 1 : 0)}>− Max</button>
					<button type="button" disabled={Math.max(inspected.upTo, inspected.tier) >= maxTier} onclick={() => setAutoscale(inspected.building.id, Math.max(inspected.upTo, inspected.tier) + 1)}>+ Max</button>
				</div>
			{/if}
			{#if inspected.kind !== 'client'}
				<button type="button" class="danger" onclick={() => remove(inspected.building.id)}>Remove</button>
			{/if}
		</Window>
	{/if}

	<Toolbar label="Build">
		{#snippet overlay()}{#if toolHint}<p class="hint">{toolHint}</p>{/if}{/snippet}
		<ToolButton label="Buildings" help="Buildings (B)" icon="Building" pressed={tool.kind === 'build'} onclick={() => (pickerOpen = true)} />
		<ToolButton label="Fiber" help="Fiber (C): click two buildings, or pull from one to another" icon="Cable" pressed={tool.kind === 'cable'} onclick={() => choose(tool.kind === 'cable' ? { kind: 'select' } : { kind: 'cable' })} />
		<ToolButton label="Remove" help="Remove (X)" icon="X" pressed={tool.kind === 'remove'} onclick={() => choose(tool.kind === 'remove' ? { kind: 'select' } : { kind: 'remove' })} />
		<ToolButton label="Undo" help="Undo (Z)" icon="Undo" onclick={takeBack} />
		<ToolButton label="Restart level" icon="RotateCcw" onclick={() => switchTo(current, true)} />
		<ToolButton label="Objectives" icon="Activity" pressed={objectivesOpen} onclick={() => (objectivesOpen = !objectivesOpen)} />
		<ToolButton label="Event log" icon="FileText" pressed={logOpen} onclick={() => (logOpen = !logOpen)} />
		<ToolButton label="Levels" icon="Menu" onclick={() => (levelsOpen = true)} />
		<ToolButton label="Zoom" help={'Zoom ' + zoom + '×'} icon="ZoomIn" onclick={() => { zoom = zoom >= 3 ? 1 : zoom + 1; centerView(true); }} />
	</Toolbar>

	<TimeControls {paused} {speed} now={snapshot.now} ontoggle={() => (paused = !paused)} onspeed={s => { speed = s; paused = false; }} />

	<PickerWindow open={pickerOpen} title="Buildings" icon="Building" {items} dismiss={() => (pickerOpen = false)}
		onpick={item => { choose({ kind: 'build', type: item.type }); pickerOpen = false; }}>
		{#snippet thumb(item)}<img src={spriteOf(item.type, 1).url} alt="" />{/snippet}
	</PickerWindow>

	{#if logOpen}
		<Window title="Event log" icon="FileText" class="log" key="live-log" onclose={() => (logOpen = false)}>
			{#if live.world.log.length}
				<ol class="entries">
					{#each [...live.world.log].reverse() as entry}
						<li class={entry.kind}><time>{(entry.at / 1000).toFixed(2)} s</time> {entry.text}</li>
					{/each}
				</ol>
			{:else}
				<p>Nothing has happened yet.</p>
			{/if}
		</Window>
	{/if}

	<GameWindow open={levelsOpen} title="Levels" icon="Campaign" dismiss={() => (levelsOpen = false)}>
		<ol class="levels">
			{#each liveCourse as entry (entry.key)}
				<li>
					<button type="button" aria-current={entry === current} onclick={() => switchTo(entry)}>
						<span class="mark">{save.completed.includes(entry.key) ? '✓' : ''}</span>
						<span><strong>{entry.level.title}</strong><small>{entry.chapter.title} · {entry.chapter.rank}</small></span>
					</button>
				</li>
			{/each}
		</ol>
	</GameWindow>

	<GameWindow open={introOpen} title={current.level.title} icon="BookOpen" dismiss={() => (introOpen = false)}>
		<p class="chapter">{current.chapter.title} · {current.chapter.rank}</p>
		<p>{current.level.brief}</p>
		<p class="promise">Keep {current.level.goals.map(goalText).join(', ')} for {(current.level.holdMs / 1000).toFixed(1)} s in a row. The service is already running: pause with Space while you build.</p>
		{#snippet footer()}<button type="button" class="default" onclick={() => (introOpen = false)}>Start</button>{/snippet}
	</GameWindow>

	<GameWindow open={wonOpen} title="Promise kept" icon="Check" tone="success" dismiss={() => (wonOpen = false)}>
		<p>Every promise held for {(current.level.holdMs / 1000).toFixed(1)} s without a break. The service keeps running if you want to keep watching.</p>
		{#snippet footer()}
			<button type="button" onclick={() => (wonOpen = false)}>Keep playing</button>
			{#if next}<button type="button" class="default" onclick={() => switchTo(next)}>Next: {next.level.title}</button>{/if}
		{/snippet}
	</GameWindow>
</div>

<style>
	.live-works { position: fixed; inset: 0; overflow: hidden; background: #f4f5f7; }
	.floor { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
	.floor.building { cursor: crosshair; }
	.ticker {
		position: fixed; z-index: 3; top: var(--desktop-gap, 8px); left: 50%; transform: translateX(-50%);
		display: grid; gap: 2px; padding: 4px 10px; font: 12px 'Space Mono', monospace; background: #fff3e0;
	}
	.notice {
		position: fixed; z-index: 5; bottom: 64px; left: 50%; transform: translateX(-50%);
		padding: 4px 10px; font: 12px 'Space Mono', monospace; background: #fde8e8;
	}
	.hint { position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); margin: 0 0 6px; padding: 2px 8px;
		white-space: nowrap; font: 12px 'Space Mono', monospace; background: var(--lunar-panel); }
	:global(.inspector) { position: fixed; z-index: 3; top: var(--desktop-gap, 8px); right: var(--desktop-gap, 8px); width: 240px; }
	:global(.log) { position: fixed; z-index: 3; right: var(--desktop-gap, 8px); bottom: 64px; width: 320px; max-height: 40dvh; }
	.facts { margin: 0 0 8px; font: 12px 'Space Mono', monospace; }
	.tiers { display: flex; gap: 4px; margin-bottom: 8px; }
	.entries { margin: 0; padding: 0; list-style: none; font: 12px 'Space Mono', monospace; }
	.entries li { padding: 2px 0; border-bottom: 1px solid #ddd; }
	.entries .won { color: #2e9e5b; font-weight: bold; }
	.entries time { color: #666; }
	.scale { margin: 6px 0 4px; font: 12px 'Space Mono', monospace; }
	.chapter { margin: 0 0 6px; font: 12px 'Space Mono', monospace; opacity: 0.7; }
	.promise { font-weight: bold; }
	.levels { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
	.levels button { display: flex; gap: 8px; width: 100%; padding: 6px 8px; text-align: left; }
	.levels button[aria-current='true'] { font-weight: bold; }
	.levels small { display: block; opacity: 0.7; }
	.levels .mark { width: 1.5ch; color: #2e9e5b; }
	:global(.live-works .card img) { image-rendering: pixelated; max-width: 100%; max-height: 100%; }
</style>
