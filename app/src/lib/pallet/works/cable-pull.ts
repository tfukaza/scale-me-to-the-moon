import type { Foundation, WorkshopCamera } from '$lib/render/workshop-camera';
import { playCue, playPull } from '$lib/audio/cues';

/** A cable being pulled out of one building, in field CSS pixels. */
export interface CablePull {
	readonly from: number;
	readonly x: number;
	readonly y: number;
	/** The building the plug has snapped onto, or -1 while it dangles. */
	readonly to: number;
}

interface Options {
	readonly field: HTMLElement;
	readonly camera: WorkshopCamera;
	readonly bases: readonly (Foundation | undefined)[];
	/** Whether the plug may snap onto this building. */
	readonly accepts: (pad: number) => boolean;
	readonly update: (pull: CablePull | undefined) => void;
	/** Let go: onto a building, or -1 for nowhere. */
	readonly release: (from: number, to: number) => void;
	/** A press that never moved. Leave it out to let the click through. */
	readonly tap?: () => void;
}
type Footing = Pick<Options, 'field' | 'camera' | 'bases'>;

// The plug catches a building from a tile away, and from its body as
// well as its foundation: try the ground and a machine's height.
const reach = 1, heights = [0, 24, 48];

function snapTarget(e: PointerEvent, from: number, o: Options) {
	const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-pad]');
	const pad = hit && o.field.contains(hit) ? Number(hit.dataset.pad) : -1;
	if (pad >= 0 && pad !== from && o.accepts(pad)) return pad;
	return padAt(e, o, k => k !== from && o.accepts(k), reach);
}

/** The building whose footprint, grown by `margin` tiles, is under the pointer. */
export function padAt(e: { clientX: number; clientY: number }, o: Footing, accepts: (pad: number) => boolean, margin = 0, bodies = margin > 0) {
	const bounds = o.field.getBoundingClientRect();
	let best = -1, score = Infinity;
	for (const z of bodies ? heights : [0]) {
		const p = o.camera.pick(e, bounds, z);
		for (const [i, base] of o.bases.entries()) {
			if (!base || !accepts(i)) continue;
			const du = Math.abs(p.u - base.u) / (base.tiles / 2 + margin);
			const dv = Math.abs(p.v - base.v) / ((base.depth ?? base.tiles) / 2 + margin);
			const d = Math.max(du, dv);
			if (d <= 1 && d < score) [best, score] = [i, d];
		}
		if (best >= 0) return best;
	}
	return -1;
}

/** Press on a building and pull: the lead pays out with a soft tick,
 * clicks onto any building that can take it, and plugs in on release.
 * A press that never moves stays an ordinary click. */
export function pullCable(down: PointerEvent, from: number, o: Options) {
	if (down.button !== 0) return;
	const origin = { x: down.clientX, y: down.clientY };
	let pulling = false, to = -1, paid = 0, last = origin;
	function move(e: PointerEvent) {
		if (!pulling) {
			if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 6) return;
			pulling = true;
			playCue('grab');
		}
		const next = snapTarget(e, from, o);
		if (next !== to && next >= 0) playCue('snap');
		to = next;
		paid += Math.hypot(e.clientX - last.x, e.clientY - last.y);
		last = { x: e.clientX, y: e.clientY };
		if (to < 0 && paid >= 36) {
			paid = 0;
			playPull(Math.hypot(e.clientX - origin.x, e.clientY - origin.y));
		}
		const r = o.field.getBoundingClientRect();
		o.update({ from, x: e.clientX - r.left, y: e.clientY - r.top, to });
	}
	function end(e: PointerEvent) {
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', end);
		window.removeEventListener('pointercancel', end);
		if (!pulling) {
			if (e.type === 'pointerup') o.tap?.();
			return;
		}
		// The release ends with a click. Don't let it select or wire again.
		const swallow = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation(); };
		window.addEventListener('click', swallow, { capture: true, once: true });
		setTimeout(() => window.removeEventListener('click', swallow, true), 0);
		o.update(undefined);
		if (e.type === 'pointercancel') return;
		if (to < 0) playCue('drop');
		o.release(from, to);
	}
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', end);
	window.addEventListener('pointercancel', end);
}
