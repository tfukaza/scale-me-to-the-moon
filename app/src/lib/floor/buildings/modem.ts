import { craneFlashMs, craneTravel, opticalSignal } from './lunar-crane';
import { modemLead } from '../cable/modem-lead';
import type { Point } from '../../game/polyline';
import type { Direction } from '../../game/resources/module-grid';
import { stamp } from './cargo';
import rig from './modem.json';
import { atOffset, groundOffset, type WorldPoint, type WorkshopCamera } from '$lib/floor/camera/workshop-camera';

export const modemArt = '/machines/pallet-modem.png';

// Size the board around the full boom. The painted arm, hit target,
// hanging fiber and both moving signals share the same baked bearing.
const rightStrand = Math.max(...rig.drops.map(frame => frame[4] + frame[2]));
export const modemViews = [rig, ...rig.views];

export function turntable(camera: WorkshopCamera, base: WorldPoint) {
	return { rig, bearing: camera.anchor(base) };
}

/** The jib's baked pose at stage time `stage`. */
export function modemPose(stage: number, still: boolean) {
	return still ? 0 : Math.round((rig.frames.length - 1) * craneTravel(stage));
}

/** Repeat a drop tile down to `bottom`, or to the bottom of the canvas. */
export function hangDrop(c: CanvasRenderingContext2D, art: HTMLImageElement, tile: readonly number[], x: number, y: number, bottom = Infinity) {
	const [left, top, w, h] = tile;
	const edge = c.getTransform().inverse().transformPoint({ x: 0, y: c.canvas.height }).y;
	const end = Math.min(bottom, edge);
	for (let py = y; py < end; py += h) {
		const rows = Math.min(h, Math.ceil(end - py));
		c.drawImage(art, left, top, w, rows, x, py, w, rows);
	}
}

export function modem(art: HTMLImageElement, camera: WorkshopCamera, base: WorldPoint, turn: Direction = 0) {
	const { bearing: { x, y } } = turntable(camera, base);
	const view = modemViews[turn];
	const origin = y - groundOffset;
	let cutoff = Infinity;
	const pivot = { x, y: origin };
	return {
		// The patch box in pallet-modem.js has a centered, 22-unit-high bed.
		// Its height on the orthographic raster is 18 native pixels.
		bed: camera.pixel(atOffset(base, 0, 0, 18)),
		strand(plug: Point, pose: number, incoming: boolean) {
			return modemLead(plug, pivot, view.paths[pose][Number(incoming)]);
		},
		// Reserve the widest sweep against the first deck tile below.
		west: x + rightStrand + 5,
		limitDrop(limit: number) { cutoff = limit; },
		drop(c: CanvasRenderingContext2D, side: number, skirt: number, pose: number) {
			const tile = view.drops[pose];
			// The suspended fiber runs off the bottom of the screen unless
			// a deck tile below the crane hides the rest.
			hangDrop(c, art, tile, x + tile[4] + side, origin + tile[5] + skirt, cutoff + skirt);
		},
		/** `sent` and `returned` are the stage ms since each request left the dock and each reply came back to it. */
		paint(c: CanvasRenderingContext2D, stage: number, still: boolean, sent: readonly number[], returned: readonly number[]) {
			const pose = modemPose(stage, still);
			stamp(c, art, x, y, view.frames[pose]);
			if (still) return;
			const [outbound, inbound] = view.paths[pose];
			// Measured ingress and delivery light separate glass cores, one glint to a packet. The pulse is a transient
			// on the modem, never another network hop.
			for (const age of sent) opticalSignal(c, inbound, x, origin, y, age / craneFlashMs, false);
			for (const age of returned) opticalSignal(c, outbound, x, origin, y, 1 - age / craneFlashMs, true);
		},
	};
}
