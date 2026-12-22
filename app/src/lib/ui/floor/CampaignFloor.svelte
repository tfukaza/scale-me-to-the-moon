<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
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
	import { eventCable, pluggedInto } from '$lib/game/placeables/ports';
	import { buildingDef, platformDeck, portsMatch, type BuildingType } from '$lib/game/placeables/catalog';
	import { playCue, playPull } from '$lib/audio/cues';
	import type { PartConfig, PlaneRecord } from '$lib/game/placeables/defs';
	import type { CableSeats } from '../../floor/cable/cable';
	import type { ModuleType } from '$lib/game/placeables/catalog';
	import { machines, stackRent } from '$lib/game/service/topology';
	import { liveCourse } from '$lib/campaign/course';
	import { maxTier, setupOf } from '$lib/campaign/level';
	import { vaultHeight } from '../../floor/buildings/vault';
	import { buildingAt, liveCamera, paintLive, SpriteSheets, type CellMark } from '../../floor/paint';
	import { sameTarget, targetAt, type FloorTarget, type Highlight, type TargetKind } from '../../floor/target';
	import type { Point } from '$lib/game/polyline';
	import { worldPixelUnit } from '$lib/floor/camera/pixel-density';
	import { lossesAt } from '../../floor/effects/losses';
	import { showStage } from '$lib/ui/stage-clock';
	import BuildingThumb from './BuildingThumb.svelte';
	import ModulePicker from './ModulePicker.svelte';
	import ModuleWindow from './ModuleWindow.svelte';
	import ConnectionStats from './ConnectionStats.svelte';
	import BuildingFacts from './BuildingFacts.svelte';
	import StoreSettings from './StoreSettings.svelte';
	import StoreData from './StoreData.svelte';
	import { tableOf } from '$lib/game/resources/store-model';
	import BuildingSettings from './BuildingSettings.svelte';
	import { storeyRise } from '../../floor/deck/open-deck';
	import { cablePlan, carried, cellAt, ghostTiles, leadPort, moduleOn, mounting, planLead, portSeat, seated, type CablePlan, type ModuleChoice } from '../../floor/deck/platform-modules';
	import { moduleCells, Platform, type Building, type Cable, type Module } from '$lib/game/placeables/entities';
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
	/** Where the pointer is over the floor, in view pixels; undefined off it and while it drags. What glows is read from this. */
	let pointerView = $state.raw<Point>();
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
	let cellHover = $state.raw<CellMark>();
	/** The module the Move tool has picked up: its platform, its id, and how many times R has turned it. */
	let carry = $state.raw<{ platform: Platform; id: string; quarter: number }>();
	/** The fitted module whose settings the platform's window shows. */
	let moduleSelected = $state<string>();
	let dataSelected = $state<string>();
	/** Where the coach's target is on screen, refreshed each frame because the floor pans and zooms. */
	let coachBox = $state<{ x: number; y: number; w: number; h: number }>();

	let canvas = $state<HTMLCanvasElement>();
	let size = $state.raw({ w: 0, h: 0, dpr: 1 });
	let zoom = $state(2);
	const worldZoom = $derived(worldPixelUnit(zoom, size.dpr));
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
		moduleSelected = dataSelected = undefined;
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
			left = Math.min(left, p.x); right = Math.max(right, p.x); const clearance = b.def.art === 'postgresql' ? Math.max(0, vaultHeight(b.setting('level', 1)) - 100) : b instanceof Platform ? storeyRise(b.storeys) : 0;
			top = Math.min(top, p.y - clearance); bottom = Math.max(bottom, p.y);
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
		pan = { x: -((left + right) / 2) * worldZoom + panel / 2, y: -((top + bottom) / 2) * worldZoom - 20 };
	}

	function draw(realMs: number) {
		const c = canvas?.getContext('2d');
		if (!c || !loop) return;
		const { w, h, dpr } = size;
		c.setTransform(1, 0, 0, 1, 0, 0);
		// The floor is drawn over the orbital sky behind the canvas.
		c.clearRect(0, 0, canvas!.width, canvas!.height);
		c.imageSmoothingEnabled = false;
		c.setTransform(dpr * worldZoom, 0, 0, dpr * worldZoom, Math.round(dpr * (w / 2 + pan.x)), Math.round(dpr * (h / 2 + pan.y)));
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
			pace, down: live.world.downAt(now, down), highlights, ghost, lead, zones: current.level.zones, marks: cellHover ? [cellHover] : undefined,
		}, sheets);
		coachBox = locate(coaching?.step.target, coachBox);
		// What the open building's window reads off the service, once a frame: how busy it is and whether it has power.
		const load = selected ? Math.round(live.world.engine.utilization(selected) * 100) / 100 : 0, offline = !!selected && down.has(selected);
		if (load !== reading.load || offline !== reading.offline) reading = { load, offline };
	}
	let reading = $state.raw({ load: 0, offline: false });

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
				// The endpoints a Router's rules send out of an outlet of their own.
				if (m.type === 'router') for (const when of Object.values(m.config?.routes ?? {}))
					for (const c of when) if (c.field === 'endpoint' && c.op === '=' && 'value' in c) matches.add(String(c.value));
			}
		}
		for (const c of live.floor.cables()) {
			wired.add(c.from.type + '|' + c.to.type);
			wired.add(c.to.type + '|' + c.from.type);
		}
		return {
			flags: { paused, picker: pickerOpen, objectives: objectivesOpen, won: snapshot.wonAt !== null,
				platform: !!selected && live.floor.get(selected) instanceof Platform, settings: configured?.type === 'query' || configured?.type === 'router' },
			placing: tool.kind === 'build' ? tool.type : undefined, built, wired, fitted, fittedCount, asks, matches,
		};
	});
	const coaching = $derived(current.level.coach && !introOpen ? currentStep(current.level.coach, coachFacts) : undefined);
	$effect(() => {
		const steps = current.level.coach;
		if (!import.meta.env.DEV || !steps) return;
		const problems = validateCoach(steps, name => name.startsWith('building.') || name.startsWith('module.') || name.startsWith('routes.') || ['tool.buildings', 'tool.objectives', 'time.pause', 'objectives.goals'].includes(name) || name.startsWith('picker.'));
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
				const sx = (x: number) => rect.left + rect.width / 2 + pan.x + x * worldZoom;
				const sy = (y: number) => rect.top + rect.height / 2 + pan.y + y * worldZoom;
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
		c.lineWidth = 1 / worldZoom;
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
		const view = { x: (e.clientX - rect.left - rect.width / 2 - pan.x) / worldZoom, y: (e.clientY - rect.top - rect.height / 2 - pan.y) / worldZoom };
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

	/** The commands that put `module` back as it stands, with the cables plugged into it: lifting a connector unplugs them. */
	const remount = (module: Module): FloorCommand[] => [
		{ kind: 'mount', id: module.id, host: module.host.id, type: module.type as ModuleType, cell: module.cell, direction: module.direction, config: module.config },
		...replug(pluggedInto(module.host, module.id, live.floor.cables()))];

	/** Removes a target from the floor: every removal goes through here, whichever tool, key or button asked. Undo puts it back. */
	function removeTarget(target: FloorTarget) {
		if (target.kind === 'cable') return disconnect(target.cable.id);
		if (target.kind === 'building') return remove(target.building.id);
		act([{ kind: 'unmount', id: target.module.id, host: target.platform.id }], remount(target.module));
		if (moduleSelected === target.module.id) moduleSelected = undefined;
		playCue('drop');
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
		if (building.def.storeModel && !building.setting('emptyStore')) restore.push({ kind: 'set', id, key: 'emptyStore', value: 0 });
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
		for (const command of inverse) {
			const reason = live.run(command);
			if (reason) return say(reason);
		}
		snapshot = live.world.snapshot();
		version++;
	}

	/** What the armed module would look like on `cell`: the cells it takes, whether it fits, and the module itself. */
	function moduleGhost(platform: Platform, cell: NonNullable<ReturnType<typeof cellAt>>): CellMark | undefined {
		const block = armed?.choice.block;
		const { cols, rows } = platform.grid;
		if (!block) return;
		const seat = seated(block, cell.index, cols, rows, armed!.quarter);
		const { grid } = moduleProgram(platform);
		const { tiles, trial, ok: fits } = ghostTiles(grid, cols, cell.index, seat);
		return { host: platform.id, cols, rows, ok: fits, tiles, ghost: { grid: trial, index: cell.index } };
	}
	/** A connector about to be fitted on cell `index` of `platform`, drawn as a ghost with the cells it takes. */
	function connectorGhost(platform: Platform, block: Block, index: number): CellMark {
		const { cols, rows } = platform.grid, { grid } = moduleProgram(platform);
		const { tiles, trial } = ghostTiles(grid, cols, index, block);
		return { host: platform.id, cols, rows, ok: true, tiles, ghost: { grid: trial, index } };
	}
	/** Fits the armed module on the cell of the selected platform under `at`, in place of the module standing there. */
	function fitModule(platform: Platform, at: PlaneRecord) {
		const block = armed?.choice.block, cell = cellAt(platform, at);
		if (!armed || !block || !cell) return;
		const host = platform.id, here = moduleOn(platform, cell.index);
		const restore = here ? remount(here) : [];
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
		const module = platform.modules.find(m => m.id === id), cell = cellAt(platform, at);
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
		const { platform, id } = stretch, router = platform.modules.find(m => m.id === id), cell = top && cellAt(platform, top);
		if (!router || !cell) return;
		const { grid, width } = moduleProgram(platform), first = router.cell.row * width + router.cell.col, block = grid[first];
		if (!block) return;
		const [du, dv] = ({ right: [1, 0], down: [0, 1], left: [-1, 0], up: [0, -1] } as const)[router.direction];
		const length = Math.max(1, (cell.col - router.cell.col) * du + (cell.row - router.cell.row) * dv + 1);
		const rest = grid.slice();
		for (const c of moduleCells(router)) rest[c.row * width + c.col] = null;
		const { tiles, trial, ok } = ghostTiles(rest, width, first, { ...block, length });
		const { cols, rows } = platform.grid;
		return { length, ok, view: { host: platform.id, cols, rows, ok, tiles, ghost: { grid: trial, index: first } } satisfies CellMark };
	}
	/** With the Move tool, a click picks up the module under it, and the next click puts it down where its ghost shows. The cables plugged into it follow. */
	function moveClick(target: FloorTarget | undefined, at: PlaneRecord) {
		if (!carry) {
			if (target?.kind !== 'module') return;
			carry = { platform: target.platform, id: target.module.id, quarter: 0 };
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
		// A right-click removes the module under it, whichever tool is out.
		if (e.button === 2) {
			const target = targetAt(live.floor, pointer(e).view, modulesOnly, live.world.board);
			if (target) removeTarget(target);
			return;
		}
		if (e.button !== 0) return;
		canvas!.setPointerCapture(e.pointerId);
		const pulls = tool.kind === 'select' || tool.kind === 'cable';
		const { view, deck, top } = pointer(e);
		const under = pulls ? buildingAt(live.floor, view, 0, undefined, live.world.board)?.id : undefined;
		const from = armed && under === selected ? undefined : under;
		const corner = tool.kind === 'build' && sized(tool.type) ? cellOf(deck) : undefined;
		// A press on the far end of a Router drags it longer or shorter.
		const open = tool.kind === 'select' && !armed && under ? live.floor.get(under) : undefined;
		const cell = open instanceof Platform && top ? cellAt(open, top) : undefined;
		const router = cell && open instanceof Platform ? moduleOn(open, cell.index) : undefined;
		const end = router?.type === 'router' ? moduleCells(router).at(-1) : undefined;
		const stretch = end && cell && end.col === cell.col && end.row === cell.row && open instanceof Platform
			? { platform: open, id: router!.id, length: moduleCells(router!).length, ok: true } : undefined;
		drag = { x: e.clientX, y: e.clientY, pan: { ...pan }, moved: false, from: stretch ? undefined : from, corner, at: deck, top, stretch };
		if (corner && tool.kind === 'build') ghost = rectangle(tool.type, corner, corner);
	}
	function onpointermove(e: PointerEvent) {
		const { view, deck, top } = pointer(e);
		pointerView = drag ? undefined : view;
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
					if (!plans.has(b.id)) plans.set(b.id, cablePlan(live.floor, from, b.id, { [from]: drag!.top, [b.id]: top }));
					return plans.get(b.id)!;
				};
				const target = buildingAt(live.floor, view, 1, b => b.id !== from && typeof planFor(b) !== 'string', live.world.board);
				const plan = target && planFor(target);
				const laid = plan && typeof plan !== 'string' ? plan : undefined, to = laid ? target!.id : undefined;
				// A snapped lead is drawn as the cable will be laid, whichever end was pulled. One still dangling leaves the
				// source's connector, or the edge cell one would be fitted on.
				const source = live.floor.get(from);
				const drawn = laid ? planLead(laid) : { from, to: undefined, seats: source instanceof Platform && drag!.top ? { from: portSeat(leadPort(source, drag!.top)) } : undefined };
				const key = (l: { from: string; to?: string; seats?: CableSeats } | undefined) => JSON.stringify([l?.from, l?.to, l?.seats ?? {}]);
				if (to && key(drawn) !== key(lead)) playCue('snap');
				else if (!to) playPull(Math.hypot(dx, dy));
				// Show the connector a platform end would be fitted with, where it would stand.
				cellHover = undefined;
				for (const side of ['from', 'to'] as const) {
					const e = laid?.ends[side], host = laid?.[side];
					if (e && 'fit' in e && host instanceof Platform) cellHover = connectorGhost(host, e.fit.block, e.fit.index);
				}
				if (!to && target && typeof plan === 'string' && plan !== lead?.refused) say(plan);
				lead = { ...drawn, at: view, plan: laid, refused: !to && target && typeof plan === 'string' ? plan : undefined };
				return;
			}
		}
		if (carry) return carryGhost(top);
		const platform = armed && selected ? live.floor.get(selected) : undefined;
		const cell = platform instanceof Platform ? cellAt(platform, top) : undefined;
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
		if (e.button !== 0) return;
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
		// A click acts on the same target the pointer shows: the module or building under it, and for Remove a cable too.
		const target = targetAt(live.floor, view, tool.kind === 'remove' ? anything : onPlatforms, live.world.board);
		const hit = target?.kind === 'module' ? target.platform : target?.kind === 'building' ? target.building : undefined;
		switch (tool.kind) {
			case 'build': return place(tool.type, snap(deck));
			case 'move': return moveClick(target, top);
			case 'cable':
				if (!hit) return (pending = undefined);
				if (!pending) return (pending = hit.id);
				if (pending !== hit.id) {
					const plan = cablePlan(live.floor, pending, hit.id);
					if (typeof plan === 'string') say(plan);
					else layCable(plan);
				}
				pending = undefined;
				return;
			case 'remove': return target && removeTarget(target);
			default: {
				if (armed && hit && hit.id === selected && hit instanceof Platform) {
					// The armed card fits its module on the cell, and the Remove card lifts the module standing there.
					if (armed.choice.block) fitModule(hit, top);
					else if (target?.kind === 'module') removeTarget(target);
					return;
				}
				if (hit?.id !== selected) armed = cellHover = dataSelected = undefined;
				// A click on a fitted module opens that module's window beside its platform's.
				if (target?.kind === 'module') {
					rememberOpener();
					moduleSelected = target.module.id;
				} else moduleSelected = undefined;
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

	let childOpener: HTMLElement | undefined;
	function rememberOpener(opener?: HTMLElement) {
		childOpener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
	}
	function closeChild() {
		dataSelected = moduleSelected = undefined;
		const opener = childOpener;
		childOpener = undefined;
		void tick().then(() => { if (opener?.isConnected) opener.focus({ preventScroll: true }); });
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && (dataSelected || configured)) {
			e.preventDefault();
			closeChild();
			return;
		}
		// A key typed into a field belongs to the field. Delete still reaches the floor from a button, which has no use
		// for it: a window puts the focus on its own × as it opens.
		const field = e.target instanceof HTMLElement ? e.target.closest('input, select, textarea, button') : null;
		const removes = e.key === 'Delete' || e.key === 'Backspace';
		if (e.defaultPrevented || (field && !(removes && field.matches('button'))) || e.metaKey || e.ctrlKey || e.altKey) return;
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
			const cell = platform instanceof Platform && lastTop ? cellAt(platform, lastTop) : undefined;
			if (cell && platform instanceof Platform) cellHover = moduleGhost(platform, cell);
			return;
		}
		if (e.key === 'c') return choose({ kind: 'cable' });
		if (e.key === 'm') return choose({ kind: 'move' });
		if (e.key === 'x') return choose({ kind: 'remove' });
		if (e.key === 'b') { pickerOpen = true; return; }
		if (e.key === 'z') return takeBack();
		// Delete removes what is open: the module whose window shows, else the building.
		const open = selected ? live.floor.get(selected) : undefined;
		if (removes && open)
			removeTarget(configured ? { kind: 'module', platform: configured.host, module: configured } : { kind: 'building', building: open });
	}

	const items = $derived(current.level.palette.map((type): PickerItem & { type: BuildingType } => {
		const def = buildingDef(type), kind = engineKindOf({ def, role: def.roles[0] });
		const rent = kind ? machines[kind].price : 0;
		const cost = kind ? live.world.price(kind) : 0;
		return { id: type, type, name: def.name, group: def.category,
			description: (cost ? '$' + cost + ' to build · ' : '') + '$' + rent + '/hr rent' + (kind === 'app' ? ' · each performance level adds 1× CPU speed · an extra deck costs half' : kind ? ' · ' + machines[kind].capacity + ' req/s per performance level' : '') };
	}));

	const inspected = $derived.by(() => {
		void version;
		const building = selected ? live.floor.get(selected) : undefined;
		if (!building) return;
		const kind = engineKindOf(building);
		void snapshot;
		const tier = building.setting('level', 1), upTo = building.setting('autoscale', 0);
		const running = live.world.board.nodes.find(n => n.id === building.id)?.level ?? tier;
		const decks = building instanceof Platform ? building.storeys : 1;
		const connections = live.world.engine.connectionReading(building.id);
		return { building, kind, tier, upTo, running, decks, connections, rent: kind ? machines[kind].price * tier * stackRent(decks) : 0, capacity: kind ? machines[kind].capacity * tier : 0 };
	});

	/** The module of the open platform whose settings show, while it is still fitted and has any. */
	const configured = $derived.by(() => {
		void version;
		const platform = inspected?.building;
		return platform instanceof Platform && !armed ? platform.modules.find(m => m.id === moduleSelected) : undefined;
	});
	/** The building the open module's cable reaches: the store a Query asks. */
	const configuredTarget = $derived.by(() => {
		void version;
		return configured && live.floor.cables().find(c => c.from.id === configured.host.id && c.ports?.from === configured.id)?.to;
	});
	// One target, one highlight (`floor/target.ts`). Each tool acts on some kinds of target; what is under the pointer
	// among those glows, and a click acts on that same target.
	const modulesOnly: readonly TargetKind[] = ['module'], buildingsOnly: readonly TargetKind[] = ['building'];
	const onPlatforms: readonly TargetKind[] = ['module', 'building'], anything: readonly TargetKind[] = ['module', 'building', 'cable'], nothing: readonly TargetKind[] = [];
	/** True while a click removes what it lands on: the Remove tool, or the Remove card of a platform's window. */
	const removing = $derived(tool.kind === 'remove' || (!!armed && !armed.choice.block));
	/** The kinds of target the tool in hand points at. A module being fitted or carried shows where it would go instead. */
	const wanted = $derived(carry ? nothing : armed ? (armed.choice.block ? nothing : modulesOnly)
		: tool.kind === 'select' ? onPlatforms : tool.kind === 'move' ? modulesOnly : tool.kind === 'cable' ? buildingsOnly : tool.kind === 'remove' ? anything : nothing);
	let lastPointed: { target?: FloorTarget; version: number } = { version: -1 };
	/** What the pointer is over that the tool acts on. It stays the same object while the pointer stays on the same thing. */
	const pointed = $derived.by(() => {
		let next = pointerView && targetAt(live.floor, pointerView, wanted, live.world.board);
		// The Remove card lifts modules off the platform whose window it is in.
		if (armed && next?.kind === 'module' && next.platform.id !== selected) next = undefined;
		if (lastPointed.version === version && sameTarget(next, lastPointed.target)) return lastPointed.target;
		lastPointed = { target: next, version };
		return next;
	});
	/** What glows on the floor: the open building and module and the first end of a cable in blue, then what the pointer
	 * is over, in white, or in red when a click would remove it. */
	const highlights = $derived.by(() => {
		void version;
		const list: Highlight[] = [];
		for (const id of [selected, pending]) {
			const building = id ? live.floor.get(id) : undefined;
			if (building) list.push({ target: { kind: 'building', building }, tone: 'selected' });
		}
		if (configured) list.push({ target: { kind: 'module', platform: configured.host, module: configured }, tone: 'selected' });
		if (pointed) list.push({ target: pointed, tone: removing ? 'remove' : 'hover' });
		return list;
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
		: tool.kind === 'remove' ? 'Click a module, a building or a cable to remove it. Right-click removes a module with any tool.'
		: tool.kind === 'move' ? (carry ? 'Click a cell to put the module down. R turns it, Esc stops.' : 'Click a module on a server platform to pick it up.')
		: armed ? (armed.choice.block ? 'Click cells on the platform to fit ' + armed.choice.name + '. R turns it, Esc puts it back.' : 'Click a module to lift it off. Esc stops.') : '');
</script>

<svelte:window {onkeydown} />

<div class="live-works">
	<div class="sky" aria-hidden="true" bind:this={sky} style:--world-unit={worldZoom + 'px'}><OrbitalTraffic /></div>
	<canvas bind:this={canvas} class="floor" class:building={tool.kind !== 'select'}
		{onpointerdown} {onpointermove} {onpointerup} onpointerleave={() => (pointerView = ghost = undefined)}
		oncontextmenu={e => e.preventDefault()}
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
			onclose={() => { selected = moduleSelected = dataSelected = undefined; armed = cellHover = undefined; }}>
			<BuildingFacts type={inspected.building.type} kind={inspected.kind} tier={inspected.tier} {maxTier} rent={inspected.rent} capacity={inspected.capacity}
				load={reading.load} offline={reading.offline} replica={!!inspected.building.setting('readOnly')}
				cells={inspected.building instanceof Platform ? { fitted: inspected.building.modules.length, of: inspected.building.grid.cols * inspected.building.grid.rows } : undefined}
				decks={inspected.building instanceof Platform ? { count: inspected.decks, most: platformDeck.storeys } : undefined}
				ondecks={count => setSetting(inspected.building.id, 'storeys', count)}
				autoscale={current.level.autoscale ? { upTo: inspected.upTo, running: inspected.running } : undefined}
				ontier={tier => setTier(inspected.building.id, tier)} onautoscale={upTo => setAutoscale(inspected.building.id, upTo)} />
			{#if inspected.connections}
				<ConnectionStats reading={inspected.connections} onsize={size => setSetting(inspected.building.id, 'poolSize', size)} />
			{/if}
			{#if inspected.building instanceof Platform}
				<ModulePicker armed={armed?.choice.id} onarm={choice => { armed = choice ? { choice, quarter: 0 } : undefined; cellHover = undefined; }} />
				<details>
					<summary>Fitted modules</summary>
					<div class="installed">
						{#each inspected.building.modules as module (module.id)}
							<button type="button" aria-pressed={moduleSelected === module.id}
								onclick={e => { armed = cellHover = undefined; rememberOpener(e.currentTarget); moduleSelected = module.id; }}>
								{module.def.name} · {module.cell.col + 1}, {module.cell.row + 1}
							</button>
						{/each}
					</div>
				</details>
			{/if}
			{#if inspected.kind === 'primary' || inspected.kind === 'cache'}
				{@const machine = live.world.board.nodes.find(n => n.id === inspected.building.id)}
				<StoreSettings table={machine && tableOf(machine, live.world.board)} model={machine?.storeModel}
					config={machine?.storeConfig} indexes={machine?.indexes ?? []}
					populated={!!machine && live.world.engine.storePopulated(machine.id)}
					onconfigure={store => configure(undefined, inspected.building.id, inspected.building.config, { ...inspected.building.config, store })}
					onindex={(name, enabled) => setSetting(inspected.building.id, 'index:' + name, Number(enabled))}
					ondata={opener => { rememberOpener(opener); dataSelected = inspected.building.id; }} />
			{/if}
			<BuildingSettings kind={inspected.kind} building={inspected.building} tables={current.level.tables ?? []} {endpoints} targets={cabledTo}
				onset={(key, value) => setSetting(inspected.building.id, key, value)}
				onconfigure={config => configure(undefined, inspected.building.id, inspected.building.config, config)} />
		</Window>
	{/if}

	{#if configured}
		{@const module = configured}
		<Window title={module.def.name} key="live-module" class="module-window" open onclose={closeChild}>
			<ModuleWindow {module} target={configuredTarget} pool={inspected?.connections?.pools?.find(p => p.id === configuredTarget?.id)} tables={current.level.tables ?? []} {endpoints} revision={version}
				onconfigure={config => configure(module.host.id, module.id, module.config, config)} />
		</Window>
	{/if}
	{#if inspected && dataSelected === inspected.building.id}
		{@const id = dataSelected}
		<StoreData title={inspected.building.def.name + ' · ' + id + ' live data'} now={snapshot.now}
			config={inspected.building.config?.store} model={inspected.building.def.storeModel}
			read={(page, searchable, graphView) => live.world.engine.dataPage(id, page, searchable, graphView)}
			onclose={closeChild} />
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
	:global(.inspector) { position: fixed; z-index: 3; top: var(--desktop-gap, 8px); right: var(--desktop-gap, 8px); width: 340px; font: 13px 'Space Mono', monospace; }
	:global(.inspector.platform) { width: 420px; }
	/* A module's window opens beside its platform's window, clear of the platform itself. */
	.live-works :global(.kit-dialog.module-window) { --window-width: 500px; font: 13px 'Space Mono', monospace; }
	.live-works :global(.kit-dialog.module-window.beside:not(:modal)) {
		inset: var(--desktop-gap, 8px) calc(420px + 2 * var(--desktop-gap, 8px)) auto auto; margin: 0;
	}
	@media (max-width: 940px) {
		.live-works :global(.kit-dialog.module-window.beside:not(:modal)) { inset: var(--desktop-gap, 8px) var(--desktop-gap, 8px) auto auto; }
	}
	:global(.log) { position: fixed; z-index: 3; right: var(--desktop-gap, 8px); bottom: 64px; width: 320px; max-height: 40dvh; }
	.installed { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; }
	:global(.inspector) { max-height: min(74dvh, calc(100dvh - 75px)); max-width: calc(100vw - 16px); }
	.entries { margin: 0; padding: 0; list-style: none; font: 12px 'Space Mono', monospace; }
	.entries li { padding: 2px 0; border-bottom: 1px solid #ddd; }
	.entries .won { color: #2e9e5b; font-weight: bold; }
	.entries time { color: #666; }
	.scrim { position: fixed; inset: 0; z-index: 6; background: rgb(27 35 50 / 0.25); }
	.levels { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
	.levels button { display: flex; gap: 8px; width: 100%; padding: 6px 8px; text-align: left; }
	.levels button[aria-current='true'] { font-weight: bold; }
	.levels small { display: block; opacity: 0.7; }
	.levels .mark { width: 1.5ch; color: #2e9e5b; }
	:global(.live-works .card img) { image-rendering: pixelated; max-width: 100%; max-height: 100%; }
</style>
