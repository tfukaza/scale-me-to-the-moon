import { sorterCell } from '../../factory/floor-conveyor';
import { rim, strokes } from '../../factory/lunar-atlas.json';
import { usesRim } from '../../factory/lunar-transit';
import { machineColumn } from '../../factory/machine-cycle';
import type { BrokerTrace } from './broker-trace';
import type { Playback } from './playback';
import { atOffset, groundOffset, type WorkshopCamera, type WorldPoint } from './workshop-camera';

export const dispatchArt = '/machines/pallet-dispatch.png';
export const fixedTrack = [160, 0, 160, 160, -80, -110] as const;
const laneRise = 32;
export const brokerPlates = [0, rim.height].map(y => [320, y, 160, rim.height, -80, -rim.originY]);
const fittings = Array.from({ length: 7 }, (_, i) => [160 * i, 0, 160, 224, -80, -178]);
export const support = fittings[1];

// The rail painter takes the bearing at deck level. Its atlas supplies
// the individual roller, carton and lip offsets relative to that bearing.
// Other sprites use the machine pivot, one groundOffset below the bearing.
export function registerBroker(camera: WorkshopCamera, base: WorldPoint, broker: BrokerTrace) {
	const rows = broker.lines.map((line, lane) => {
		const level = atOffset(base, 0, 0, lane * laneRise);
		const pivot = camera.anchor(level);
		// The source lamp seats three pixels outside the left mounting bolt.
		const bolt = camera.anchor(atOffset(level, -1, 1, 4));
		return {
			line, pivot, raised: usesRim(line),
			rail: { x: pivot.x, y: pivot.y - groundOffset },
			lamp: { x: bolt.x - 3, y: bolt.y },
			lens: fittings[3 + lane], lit: fittings[5 + lane],
		};
	});
	const top = rows.length - 1;
	const head = camera.anchor(atOffset(base, 0, 0, top * laneRise - (rows[top].raised ? rim.bodyY : 0)));
	const door = camera.anchor(atOffset(base, 1, 0, 12));
	return { rows, head, door };
}

// Static atlas registrations shared by drawing and pointer selection.
// A returning ear moves the silhouette even when the queue is empty.
function frames(sheet: string, count: number, width = 160, height = 160, up = 110) {
	return Array.from({ length: count }, (_, i) => ({
		sheet, frame: [i % 6 * width, Math.floor(i / 6) * height, width, height, -width / 2, -up],
	}));
}
const dispatch = frames(dispatchArt, strokes * 3);
const sorter = frames('sorter', strokes * 3);
const idle = frames('rabbitmq', 18, 136, 132, 100);

export function brokerHead(play: Playback, pad: number, now: number, reduced: boolean) {
	const station = play.stations[pad];
	const broker = station.broker!;
	const cell = sorterCell(broker, now, reduced || now >= play.receipt.duration, play.pace);
	if (play.shift.card.cargo === 'order') return dispatch[cell < 0 ? strokes - 1 : cell];
	if (cell >= 0) return sorter[cell];
	const busy = !!(station.worker ? station.worker.active : station.work?.mark) || broker.lines.at(-1)!.depth > 0;
	const hot = station.reject || station.loss;
	return idle[(hot ? 12 : busy ? 6 : 0) + machineColumn(reduced ? 0 : play.pace.screenAt(now), busy)];
}
