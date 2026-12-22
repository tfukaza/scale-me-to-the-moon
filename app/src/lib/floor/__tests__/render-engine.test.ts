import { clampPlacement, footprintOf, project, rimEdge, socketRadius } from '../camera/isometric';
import { gridMachine, footprintRadius, occupiedAt, tileSize, type Machine } from '../../game/service/topology';
import { expect, it } from 'vitest';
import type { Grid, Trace } from '../../game/resources/module-grid';
import type { AddressLookup } from '../../game/infrastructure/regions';
import { socketRise } from '../cable/fiber';
import { serviceDeckRise } from '../camera/deck-grid';
import { deckMount, storeyRise } from '../deck/open-deck';
import { riserCell } from '../deck/riser-light';
import { moduleProgram } from '../../game/live/floor-board';
import { gridCastings } from '../deck/grid-floor';
import { beltPhase, liftDepth, mergesMeeting, trayAt, trayDrives, type Drive } from '../deck/grid-motion';
import moduleAtlas from '../deck/module-grid.json';
import { loopPose, machineLoop, phasePose, stageFrameMs, strokePose } from '../animation/clip';
import { LiveFloor } from '../../game/live/live-floor';
import { modules, returnLiftMs } from '../../game/placeables/catalog';
import { atOffset, placedAt, WorkshopCamera } from '$lib/floor/camera/workshop-camera';
import { QueueLine, type Delivery } from '../../game/resources/broker';
import { fiber } from '../cable/fiber';
import { messageHopMs } from '../../game/traffic';
import edgeAtlas from '../buildings/edge.json';
import { prepareCargo } from '../buildings/cargo';
import { onVault, platterCount, vaultHeight, vaultLogoPose, vaultPose } from '../buildings/vault';
import { InferenceStream } from '../../campaign/ai-workload';
import mysqlAtlas from '../buildings/mysql.json';
import { deckBounds, machineGrid, type Board } from '../../game/service/topology';
import type { TrafficLeg, TrafficStay } from '../../game/traffic';
import { liveCamera } from '../paint';
import { lossesAt } from '../effects/losses';
import { livePace, PaceClock } from '../../game/pace';
import { modemPose } from '../buildings/modem';
import { cablePath, cableSeats, callerOf, legCable } from '../cable/cable';
import { Floor } from '../../game/placeables/floor';
import { Platform } from '../../game/placeables/entities';
import { connectorOverhang, portOf } from '../../game/placeables/ports';
import { endpointPlatform, loadPort, savePort, servingLayout } from '../../game/placeables/layouts';
import { lossHoldMs } from '../effects/packet-burst';
import { cablePlan, leadPort, moduleOn, moduleTiles, planLead } from '../deck/platform-modules';
import { targetAt } from '../target';

const board = { w: 960, h: 560 };
const base = { u: 0, v: 0, z: 0, pad: 0, tiles: 4 };
const view = new WorkshopCamera(board);

it('raises PostgreSQL cargo, opens the hatch and exchanges the load inside the bay', () => {
	const stay: TrafficStay = {
		id: 1, kind: 'edit', key: 2, node: 'db', arrive: 0, start: 2, end: 22, rejected: false, lost: false,
		store: { level: 1, operation: 'write', plannedEnd: 22, load: { key: 2, version: 2, part: 'engine' } },
	};
	const dock = vaultPose(undefined, 0, false);
	const opening = vaultPose(stay, 2.8, false);
	const arrival = vaultPose(stay, stay.start, false);
	expect(arrival).toMatchObject({ cover: 0, carrying: true });
	expect(opening.cover).toBeGreaterThan(arrival.cover);
	expect(arrival.shuttleY).toBe(dock.liftY);
	expect(opening.shuttleY).toBe(dock.liftY);
	const loading = vaultPose(stay, 4.2, false);
	expect(loading.cover).toBeGreaterThan(opening.cover);
	expect(loading.shuttleY).toBeLessThan(dock.liftY);
	const rising = vaultPose(stay, 5.8, false);
	expect(loading.cover).toBe(rising.cover);
	expect(loading.shuttleY).toBeGreaterThan(rising.shuttleY);
	for (const pose of [arrival, opening, loading, rising]) {
		expect(pose.shuttleX).toBe(dock.shuttleX);
		expect(pose.shuttleY).toBe(pose.liftY);
	}
	expect(rising.liftY).toBeLessThan(dock.liftY);
	const moving = vaultPose(stay, 11, false);
	expect(moving.shuttleX).toBeGreaterThan(dock.shuttleX);
	expect(rising.opening).toBe(0);
	expect(moving.opening).toBeGreaterThan(0);
	const read = { ...stay, store: { ...stay.store!, operation: 'read' as const, load: undefined, result: {
		key: 2, version: 3, part: 'nose cone',
	} } };
	const inbound = vaultPose(read, 11.999, false);
	const outbound = vaultPose(read, 12, false);
	expect(inbound.returnLoad).toBe(false);
	expect(outbound.returnLoad).toBe(true);
	expect(outbound.shuttleX).toBe(inbound.shuttleX);
	expect(outbound.shuttleY).toBe(inbound.shuttleY);
	expect(inbound.opening).toBe(moving.opening);
	expect(outbound.opening).toBe(inbound.opening);
	expect(vaultPose(stay, 13, false)).toMatchObject({
		liftY: moving.liftY, shuttleX: moving.shuttleX, shuttleY: moving.shuttleY, opening: moving.opening,
	});
	expect(vaultPose(stay, 22, false)).toEqual(dock);
	// Extra processing holds the shutter open until the return trip.
	const slow = { ...read, end: 52, store: { ...read.store, plannedEnd: 52, transit: 10 } };
	expect(vaultPose(slow, 5, false)).toEqual(vaultPose(read, 5, false));
	expect(vaultPose(slow, 12, false)).toEqual(inbound);
	expect(vaultPose(slow, 27, false)).toEqual(inbound);
	expect(vaultPose(slow, 41.999, false)).toEqual(inbound);
	expect(vaultPose(slow, 42, false)).toEqual(outbound);
	expect(vaultPose(slow, 48, false).opening).toBe(0);
	expect(vaultPose(slow, 43, false)).toEqual(vaultPose(read, 13, false));
	expect(vaultPose(slow, 52, false)).toEqual(dock);
	// Each upgrade adds a reachable and clickable stop at the same pitch.
	for (let level = 1; level <= 4; level++) {
		const key = platterCount(level) - 1;
		const trip = { ...read, key, store: { ...read.store, level } };
		const atBay = vaultPose(trip, 12, false);
		expect(atBay.hatch).toBe(key);
		expect(atBay.liftY + vaultHeight(level)).toBe(outbound.liftY + vaultHeight(1));
		expect(onVault(level, 20, 16 - vaultHeight(level))).toBe(true);
		if (level > 1) expect(onVault(level - 1, 20, 16 - vaultHeight(level))).toBe(false);
		for (let frame = 1; frame < 30; frame++) {
			const t = frame / 3;
			const { liftY, shuttleX, shuttleY, cover, opening, head } = vaultPose(trip, trip.start + t, false);
			expect(vaultPose(trip, trip.end - t, false)).toMatchObject({ liftY, shuttleX, shuttleY, cover, opening, head });
		}
		expect(vaultPose(trip, trip.end, false)).toEqual(dock);
	}
	expect(vaultPose({ ...stay, end: 5.8, lost: true }, 6, false)).toEqual(rising);
	expect(vaultLogoPose(500, stay, 5, false)).not.toBe(vaultLogoPose(500, undefined, 5, false));
	expect(vaultLogoPose(2200, stay, 22, false)).toBe(vaultLogoPose(2200, undefined, 22, false));
	expect(vaultLogoPose(500, stay, 5, true)).toBe(0);
});

it('joins only usable deck outlets and caps the unused return on a shared Call lift', () => {
	const grid: Grid = [
		{ kind: 'query', direction: 3, found: 0, miss: 0 }, null, null,
		{ kind: 'ethernet', direction: 3 }, { kind: 'turn', direction: 1 }, null,
		{ kind: 'turn', direction: 1 }, { kind: 'turn', direction: 3 }, null,
	];
	const { outlets, cells } = gridCastings(grid, 3);
	expect(outlets).toEqual([
		{ index: 1, side: 1, connected: true },
		{ index: 3, side: 3, connected: true },
		{ index: 4, side: 1, connected: false },
		{ index: 6, side: 1, connected: false },
		{ index: 7, side: 3, connected: false },
	]);
	expect(cells[2].port).toBe('park');
	expect(cells[2].layers).toHaveLength(0);
});

it('runs the tread of every connected belt at the speed of a tray riding it, from the playhead', () => {
	const chain: Grid = [
		{ kind: 'ethernet', direction: 0 }, { kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 },
		{ kind: 'turn', direction: 0 }, null, null,
	];
	const { cells, belts } = gridCastings(chain, 3);
	const through = cells[1].controls.get('belt0')!;
	expect(through).toBe(cells[1].controls.get('belt2'));
	expect(belts.has(through)).toBe(true);
	expect(belts.has(cells[3].controls.get('belt0')!)).toBe(false);
	// The tread's print repeats every half tile. It passes twice in the 4 ms a tray takes to cross a tile: a pose of
	// its strip on each frame at 1×, and every other pose at CPU speed 2.
	const frame = stageFrameMs * livePace, strip = through.strip[6];
	const poses = (speed: number) => Array.from({ length: 13 }, (_, i) => phasePose(beltPhase(i * frame, speed, false), strip));
	expect(poses(1)).toEqual([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 0]);
	expect(poses(2)).toEqual([0, 2, 4, 0, 2, 4, 0, 2, 4, 0, 2, 4, 0]);
	expect(beltPhase(2, 1, true)).toBe(-1);
});

it('gives every moving part a pose for each frame its motion lasts at 1×: lifts, gates, presses, treads and building loops', () => {
	// One frame of the 30 fps stage clock is a third of a simulated millisecond at 1× and CPU speed 1.
	const frames = (ms: number) => Math.round(ms / (stageFrameMs * livePace));
	const strips: Record<string, number[]> = moduleAtlas;
	const needs = (kind: string, part: string) => {
		const module = modules[kind as keyof typeof modules] ?? modules.query;
		// A tread runs its half-tile print while a tray crosses half a tile.
		if (part.startsWith('belt') || part.startsWith('out') || part === 'inlet') return frames(modules.turn.moveMs / 2);
		if (part === 'send') return frames(modules.query.workMs);
		if (part === 'return') return frames(returnLiftMs);
		if (part.startsWith('sort')) return frames(modules.router.workMs);
		// A press closes and opens within the module's work, and a bend's rollers swing and return within a tray's travel:
		// each way is two fifths of the span.
		if (part === 'tool' && kind === 'pack') return Math.ceil(frames(module.workMs) * 0.42);
		if (part === 'tool' && kind === 'turn') return Math.ceil(frames(module.moveMs) * 0.42);
		if (part === 'tool' && kind !== 'merge') return frames(module.workMs);
	};
	let checked = 0;
	for (const [key, strip] of Object.entries(strips)) {
		// A part's strip is named by its casting and the part. Its picture at rest (`:idle`) is one pose.
		const [kind, ...names] = key.split(':');
		const [part, rest] = names.filter(name => !/^\d+$/.test(name));
		const need = part && !rest && needs(kind, part);
		if (!need) continue;
		expect(strip[6], key).toBeGreaterThanOrEqual(need);
		checked++;
	}
	expect(checked).toBeGreaterThan(400);
	// A lift's strip covers its 34 px of travel in steps of no more than two art pixels.
	expect(liftDepth / strips['query:0:0:send'][6]).toBeLessThanOrEqual(2);
	// A loop shows a pose on each frame, and returns to its first after the last.
	expect(Array.from({ length: machineLoop.poses + 1 }, (_, i) => loopPose(i * stageFrameMs, machineLoop)))
		.toEqual([...Array.from({ length: machineLoop.poses }, (_, i) => i), 0]);
	expect([0, 0.01, 0.5, 0.99, 1].map(t => strokePose(t, 12))).toEqual([-1, 0, 5, 11, 11]);
});

it('snaps a fractional pivot only after composing its parent and local offsets', () => {
	const parent = atOffset(base, 0.01, 0, 0);
	const at = atOffset(parent, 0.01, 0, 0);
	const [sprite] = view.sprites([{ id: 7, at, pivot: { x: 0.2, y: -0.4 }, footprint: { width: 1, depth: 1 } }]);
	expect(sprite.foot.x).toBe(480);
	expect(sprite.anchor.x).toBe(481);
});

it('resolves the frontmost part of a long rail by overlap even when its center is farther away', () => {
	const rail = { id: 2, at: base, footprint: { width: 8, depth: 1, height: 40 } };
	const lip = { id: 1, at: atOffset(base, -2, 1.25, 0), footprint: { width: 1, depth: 1, height: 18 } };
	const cap = { id: 0, at: atOffset(lip.at, -0.1, -0.1, 18), footprint: lip.footprint };
	for (const parts of [[cap, lip, rail], [rail, lip, cap]]) {
		expect(view.sprites(parts).map(({ part }) => part.id)).toEqual([2, 1, 0]);
	}
});

it('orders overlapping pads before rounding and resolves exact ties by stable identity', () => {
	const other = { ...base, pad: 1 };
	for (const v of [-0.001, 0, 0.001]) {
		const neighbor = { ...other, v };
		const scene = view.register([neighbor, base]);
		expect(scene.positions[0]).toEqual(scene.positions[1]);
		expect(scene.order.at(-1)).toBe(v < 0 ? 0 : 1);
		expect(view.register([base, neighbor]).order).toEqual(scene.order);
	}
});

it('draws a platform\'s trays from the record alone: belt speed on every frame, no jump, no overlap, the same at any playback speed', () => {
	const at = (type: string, col: number, row: number, direction: 'up' | 'down' | 'right') => ({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction });
	// An Ethernet, two belts up to a Query, and a belt down from its return lift to a Reply.
	const live = LiveFloor.open({
		classes: [{ id: 'page', label: 'Pages', op: 'page', perSecond: 150, sizeMB: 0.1, hot: 0.5, keys: 20, promiseMs: 200 }],
		timeline: { events: [] }, goals: [{ meter: 'uptime', atLeast: 95 }], holdMs: 600, seed: 11,
		start: {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, modules: [
					at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'),
					at('query', 0, 0, 'up'), at('turn', 1, 1, 'down'), at('reply', 1, 2, 'right')] },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 }, settings: { level: 4 } },
			],
			cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }, { id: 'ask', type: 'cable', from: 'app', to: 'db' }],
		},
	});
	live.advanceTo(900);
	const { grid, width } = live.world.board.nodes.find(n => n.id === 'app')!.program!;
	const traces = live.world.traffic.walks!.map(w => w.trace);
	expect(traces.some(t => t.stop)).toBe(false);
	const { centers, stride } = deckMount(grid, width)!.layout;
	// One frame of the 30 fps clock at 1× is a third of a simulated millisecond.
	const frame = stageFrameMs * livePace, from = 700, frames = 360;
	const tile = modules.turn.moveMs, lift = Math.min(modules.ethernet.workMs, modules.query.workMs, returnLiftMs);
	interface Seen { u: number; v: number; lift: number; travelling: boolean }
	const meeting = new Float64Array(grid.length);
	const sample = (now: number, order: readonly Trace[]) => {
		mergesMeeting(order, now, meeting);
		const seen = new Map<number, Seen>();
		for (const trace of order) {
			if (now < trace.at || now > trace.end) continue;
			const tray = trayAt(trace, now, stride, grid, width, meeting);
			if (!tray) continue;
			const x = (centers[tray.index].x + tray.x) / stride.x, y = (centers[tray.index].y + tray.y) / stride.y;
			seen.set(trace.id, { u: (x + y) / 2, v: (y - x) / 2, lift: tray.lift, travelling: tray.progress !== undefined });
		}
		return seen;
	};
	const film = Array.from({ length: frames }, (_, i) => sample(from + i * frame, traces));
	expect(Math.max(...film.map(seen => seen.size))).toBeGreaterThanOrEqual(3);
	let travelled = 0, rested = 0;
	for (let i = 1; i < film.length; i++) {
		const now = from + i * frame, drives: Drive[] = [], driven = new Map<string, number>();
		for (const trace of traces) {
			const before = drives.length;
			trayDrives(trace, now, grid, drives);
			// One tray to a module: no two trays move the same part.
			for (const d of drives.slice(before)) {
				expect(driven.has(d.index + d.part), 'two trays drive ' + d.part + ' of module ' + d.index + ' at ' + now).toBe(false);
				driven.set(d.index + d.part, d.stroke);
			}
		}
		const onDeck = [...film[i].values()];
		for (let a = 0; a < onDeck.length; a++) for (let b = a + 1; b < onDeck.length; b++)
			expect(Math.max(Math.abs(onDeck[a].u - onDeck[b].u), Math.abs(onDeck[a].v - onDeck[b].v))).toBeGreaterThan(0.5 - 1e-9);
		for (const [id, tray] of film[i]) {
			const was = film[i - 1].get(id);
			// A tray comes onto the deck from below, on a lift.
			if (!was) { expect(tray.lift).toBeLessThan(-liftDepth * (1 - 1.01 * frame / lift)); continue; }
			const moved = Math.max(Math.abs(tray.u - was.u), Math.abs(tray.v - was.v));
			expect(moved).toBeLessThan(frame / tile + 1e-9);
			expect(Math.abs(tray.lift - was.lift)).toBeLessThan(liftDepth * frame / lift + 1e-9);
			// Between two modules it covers the same stretch of belt on every frame: a tile in the belt's 4 ms.
			if (tray.travelling && was.travelling && moved > 0) { expect(moved).toBeCloseTo(frame / tile, 9); travelled++; }
			if (!moved && tray.lift === was.lift) rested++;
		}
		for (const [id, was] of film[i - 1]) if (!film[i].has(id)) expect(was.lift).toBeLessThan(-liftDepth * (1 - 1.01 * frame / lift));
	}
	// Trays rode the belts, and some stood behind the Query while it was busy.
	expect(travelled).toBeGreaterThan(100);
	expect(rested).toBeGreaterThan(20);
	// At 4× the playhead lands on every fourth of those moments, and shows the same picture there, whatever was drawn before.
	const backwards = [...traces].reverse();
	for (let i = frames - 4; i >= 0; i -= 4) expect(sample(from + i * frame, backwards)).toEqual(film[i]);
});

it('shows each lost packet once where it was lost: on a deck, at a building or on a fiber', () => {
	const leg = (id: number, from: string, to: string, t1: number, lost: boolean, reply = false) =>
		({ id, kind: 'read' as const, key: id, cable: from + '>' + to, from, to, t0: t1 - 4, t1, reply, lost });
	const stay = (id: number, node: string, end: number, lost: boolean) =>
		({ id, kind: 'read' as const, key: id, node, arrive: end - 2, start: end - 1, end, rejected: lost, lost });
	const tray: Trace = { id: 7, key: '7', at: 8, end: 12, stop: 'unwired', steps: [{ index: 0, arrive: 8, start: 8, moved: 8, worked: 12, end: 12, out: 0 }] };
	const traffic = {
		legs: [leg(1, 'modem', 'app', 5, false), leg(2, 'app', 'db', 9, true), leg(3, 'app', 'modem', 9, true, true)],
		stays: [stay(4, 'db', 10, true), stay(5, 'db', 11, true), stay(6, 'db', 11, false), stay(7, 'app', 12, true)],
		walks: [{ node: 'app', trace: tray }],
		now: 30,
	};
	const hold = lossHoldMs * livePace;
	const places = (now: number, window = hold) => [...lossesAt(traffic, now, window).places.values()];
	expect(places(4)).toEqual([]);
	// One request lost on the fiber, two turned away at the database, one tray spilled on the deck. The error on
	// its way home and the platform's refusal of the spilled tray's request are the same losses, not more.
	expect(places(20)).toEqual([{ node: 'db', cable: undefined, count: 2, at: 11 }, { node: undefined, cable: 'app>db', count: 1, at: 9 }]);
	expect(lossesAt(traffic, 20, hold).trays).toBe(1);
	// The same playhead shows the same losses however it was reached, and only what was lost since the last frame is new.
	expect(places(20)).toEqual(places(20));
	expect(lossesAt(traffic, 12, 1)).toMatchObject({ trays: 1 });
	expect(places(12, 1)).toEqual([]);
	// A callout holds for its time after the latest loss at its place, and then clears.
	expect(places(22)).toEqual([{ node: 'db', cable: undefined, count: 1, at: 11 }]);
	expect(places(11 + hold)).toEqual([]);
});

it('ends every cable on a platform at the tip of the housing of its Ethernet module or Query, past the cell\'s edge', () => {
	const floor = Floor.fromRecord({
		buildings: [
			{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
			{ id: 'app', type: 'nodejs', at: { u: 8, v: 1 }, modules: servingLayout('app', 4, 4) },
			{ id: 'db', type: 'postgresql', at: { u: 16, v: -2 } },
		],
		cables: [{ id: 'c1', type: 'cable', from: 'modem', to: 'app' }, { id: 'c2', type: 'cable', from: 'app', to: 'db' }],
	});
	let ends = 0;
	for (const cable of floor.cables()) for (const end of [cable.from, cable.to]) {
		if (!(end instanceof Platform)) continue;
		const port = portOf(cable, end)!;
		const path = cablePath(cable.from, cable.to, cableSeats(cable));
		const tip = end === cable.from ? path[0] : path.at(-1)!;
		// The light in the fiber stops at the connector's socket: half a tile from the module's centre to the deck's
		// wall, then the length of the housing that reaches past it.
		const cell = end.cellPosition(port.cell);
		const foot = liveCamera.project({ u: cell.u, v: cell.v, z: 0 });
		const half = liveCamera.project({ u: cell.u + 0.5 + connectorOverhang, v: cell.v, z: 0 });
		const reach = Math.hypot(half.x - foot.x, half.y - foot.y);
		expect(Math.hypot(tip.x - foot.x, tip.y - foot.y)).toBeCloseTo(reach, 0);
		ends++;
	}
	expect(ends).toBe(2);
});

it('previews a cable as it will be laid, whichever building it is pulled from', () => {
	const floor = Floor.fromRecord({
		buildings: [
			{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
			{ id: 'app', type: 'nodejs', at: { u: 8, v: 5 }, modules: servingLayout('app', 4, 4) },
			{ id: 'db', type: 'postgresql', at: { u: 16, v: -2 } },
		],
		cables: [],
	});
	const app = floor.get('app') as Platform;
	const ethernet = app.modules.find(m => m.type === 'ethernet')!, query = app.modules.find(m => m.type === 'query')!;
	for (const [other, module] of [['modem', ethernet], ['db', query]] as const) {
		// The player presses on the connector and on the other building, in either order.
		const points = { app: app.cellPosition(module.cell) };
		const pulled = cablePlan(floor, 'app', other, points), pushed = cablePlan(floor, other, 'app', points);
		if (typeof pulled === 'string' || typeof pushed === 'string') throw new Error('The cable does not fit');
		const lead = planLead(pulled);
		expect(planLead(pushed)).toEqual(lead);
		const cable = floor.connect(lead.from, lead.to, 'cable', { ports: other === 'modem' ? { to: module.id } : { from: module.id } });
		if (typeof cable === 'string') throw new Error(cable);
		const preview = cablePath(floor.get(lead.from)!, floor.get(lead.to)!, lead.seats);
		expect(preview).toEqual(cablePath(cable.from, cable.to, cableSeats(cable)));
		// The Ethernet's end of the preview is its own housing, not a seat on the building it was pulled to.
		expect(lead.seats[other === 'modem' ? 'to' : 'from']?.reach).toBe(connectorOverhang);
		expect(lead.seats[other === 'modem' ? 'from' : 'to']).toBeUndefined();
	}
	// A lead still dangling from a platform leaves the connector under the press, an Ethernet module as well as a Query.
	expect(leadPort(app, app.cellPosition(ethernet.cell))).toEqual({ module: ethernet });
	expect(leadPort(app, app.cellPosition(query.cell))).toEqual({ module: query });
});

it('lights the cable and vertical connector of the right Query when two Queries share a database', () => {
	const live = LiveFloor.open({
		classes: [
			{ id: 'view', label: 'Views', op: 'page', endpoint: 'GET /parts/:id', table: 'parts', perSecond: 40, sizeMB: 0.1, hot: 0.3, keys: 32, promiseMs: 200 },
			{ id: 'restock', label: 'Restocks', op: 'page', write: true, endpoint: 'PUT /parts/:id', table: 'parts', perSecond: 40, sizeMB: 0.1, hot: 0, keys: 32, promiseMs: 200 },
		],
		tables: [{ name: 'parts', key: 'id', rows: 32, columns: [{ name: 'stock', range: [1, 9] }] }], users: { count: 16, slots: 2 },
		timeline: { events: [] }, goals: [{ meter: 'uptime', atLeast: 95 }], holdMs: 600, seed: 5,
		start: {
			buildings: [{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } }, endpointPlatform('app', 9, 0, 'PUT /parts/:id', 'parts'),
				{ id: 'db', type: 'postgresql', at: { u: 20, v: 0 }, settings: { level: 4 } }],
			cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'saves', type: 'cable', from: 'app', to: 'db', ports: { from: savePort('app') } },
				{ id: 'loads', type: 'cable', from: 'app', to: 'db', ports: { from: loadPort('app') } }],
		},
	});
	live.set('app', 'storeys', 3);
	live.set('app', 'poolSize', 1);
	live.advanceTo(1200);
	let delayed = 0;
	const app = live.floor.get('app') as Platform, traces = live.world.traffic.walks!.map(w => w.trace);
	const between = new Map([['app>db', live.floor.cables().filter(c => c.from.id === 'app')]]);
	const cols = app.grid.cols, queries = new Map(app.modules.filter(m => m.type === 'query').map(m => [m.cell.row * cols + m.cell.col, m.id]));
	const lit = { saves: 0, loads: 0 }, asked = new Map<number, string>();
	const { grid } = moduleProgram(app), decks = new Set<number>();
	for (const leg of live.world.traffic.legs) {
		const tray = traces.find(t => t.id === leg.id);
		if (!tray || leg.t1 > 1200) continue;
		decks.add(tray.storey ?? 0);
		if (leg.to === 'app') {
			expect(riserCell(grid, tray, leg, false)).toBe(tray.storey ? tray.steps[0].index : undefined);
			continue;
		}
		if (leg.from !== 'app' || leg.to !== 'db') continue;
		const hit = legCable(between, leg, l => callerOf(app, traces, l))!;
		expect(hit.backward).toBe(leg.reply);
		const cell = riserCell(grid, tray, leg, true);
		if (tray.storey) expect(queries.get(cell!)).toBe(hit.cable.ports?.from);
		else expect(cell).toBeUndefined();
		if (leg.reply) {
			expect(hit.cable.id).toBe(asked.get(leg.id));
			expect(riserCell(grid, tray, { ...leg, lost: true }, true)).toBeUndefined();
		}
		else {
			// The request leaves on the cable of the Query its tray has sunk into at that moment.
			const sent = tray.steps.find(step => queries.has(step.index) && step.worked <= leg.t0 && leg.t0 <= step.end)!;
			expect(hit.cable.ports?.from).toBe(queries.get(sent.index));
			if (tray.storey && sent.worked < leg.t0) {
				delayed++;
				expect(sent.depart).toBe(leg.t0);
				expect(riserCell(grid, tray, { ...leg, t0: sent.worked }, true)).toBeUndefined();
			}
			asked.set(leg.id, hit.cable.id);
		}
		lit[hit.cable.id as 'saves' | 'loads']++;
	}
	expect(decks).toEqual(new Set([0, 1, 2]));
	// Views ask the SELECT Query and restocks the INSERT Query: each cable carries its own.
	expect(delayed).toBeGreaterThan(0);
	expect(lit.saves).toBeGreaterThan(20);
	expect(lit.loads).toBeGreaterThan(20);
});

it('draws the whole world from one clock: a pause holds stage time, and a playhead is the same picture at any speed or frame rate', () => {
	const frame = 1000 / 30;
	const slow = new PaceClock(), fast = new PaceClock(), choppy = new PaceClock();
	for (let i = 0; i < 8; i++) slow.advance(frame, 1);
	for (let i = 0; i < 2; i++) fast.advance(frame, 4);
	for (let i = 0; i < 4; i++) choppy.advance(2 * frame, 1);
	expect(fast.playhead).toBeCloseTo(slow.playhead, 9);
	expect(choppy.playhead).toBeCloseTo(slow.playhead, 9);
	// Stage time is the playhead at 1×: eight frames of screen time, whichever way they were played.
	expect(slow.stageMs).toBeCloseTo(8 * frame, 6);
	expect(slow.stageMs).toBeCloseTo(slow.playhead / livePace, 9);
	expect(modemPose(fast.stageMs, false)).toBe(modemPose(slow.stageMs, false));
	// A paused floor is not advanced, so nothing read from the clock moves; a stalled frame plays at most a tenth of a second.
	const held = slow.stageMs;
	slow.advance(0, 1);
	expect(slow.stageMs).toBe(held);
	slow.advance(5000, 1);
	expect(slow.stageMs).toBeCloseTo(held + 100, 6);
});

it('finds one target under the pointer: a module by any cell it stands on, else its platform, else a cable', () => {
	const at = (type: string, col: number, row: number, direction: 'up' | 'right', config?: { length: number }) =>
		({ id: 'app/' + type, type, cell: { col, row }, direction, ...(config ? { config } : {}) });
	const floor = Floor.fromRecord({
		buildings: [
			{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
			// A Query on the far edge with its two return wells beside it, and a Router two cells long.
			{ id: 'app', type: 'nodejs', at: { u: 10, v: 6 }, size: { tiles: 6, depth: 4 },
				modules: [at('ethernet', 0, 3, 'up'), at('query', 2, 0, 'up'), at('router', 1, 2, 'right', { length: 2 })] },
		],
		cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }],
	});
	const app = floor.get('app') as Platform, cols = app.grid.cols;
	const over = (index: number) => {
		const p = app.cellPosition({ col: index % cols, row: Math.floor(index / cols) });
		return liveCamera.project({ u: p.u, v: p.v, z: app.def.deck!.rise });
	};
	for (const [id, count] of [['app/query', 3], ['app/router', 2], ['app/ethernet', 1]] as const) {
		const module = app.modules.find(m => m.id === id)!, tiles = moduleTiles(module);
		expect(tiles).toHaveLength(count);
		for (const tile of tiles) {
			expect(moduleOn(app, tile)).toBe(module);
			expect(targetAt(floor, over(tile), ['module', 'building'])).toEqual({ kind: 'module', platform: app, module });
		}
	}
	// An empty cell is the platform itself, and nothing at all to a tool that acts on modules only.
	const empty = 3 * cols + 3;
	expect(moduleOn(app, empty)).toBeUndefined();
	expect(targetAt(floor, over(empty), ['module', 'building'])).toEqual({ kind: 'building', building: app });
	expect(targetAt(floor, over(empty), ['module'])).toBeUndefined();
	// A cable is a target off the buildings, for a tool that wants one.
	const cable = floor.cables()[0], path = cablePath(cable.from, cable.to, cableSeats(cable)), mid = path[Math.floor(path.length / 2)];
	expect(targetAt(floor, { x: mid.x, y: mid.y - 4 }, ['module', 'building', 'cable'])).toEqual({ kind: 'cable', cable });
	expect(targetAt(floor, { x: mid.x, y: mid.y - 4 }, ['module', 'building'])).toBeUndefined();

	// On a stack of decks the modules are found on the top one, which stands higher on screen.
	app.settings.set('storeys', 3);
	const rise = storeyRise(app.storeys);
	expect(rise).toBe(2 * app.def.deck!.storey);
	for (const module of app.modules) for (const tile of moduleTiles(module)) {
		const p = over(tile);
		expect(targetAt(floor, { x: p.x, y: p.y - rise }, ['module', 'building'])).toEqual({ kind: 'module', platform: app, module });
	}
	// The front of the bottom deck still shows under the stack: there the pointer is on the platform, on no module.
	const front = over(app.modules.find(m => m.id === 'app/ethernet')!.cell.row * cols);
	expect(targetAt(floor, front, ['module', 'building'])).toEqual({ kind: 'building', building: app });
	expect(targetAt(floor, { x: front.x, y: front.y - rise - 3 * 64 }, ['module', 'building'])).toBeUndefined();
});
