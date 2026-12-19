import { part } from './cluster-deck';
import type { Playback } from './playback';

/** A single reader service with a base-count control already has the
 * stamps, racks and power plugs on the working platform. Shared workers
 * and mixed traffic can still have other equipment to operate. */
export function readerService(play: Playback) {
	if (!play.reads || play.reads.mixed || play.assembly) return;
	return play.shift.card.sockets.find(s => s.podGauge?.axis === 'minimum');
}

/** Keep dormant settings fitted, but only offer adjustments the
 * installed controllers will actually use. */
export function readerFloor(play: Playback) {
	const service = readerService(play);
	if (!service) return;
	const slots = play.shift.card.sockets.map((socket, index) => ({
		socket, index, value: part(socket, play.pins[index])
	}));
	const active = new Set<number>();
	const controls = [];
	for (const { socket, index, value } of slots) {
		const { pad } = socket;
		if ('max' in value && !slots.some(s => s.socket.pad === pad && s.value.autoscale)) continue;
		if (('from' in value || 'until' in value) &&
			!slots.some(s => s.socket.pad === pad && s.value.start === 'scheduled')) continue;
		active.add(index);
		if (pad !== service.pad || !('autoscale' in value || 'spread' in value || 'max' in value)) continue;
		const next = (play.pins[index] + 1) % socket.options.length;
		const label = socket.options[play.pins[index]];
		controls.push({
			index, next, label: 'max' in value ? 'Max ' + label : label, help: socket.help,
			name: socket.title + ' · ' + label + ' → ' + socket.options[next],
		});
	}
	const lease = slots.find(s => 'start' in s.value);
	return { controller: service.pad, controls, active, lease };
}
