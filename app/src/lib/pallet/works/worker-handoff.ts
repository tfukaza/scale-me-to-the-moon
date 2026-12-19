import type { Playback } from './playback';
import { localRise, localSeat } from './local-machine';
import { atOffset, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';

export type WorkSide = 'local' | 'remote';
export const gaugeArt = '/machines/worker-collet.png';

/** Contact centers are in CSS space. The gauge uses the same native
 * anchor for painting, with its handle above the recessed slot. */
export function handoffSeats(play: Playback, camera: WorkshopCamera, bases: readonly Foundation[]) {
	return play.bays.flatMap(bay => {
		if (!bay?.handoff) return [];
		const { remote, name } = bay.handoff;
		if (!bases[remote] || !bases[bay.host]) return [];
		const { fitted } = play.receipt;
		if (fitted?.[remote]?.offline || fitted?.[bay.host]?.offline) return [];
		const mount = localSeat(camera, bases[bay.host], fitted?.[bay.host]?.localCpus);
		const { x, y } = camera.pixel(atOffset(bases[remote], -1.5, 1.5, 6));
		const pin = camera.pixel(atOffset(bases[bay.host], 0, 1.5, 12 + localRise(fitted?.[bay.host]?.localCpus)));
		return [{
			bay, name, awayPad: remote, x, y, pin,
			local: bay.installed ? { x: pin.x * camera.unit, y: (pin.y - 10) * camera.unit }
				: { x: mount.left, y: mount.top },
			away: { x: x * camera.unit, y: (y - (bay.installed ? 3 : 10)) * camera.unit },
		}];
	});
}

export function drawGauge(c: CanvasRenderingContext2D, img: HTMLImageElement,
	h: ReturnType<typeof handoffSeats>[number], pad: number, aim?: WorkSide, lifted = false) {
	const home = pad === h.bay.host;
	if (home ? !h.bay.installed : pad !== h.awayPad) return;
	const pose = Number(home === h.bay.installed && !lifted) + (aim === (home ? 'local' : 'remote') ? 2 : 0);
	const { x, y } = home ? h.pin : h;
	c.drawImage(img, pose * 48, 0, 48, 52, x - 24, y - 34, 48, 52);
}
