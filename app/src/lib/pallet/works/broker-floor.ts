import { stamp } from '../cargo';
import type { YardArt } from '../scene';
import { sorterCell } from '../../factory/floor-conveyor';
import { rim, strokes } from '../../factory/lunar-atlas.json';
import { usesRim, type CrateMount, type CrateStamp } from '../../factory/lunar-transit';
import { machineColumn } from '../../factory/machine-cycle';
import type { BrokerTrace } from './broker-trace';
import type { Playback } from './playback';
import { atOffset, groundOffset, type WorkshopCamera, type WorldPoint } from '$lib/render/workshop-camera';

export const dispatchArt = '/machines/pallet-dispatch.png';
export const fixedTrack = [160, 0, 160, 160, -80, -110] as const;
const laneRise = 32;
export const brokerPlates = [0, rim.height].map(y => [320, y, 160, rim.height, -80, -rim.originY]);
const fittings = Array.from({ length: 7 }, (_, i) => [160 * i, 0, 160, 224, -80, -178]);
export const support = fittings[1];

function headRise(broker: Pick<BrokerTrace, 'lines'>) {
	const top = broker.lines.length - 1;
	return top * laneRise - (usesRim(broker.lines[top]) ? rim.bodyY : 0);
}

export function brokerHeadroom(broker: BrokerTrace) {
	return groundOffset + headRise(broker) - fixedTrack[5];
}

// The rail painter takes the bearing at deck level. Its atlas supplies
// the individual roller, carton and lip offsets relative to that bearing.
// Other sprites use the machine pivot, one groundOffset below the bearing.
export function registerBroker(camera: WorkshopCamera, base: WorldPoint, broker: Pick<BrokerTrace, 'lines'>, cargo?: CrateStamp) {
	const rows = broker.lines.map((line, lane) => {
		const level = atOffset(base, 0, 0, lane * laneRise);
		const pivot = camera.anchor(level);
		// The source lamp seats three pixels outside the left mounting bolt.
		const bolt = camera.anchor(atOffset(level, -1, 1, 4));
		return {
			line, pivot, raised: usesRim(line),
			rail: camera.pixel(level),
			lamp: { x: bolt.x - 3, y: bolt.y },
			lens: fittings[3 + lane], lit: fittings[5 + lane],
		};
	});
	const head = camera.anchor(atOffset(base, 0, 0, headRise(broker)));
	const door = atOffset(base, 1, 0, 12);
	return { rows, head, door, cargo };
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

export function dispatchHead(cell: number) {
	return dispatch[cell < 0 ? strokes - 1 : cell];
}

export function brokerHead(play: Playback, pad: number, now: number, reduced: boolean) {
	const station = play.stations[pad];
	const broker = station.broker!;
	const handoff = usesRim(broker.lines[0]) ? -Infinity : broker.releaseAt[0];
	const cell = sorterCell(broker, now, reduced || now >= play.receipt.duration, play.jobRoute?.scale ?? play.pace, handoff);
	if (play.shift.card.cargo === 'order') return dispatchHead(cell);
	if (cell >= 0) return sorter[cell];
	const busy = !!(station.worker ? station.worker.active : station.work?.mark) || broker.lines.at(-1)!.depth > 0;
	const hot = station.reject || station.loss;
	return idle[(hot ? 12 : busy ? 6 : 0) + machineColumn(reduced ? 0 : play.pace.screenAt(now), busy)];
}

/** Both the service floor and the open rack use the same measured line,
 * including the order of parcels when an unacknowledged job returns. */
export function paintBroker(
	c: CanvasRenderingContext2D, { all, conveyor }: YardArt, { rows, head, cargo }: ReturnType<typeof registerBroker>,
	play: Playback, i: number, now: number, reduced: boolean, mount?: CrateMount,
) {
	const still = reduced || now >= play.receipt.duration;
	const pace = play.jobRoute?.scale ?? play.pace;
	const screen = pace.screenAt(now);
	const broker = play.stations[i].broker;
	// Close each near lip over its load before painting the next tier.
	for (let row = 0; row < rows.length; row++) {
		const { line, rail, raised, lamp, pivot, lens, lit } = rows[row];
		const top = row === rows.length - 1;
		const bed = top ? conveyor : conveyor.lower;
		if (raised) {
			bed.railing(c, rail.x, rail.y, false);
			if (!row && line.sharedHead) stamp(c, all['pallet-frames'], pivot.x, pivot.y, support);
		}
		if (top) {
			const body = brokerHead(play, i, now, reduced);
			stamp(c, all[body.sheet], head.x, head.y, body.frame);
		}
		bed.unload(c, line, rail.x, rail.y, now, still, pace, mount, cargo, broker?.releaseAt[row], broker?.pickupStarts[row]);
		if (line.sharedHead) {
			// A direct pickup opens the lane without inventing a waiting box.
			const open = !still && screen - pace.screenAt(line.lastDispatch) < 420;
			stamp(c, all['pallet-frames'], lamp.x, lamp.y, open ? lit : lens);
		}
	}
}
