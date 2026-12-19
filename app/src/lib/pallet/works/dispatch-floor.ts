import type { YardArt } from '../scene';
import type { Playback } from './playback';
import { gridCargo, gridLoad } from './grid-cargo';
import { podSwitchArt } from './pod-switches';
import type { DispatchLane } from './dispatch-board';

/** Native crops for the removable tray and throw-over handle. */
export function dispatchControl(canvas: HTMLCanvasElement, art: YardArt, lane: DispatchLane, column?: number) {
	const c = canvas.getContext('2d')!;
	c.clearRect(0, 0, canvas.width, canvas.height);
	c.imageSmoothingEnabled = false;
	if (column === undefined) gridLoad(c, art.all[gridCargo], lane.cargo, 16, 32);
	else c.drawImage(art.all[podSwitchArt], column * 48, 176, 48, 44, 0, 0, 48, 44);
}

/** Installed services share one floor. Single speed and slot dials
 * already have +/- controls. Group the remaining knobs at their owner,
 * including a primary and a replica on the same storage pad. */
export function dispatchControls(play: Playback) {
	const log = play.dispatch?.log;
	if (!log) return;
	const { pads, sockets } = play.shift.card;
	const controls = [...log.capacity, ...log.lanes.flatMap(l => l.receiver ? [l.receiver] : [])];
	return pads.map((_, pad) => {
		const group = controls.filter(c => sockets[c.slot].pad === pad);
		if (group.length === 1 && sockets[group[0].slot].dial) return;
		const toggle = log.lanes.find(l => sockets[l.slot].pad === pad && sockets[l.slot].jack === undefined);
		if (group.length === 0 && toggle) group.push({ ...toggle.branch, slot: toggle.slot });
		if (!group.length) return;
		return group.map(({ name, slot }) => {
			const socket = sockets[slot];
			const index = play.pins[slot];
			return {
				name, slot, label: socket.options[index], next: (index + 1) % socket.options.length,
				help: socket.help,
			};
		});
	});
}
