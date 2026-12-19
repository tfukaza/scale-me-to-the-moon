import { cableSheet } from '../factory/ethernet-jack';
import { drawFiber, fiberColors } from '../pallet/fiber-material';
import { fabricBody, fabricPose, fabricSheet } from '../pallet/works/fiber-switches';
import { cabinetSheet, cabinet, cabinetRise, patchCords } from './fabric';
import { atOffset } from '../pallet/works/workshop-camera';
import { deckTileSheet, stampDeckTile } from '../factory/deck-sprites';
import { modem, modemArt, modemPose } from '../pallet/works/modem';
import { apron, base as craneBase, dock } from './orbital';
import {
	housing,
	paintTemplate,
	carriedCall,
	impression,
	readSlot,
	visibleRead,
	type Read,
	type Draft,
} from './template';
import { magazine, queueRefusalMs, tray, trayArt } from './tray';
import { cablePulse } from '../factory/cable-pulse';
import { beam, illuminate, endpoint, splitRuns, trunkGlassRise } from './cable-run';
import { fittingArt } from '../pallet/works/platform-art';
import { finArt, hostLift, signal, type FinLoad } from './fin-cargo';
import type { Drawings } from './contracts';
import { copyAt, saveTrip, tripAt, type LineStage, type LineTrip } from '../game/infrastructure/line-trip';
import { vaultArt } from '../pallet/vault';
import { registerVault, vaultRoofHeight } from '../pallet/vault-mounts';
import { drawArchive } from './archive';
import { halfTile, WorkshopCamera } from '../pallet/works/workshop-camera';
import { registration } from '../pallet/works/registration';
import {
	scaleHost,
	hostArt,
	windowArt,
	type MemoryPose,
	type ScaleHostPhase,
} from '../pallet/works/scale-host';
import { lineAt, type ServiceLine, type LineLeg, type LineState } from '../game/infrastructure/service-line';
import {
	source,
	foundations,
	database,
	replica,
	berth, cable, panel, trunk,
	width,
	height,
	ages,
	readProgram,
	key,
	cell,
	fits,
	role,
	rental,
	type Wiring,
} from './layout';

/** Screen ms for one free-running host cycle, normal and overloaded. */
export const hostCycle = 790;
export const overloadCycle = 410;

export const camera = new WorkshopCamera({ w: 0, h: 0 });
const tiles = Array.from({ length: width * height }, (_, id) => {
	const { x, y } = cell(id);
	return { id, at: { u: (x - 16) * berth, v: y * berth - 13, z: 0 }, footprint: { width: 2, depth: 2, height: 60 } };
});
export const feet = tiles.map((tile) => camera.pixel(tile.at));
const dockLead = [{ x: dock.x, y: dock.y - 5 }, { x: feet[source].x, y: feet[source].y - 5 }];
const deckOrder = camera.sprites(tiles).map(({ part }) => part.id);
const mounts = new Map(foundations.map(id =>
	[id, registerVault(camera, atOffset(tiles[id].at, -0.5, -0.5, 0))]));
const hardware = tiles.slice();
export const centres = feet.slice();
for (const id of foundations) {
	const at = atOffset(tiles[id].at, -0.5, -0.5, 0);
	hardware[id] = { id, at, footprint: { width: 3, depth: 3, height: vaultRoofHeight } };
	centres[id] = camera.pixel(at);
}
const order = camera.sprites(hardware).map(({ part }) => part.id);
const radius = (id: number) => mounts.has(id) ? 74 : 49;

export function aim(x: number, y: number, network: Wiring, inspect: boolean) {
	if (inspect) {
		if (Math.abs(x - dock.x) / 48 + Math.abs(y - dock.y + 8) / 36 <= 1) return source;
		if (Math.abs(x - dock.x + 72) < 36 && y > dock.y - 120 && y < dock.y - 23) return source;
		for (let n = order.length - 1; n >= 0; n--) {
			const id = order[n];
			if (network.plan[id] <= cable && network.plan[id] !== panel) continue;
			const p = centres[id];
			if (mounts.has(id)) {
				const dx = Math.abs(x - p.x);
				if (dx / 70 + Math.abs(y - p.y) / 39 < 1 ||
					(dx < 52 && y <= p.y && y > p.y - 111 + Math.max(0, dx - 26))) return id;
			}
			if (Math.abs(x - p.x) / 45 + Math.abs(y - p.y + 18) / 39 <= 1) return id;
		}
	}
	const point = camera.onPlane({ x, y }, 0);
	const u = Math.round(point.u / berth) + 16,
		v = Math.round((point.v + 13) / berth);
	return fits(u, v) ? key(u, v) : -1;
}
// Tint opaque metal on a separate sheet. A darkened housing still
// occludes any cable behind it. Never blend each of its joints independently.
function shadow(image: HTMLImageElement) {
	const sheet = document.createElement('canvas');
	sheet.width = image.width;
	sheet.height = image.height;
	const c = sheet.getContext('2d')!;
	c.drawImage(image, 0, 0);
	c.globalCompositeOperation = 'source-atop';
	c.fillStyle = '#0a192bc2';
	c.fillRect(0, 0, image.width, image.height);
	return sheet;
}
export async function loadArt() {
	const [trays, api, render, glass, sky, cargo, deck, crane, vault, fittings, panels, cabinets, cords, ...roof] = await Promise.all(
		[
			trayArt,
			hostArt.api,
			hostArt.render,
			windowArt,
			'/orbital-sky.webp',
			finArt,
			deckTileSheet,
			modemArt,
			vaultArt,
			fittingArt, fabricSheet, cabinetSheet, cableSheet,
			...housing,
		].map(async (path) => {
			const img = new Image();
			img.src = path;
			await img.decode();
			return img;
		}),
	);
	const program = Object.fromEntries(housing.map((sheet, i) => [sheet, roof[i]]));
	return {
		trays, panels, cabinets, cords,
		api,
		render,
		glass,
		sky,
		cargo,
		fittings,
		vault,
		program,
		deck,
		crane: modem(crane, camera, craneBase),
		plates: ages.map((age) =>
			[false, true].flatMap((clip) => [
				impression(program, false, age, clip),
				impression(program, true, age, clip),
			]),
		),
		dim: {
			panels: shadow(panels), cabinets: shadow(cabinets),
			glass: shadow(glass),
			api: shadow(api),
			render: shadow(render),
			vault: shadow(vault),
			trays: shadow(trays),
		},
	};
}
type Art = Awaited<ReturnType<typeof loadArt>>;
const layouts = new WeakMap<Wiring, ReturnType<typeof patchCords>>();
function leads(network: Wiring) {
	let cords = layouts.get(network);
	if (!cords) layouts.set(network, cords = patchCords(network, centres));
	return cords;
}

function section(c: CanvasRenderingContext2D, sheet: CanvasImageSource, network: Wiring, id: number) {
	const { x, y } = feet[id];
	const mask = network.ports[id];
	const row = network.parent[id] < 0 ? 16 : 0;
	tray(c, sheet, mask + row, x, y);
	// Each socket supplies half the length between it and the next.
	for (let i = 0; i < 4; i++) if (mask & (1 << i))
		for (let j = 1; j <= Math.floor((berth - (i < 2 ? 0 : 1)) / 2); j++)
			tray(c, sheet, (i % 2 ? 10 : 5) + row,
				x + j * (i === 0 || i === 3 ? 24 : -24), y + j * (i < 2 ? 14 : -14));
}

// The pitch leaves an aisle between neighbouring two-tile machines.
// Cache only the occupied rectangle, including the entire public adapter.
export function platform(network: Wiring, art: Art) {
	const sheet = document.createElement('canvas');
	let left = dock.x - 100, right = dock.x + 120, top = dock.y - 84, bottom = dock.y + 60;
	const ground = new Map<number, { u: number; v: number }>();
	const code = (u: number, v: number) => u * 256 + v;
	function bed(u: number, v: number) {
		ground.set(code(u, v), { u, v });
		const { x, y } = camera.pixel({ u: u + 0.5, v: v + 0.5, z: 0 });
		left = Math.min(left, x - 80);
		right = Math.max(right, x + 80);
		top = Math.min(top, y - 80);
		bottom = Math.max(bottom, y + 80);
	}
	const supported = new Set<number>();
	function support(u: number, v: number) {
		const lot = code(u, v);
		if (supported.has(lot)) return;
		supported.add(lot);
		for (let i = -berth / 2; i < berth / 2; i++)
			for (let j = -berth / 2; j < berth / 2; j++) bed(u + i, v + j);
	}
	for (const id of deckOrder) if (network.plan[id]) support(tiles[id].at.u, tiles[id].at.v);
	for (const at of apron) for (let u = -1; u <= 0; u++) bed(at.u + u, at.v);
	const cords = leads(network);
	for (const path of cords.leads.values()) for (let i = 0; i < path.length; i += 12) {
		const p = camera.onPlane(path[i], 8);
		support(berth * Math.round(p.u / berth), berth * Math.round((p.v + 13) / berth) - 13);
	}
	sheet.width = right - left;
	sheet.height = bottom - top;
	const c = sheet.getContext('2d')!;
	c.imageSmoothingEnabled = false;
	c.translate(-left, -top);
	for (const { u, v } of [...ground.values()].sort((a,b) => a.u + a.v - b.u - b.v)) {
		const p = camera.pixel({ u: u + 0.5, v: v + 0.5, z: 0 });
		const edge = Number(!ground.has(code(u + 1, v))) + 2 * Number(!ground.has(code(u, v + 1)));
		stampDeckTile(c, art.deck, u, v, edge, p.x, p.y - 14);
	}
	for (const id of deckOrder) if (trunk(network.plan[id])) section(c, art.trays, network, id);
	drawFiber(c, art.cords, dockLead, fiberColors[1]);
	cords.paint(c, art.cords);
	return { sheet, left, top };
}

export function traffic(network: Wiring, line: ServiceLine, drawings: Drawings) {
	const legs: LineLeg[] = line.legs;
	const cords = leads(network).leads;
	const lamps = new Uint8Array(network.plan.length);
	const states = line.frames[0].hosts.map((h) => ({ ...h }));
	const routes = new Map<number, number[]>();
	const pool: ReturnType<typeof beam>[] = [];
	const saves = line.saves.map((_, i) => saveTrip(line, i)!);
	// Index the few untraced saves by the socket that actually works on
	// them. Draw in its depth pass, behind any machines in the next row.
	const presses = new Map<number, { stage: LineStage; load: FinLoad }[]>();
	for (const save of saves) {
		const load = save.wanted !== undefined && drawings[save.wanted];
		if (!load) continue;
		for (const stage of save.stages) {
			if (stage.kind !== 'cpu' || !stage.host || mounts.has(Number(stage.host))) continue;
			const id = Number(stage.host);
			const lane = presses.get(id) ?? [];
			lane.push({ stage, load });
			presses.set(id, lane);
		}
	}
	function route(l: LineLeg) {
		const a = endpoint(l.from),
			b = endpoint(l.to);
		const key = a * feet.length + b;
		let path = routes.get(key);
		if (!path) routes.set(key, (path = network.path(a, b)));
		return path;
	}
	const forks = splitRuns(saves, route);
	let duration = 0,
		used = 0;
	for (const l of legs) duration = Math.max(duration, l.end - l.start);
	function collect(now: number, pose: number, trip?: LineTrip, shared?: LineLeg) {
		used = 0;
		lamps.fill(0);
		let low = 0,
			high = legs.length;
		while (low < high) {
			const i = (low + high) >>> 1;
			if (legs[i].start < now - duration) low = i + 1;
			else high = i;
		}

		for (let i = low; i < legs.length; i++) {
			const l = legs[i];
			if (l.start > now) break;
			if ((trip && trip.id !== l.id && trip.copy?.id !== l.id && l !== shared) || l.end <= now) continue;
			const path = route(l);
			if (path.length < 2) continue;
			const ray = pool[used] ?? (pool[used] = beam());
			used++;
			const load = l.payload !== undefined ? drawings[l.payload] : undefined;
			ray.color = signal[load ?? (l.reply && l.write ? 'receipt' : 'request')];
			illuminate(ray, feet, network.ports, path, l, now, forks.get(l) ?? 0, pose, cords);
			const head = ray.pixels[ray.front];
			if (!head.raised && !head.hidden) for (const id of path) if (network.plan[id] === panel) {
				// Only the panel over the head of this leg can open its shutters.
				const p = feet[id];
				const distance = Math.abs(head.x - p.x) / (4 * halfTile.x) +
					Math.abs(head.y + trunkGlassRise - p.y) / (4 * halfTile.y);
				lamps[id] = Math.max(lamps[id], fabricPose(distance));
			}
		}
	}
	function shine(c: CanvasRenderingContext2D, selected: boolean, raised: boolean) {
		for (let i = 0; i < used; i++) {
			const ray = pool[i];
			if (raised && !ray.orbital) continue;
			cablePulse(
				c,
				ray.pixels,
				ray.front,
				false,
				ray.color,
				raised ? 'orbital' : selected ? 'follow' : 'single',
			);
		}
	}
	return { collect, shine, lamps, states, line, drawings, presses, program: readProgram(network.plan) };
}
export type CameraPosition = { x: number; y: number; unit: number };
export interface Scene {
	network: Wiring;
	art: Art;
	base: ReturnType<typeof platform>;

	loads?: ReturnType<typeof traffic>;
	position: CameraPosition;
	cursor: number;
	selected: number;
	editor?: { live?: LineState; host: number; read?: Read; draft: Draft; seat: { x: number; y: number } };
	time: number;
	reduced: boolean;
	slow?: boolean;
	trip?: LineTrip;
	owner?: LineTrip;
	contact?: Float64Array;
	ghost?: { wiring: Wiring; plan: readonly number[]; change: Set<number> };
}
function phase(state: LineState | undefined, connected: boolean, elastic: boolean): ScaleHostPhase {
	if (!connected) return 'offline';
	if (!state) return elastic ? 'empty' : 'warm';
	return state.phase === 'idle' ? 'empty' : state.phase;
}
// A live copy is visible until its own expiry, even if another
// fill is on the wire. Only a completed fill gives the window its hue.
function windowPose(h: LineState | undefined, drawings?: Drawings, clip = false): MemoryPose | undefined {
	if (!h) return;
	if (h.copy) return drawings?.[h.copy.version] ?? 'loaded';
	if (h.waiting) return 'sharing';
	if (!h.memory) return clip ? 'open' : undefined;
	if (h.fetching) return 'fetching';
	return h.memory === 'expired' ? 'expired' : 'cold';
}
export function draw(c: CanvasRenderingContext2D, scene: Scene) {
	const { network, art, base, loads, position, cursor, selected, time, reduced, ghost } = scene;
	const middleX = Math.round(c.canvas.width / 2) + position.x,
		middleY = Math.round(c.canvas.height / 2) + position.y;
	c.imageSmoothingEnabled = false;
	c.fillStyle = '#101820';
	c.fillRect(0, 0, c.canvas.width, c.canvas.height);
	for (let y = 0; y < c.canvas.height; y += art.sky.height)
		for (let x = 0; x < c.canvas.width; x += art.sky.width) c.drawImage(art.sky, x, y);
	c.save();
	c.translate(middleX, middleY);
	art.crane.drop(c, 0, 0, modemPose(time, reduced));
	c.drawImage(base.sheet, base.left, base.top);
	if (selected >= 0) leads(network).paint(c, art.cords, undefined, selected);
	if (selected === source) drawFiber(c, art.cords, dockLead, fiberColors[1], 'fiber', 'ready');
	const editor = scene.editor;
	if (editor) {
		const { draft, seat, read, live } = editor;
		const item = live?.copy
			? loads?.drawings[live.copy.version]
			: read?.source === 'memory'
				? read.version !== undefined
					? loads?.drawings[read.version]
					: undefined
				: 'request';
		const paired = !!draft.routes[draft.service].fallback;
		registration(c, seat.x, seat.y - 6, 126, 'available');
		paintTemplate(
			c,
			art.program,
			seat.x,
			seat.y,
			paired,
			read?.source === 'memory' || read?.source === 'shared' || (!read && live?.fetching)
				? undefined
				: draft.bay,
			draft.routes[draft.service].maxAgeMs,
			live?.copy && item
				? { slot: 2, image: art.cargo, cargo: item }
				: read && item
					? { slot: readSlot(draft.routes[draft.service], read), image: art.cargo, cargo: item }
					: undefined,
			draft.routes[draft.service].coalesce,
			!!live?.waiting,
			live?.fetchSource
				? {
						slot: live.fetchSource === draft.routes[draft.service].first ? 0 : 1,
						other: live.fetchSource === 'db' && !!live.replicaFetching,
						image: art.cargo,
					}
				: undefined,
		);
	}
	const stage = scene.trip && tripAt(scene.trip, time);
	const copy = scene.trip && copyAt(scene.trip, time);
	// Keep the waiting ticket on its Pod. Only the original SQL call
	// can light the shared link. Never replay the other crew’s reply.
	const joined = stage?.kind === 'wait' && scene.owner ? tripAt(scene.owner, time) : undefined;
	const shared = joined?.role === 'db' || joined?.role === 'replica' ? joined : undefined;
	loads?.collect(time, modemPose(time, reduced), scene.trip, shared?.leg);
	// The light is inside the glass. Housings in front occlude the lower
	// section. The exposed orbital lead has its own visibility mask.
	if (scene.contact)
		for (const id of order) {
			if (!network.ports[id] || scene.contact[id] <= time) continue;
			section(c, art.dim.trays, network, id);
		}
	loads?.shine(c, !!scene.trip, false);
	art.crane.paint(c, time, reduced, Infinity, Infinity);
	loads?.shine(c, !!scene.trip, true);
	// Floor markings stay on the deck. A selection must never cross
	// either the moving fork or a drawing still on its shelf.
	if (stage && scene.trip) {
		const read = visibleRead(scene.trip, time);
		// A discovery failure never leaves its caller. There is no
		// delivery at the public dock and no fabricated hop to a reader.
		const noReader = stage.kind === 'unavailable' && !stage.host && read;
		const host = stage.host ? Number(stage.host) : noReader ? Number(noReader.host) : source;
		if (stage.kind !== 'flight')
			registration(
				c,
				(host === source ? dock : centres[host]).x,
				(host === source ? dock : centres[host]).y,
				radius(host),
				noReader || stage.kind === 'incorrect' || stage.kind === 'refused' || stage.kind === 'deadline'
					? 'remove'
					: 'selected',
			);
		if (copy && copy.host && copy.kind !== 'flight') {
			const p = centres[Number(copy.host)];
			const applying = copy.kind === 'cpu' || copy.kind === 'queue';
			registration(c, p.x, p.y, radius(Number(copy.host)), applying ? 'hover' : copy.kind === 'apply' ? 'available' : 'remove');
		}
	} else if (cursor >= 0)
		registration(
			c,
			(cursor === source ? dock : centres[cursor]).x,
			(cursor === source ? dock : centres[cursor]).y,
			radius(cursor),
			'selected',
		);
	for (const id of order) {
		const { x, y } = centres[id];
		if (
			x + middleX < -100 ||
			y + middleY < -44 ||
			x + middleX > c.canvas.width + 80 ||
			(id !== source && y + middleY > c.canvas.height + 115)
		)
			continue;
		const n = network.plan[id];
		const shade = scene.contact && scene.contact[id] > time;
		const atlas = shade ? art.dim : art;
		if (n === panel) {
			const stroke = loads?.lamps[id] ?? 0;
			const sheet = network.parent[id] < 0 ? art.dim.panels : atlas.panels;
			fabricBody(c, sheet, x, y, reduced && stroke ? 3 : stroke);
		}
		if (n > cable) {
			const index = network.index[id];
			const selected = id === replica && copy ? copy : shared ?? stage;
			const focus = selected?.kind === 'cpu' && selected.index === index ? selected.serviceSlot : undefined;
			const h = loads && index >= 0 ? lineAt(loads.line, index, time, loads.states[index], focus) : undefined;
			const f = phase(h, index >= 0, rental(n) !== 'warm');
			const t =
				f === 'warming' || f === 'starting'
					? (h?.progress ?? 0)
					: scene.slow && h?.active
						? h.progress
						: (time / (f === 'overload' ? overloadCycle : hostCycle) + id * 0.29) % 1;
			const part = role(n);
			const archive = part === 'db' || part === 'replica';
			if (index < 0) registration(c, x, y, radius(id), 'remove');
			if (archive) {
				const down = h?.phase === 'offline' || index < 0;
				if (h?.phase === 'starting') c.globalAlpha *= 0.5 + 0.2 * h.progress;
				else if (h?.phase === 'warming') c.globalAlpha *= 0.7 + 0.3 * h.progress;
				const dark = down || !!shade;
				drawArchive(
					c, down ? art.dim.vault : atlas.vault, art.cargo, mounts.get(id)!.pivot,
					part === 'replica', !!h?.active, !!h?.write, h?.progress ?? 0, reduced,
					h?.storedRevision !== undefined ? loads?.drawings[h.storedRevision] : undefined,
					h?.forkRevision !== undefined ? loads?.drawings[h.forkRevision] : undefined,
					focus !== undefined, dark,
					down ? 0 : h?.queue, !down && time - (h?.lastRefusalAt ?? -Infinity) < queueRefusalMs,
				);
				c.globalAlpha = 1;
			} else {
				cabinet(c, atlas.cabinets, x, y, part === 'render');
				scaleHost(
					c,
					atlas[part],
					x,
					y - cabinetRise,
					f,
					rental(n) === 'reserved',
					t,
					reduced,
					part,
					atlas.glass,
					windowPose(h, loads?.drawings, loads?.program[part].coalesce),
				);
				// A queue is visible on the mechanical gauge. A shared read
				// closes its clip. Only CPU work opens the host itself.
				if (loads && scene.trip && stage?.kind === 'cpu' && stage.index === index) {
					const trip = scene.trip;
					const load = trip.mode === 'save' && trip.wanted !== undefined ? loads.drawings[trip.wanted] : undefined;
					onMachine(c, art, stage, time, load ?? 'request', reduced, part === 'render', true);
				} else if (loads && !scene.trip) {
					const visits = loads.presses.get(id);
					if (visits) for (const visit of visits)
						onMachine(c, art, visit.stage, time, visit.load, reduced, part === 'render', false);
				}
			}
			if (
				editor &&
				part === editor.draft.service &&
				h &&
				(h.phase === 'ready' || h.phase === 'busy' || h.phase === 'overload')
			) {
				// A blueprint preview is not a packet. Only occupied sockets
				// can display a stamped copy. Empty and booting hosts stay bare.
				registration(c, x, y, 23, Number(editor.read?.host ?? editor.host) === id ? 'selected' : 'available');
				c.drawImage(
					art.plates[ages.indexOf(editor.draft.routes[editor.draft.service].maxAgeMs)][
						Number(!!editor.draft.routes[part].fallback) + 2 * Number(!!editor.draft.routes[part].coalesce)
					],
					x - 16,
					y - cabinetRise - 43,
				);
			}
			if (h && !archive) {
				const port = feet[id];
				magazine(c, atlas.trays, port.x, port.y - cabinetRise, h.queue, time - (h.lastRefusalAt ?? -Infinity), reduced);
			}
			c.globalAlpha = 1;
		}
	}
	if (ghost && ghost.change.size) {
		for (const id of ghost.change) if (ghost.plan[id] > cable) {
			leads(ghost.wiring).paint(c, art.cords, ghost.change);
			break;
		}
		for (const id of ghost.change) {
			const { x, y } = feet[id];
			const n = ghost.plan[id];
			c.globalAlpha = 0.78;
			if (n > cable) {
				cabinet(c, art.cabinets, x, y, role(n) === 'render');
				scaleHost(
					c,
					art[role(n) === 'api' ? 'api' : 'render'],
					x,
					y - cabinetRise,
					'ready',
					rental(n) === 'reserved',
					0,
					true,
				);
			}
			if (trunk(n)) section(c, art.trays, ghost.wiring, id);
			if (n === panel) fabricBody(c, art.panels, x, y, 0);
			c.globalAlpha = 1;
			registration(c, x, y, n === cable ? 23 : 49, n ? 'available' : 'remove');
		}
	}
	c.restore();
	if (editor?.draft.carrying)
		carriedCall(c, art.program, editor.draft.carrying, editor.draft.bay === 'fallback');
}

// No package at either end of a flight. The shutters close within
// the service reservation, even when a reply immediately follows it.
function onMachine(
	c: CanvasRenderingContext2D, art: Art, stage: LineStage, time: number, load: FinLoad,
	reduced: boolean, renderer: boolean, selected: boolean,
) {
	if (time < stage.at || time >= stage.end) return;
	const duration = (stage.serviceUntil ?? stage.end) - stage.at;
	const p = centres[Number(stage.host)];
	if (p && duration > 0)
		hostLift(c, art.fittings, art.cargo, p.x, p.y - cabinetRise, renderer, load, reduced ? 0.5 : (time - stage.at) / duration, selected);
}
