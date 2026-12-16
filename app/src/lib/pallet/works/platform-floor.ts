import { chamberPoint, seatsAt, type ChamberSeats } from './chamber-mounts';
import type { ChamberTarget } from './chamber-targets';
export { chamberPoint } from './chamber-mounts';
import { registration } from './registration';
import { cableCurve, cableSheet, drawCable } from '../../factory/ethernet-jack';
import type { Point } from '../../game/polyline';
import { cargoArt } from '../cargo';
import { printTicket, receiptArt } from '../receipt-art';
import { cargoSheet } from '../cargo-colors';
import { cableSamples } from '../fiber';
import { cargoPosition, visibleSlips, type Bay, type ModuleFrame } from './module-trace';
import { inletRise, silhouette, slip } from './module-cargo';
import { isDispatch, platformMount as mount, tierRise, toolAt, type Platform } from './platform';
import { shadedTier, tierSupport } from './tier-shadow';
import { deckTiles, type MountRoute } from './placement';
import { fittings, fittingPose, type Fittings } from './module-fittings';
import type { OrderCard } from './types';
import {
	chamberArt,
	type chambers,
	couplingArt,
	supportArt,
	fittingArt,
	paintChamber,
	paintPlatform,
	platformArt,
	type PlatformRoute,
} from './platform-art';

type Pen = CanvasRenderingContext2D;

// The two print heads have different stops. Expose the same native ticket
// above either roller, without squeezing its artwork to fit the stroke.
const ticketLift = [0, 4, 10, 15, 12, 5];
const compactLift = [0, 3, 7, 10, 8, 4];

export type MountMark = 'selected' | 'hover' | 'available' | undefined;
export interface PlacementPreview {
	readonly marks: ReadonlyMap<number, readonly MountMark[]>;
	readonly routes?: ReadonlyMap<number, readonly (MountRoute | undefined)[]>;
	readonly pins?: readonly number[];
}

// Stencil the empty lip of the plate. Twin strokes follow the two
// independent lanes. A single arrow crosses the joint toward the front.
function routeMark(c: Pen, x: number, y: number, tile: number, route: MountRoute, color: string, seam?: Point) {
	const split = route === 'independent';
	const right = split ? tile === 1 : route === 'from-right' || route === 'to-front-right';
	const sign = right ? -1 : 1;
	// Keep vacant crosses clear. Once a pair is previewed, center one
	// arrow on the same joint the payload will actually cross.
	const reach = seam ? 6 : tile === 2 ? -17 : 21;
	const length = seam || split || tile === 2 ? 12 : 10;
	const tipX = (seam?.x ?? x) + sign * reach;
	const tipY = (seam?.y ?? y) + Math.round((7 * reach) / 12);
	for (let rim = 1; rim >= 0; rim--) {
		c.fillStyle = rim ? '#10202b' : color;
		const size = 3 + 2 * rim;
		const offset = 1 + rim;
		for (let n = 0; n <= length; n++) {
			const d = Math.round((n * 7) / 12);
			if (split) {
				c.fillRect(x + sign * (n - 22) - offset, y + 4 + d - offset, size, size);
				c.fillRect(x + sign * (n - 28) - offset, y + 8 + d - offset, size, size);
			} else {
				const px = tipX - sign * n - offset;
				const py = tipY - d - offset;
				c.fillRect(px, py, size, size);
				c.fillRect(px, tipY - Math.round(n / 7) - offset, size, size);
				c.fillRect(tipX - sign * Math.round(n / 4) - offset, py, size, size);
			}
		}
	}
}

// The two fixed, independent request lanes on the introductory platform.
export function replyPath(x: number, y: number, side: number) {
	return [
		{ x: x + mount.spacing * side, y: y + mount.output },
		{ x: x + 12 * side, y: y + 18 },
	];
}

function load(c: Pen, img: CanvasImageSource, column: number, p: Point, rise = 0) {
	const full = column >= 3;
	const sx = (full ? column - 3 : column) * 44,
		sy = full ? 224 : 296;
	const x = p.x - 22,
		y = p.y - (full ? 28 : 24) - rise;
	if (rise >= 0) return c.drawImage(img, sx, sy, 44, 36, x, y, 44, 36);
	// Below the contact plane the near edge of the well occludes the load.
	// Crop to the two 7:12 slopes, in whole pixels even at fractional DPR.
	// A revised seal rises three rows above the original carton.
	const radius = full ? 12 : 9;
	if (rise <= -silhouette(column)) return;
	for (let i = -radius; i < radius; i++) {
		const lip = p.y + (full ? 7 : 5) - Math.round((Math.abs(i + 0.5) * 7) / 12);
		const h = lip - y;
		c.drawImage(img, sx + 22 + i, sy, 1, h, p.x + i, y, 1, h);
	}
}

function drawLoad(
	c: Pen,
	payloads: CanvasImageSource,
	point: Point,
	cargo: NonNullable<ModuleFrame['sockets'][number]['cargo']>,
	screen: number,
	position: number,
	reduced: boolean,
) {
	let depth = Math.max(0, (cargo.fromStack ? position : Math.abs(position)) - 16) / 8;
	const packing = cargo.packing && cargo.column >= 3 && !reduced;
	if (packing) depth = Math.max(0, (cargo.end - screen) / (cargo.end - cargo.start));
	const inset = Math.round(depth * silhouette(cargo.column));
	if (packing && inset) load(c, payloads, cargo.column % 3, point);
	load(c, payloads, cargo.column, point, -inset);
}

// Nested request carriers expose three pixels of rim each. Feed them
// bottom first into the rear socket. Only the top ticket is exposed.
function feedSlips(
	c: Pen,
	payloads: CanvasImageSource,
	point: Point,
	{ count, columns, arrived, feed, lifts }: NonNullable<Bay['inlet']>,
	screen: number,
	reduced: boolean,
) {
	// Staggered visitors rise behind the previous slip instead of
	// restarting a shared stack when a fresh ticket reaches the lip.
	if (lifts) {
		let base = 0;
		for (let n = columns.length - 1; n >= 0; n--) {
			const i = (count - 1 - n) % visibleSlips;
			const { start, end } = lifts[i];
			const ramp = Math.min(100, (end - start) / 3);
			const lift = reduced || !ramp ? 1 : Math.max(0, Math.min(1, (screen - start) / ramp, (end - screen) / ramp));
			const height = silhouette(columns[i]);
			load(c, payloads, columns[i], point, Math.round((height + base) * lift) - height);
			base += 3 * lift;
		}
		return;
	}
	const progress = feed && !reduced && feed.end > feed.start
		? Math.max(0, Math.min(1, (screen - feed.start) / (feed.end - feed.start)))
		: 0;
	// A lone slip has no stack behind it. Lift it fully through the lip
	// before drawing it back in, within this same CPU reservation.
	if (count === 1 && feed?.start === arrived) {
		const column = columns[0];
		const lift = reduced ? 1 : Math.min(1, progress * 3, (1 - progress) * 3);
		load(c, payloads, column, point, Math.round((lift - 1) * silhouette(column)));
		return;
	}
	const depth = Math.min(visibleSlips, count - progress);
	const pitch = 3;
	// Lift the stack as a unit through the lip, then draw the last two
	// carriers below it together. No extra time after CPU release.
	const raised = reduced ? 1 : Math.max(0, Math.min(1, (screen - arrived) / 100));
	const height = Math.round((depth * pitch + Math.min(9, depth * 5)) * raised);
	for (let n = columns.length - 1; n >= 0; n--) {
		const column = columns[(count - 1 - n) % visibleSlips];
		load(c, payloads, column, point, height - n * pitch - silhouette(column));
	}
}

// Optical routing can send a whole wave in one hop. The two inputs
// are independent. A and B indicate destinations, never cloned copies.
function routeSlips(c: Pen, img: CanvasImageSource, path: Point[], bay: Bay, screen: number, reduced: boolean) {
	const { motor, parcels } = bay;
	if (!motor || !parcels.length || motor.end <= motor.start) return;
	const t = reduced ? 0.5 : Math.min(1, Math.max(0, (screen - motor.start) / (motor.end - motor.start)));
	const u = Math.round(48 * t) - 24;
	const p = path[16 + Math.max(-16, Math.min(16, u))];
	const pitch = 4;
	const height = silhouette(parcels[0]) + (parcels.length - 1) * pitch;
	const sink = Math.round((Math.max(0, Math.abs(u) - 16) * height) / 8);
	for (let i = 0; i < parcels.length; i++) load(c, img, parcels[i], p, i * pitch - sink);
}

function equalizer(
	c: Pen, img: CanvasImageSource, x: number, y: number,
	host: ModuleFrame['hosts'][number], screen: number, reduced: boolean,
) {
	const { relay, blueprintRefused, packageRefused } = host;
	let pose = 0;
	if (relay?.blocked) pose = 11;
	else if (relay && relay.end > relay.start) {
		const t = reduced ? 0.5 : Math.min(1, Math.max(0, (screen - relay.start) / (relay.end - relay.start)));
		pose = Math.round(10 * Math.sin(Math.PI * t));
	}
	c.drawImage(img, (pose % 4) * 104, 1504 + Math.floor(pose / 4) * 80, 104, 80, x - 52, y - 52, 104, 80);
	if (!blueprintRefused && !packageRefused) return;
	// Each piston travels one native pixel per stroke pose. Take a half
	// shutter from the tripped cell, keeping both lift rods unobstructed.
	const top = y - 29 - (pose === 11 ? 0 : pose);
	for (let side = 0; side < 2; side++) {
		if (!(side ? packageRefused : blueprintRefused)) continue;
		const dx = side ? 0 : -12;
		c.drawImage(img, 364 + dx, 1687, 12, 6, x + dx, top, 12, 6);
		c.fillStyle = '#ff816e';
		c.fillRect(x + dx + 2, top + 1, 8, 2);
	}
}

function paintFitting(c: Pen, img: HTMLImageElement, x: number, y: number, axisZ: boolean, id: number, hit?: ChamberTarget) {
	const sx = (id % 16) * 72, sy = ((axisZ ? 2 : 0) + Math.floor(id / 16)) * 56;
	hit?.fitting.at(img, sx, sy, 72, 56, -36, -32);
	c.drawImage(
		img,
		sx,
		sy,
		72,
		56,
		x - 36,
		y - 32,
		72,
		56,
	);
}
function thickness(column: number) {
	return column >= 3 ? 11 : 7;
}
function lane(frame: ModuleFrame, index: number, lower: boolean) {
	const bay = frame.sockets[index];
	return lower ? bay.lower! : bay;
}
export const outputOffset = (i: number) => i ? 24 : -24;
export const outletHeight = 17;

export function platformFloor(
	c: Pen,
	all: Record<string, HTMLImageElement>,
	{ x, y }: Point,
	host: Platform,
	pins: readonly number[],
	card: OrderCard,
	seats = seatsAt({ x, y }),
	targets?: readonly ChamberTarget[],
) {
	const { pad, bays, gate, secondary } = host;
	const img = all[platformArt];
	const direction = (frame: ModuleFrame, i: number): PlatformRoute => {
		const b = bays[i];
		if (!b.module.outputs) return 'unwired';
		const [a, other] = b.module.outputs;
		const live = frame.sockets[b.index].destinations;
		if (live.length) return live.includes(a) ? (live.includes(other) ? 'both' : 'a') : 'b';
		if (b.module.input === 'stamp-cpu') return pins[secondary] ? 'both' : 'a';
		const mode = pins[b.index];
		return mode === 0 ? 'a' : mode === 1 ? 'b' : mode === 2 ? 'both' : 'unwired';
	};
	if (bays[0].patch < 0) {
		const dispatch = isDispatch(bays[0].module.input);
		const tools = bays.map((b) => toolAt(b, pins[b.index]));
		const beds = tools.map((tool, i) => {
			if (tool === 'empty') return;
			const { x: cx, y: cy } = seats[i].position;
			// Echo has two arrow plates on its exposed face. Both tools
			// face the same way. Their load crosses only the short bypass.
			const path = Array.from({ length: 33 }, (_, k) => tool === 'echo'
				? chamberPoint(cx - 10, cy + 8, false, Math.round((k - 16) * 0.625))
				: seats[i].point(i === 1, k - 16));
			return { tool, cx, cy, path };
		});
		const payloads = cargoSheet(all[cargoArt]);
		const paths = gate >= 0 ? [-1, 1].map((side) => replyPath(x, y, side)) : [];
		const cores = paths.map((path) => cableSamples(cableCurve(path)));
		return (frame: ModuleFrame, reduced: boolean, preview: PlacementPreview | undefined, screen: number) => {
			const state = frame.hosts[pad];
			const left = frame.sockets[bays[0].index], right = frame.sockets[bays[1].index];
			const a = left.phase, b = right.phase;
			// An Echo uses the return path without producing a receipt.
			const echo = left.reply?.echo || right.reply?.echo;
			const reply = gate >= 0 ? (pins[gate] ? (echo ? 0 : frame.sockets[gate].phase) : -1) : state.returnPhase;
			if (dispatch) {
				c.drawImage(img, 0, 1088, 256, 160, x - 128, y - 101, 256, 160);
				c.drawImage(img, 416, 1504, 64, 64, x - 32, y - 109, 64, 64);
			} else paintPlatform(
				c,
				img,
				x,
				y,
				beds[0] && tools[0] !== 'echo' ? 'empty' : tools[0],
				beds[1] && tools[1] !== 'echo' ? 'empty' : tools[1],
				reduced && a ? 2 : a,
				reduced && b ? 2 : b,
				reduced && reply > 0 ? 2 : reply,
				state.offline,
				direction(frame, 0),
				direction(frame, 1),
			);
			// Both lanes share the open machinery of an expandable bank.
			// Keep their separate reply jacks in front of the near cheeks.
			for (let pass = 0; pass < 2; pass++) {
				for (let i = 0; i < beds.length; i++) {
					const bed = beds[i];
					if (!bed || bed.tool === 'echo') continue;
					const index = bays[i].index;
					const { phase, motor } = frame.sockets[index];
					const route = !dispatch ? 'unwired' : pins[index] === 0 ? 'solo'
						: pins[index] === 1 ? 'soloB' : direction(frame, i);
					paintChamber(
						c, all[chamberArt], bed.cx, bed.cy, i === 1, bed.tool,
						state.offline ? 6 : reduced && phase ? 2 : phase,
						route, pass === 1, screen, reduced ? undefined : motor,
					);
				}
				if (pass || state.offline) continue;
				for (let i = 0; i < beds.length; i++) {
					const bed = beds[i];
					if (!bed) continue;
					const bay = frame.sockets[bays[i].index];
					if (dispatch) {
						routeSlips(c, payloads, bed.path, bay, screen, reduced);
						continue;
					}
					const cargo = bay.cargo;
					if (!cargo) continue;
					const position = reduced ? 0 : 48 * cargoPosition(cargo, screen);
					const point = bed.path[16 + Math.round(Math.min(16, Math.max(-16, position)))];
					drawLoad(c, payloads, point, cargo, screen, position, reduced);
				}
			}
			const marks = preview?.marks.get(pad);
			for (let i = 0; i < bays.length; i++) {
				const socket = frame.sockets[bays[i].index];
				const failed = state.refused || (socket.blocked && !socket.interlock);
				const mark = marks?.[i] ?? (failed ? 'remove' : undefined);
				if (mark) registration(c, seats[i].cross.x, seats[i].cross.y, 43, mark);
			}
			if (marks?.[2] && gate >= 0) registration(c, x, y + mount.reply, 22, marks[2]);
			if (dispatch) {
				equalizer(c, img, x, seats[2].position.y, state, screen, reduced);
				return;
			}
			for (let i = 0; i < bays.length; i++) {
				const lock = !state.offline && frame.sockets[bays[i].index].interlock;
				const jack = x + outputOffset(i), center = y - outletHeight;
				if (lock) c.drawImage(img, 256 + i * 24, 116, 24, 24, jack - 12, center - 12, 24, 24);
				else c.drawImage(img, 256 + i * 20, 96, 20, 20, jack - 10, center - 10, 20, 20);
			}
			for (let i = 0; i < paths.length; i++) {
				const current = frame.sockets[bays[i].index];
				const leg = current.reply;
				drawCable(c, all[cableSheet], paths[i], leg?.echo ? '#ffb5a5' : leg ? '#cef8e6' : '#90b5d2');
				// The local lead indicates which socket is driving the printer.
				// Only the outbound fiber carries a moving message to the dock.
				if (leg) {
					c.fillStyle = leg.echo ? '#ff816e' : '#8adfc0';
					const core = cores[i];
					for (let j = 1; j < core.length - 1; j++) c.fillRect(core[j].x, core[j].y, 2, 2);
				}
			}
			if (!state.offline && reply > 0) {
				printTicket(c, all[receiptArt], x, y + mount.reply - 8, ticketLift[reduced ? 2 : reply]);
			}
		};
	}

	// Project the same saved CPU positions used for input. A preview has
	// no traffic of its own and never modifies the measured frame.
	const stacked = host.scale >= 0 && !!pins[host.scale];
	const arrange = (settings: readonly number[]) => {
		const tiles = deckTiles(host, settings);
		const sockets = tiles.map((bay, tile) => {
			if (!bay) return;
			const tool = toolAt(bay, settings[bay.index]);
			if (tool === 'empty' || tool === 'store' || tool === 'echo') return;
			const axisZ =
				tile === 1 || (tile === 2 && !!tiles[1] && toolAt(tiles[1], settings[tiles[1].index]) !== 'empty');
			const { x: cx, y: cy } = seats[tile].position;
			const path = seats[tile].path(axisZ);
			const ports = fittings(
				card,
				host,
				bay,
				tool,
				settings,
				tile === 2 && tiles.some((b, i) => i !== 2 && b && toolAt(b, settings[b.index]) !== 'empty'),
			);
			return { tool, bay, axisZ, x: cx, y: cy, path, ports, route: bay === bays[0] ? 0 : 1 } as const;
		});
		return sockets;
	};
	return deckPainter(c, all, { x, y }, pad, stacked, bays, arrange(pins), direction, pins, arrange, false, seats, targets);
}

export interface Well {
	readonly tool: keyof typeof chambers;
	readonly bay: { index: number };
	readonly axisZ: boolean;
	readonly x: number;
	readonly y: number;
	readonly path: Point[];
	readonly ports: Fittings;
	readonly route: number;
}
type Layout = readonly (Well | undefined)[];

// The same registered layers serve an editable chain or a bank of
// parallel copies. Only the top layout receives placement cues.
export function deckPainter(
	target: Pen,
	all: Record<string, HTMLImageElement>,
	{ x, y }: Point,
	pad: number,
	stacked: boolean,
	bays: readonly { index: number; patch?: number }[],
	installed: Layout,
	direction: (frame: ModuleFrame, i: number) => PlatformRoute,
	pins?: readonly number[],
	arrange?: (settings: readonly number[]) => Layout,
	sealSpare = false,
	seats: ChamberSeats = seatsAt({ x, y }),
	targets?: readonly ChamberTarget[],
) {
	const img = all[platformArt];
	const shade = stacked ? shadedTier(img, x, y) : undefined;
	const returnPaths = [-1, 1].map(side => Array.from({ length: 13 }, (_, i) => ({
		x: x + side * (12 + i), y: y - 6 - Math.round((12 + i) * 7 / 12),
	})));
	const payloads = cargoSheet(all[cargoArt]);
	let last: PlacementPreview | undefined;
	let ghost: Layout | undefined;
	return (frame: ModuleFrame, reduced: boolean, preview: PlacementPreview | undefined, screen: number) => {
		if (preview !== last) {
			last = preview;
			const next = preview?.pins;
			ghost = undefined;
			if (next && pins && arrange) {
				const moved = bays.some(
					(b) => next[b.index] !== pins[b.index] || (b.patch !== undefined && next[b.patch] !== pins[b.patch]),
				);
				if (moved) ghost = arrange(next);
			}
		}
		const sockets = ghost ?? installed;
		const state = frame.hosts[pad];
		const offline = state.offline && !ghost;
		const head = sockets[0] ?? sockets[1];
		const tail = sockets[2];
		for (let level = stacked ? 1 : 0; level >= 0; level--) {
			const lower = level === 1;
			const c = lower && shade ? shade.begin() : target;
			const alpha = c.globalAlpha;
			// The floor base and fiber anchors remain fixed. Translate only the
			// duplicate machinery, always by a whole number of native pixels.
			if (stacked && !lower) {
				c.save();
				c.translate(0, -tierRise);
			}
			// A parallel CPU bank returns data to a common ground-floor
			// printer. An editable chain keeps its third socket instead.
			const guides = !offline && (lower || !stacked) && state.returns;
			if (guides) c.drawImage(img, 256, 1744, 224, 160, x - 112, y - 101, 224, 160);
			else c.drawImage(img, 0, offline ? 1248 : 1088, 256, 160, x - 128, y - 101, 256, 160);
			// The event loop follows this deck's measured motor strokes.
			// Neither a queued load nor a parked probe engages the head.
			const stroke = state.readerPhase ??
				(lane(frame, bays[0].index, lower).phase || lane(frame, bays[1].index, lower).phase);
			const spindle = offline ? 6 : ghost ? 0 : reduced && stroke ? 3 : stroke;
			c.drawImage(
				img,
				256 + (spindle % 3) * 64,
				1184 + Math.floor(spindle / 3) * 64,
				64,
				64,
				x - 32,
				y - 109,
				64,
				64,
			);
			if (offline) c.drawImage(img, 304, 96, 48, 48, x - 24, y - 98, 48, 48);
			const support = all[supportArt];
			if (lower) tierSupport(c, support, x, y, offline, false);
			// Capacity banks fill in order. Only the next usable well has a cross.
			if (lower || !arrange)
				for (let i = 0; i < sockets.length; i++)
					if (!sockets[i] && !(guides && i === 2) && (lower || i === 2 || (i === 1 && (sealSpare || !sockets[0]))))
						paintFitting(c, all[fittingArt], seats[i].position.x, seats[i].position.y, false, offline ? 31 : 30);
			// A ghost must not capture the pointer that produced it. The
			// duplicated lower machinery is never an editing surface.
			const hits = lower || ghost ? undefined : targets;
			if (hits && !(head && tail)) {
				hits[2].joint[0].clear();
				hits[2].joint[1].clear();
			}
			const lead = head && lane(frame, head.bay.index, lower);
			const receiver = tail && lane(frame, tail.bay.index, lower);
			for (let pass = 0; pass < 2; pass++) {
				for (let i = 0; i < sockets.length; i++) {
					const item = sockets[i];
					if (!item) continue;
					const current = lane(frame, item.bay.index, lower);
					const phase = ghost ? 0 : current.phase;
					if (ghost && installed[i]?.tool !== item.tool) c.globalAlpha = alpha * 0.65;
					const pose = offline ? 6 : reduced && phase ? 2 : phase;
					const dual = item.tool === 'store' && item.ports.inputs.includes('saved') && !offline;
					const write = (current.cargo?.column ?? 0) >= 3;
					paintChamber(
						c,
						all[chamberArt],
						item.x,
						item.y,
						item.axisZ,
						item.tool,
						dual && !write ? 0 : pose,
						item.tool === 'router' && !item.ports.outputs.includes('secondary')
							? 'solo'
							: direction(frame, item.route),
						pass === 1,
						screen,
						ghost || offline || reduced ? undefined : current.motor,
						hits?.[i],
					);
					if (pass === 1) {
						const id = fittingPose(item.ports, dual && write ? 0 : pose, current.stamp?.loaded !== false);
						if (id >= 0) paintFitting(c, all[fittingArt], item.x, item.y, item.axisZ, id, hits?.[i]);
						else hits?.[i].fitting.clear();
					}
					c.globalAlpha = alpha;
				}
				if (head && tail && lead && receiver) {
					const seam = head.path[48];
					const state = offline
						? 3
						: ghost
							? 0
							: lead.blocked || receiver.blocked
								? 2
								: lead.transfer
									? 1
									: 0;
					const sy = 48 * ((head.axisZ ? 2 : 0) + pass);
					hits?.[2].joint[pass].at(all[couplingArt], 64 * state, sy, 64, 48, seam.x - tail.x - 32, seam.y - tail.y - 24);
					c.drawImage(
						all[couplingArt],
						64 * state,
						sy,
						64,
						48,
						seam.x - 32,
						seam.y - 24,
						64,
						48,
					);
				}
				if (pass || ghost || offline) continue;
				// One contact plane through both beds. A waiting parcel comes to rest
				// on the far inlet and re-enters there when its service starts.
				for (let i = 0; i < sockets.length; i++) {
					const item = sockets[i];
					if (!item) continue;
					const bay = lane(frame, item.bay.index, lower);
					const { cargo, parcels, inlet } = bay;
					if (inlet) feedSlips(c, payloads, item.path[0], inlet, screen, reduced);
					const position = cargo && !reduced ? 48 * cargoPosition(cargo, screen) : 0;
					// Spend the outer eight pixels of each open stroke lifting through
					// the bed. Stacks and joined tools already meet at the full pitch.
					const step = Math.round(Math.max(cargo?.fromStack ? -24 : -16, Math.min(16, position)));
					// The stack settles only after the oldest tray has slid
					// clear of its berth. Pickup itself never changes height.
					let rise = 0;
					if (cargo?.fromStack && step < -4)
						rise = Math.round(thickness(cargo.column) * Math.min(1, (-step - 4) / 8));
					const base = rise;
					for (let j = 0; j < parcels.length; j++) rise += thickness(parcels[j]);
					if (i === 2 && head && lead?.transfer) {
						const transfer = lead.transfer;
						const t = reduced ? 1 : cargoPosition(transfer, screen);
						const steps = transfer.waiting ? 24 : 48;
						const lift = transfer.waiting ? Math.round(Math.min(1, t * 1.4) * Math.min(rise, 14)) : 0;
						load(c, payloads, transfer.column, head.path[24 + Math.round(steps * t)], lift);
					}
					// Receipts nest. The oldest slips out below the stack. A
					// full carton stays in front of the next one rising behind it.
					const nested = parcels.length > 0 && (!cargo?.fromStack || slip(cargo.column)) && parcels.every(slip);
					const under = nested && cargo?.fromStack && step < -12;
					if (under) drawLoad(c, payloads, item.path[24 + step], cargo, screen, position, reduced);
					if (nested) rise = base;
					for (let n = 0; n < parcels.length; n++) {
						const j = nested ? n : parcels.length - 1 - n;
						if (!nested) rise -= thickness(parcels[j]);
						load(c, payloads, parcels[j], item.path[0], reduced ? rise : inletRise(bay, j, rise, screen));
						if (nested) rise += thickness(parcels[j]);
					}
					if (cargo && !under) drawLoad(c, payloads, item.path[24 + step], cargo, screen, position, reduced);
				}
			}
			if (guides) {
				for (let i = 0; i < guides.length; i++) {
					const copy = guides[i];
					if (!copy) continue;
					const p = reduced ? 0.5 : (screen - copy.start) / (copy.end - copy.start);
					const along = Math.min(1, Math.max(0, 2.5 * (p - 0.3)));
					const d = 24 - Math.round(12 * along * along * (3 - 2 * along));
					const sink = Math.max(0, 0.3 - Math.min(p, 1 - p)) / 0.3;
					const location = returnPaths[i][d - 12];
					load(c, payloads, copy.column, location, -Math.round(sink * silhouette(copy.column)));
				}
			}
			if (lower) tierSupport(c, support, x, y, offline, true);
			// The return fiber terminates on the ground floor. One printer per host.
			if (lower || !stacked || offline) {
				// A paired deck already has the outgoing copy or receipt
				// in its guides. Keep the bearing closed to avoid printing twice.
				const reply = offline ? 7 : !guides && state.returning && !ghost ? (reduced ? 3 : 1 + state.returnPhase) : 1;
				c.drawImage(
					img,
					256 + (reply % 4) * 48,
					1088 + Math.floor(reply / 4) * 48,
					48,
					48,
					x - 24,
					y + 8,
					48,
					48,
				);
				if (reply > 1 && reply < 7) printTicket(c, all[receiptArt], x, y + 32, compactLift[reply - 1]);
			} else if (!state.returns) c.drawImage(img, 304, 1088, 48, 48, x - 24, y + 8, 48, 48);
			if (lower) shade?.paint(target);
		}
		const marks = preview?.marks.get(pad);
		const routes = preview?.routes?.get(pad);
		for (let i = 0; i < seats.length; i++) {
			const item = sockets[i];
			const mark = marks?.[i];
			// A failed tool can still be a legal swap destination.
			const failed = !mark && !ghost && !!item && (state.refused || frame.sockets[item.bay.index].blocked);
			if (!mark && !failed) continue;
			const color = failed
				? '#ff9783'
				: mark === 'selected'
					? '#fff9e7'
					: mark === 'hover'
						? '#a4e3ff'
						: '#79e6b2';
			const { x: cx, y: cy } = seats[i].cross;
			registration(target, cx, cy, 43, mark ?? 'remove');
			const route = routes?.[i];
			if (mark && route && (!item || ghost))
				routeMark(target, cx, cy, i, route, color, ghost && head && tail ? head.path[48] : undefined);
		}
		if (stacked) target.restore();
	};
}
