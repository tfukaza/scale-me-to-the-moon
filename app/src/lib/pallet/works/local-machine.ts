import { atOffset, groundOffset, halfTile, type WorkshopCamera, type WorldPoint } from '$lib/render/workshop-camera';
import { aperture, boxSeat, packet, stamp, tray } from '../cargo';
import type { LocalFlow } from './local-flow';
import { gridLoad } from './grid-cargo';
import type { Mark } from './types';
import frames from './local-machine.json';
import { film } from './parts.json';
import { shadedTier, tierSupport } from './tier-shadow';
import type { StationView } from './playback';
import { tierRise as pitch } from './host-layout';
import { jobCargo } from './job-cargo';
import { partLoad } from './job-load';

interface WorkerTrays {
	readonly sheet: HTMLImageElement;
	tracked?: number;
}

export function localRise(cores = 1) { return (cores - 1) * pitch; }

/** The top plate is the only editable surface, occupied or empty. */
export function localSeat(camera: WorkshopCamera, feet: WorldPoint, floors?: number) {
	return camera.plate(atOffset(feet, 0, 0, localRise(floors)), 46);
}

type LocalMachine = keyof typeof frames.machines;
export const localArt = '/machines/pallet-local.png';

// The gallery mouths are on the two half-tile axes of the local deck.
// Only the outer and inner quarter of a stroke pass below a sill. The
// middle half travels on the exposed rollers at their 7:12 pitch.
const sill = 5 * halfTile.x;
const jaw = 2 * halfTile.x;
const traySeat = 8;
const stackPitch = 17;
const rollerY = (offset: number) => -58 + Math.round(offset * halfTile.y / halfTile.x);

function carrier(
	c: CanvasRenderingContext2D, x: number, y: number, side: -1 | 1, distance: number,
	flow: LocalFlow, cargo?: HTMLImageElement, lift = 0, held?: Mark, print?: HTMLImageElement,
	jobs?: WorkerTrays,
) {
	const inside = side === -1 && !held && flow.inside;
	const along = Math.max(0, Math.min(inside ? 0.2 : 1, (distance - 0.25) * 2));
	const offset = jaw + Math.round((sill - jaw) * along * along * (3 - 2 * along));
	const u = x + side * offset, v = y + rollerY(offset) - Math.round(lift * stackPitch);
	const depth = Math.max(0, Math.abs(distance - 0.5) * 4 - 1);
	if (depth) aperture(c, u, v, 18);
	const seat = v + traySeat + Math.round(40 * depth * depth);
	const frame = held ? flow.gallery?.waiting.get(held) : side === -1 ? flow.inFrame : flow.outFrame;
	const part = jobs && partLoad(held ? held.kitPart : flow.kitPart);
	if (jobs && part) jobCargo(c, jobs.sheet, u, seat - traySeat + boxSeat, part, jobs.tracked === (held?.key ?? flow.key));
	else if (cargo && frame !== undefined) gridLoad(c, cargo, frame, u, seat - traySeat);
	else {
		const key = held ? Math.abs(held.stockKey ?? held.key) : flow.key;
		const version = held ? held.version ?? 1 : flow.version;
		const loaded = held ? held.waitingFor !== 'read' : side === -1 ? !flow.read : flow.loaded;
		tray(c, u, seat, key, version, loaded && !print, loaded, held ? held.kitPart : flow.kitPart);
		if (print) stamp(c, print, u, seat - 7 + groundOffset, film[0]);
	}
	if (depth) c.restore();
}

function gallery(
	c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, flow: LocalFlow, reduced: boolean, print?: HTMLImageElement,
	cargo?: HTMLImageElement, jobs?: WorkerTrays,
) {
	const held = flow.waiting;
	if (flow.inlet >= 0 && !flow.departing) carrier(c, x, y, -1, reduced ? 0.43 : flow.inlet, flow, cargo, 0, undefined, undefined, jobs);
	if (flow.outlet >= 0)
		carrier(c, x, y, 1, reduced ? 0.55 : flow.outlet, flow, cargo, 0, undefined, flow.film ? print : undefined, jobs);
	const stop = held && reduced ? 1 : flow.hold;
	stamp(c, img, x, y, frames.brake[held && reduced ? 4 : Math.round(flow.brake * 4)]);
	const lower = flow.under;
	if (lower) carrier(c, x, y, -1, reduced ? 0.75 : 1 - flow.below * 0.25, flow, cargo, 0, lower, undefined, jobs);
	if (held) carrier(c, x, y, -1, 1 - stop * 0.25, flow, cargo, flow.raise, held, undefined, jobs);
	if (flow.departing) carrier(c, x, y, -1, flow.inlet, flow, cargo, flow.departing, undefined, undefined, jobs);
}

/** The compact host and its single front socket share a pad anchor. A
 * remote call can occupy the JS spindle without engaging the local tool. */
export function paintLocal(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	machine: LocalMachine | undefined,
	progress = -1,
	offline = false,
	hostProgress = -1,
	support?: HTMLImageElement,
	flow?: LocalFlow,
	reduced = false,
	print?: HTMLImageElement,
	cargo?: HTMLImageElement,
	jobs?: WorkerTrays,
) {
	const deck = (machine ? 2 : 0) + Number(offline);
	const host = hostProgress >= 0 ? hostProgress : progress;
	const phase = offline ? 6 : host < 0 ? 0 : 1 + Math.min(4, Math.floor(5 * host));
	stamp(c, img, x, y, frames.deck[deck]);
	if (flow && !offline) gallery(c, img, x, y, flow, reduced, print, cargo, jobs);
	stamp(c, img, x, y, frames.spindle[phase]);
	if (support) tierSupport(c, support, x, y, offline, false);
	if (machine) {
		const poses = frames.machines[machine];
		stamp(c, img, x, y, poses[offline ? 0 : 1]);
		if (!offline) {
			const steps = poses.length - 3;
			const driver = machine === 'celery' && flow && progress >= 0 ? flow.press : progress;
			const pose = driver < 0 ? 0 : Math.min(steps, 1 + Math.floor((reduced ? 0.5 : driver) * steps));
			stamp(c, img, x, y, poses[2 + pose]);
			if (machine === 'celery' && flow && pose) {
				// The shared slip rides the lift between its registered rear
				// and front faces. The hardware atlas contains no cargo.
				const [dx, dy, sx, sy] = frames.press[pose];
				const load = jobs && partLoad(flow.kitPart);
				if (jobs && load) jobCargo(c, jobs.sheet, x + dx, y + dy + 5, load, flow.key === jobs.tracked, true);
				else packet(c, x + dx, y + dy + 5, flow.key, pose <= 12);
				c.drawImage(img, sx, sy, 44, 36, x + dx - 22, y + dy - 24, 44, 36);
			}
		}
	}
	if (support) tierSupport(c, support, x, y, offline, true);
}

/** A local tool mounted on a Node.js module platform, without its own deck. */
export function paintLocalTool(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number,
	machine: LocalMachine, station: StationView, offline: boolean, reduced: boolean) {
	const poses = frames.machines[machine];
	stamp(c, img, x, y, poses[offline ? 0 : 1]);
	if (offline) return;
	const working = station.local?.mark.localWorkKind === machine;
	const progress = working ? reduced ? 0.5 : station.localProgress : -1;
	const steps = poses.length - 3;
	stamp(c, img, x, y, poses[2 + (progress < 0 ? 0 : Math.min(steps, 1 + Math.floor(progress * steps)))]);
}

/** Dedicated stock camera, 48 × 40 native pixels. */
export function localIcon(c: CanvasRenderingContext2D, img: HTMLImageElement, machine: LocalMachine) {
	const [sx, sy, w, h, x, y] = frames.icons[machine];
	c.drawImage(img, sx, sy, w, h, x, y, w, h);
}

// Every purchased CPU carries the same tool. Each lane follows only its
// own reservations, including accept work while a neighbor is still busy.
export function localStack(
	target: CanvasRenderingContext2D, img: HTMLImageElement, support: HTMLImageElement,
	camera: WorkshopCamera, feet: WorldPoint, station: StationView,
	disconnected = false,
	parts?: HTMLImageElement,
	cargo?: HTMLImageElement,
	trays?: HTMLImageElement,
) {
	const { x, y } = camera.anchor(feet);
	const lanes = station.localCpus;
	const tiers = Array.from({ length: lanes.length }, (_, i) => camera.anchor(atOffset(feet, 0, 0, i * pitch)));
	const shade = lanes.length > 1 ? shadedTier(img, x, y, pitch, frames.deck[0]) : undefined;
	const jobs: WorkerTrays | undefined = trays && { sheet: trays };
	return (machine: LocalMachine | undefined, reduced: boolean, host: number, tracked?: number) => {
		if (jobs) jobs.tracked = tracked;
		const stopped = disconnected || !!station.loss;
		if (!lanes.length) {
			const working = station.local && station.local.mark.localWorkKind === machine;
			paintLocal(target, img, x, y, machine, working ? reduced ? 0.5 : station.localProgress : -1,
				stopped, host >= 0 && reduced ? 0.5 : host, undefined, station.feeds[0], reduced, parts, cargo, jobs);
			return;
		}
		for (let i = 0; i < lanes.length; i++) {
			const lower = i + 1 < lanes.length && shade;
			const pos = lower ? y : tiers[i].y;
			const tool = lanes[i]?.mark.localWorkKind;
			const phase = lanes[i] && reduced ? 0.5 : station.laneProgress[i];
			paintLocal(lower ? lower.begin() : target, img, x, pos, machine, tool ? phase : -1, stopped, phase,
				lower ? support : undefined, station.feeds[i], reduced, parts, undefined, jobs);
			if (lower) lower.paint(target, tiers[i].y - y);
		}
	};
}
