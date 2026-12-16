import { atOffset, type WorkshopCamera, type WorldPoint } from './workshop-camera';
import { stamp } from '../cargo';
import frames from './local-machine.json';
import { shadedTier, tierSupport } from './tier-shadow';
import type { StationView } from './playback';
import { tierRise as pitch } from './platform';

export function localRise(cores = 1) { return (cores - 1) * pitch; }

/** The top plate is the only editable surface, occupied or empty. */
export function localSeat(camera: WorkshopCamera, feet: WorldPoint, floors?: number) {
	return camera.plate(atOffset(feet, 0, 0, localRise(floors)), 46);
}

export type LocalMachine = keyof typeof frames.machines;
export const localArt = '/machines/pallet-local.png';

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
) {
	const deck = (machine ? 2 : 0) + Number(offline);
	const host = hostProgress >= 0 ? hostProgress : progress;
	const phase = offline ? 6 : host < 0 ? 0 : 1 + Math.min(4, Math.floor(5 * host));
	stamp(c, img, x, y, frames.deck[deck]);
	stamp(c, img, x, y, frames.spindle[phase]);
	if (support) tierSupport(c, support, x, y, offline, false);
	if (machine) {
		const poses = frames.machines[machine];
		stamp(c, img, x, y, poses[offline ? 0 : 1]);
		if (!offline) {
			const steps = poses.length - 3;
			const pose = progress < 0 ? 0 : Math.min(steps, 1 + Math.floor(progress * steps));
			stamp(c, img, x, y, poses[2 + pose]);
		}
	}
	if (support) tierSupport(c, support, x, y, offline, true);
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
) {
	const { x, y } = camera.anchor(feet);
	const lanes = station.localCpus;
	const tiers = Array.from({ length: lanes.length }, (_, i) => camera.anchor(atOffset(feet, 0, 0, i * pitch)));
	const shade = lanes.length > 1 ? shadedTier(img, x, y, pitch, frames.deck[0]) : undefined;
	return (machine: LocalMachine | undefined, reduced: boolean, host: number) => {
		const stopped = disconnected || !!station.loss;
		if (!lanes.length) {
			const working = station.local && station.local.mark.localWorkKind === machine;
			paintLocal(target, img, x, y, machine, working ? reduced ? 0.5 : station.localProgress : -1,
				stopped, host >= 0 && reduced ? 0.5 : host);
			return;
		}
		for (let i = 0; i < lanes.length; i++) {
			const lower = i + 1 < lanes.length && shade;
			const pos = lower ? y : tiers[i].y;
			const tool = lanes[i]?.mark.localWorkKind;
			const phase = lanes[i] && reduced ? 0.5 : station.laneProgress[i];
			paintLocal(lower ? lower.begin() : target, img, x, pos, machine, tool ? phase : -1, stopped, phase,
				lower ? support : undefined);
			if (lower) lower.paint(target, tiers[i].y - y);
		}
	};
}
