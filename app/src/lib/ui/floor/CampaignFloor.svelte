<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import Toolbar from '$lib/ui/kit/Toolbar.svelte';
	import ToolButton from '$lib/ui/kit/ToolButton.svelte';
	import Window from '$lib/ui/kit/Window.svelte';
	import PickerWindow, { type PickerItem } from '$lib/ui/kit/PickerWindow.svelte';
	import TimeControls from './TimeControls.svelte';
	import OrbitalTraffic from '$lib/ui/menu/OrbitalTraffic.svelte';
	import Objectives from './Objectives.svelte';
	import CoachTip from './CoachTip.svelte';
	import { currentStep, validateCoach, type CoachFacts } from './coach';
	import { startPaceLoop } from '$lib/ui/pace-loop';
	import { liveSpeeds } from '$lib/game/pace';
	import { LiveFloor, type FloorCommand } from '$lib/game/live/live-floor';
	import type { LiveSnapshot } from '$lib/game/live/world';
	import { engineKindOf, moduleProgram } from '$lib/game/live/floor-board';
	import type { Block } from '$lib/game/resources/module-grid';
	import { eventCable, moduleSeat, pluggedInto } from '$lib/game/placeables/ports';
	import { buildingDef, platformDeck, portsMatch, type BuildingType } from '$lib/game/placeables/catalog';
	import { playCue, playPull } from '$lib/audio/cues';
	import type { PartConfig, PlaneRecord } from '$lib/game/placeables/defs';
	import type { CableSeats } from '../../floor/cable/cable';
	import type { ModuleType } from '$lib/game/placeables/catalog';
	import { machines } from '$lib/game/service/topology';
	import { liveCourse } from '$lib/campaign/course';
	import { maxTier, setupOf } from '$lib/campaign/level';
	import { buildingAt, cableAt, liveCamera, paintLive, SpriteSheets, type LiveView } from '../../floor/paint';
	import { lossesAt } from '../../floor/effects/losses';
	import { showStage } from '$lib/ui/stage-clock';
	import BuildingThumb from './BuildingThumb.svelte';
	import ModulePicker from './ModulePicker.svelte';
	import ModuleSettings from './ModuleSettings.svelte';
	import BuildingSettings from './BuildingSettings.svelte';
	import { carried, ghostTiles, mounting, portPlan, seated, type ModuleChoice, type PortPlan } from '../../floor/deck/platform-modules';
	import { moduleCells, Platform, type Building, type Cable } from '$lib/game/placeables/entities';
	import { loadCampaign, storeCampaign, type CampaignSave } from './save';

	type Tool = { kind: 'select' } | { kind: 'build'; type: BuildingType } | { kind: 'cable' } | { kind: 'remove' } | { kind: 'move' };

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
	let ghost = $state<{ type: string; at: PlaneRecord; ok: boolean; size?: { tiles: number; depth: number } }>();
	let notice = $state<string>();
	let version = $state(0);
	let pickerOpen = $state(false), levelsOpen = $state(false), logOpen = $state(false), objectivesOpen = $state(false);
	let wonOpen = $state(false);
	let lead = $state.raw<{ from: string; at: { x: number; y: number }; to?: string; seats?: CableSeats; plan?: CablePlan; refused?: string }>();
	let undo: FloorCommand[][] = [];
	/** The module picked in a platform's window, and how many times R has turned it. */
	let armed = $state<{ choice: ModuleChoice; quarter: number }>();
	let cellHover = $state.raw<LiveView['cell']>();
	/** The module the Move tool has picked up: its platform, its id, and how many times R has turned it. */
	let carry = $state.raw<{ platform: Platform; id: string; quarter: number }>();
	/** The fitted module whose settings the platform's window shows. */
	let moduleSelected = $state<string>();
	/** Where the coach's target is on screen, refreshed each frame because the floor pans and zooms. */
	let coachBox = $state<{ x: number; y: number; w: number; h: number }>();

	let canvas = $state<HTMLCanvasElement>();
	let size = { w: 0, h: 0, dpr: 1 };
	let zoom = $state(2);
	let pan = { x: 0, y: 0 };
	const sheets = new SpriteSheets(() => {});
	let lossSounded = -Infinity;
	let sky = $state<HTMLElement>();
	let skyStage = -1;
	const down = new Set<string>();

	/** Opens `entry`: its saved attempt when there is one, otherwise a new attempt on its starting floor. */
	function open(entry: (typeof liveCourse)[number], fresh: boolean) {
		const attempt = fresh ? undefined : save.attempts[entry.key];
		introOpen = !fresh;
		if (attempt) {
			try {
				seed = attempt.seed;
				return LiveFloor.restore(setupOf(entry.level, seed), attempt.save);
			} catch {
				// An attempt saved by an older floor cannot resume; start the level over.
			}
		}
		seed = fresh ? seed + 1 : 1;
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
		objectivesOpen = false;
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
			// The service waits behind the opening overview and starts with its Start button.
			active: () => !paused && !introOpen,
			speed: () => speed,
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
		// The floor is drawn over the orbital sky behind the canvas.
		c.clearRect(0, 0, canvas!.width, canvas!.height);
		c.imageSmoothingEnabled = false;
		c.setTransform(dpr * zoom, 0, 0, dpr * zoom, Math.round(dpr * (w / 2 + pan.x)), Math.round(dpr * (h / 2 + pan.y)));
		grid(c);
		const { playhead: now, previous, pace, stageMs } = loop.clock;
		// The sky behind the floor plays on the same clock.
		if (sky && stageMs !== skyStage) showStage(sky, skyStage = stageMs);
		// One sound for a run of losses, not one for each.
		const lost = now > previous ? lossesAt(live.world.traffic, now, now - previous) : undefined;
		if (lost && (lost.trays || lost.places.size) && realMs - lossSounded > 350) {
			lossSounded = realMs;
			playCue('spill');
		}
		paintLive(c, {
			floor: live.floor, board: live.world.board, traffic: live.world.traffic, now,
			pace, down: live.world.downAt(now, down), selected, hover, pending, ghost, lead, zones: current.level.zones, cell: cellHover ?? moduleMark,
		}, sheets);
		coachBox = locate(coaching?.step.target, coachBox);
	}

	// The coach reads what the floor shows (tool, picker, clock, buildings, cables) and points at the next control.
	const coachFacts = $derived.by((): CoachFacts => {
		void version;
		const built = new Set<string>(), wired = new Set<string>(), fitted = new Set<string>();
		const fittedCount = new Map<string, number>(), asks = new Set<string>(), matches = new Set<string>();
		for (const b of live.floor.buildings()) {
			built.add(b.type);
			if (b instanceof Platform) for (const m of b.modules) {
				fitted.add(m.type);
				fittedCount.set(m.type, (fittedCount.get(m.type) ?? 0) + 1);
				if (m.type === 'query' && m.config?.statement) asks.add(m.config.statement.verb);
				// The endpoints a Router's rules send somewhere of their own.
				if (m.type === 'router') for (const rule of m.config?.routes?.rules ?? [])
					for (const c of rule.when) if (c.field === 'endpoint' && c.op === '=' && 'value' in c) matches.add(String(c.value));
			}
		}
		for (const c of live.floor.cables()) {
			wired.add(c.from.type + '|' + c.to.type);
			wired.add(c.to.type + '|' + c.from.type);
		}
		return {
			flags: { paused, picker: pickerOpen, objectives: objectivesOpen, won: snapshot.wonAt !== null,
				platform: !!selected && live.floor.get(selected) instanceof Platform, settings: !!configured },
			placing: tool.kind === 'build' ? tool.type : undefined, built, wired, fitted, fittedCount, asks, matches,
		};
	});
	const coaching = $derived(current.level.coach && !introOpen ? currentStep(current.level.coach, coachFacts) : undefined);
	$effect(() => {
		const steps = current.level.coach;
		if (!import.meta.env.DEV || !steps) return;
		const problems = validateCoach(steps, name => name.startsWith('building.') || name.startsWith('module.') || ['tool.buildings', 'tool.objectives', 'time.pause', 'objectives.goals'].includes(name) || name.startsWith('picker.'));
		if (problems.length) console.error(current.key + ': ' + problems.join('; '));
	});

	/** The screen box of a coach target: a control marked with data-ui, or a building of a type on the floor. */
	function locate(target: string | undefined, last: typeof coachBox): typeof coachBox {
		let box: typeof coachBox;
		if (target?.startsWith('building.')) {
			const type = target.slice('building.'.length);
			const b = live.floor.buildings().find(x => x.type === type);
			if (b && canvas) {
				const rect = canvas.getBoundingClientRect(), { tiles, depth } = b.footprint();
				const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([du, dv]) =>
					liveCamera.project({ u: b.at.u + du * tiles / 2, v: b.at.v + dv * depth / 2, z: 0 }));
				const top = liveCamera.anchor({ u: b.at.u, v: b.at.v, z: 0 }).y - 70;
				const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
				const sx = (x: number) => rect.left + rect.width / 2 + pan.x + x * zoom;
				const sy = (y: number) => rect.top + rect.height / 2 + pan.y + y * zoom;
				const x = sx(Math.min(...xs)), y = sy(Math.min(top, ...ys));
				box = { x, y, w: sx(Math.max(...xs)) - x, h: sy(Math.max(...ys)) - y };
			}
		} else if (target) {
			const el = document.querySelector('[data-ui="' + target + '"]');
			const r = el?.getBoundingClientRect();
			if (r && r.width) box = { x: r.left, y: r.top, w: r.width, h: r.height };
		}
		// Keep the same object while nothing moved, so Svelte has nothing to redraw.
		if (box && last && Math.abs(box.x - last.x) < 0.5 && Math.abs(box.y - last.y) < 0.5 && Math.abs(box.w - last.w) < 0.5 && Math.abs(box.h - last.h) < 0.5) return last;
		return box;
	}

	function grid(c: CanvasRenderingContext2D) {
		c.strokeStyle = 'rgba(255, 255, 255, 0.07)';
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

	let lastDeck: PlaneRecord | undefined;
	/** The pointer on the raised surface of a server platform's deck, where its module cells are drawn. */
	let lastTop: PlaneRecord | undefined;
	/** The view point and deck point under the pointer. */
	function pointer(e: PointerEvent) {
		const rect = canvas!.getBoundingClientRect();
		const view = { x: (e.clientX - rect.left - rect.width / 2 - pan.x) / zoom, y: (e.clientY - rect.top - rect.height / 2 - pan.y) / zoom };
		const deck = liveCamera.onPlane(view, 0);
		lastDeck = { u: deck.u, v: deck.v };
		const raised = liveCamera.onPlane(view, platformDeck.rise);
		lastTop = { u: raised.u, v: raised.v };
		return { view, deck: lastDeck, top: lastTop };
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

	function place(type: BuildingType, at: PlaneRecord, size?: { tiles: number; depth: number }) {
		const result = live.place(type, at, { size });
		if (typeof result === 'string') return say(result);
		undo.push([{ kind: 'remove', id: result.id }]);
		snapshot = live.world.snapshot();
		version++;
	}

	/** A cable to lay between two buildings: the way requests run over it and, at each server platform end, the connector
	 * it plugs into or the one fitted for it there. */
	interface CablePlan {
		readonly from: Building; readonly to: Building;
		readonly ends: { readonly from?: PortPlan; readonly to?: PortPlan };
	}
	/**
	 * How a cable between `a` and `b` would be laid, or why it cannot be. Requests run whichever way the two buildings'
	 * ports fit. At a platform end the cable plugs into the connector `portPlan` finds from `points` (where the player
	 * pressed and let go, on the platform's raised deck), or, without a point, the nearest one or one on the edge facing the other end.
	 */
	function cablePlan(a: string, b: string, points: { readonly [id: string]: PlaneRecord | undefined } = {}): CablePlan | string {
		const x = live.floor.get(a), y = live.floor.get(b);
		if (!x || !y || x === y) return 'Pick two buildings';
		const [from, to] = portsMatch(x.def, y.def) ? [x, y] : portsMatch(y.def, x.def) ? [y, x] : [];
		if (!from || !to) return 'Those ports do not fit';
		const end = (b: Building, other: Building, incoming: boolean) =>
			b instanceof Platform && !(incoming === false && eventCable({ to: other })) ? portPlan(b, incoming, points[b.id] ?? other.at, points[b.id] !== undefined) : undefined;
		const ends = { from: end(from, to, false), to: end(to, from, true) };
		for (const e of [ends.from, ends.to]) if (e && 'refused' in e) return e.refused;
		return { from, to, ends };
	}
	/** Where each end of a planned cable is drawn plugging in. */
	function planSeats(plan: CablePlan) {
		const seat = (e: PortPlan | undefined) => !e || 'refused' in e ? undefined : moduleSeat('module' in e ? e.module : e.fit);
		return { from: seat(plan.ends.from), to: seat(plan.ends.to) };
	}
	/** Lays a planned cable: fits the connectors it needs, then plugs the cable into them, as one step to undo. */
	function layCable(plan: CablePlan) {
		const done: FloorCommand[] = [], ports: { from?: string; to?: string } = {};
		for (const side of ['from', 'to'] as const) {
			const e = plan.ends[side], host = plan[side];
			if (!e || 'refused' in e || !(host instanceof Platform)) continue;
			if ('module' in e) { ports[side] = e.module.id; continue; }
			const id = freeModuleId(host, e.fit.cell);
			const reason = live.run({ kind: 'mount', id, host: host.id, type: e.fit.type, cell: e.fit.cell, direction: e.fit.direction });
			if (reason) { for (const c of done) live.run(c); return say(reason); }
			done.unshift({ kind: 'unmount', id, host: host.id });
			ports[side] = id;
		}
		const result = live.connect(plan.from.id, plan.to.id, 'cable', ports);
		if (typeof result === 'string') { for (const c of done) live.run(c); return say(result); }
		undo.push([{ kind: 'disconnect', id: result.id }, ...done]);
		if (undo.length > 50) undo.shift();
		snapshot = live.world.snapshot();
		version++;
		playCue('connect');
	}
	/** A module id for a new module on `cell` of `platform`, by its cell, that no module there has taken. */
	function freeModuleId(platform: Platform, cell: { col: number; row: number }) {
		const base = platform.id + '/' + cell.col + ',' + cell.row;
		let id = base;
		for (let n = 2; platform.modules.some(m => m.id === id); n++) id = base + '#' + n;
		return id;
	}
	/** The commands that put back the cables of `cables`, plugged in as they are now. */
	const replug = (cables: readonly Cable[]): FloorCommand[] => cables.map(c =>
		({ kind: 'connect', id: c.id, from: c.from.id, to: c.to.id, type: c.type as 'cable', ...(c.ports ? { ports: c.ports } : {}) }));

	function disconnect(id: string) {
		const cable = live.floor.cables().find(c => c.id === id);
		if (!cable) return;
		act([{ kind: 'disconnect', id }], replug([cable]));
	}

	function remove(id: string) {
		const building = live.floor.get(id);
		if (!building) return;
		const record = building.toRecord();
		const restore: FloorCommand[] = [{ kind: 'place', id, type: record.type, at: record.at, role: record.role, size: record.size }];
		for (const [key, value] of Object.entries(record.settings ?? {})) restore.push({ kind: 'set', id, key, value });
		if (record.config) restore.push({ kind: 'configure', id, config: record.config });
		for (const m of record.modules ?? [])
			restore.push({ kind: 'mount', id: m.id, host: id, type: m.type as ModuleType, cell: m.cell, direction: m.direction, ...(m.config ? { config: m.config } : {}) });
		restore.push(...replug(live.floor.cables().filter(c => c.from.id === id || c.to.id === id)));
		act([{ kind: 'remove', id }], restore);
		if (selected === id) selected = undefined;
	}

	function setTier(id: string, tier: number) {
		const building = live.floor.get(id);
		if (!building) return;
		act([{ kind: 'set', id, key: 'level', value: tier }], [{ kind: 'set', id, key: 'level', value: building.setting('level', 1) }]);
	}

	/** Changes one numeric control of a building, undoably. */
	function setSetting(id: string, key: string, value: number) {
		const building = live.floor.get(id);
		if (!building || building.setting(key, NaN) === value) return;
		const before = building.toRecord().settings?.[key];
		act([{ kind: 'set', id, key, value }], [{ kind: 'set', id, key, value: before ?? 0 }]);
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

	/** The module cell of `platform` under a point on its raised deck surface: one cell per tile across its footprint. */
	function moduleCell(platform: Platform, at: PlaneRecord) {
		const { tiles, depth } = platform.footprint(), { cols, rows } = platform.grid;
		const col = Math.floor((at.u - (platform.at.u - tiles / 2)) * cols / tiles);
		const row = Math.floor((at.v - (platform.at.v - depth / 2)) * rows / depth);
		if (col < 0 || row < 0 || col >= cols || row >= rows) return;
		const center = { u: platform.at.u - tiles / 2 + (col + 0.5) * tiles / cols, v: platform.at.v - depth / 2 + (row + 0.5) * depth / rows };
		return { col, row, index: row * cols + col, center, z: platform.def.deck?.rise ?? 0 };
	}
	/** What the armed module would look like on `cell`: the cells it takes, whether it fits, and the module itself. */
	function moduleGhost(platform: Platform, cell: NonNullable<ReturnType<typeof moduleCell>>): LiveView['cell'] {
		const block = armed?.choice.block;
		const { cols, rows } = platform.grid;
		if (!block) return { host: platform.id, cols, rows, tiles: [cell.index], ok: !!moduleAt(platform, cell.col, cell.row) };
		const seat = seated(block, cell.index, cols, rows, armed!.quarter);
		const { grid } = moduleProgram(platform);
		const { tiles, trial, ok: fits } = ghostTiles(grid, cols, cell.index, seat);
		return { host: platform.id, cols, rows, ok: fits, tiles, ghost: { grid: trial, index: cell.index } };
	}
	/** A connector about to be fitted on cell `index` of `platform`, drawn as a ghost with the cells it takes. */
	function connectorGhost(platform: Platform, block: Block, index: number): LiveView['cell'] {
		const { cols, rows } = platform.grid, { grid } = moduleProgram(platform);
		const { tiles, trial } = ghostTiles(grid, cols, index, block);
		return { host: platform.id, cols, rows, ok: true, tiles, ghost: { grid: trial, index } };
	}
	/** The module standing on a cell of the platform's ground storey: a Router on any cell of its strip. */
	const moduleAt = (platform: Platform, col: number, row: number) =>
		platform.modules.find(m => !m.cell.storey && moduleCells(m).some(c => c.col === col && c.row === row));

	/** Fits the armed module on the cell of the selected platform under `at`, or lifts the module there. */
	function fitModule(platform: Platform, at: PlaneRecord) {
		if (!armed) return;
		const cell = moduleCell(platform, at);
		if (!cell) return;
		const host = platform.id, here = moduleAt(platform, cell.col, cell.row);
		// Lifting a connector unplugs its cables; taking that back plugs them in again.
		const restore: FloorCommand[] = here ? [{ kind: 'mount', id: here.id, host, type: here.type as ModuleType, cell: here.cell, direction: here.direction, config: here.config },
			...replug(pluggedInto(platform, here.id, live.floor.cables()))] : [];
		const block = armed.choice.block;
		if (!block) {
			if (here) act([{ kind: 'unmount', id: here.id, host }], restore);
			return;
		}
		const { type, direction } = mounting(seated(block, cell.index, platform.grid.cols, platform.grid.rows, armed.quarter));
		const id = freeModuleId(platform, cell);
		act([...(here ? [{ kind: 'unmount', id: here.id, host } as FloorCommand] : []), { kind: 'mount', id, host, type, cell: { col: cell.col, row: cell.row }, direction }],
			[{ kind: 'unmount', id, host }, ...restore]);
		playCue('snap');
	}

	/** Where the carried module would land on the cell of its platform under `at`, or undefined off the platform. */
	function carriedTo(at: PlaneRecord) {
		if (!carry) return;
		const { platform, id, quarter } = carry;
		const module = platform.modules.find(m => m.id === id), cell = moduleCell(platform, at);
		if (!module || !cell) return;
		const { grid, width } = moduleProgram(platform);
		const fit = carried(grid, width, module.cell.row * width + module.cell.col, cell.index, quarter);
		return fit && { ...fit, module, cell };
	}
	/** Shows the carried module where it would land. */
	function carryGhost(at: PlaneRecord) {
		const fit = carriedTo(at);
		if (!carry || !fit) return (cellHover = undefined);
		const { cols, rows } = carry.platform.grid;
		cellHover = { host: carry.platform.id, cols, rows, ok: !fit.reason, tiles: fit.tiles, ghost: { grid: fit.trial, index: fit.cell.index } };
	}
	/**
	 * The Router being stretched, as long as the pointer at `top` pulls it along its own direction: its new length,
	 * whether it fits, and its ghost. Undefined off the platform.
	 */
	function stretched(stretch: { platform: Platform; id: string }, top: PlaneRecord | undefined) {
		const { platform, id } = stretch, router = platform.modules.find(m => m.id === id), cell = top && moduleCell(platform, top);
		if (!router || !cell) return;
		const { grid, width } = moduleProgram(platform), first = router.cell.row * width + router.cell.col, block = grid[first];
		if (!block) return;
		const [du, dv] = ({ right: [1, 0], down: [0, 1], left: [-1, 0], up: [0, -1] } as const)[router.direction];
		const length = Math.max(1, (cell.col - router.cell.col) * du + (cell.row - router.cell.row) * dv + 1);
		const rest = grid.slice();
		for (const c of moduleCells(router)) rest[c.row * width + c.col] = null;
		const { tiles, trial, ok } = ghostTiles(rest, width, first, { ...block, length });
		const { cols, rows } = platform.grid;
		return { length, ok, view: { host: platform.id, cols, rows, ok, tiles, ghost: { grid: trial, index: first } } satisfies LiveView['cell'] };
	}
	/** With the Move tool, a click picks up the module under it, and the next click puts it down where its ghost shows. The cables plugged into it follow. */
	function moveClick(hit: Building | undefined, at: PlaneRecord) {
		if (!carry) {
			const cell = hit instanceof Platform ? moduleCell(hit, at) : undefined;
			const module = cell && hit instanceof Platform ? moduleAt(hit, cell.col, cell.row) : undefined;
			if (!module || !(hit instanceof Platform)) return;
			carry = { platform: hit, id: module.id, quarter: 0 };
			playCue('grab');
			return carryGhost(at);
		}
		const fit = carriedTo(at);
		if (!fit) return;
		if (fit.reason) return say(fit.reason);
		const { module, cell, seat } = fit, host = carry.platform.id;
		carry = cellHover = undefined;
		const direction = mounting(seat).direction;
		if (module.cell.col === cell.col && module.cell.row === cell.row && module.direction === direction) return;
		act([{ kind: 'move', id: module.id, host, cell: { col: cell.col, row: cell.row }, direction }],
			[{ kind: 'move', id: module.id, host, cell: module.cell, direction: module.direction }]);
		playCue('snap');
	}

	/** A press either pans the floor (on empty deck), pulls a cable out of the building under it, or, with a server
	 * platform armed, drags out the platform's rectangle from the cell it started on. */
	let drag: { x: number; y: number; pan: { x: number; y: number }; moved: boolean; from?: string; corner?: PlaneRecord; at?: PlaneRecord; top?: PlaneRecord;
		stretch?: { platform: Platform; id: string; length: number; ok: boolean } } | undefined;
	/** Server platforms are dragged out between 3 and 8 cells a side; both end cells count. */
	const platformSide = { min: 3, max: 8 };
	const cellOf = (at: PlaneRecord) => ({ u: Math.floor(at.u), v: Math.floor(at.v) });
	const sized = (type: BuildingType) => !!buildingDef(type).deck;
	function rectangle(type: BuildingType, a: PlaneRecord, b: PlaneRecord) {
		const tiles = Math.abs(b.u - a.u) + 1, depth = Math.abs(b.v - a.v) + 1;
		const at = { u: (Math.min(a.u, b.u) + Math.max(a.u, b.u) + 1) / 2, v: (Math.min(a.v, b.v) + Math.max(a.v, b.v) + 1) / 2 };
		const big = tiles >= platformSide.min && depth >= platformSide.min && tiles <= platformSide.max && depth <= platformSide.max;
		return { type, at, size: { tiles, depth }, ok: big && !live.floor.occupied({ ...at, z: 0 }, { tiles, depth }) };
	}
	const fits = (a: string, b: string) => {
		const x = live.floor.get(a), y = live.floor.get(b);
		return !!x && !!y && a !== b && (portsMatch(x.def, y.def) || portsMatch(y.def, x.def));
	};
	function onpointerdown(e: PointerEvent) {
		if (e.button !== 0) return;
		canvas!.setPointerCapture(e.pointerId);
		const pulls = tool.kind === 'select' || tool.kind === 'cable';
		const { view, deck, top } = pointer(e);
		const under = pulls ? buildingAt(live.floor, view)?.id : undefined;
		const from = armed && under === selected ? undefined : under;
		const corner = tool.kind === 'build' && sized(tool.type) ? cellOf(deck) : undefined;
		// A press on the far end of a Router on the open platform drags it longer or shorter.
		const open = tool.kind === 'select' && !armed && selected ? live.floor.get(selected) : undefined;
		const cell = open instanceof Platform && top ? moduleCell(open, top) : undefined;
		const router = cell && open instanceof Platform ? moduleAt(open, cell.col, cell.row) : undefined;
		const end = router?.type === 'router' ? moduleCells(router).at(-1) : undefined;
		const stretch = end && cell && end.col === cell.col && end.row === cell.row && open instanceof Platform
			? { platform: open, id: router!.id, length: moduleCells(router!).length, ok: true } : undefined;
		drag = { x: e.clientX, y: e.clientY, pan: { ...pan }, moved: false, from: stretch ? undefined : from, corner, at: deck, top, stretch };
		if (corner && tool.kind === 'build') ghost = rectangle(tool.type, corner, corner);
	}
	function onpointermove(e: PointerEvent) {
		const { view, deck, top } = pointer(e);
		if (drag?.corner && tool.kind === 'build') {
			drag.moved = true;
			ghost = rectangle(tool.type, drag.corner, cellOf(deck));
			return;
		}
		if (drag?.stretch && (drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4)) {
			if (!drag.moved) playCue('grab');
			drag.moved = true;
			const next = stretched(drag.stretch, top);
			if (next && next.length !== drag.stretch.length) playCue('snap');
			if (next) drag.stretch = { ...drag.stretch, length: next.length, ok: next.ok };
			if (next) cellHover = next.view;
			return;
		}
		if (drag?.stretch) return;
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
				// The lead snaps to a building it can plug into: on a server platform, the connector by the pointer or one that fits on the edge cell there.
				const plans = new Map<string, CablePlan | string>();
				const planFor = (b: Building) => {
					if (!plans.has(b.id)) plans.set(b.id, cablePlan(from, b.id, { [from]: drag!.top, [b.id]: top }));
					return plans.get(b.id)!;
				};
				const target = buildingAt(live.floor, view, 1, b => b.id !== from && typeof planFor(b) !== 'string');
				const plan = target && planFor(target);
				const laid = plan && typeof plan !== 'string' ? plan : undefined, to = laid ? target!.id : undefined;
				const seats = laid ? planSeats(laid) : (() => {
					// A lead still dangling leaves the source's connector, or the edge cell it would be fitted on.
					const source = live.floor.get(from);
					const start = source instanceof Platform && drag!.top ? portPlan(source, false, drag!.top) : undefined;
					return { from: start && !('refused' in start) ? moduleSeat('module' in start ? start.module : start.fit) : undefined };
				})();
				const key = (s: CableSeats | undefined) => JSON.stringify(s ?? {});
				if (to && (to !== lead?.to || key(seats) !== key(lead?.seats))) playCue('snap');
				else if (!to) playPull(Math.hypot(dx, dy));
				// Show the connector a platform end would be fitted with, where it would stand.
				cellHover = undefined;
				for (const side of ['from', 'to'] as const) {
					const e = laid?.ends[side], host = laid?.[side];
					if (e && 'fit' in e && host instanceof Platform) cellHover = connectorGhost(host, e.fit.block, e.fit.index);
				}
				if (!to && target && typeof plan === 'string' && plan !== lead?.refused) say(plan);
				lead = { from, at: view, to, seats, plan: laid, refused: !to && target && typeof plan === 'string' ? plan : undefined };
				return;
			}
		}
		hover = buildingAt(live.floor, view)?.id;
		if (carry) return carryGhost(top);
		const platform = armed && selected ? live.floor.get(selected) : undefined;
		const cell = platform instanceof Platform ? moduleCell(platform, top) : undefined;
		cellHover = cell && platform instanceof Platform ? moduleGhost(platform, cell) : undefined;
		if (tool.kind === 'build' && sized(tool.type)) {
			// Before the press, an armed platform shows as one cell where the drag would start.
			const cell = cellOf(deck);
			ghost = { type: tool.type, at: { u: cell.u + 0.5, v: cell.v + 0.5 }, ok: true, size: { tiles: 1, depth: 1 } };
		} else if (tool.kind === 'build') {
			const at = snap(deck), def = buildingDef(tool.type);
			ghost = { type: tool.type, at, ok: !live.floor.occupied({ ...at, z: 0 }, def.footprint) };
		} else ghost = undefined;
	}
	function onpointerup(e: PointerEvent) {
		// A press on a Router's far end that never moved is a click on it.
		if (drag?.stretch && !drag.moved) drag.stretch = undefined;
		if (drag?.stretch) {
			const { platform, id, length, ok } = drag.stretch;
			drag = undefined;
			cellHover = undefined;
			const router = platform.modules.find(m => m.id === id);
			if (!router || length === moduleCells(router).length) return playCue('drop');
			if (!ok) return say('The Router has no free cells to grow into there.');
			configure(platform.id, id, router.config, { ...router.config, length: length > 1 ? length : undefined });
			return playCue('snap');
		}
		if (drag?.corner && tool.kind === 'build') {
			const plan = rectangle(tool.type, drag.corner, cellOf(pointer(e).deck));
			drag = undefined;
			ghost = undefined;
			if (plan.ok) place(plan.type, plan.at, plan.size);
			else say('Drag out a server platform at least ' + platformSide.min + ' × ' + platformSide.min + ' and at most ' + platformSide.max + ' × ' + platformSide.max + ' on empty deck');
			return;
		}
		const pulled = lead, moved = drag?.moved;
		drag = undefined;
		lead = undefined;
		if (pulled) {
			cellHover = undefined;
			if (pulled.plan) layCable(pulled.plan);
			else playCue('drop');
			return;
		}
		if (moved) return;
		const { view, deck, top } = pointer(e);
		const hit = buildingAt(live.floor, view);
		switch (tool.kind) {
			case 'build': return place(tool.type, snap(deck));
			case 'move': return moveClick(hit, top);
			case 'cable':
				if (!hit) return (pending = undefined);
				if (!pending) return (pending = hit.id);
				if (pending !== hit.id) {
					const plan = cablePlan(pending, hit.id);
					if (typeof plan === 'string') say(plan);
					else layCable(plan);
				}
				pending = undefined;
				return;
			case 'remove': {
				if (hit) return remove(hit.id);
				const cable = cableAt(live.floor, view);
				if (cable) disconnect(cable);
				return;
			}
			default: {
				if (armed && hit && hit.id === selected && hit instanceof Platform) return fitModule(hit, top);
				if (hit?.id !== selected) armed = cellHover = undefined;
				// A click on a fitted module of the open platform shows that module's settings.
				const cell = hit instanceof Platform && hit.id === selected ? moduleCell(hit, top) : undefined;
				moduleSelected = cell && hit instanceof Platform ? moduleAt(hit, cell.col, cell.row)?.id : undefined;
				selected = hit?.id;
			}
		}
	}

	function choose(next: Tool) {
		tool = next;
		armed = carry = cellHover = undefined;
		pending = ghost = undefined;
		if (next.kind !== 'select') selected = undefined;
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === ' ') { paused = !paused; e.preventDefault(); return; }
		const n = Number(e.key);
		if (n >= 1 && n <= liveSpeeds.length) { speed = liveSpeeds[n - 1]; paused = false; return; }
		if (e.key === 'Escape') return choose({ kind: 'select' });
		if (e.key === 'r' && carry) {
			carry = { ...carry, quarter: carry.quarter + 1 };
			if (lastTop) carryGhost(lastTop);
			return;
		}
		if (e.key === 'r' && armed) {
			armed = { ...armed, quarter: armed.quarter + 1 };
			// Turn the ghost under the pointer with it.
			const platform = selected ? live.floor.get(selected) : undefined;
			const cell = platform instanceof Platform && lastTop ? moduleCell(platform, lastTop) : undefined;
			if (cell && platform instanceof Platform) cellHover = moduleGhost(platform, cell);
			return;
		}
		if (e.key === 'c') return choose({ kind: 'cable' });
		if (e.key === 'm') return choose({ kind: 'move' });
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
			description: (cost ? '$' + cost + ' to build · ' : '') + '$' + rent + '/hr rent' + (kind === 'app' ? ' · each tier adds 1× CPU speed' : kind ? ' · ' + machines[kind].capacity + ' req/s per tier' : '') };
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

	/** The module of the open platform whose settings show, while it is still fitted and has any. */
	const configured = $derived.by(() => {
		void version;
		const platform = inspected?.building;
		const module = platform instanceof Platform && !armed ? platform.modules.find(m => m.id === moduleSelected) : undefined;
		return module && (module.type === 'query' || module.type === 'router') ? { id: module.id, host: platform!.id, type: module.type, config: module.config } : undefined;
	});
	/** The cell of the module whose settings show, marked on the platform. */
	const moduleMark = $derived.by((): LiveView['cell'] => {
		void version;
		const platform = configured ? live.floor.get(configured.host) : undefined;
		const module = platform instanceof Platform ? platform.modules.find(m => m.id === configured!.id) : undefined;
		if (!module || !(platform instanceof Platform)) return;
		const { cols, rows } = platform.grid;
		return { host: platform.id, cols, rows, tiles: [module.cell.row * cols + module.cell.col], ok: true };
	});
	/** The buildings the inspected one sends requests to: the far ends of its cables, event cables aside. */
	const cabledTo = $derived.by(() => {
		void version;
		const id = inspected?.building.id;
		if (!id) return [];
		return live.floor.cables().filter(c => c.from.id === id && !eventCable(c)).map(c => ({ id: c.to.id, name: c.to.def.name + ' · ' + c.to.id }));
	});
	/** The endpoints the level's requests name, each once (two request classes may ask the same one). */
	const endpoints = $derived([...new Set(current.level.workload.flatMap(c => c.endpoint ? [c.endpoint] : []))]);
	function configure(host: string | undefined, id: string, before: PartConfig | undefined, config: PartConfig) {
		act([{ kind: 'configure', id, host, config }], [{ kind: 'configure', id, host, config: before ?? {} }]);
	}

	const next = $derived(liveCourse[liveCourse.indexOf(current) + 1]);
	const toolHint = $derived(tool.kind === 'build' && sized(tool.type) ? 'Press on the floor and drag out a ' + buildingDef(tool.type).name.toLowerCase() + ', 3 × 3 to 8 × 8. Esc to stop.'
		: tool.kind === 'build' ? 'Click the floor to place ' + buildingDef(tool.type).name + '. Esc to stop.'
		: tool.kind === 'cable' ? (pending ? 'Now click the building to cable it to.' : 'Click the first building, then the second, or pull from one to the other.')
		: tool.kind === 'remove' ? 'Click a building or a cable to remove it.'
		: tool.kind === 'move' ? (carry ? 'Click a cell to put the module down. R turns it, Esc stops.' : 'Click a module on a server platform to pick it up.') : '');
</script>

<svelte:window {onkeydown} />

<div class="live-works">
	<div class="sky" aria-hidden="true" bind:this={sky} style:--world-unit={zoom + 'px'}><OrbitalTraffic /></div>
	<canvas bind:this={canvas} class="floor" class:building={tool.kind !== 'select'}
		{onpointerdown} {onpointermove} {onpointerup} onpointerleave={() => (hover = ghost = undefined)}
		aria-label="Factory floor"></canvas>

	{#if introOpen}
		<div class="scrim"></div>
		<Objectives level={current.level} chapter={current.chapter.title} {snapshot} onclose={() => (introOpen = false)} onstart={() => (introOpen = false)} />
	{:else if objectivesOpen}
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
		<Window title={inspected.building.def.name} icon="Server" class={inspected.building instanceof Platform ? 'inspector platform' : 'inspector'} key="live-inspector"
			onclose={() => { selected = undefined; armed = cellHover = undefined; }}>
			{#if inspected.building instanceof Platform}
				<ModulePicker armed={armed?.choice.id} fitted={inspected.building.modules.length} cells={inspected.building.grid.cols * inspected.building.grid.rows}
					onarm={choice => { armed = choice ? { choice, quarter: 0 } : undefined; cellHover = undefined; }} />
				{#if configured}
					<ModuleSettings type={configured.type} config={configured.config} tables={current.level.tables ?? []} {endpoints}
						onconfigure={config => configure(configured.host, configured.id, configured.config, config)} />
				{/if}
			{/if}
			<BuildingSettings kind={inspected.kind} building={inspected.building} tables={current.level.tables ?? []} {endpoints} targets={cabledTo}
				onset={(key, value) => setSetting(inspected.building.id, key, value)}
				onconfigure={config => configure(undefined, inspected.building.id, inspected.building.config, config)} />
			<p class="facts">
				{#if inspected.kind}
					Tier {inspected.tier} · {inspected.kind === 'app' ? 'CPU speed ' + inspected.tier + '×' : inspected.capacity + ' req/s'} · ${inspected.rent}/hr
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
		<ToolButton label="Buildings" help="Buildings (B)" icon="Building" data-ui="tool.buildings" pressed={tool.kind === 'build'} onclick={() => (pickerOpen = true)} />
		<ToolButton label="Fiber" help="Fiber (C): click two buildings, or pull from one to another" icon="Cable" pressed={tool.kind === 'cable'} onclick={() => choose(tool.kind === 'cable' ? { kind: 'select' } : { kind: 'cable' })} />
		<ToolButton label="Move" help="Move (M): pick up a module on a server platform, R turns it" icon="Move" pressed={tool.kind === 'move'} onclick={() => choose(tool.kind === 'move' ? { kind: 'select' } : { kind: 'move' })} />
		<ToolButton label="Remove" help="Remove (X)" icon="X" pressed={tool.kind === 'remove'} onclick={() => choose(tool.kind === 'remove' ? { kind: 'select' } : { kind: 'remove' })} />
		<ToolButton label="Undo" help="Undo (Z)" icon="Undo" onclick={takeBack} />
		<ToolButton label="Restart level" icon="RotateCcw" onclick={() => switchTo(current, true)} />
		<ToolButton label="Objectives" icon="Activity" data-ui="tool.objectives" pressed={objectivesOpen} onclick={() => (objectivesOpen = !objectivesOpen)} />
		<ToolButton label="Event log" icon="FileText" pressed={logOpen} onclick={() => (logOpen = !logOpen)} />
		<ToolButton label="Levels" icon="Menu" onclick={() => (levelsOpen = true)} />
		<ToolButton label="Zoom" help={'Zoom ' + zoom + '×'} icon="ZoomIn" onclick={() => { zoom = zoom >= 3 ? 1 : zoom + 1; centerView(true); }} />
	</Toolbar>

	<TimeControls {paused} {speed} now={snapshot.now} ontoggle={() => (paused = !paused)} onspeed={s => { speed = s; paused = false; }} />

	<PickerWindow open={pickerOpen} title="Buildings" icon="Building" {items} dismiss={() => (pickerOpen = false)}
		onpick={item => { choose({ kind: 'build', type: item.type }); pickerOpen = false; }}>
		{#snippet thumb(item)}<BuildingThumb type={item.type} />{/snippet}
	</PickerWindow>

	{#if coaching && current.level.coach}
		<CoachTip text={coaching.step.text} step={coaching.index + 1} total={current.level.coach.length} box={coachBox} />
	{/if}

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

	<Window open={levelsOpen} modal title="Levels" icon="Campaign" onclose={() => (levelsOpen = false)}>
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
	</Window>

	<Window open={wonOpen} modal title="Promise kept" icon="Check" onclose={() => (wonOpen = false)}>
		<p>Every promise held for {(current.level.holdMs / 1000).toFixed(1)} s without a break. The service keeps running if you want to keep watching.</p>
		{#snippet footer()}
			<button type="button" onclick={() => (wonOpen = false)}>Keep playing</button>
			{#if next}<button type="button" class="default" onclick={() => switchTo(next)}>Next: {next.level.title}</button>{/if}
		{/snippet}
	</Window>
</div>

<style>
	.live-works { position: fixed; inset: 0; overflow: hidden; background: #0c151f; }
	.sky {
		position: absolute; inset: 0; pointer-events: none; image-rendering: pixelated;
		background: #0c151f url('/orbital-sky.webp') 0 0 / calc(960 * var(--world-unit)) calc(640 * var(--world-unit)) repeat;
	}
	/* Only the moon and the glints move behind the floor. */
	.sky :global(.probe) { display: none; }
	.floor { position: relative; display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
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
	:global(.inspector.platform) { width: 300px; }
	:global(.log) { position: fixed; z-index: 3; right: var(--desktop-gap, 8px); bottom: 64px; width: 320px; max-height: 40dvh; }
	.facts { margin: 0 0 8px; font: 12px 'Space Mono', monospace; }
	.tiers { display: flex; gap: 4px; margin-bottom: 8px; }
	.entries { margin: 0; padding: 0; list-style: none; font: 12px 'Space Mono', monospace; }
	.entries li { padding: 2px 0; border-bottom: 1px solid #ddd; }
	.entries .won { color: #2e9e5b; font-weight: bold; }
	.entries time { color: #666; }
	.scale { margin: 6px 0 4px; font: 12px 'Space Mono', monospace; }
	.scrim { position: fixed; inset: 0; z-index: 6; background: rgb(27 35 50 / 0.25); }
	.levels { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
	.levels button { display: flex; gap: 8px; width: 100%; padding: 6px 8px; text-align: left; }
	.levels button[aria-current='true'] { font-weight: bold; }
	.levels small { display: block; opacity: 0.7; }
	.levels .mark { width: 1.5ch; color: #2e9e5b; }
	:global(.live-works .card img) { image-rendering: pixelated; max-width: 100%; max-height: 100%; }
</style>
