import type { Playback } from './playback';
import { podRack, rackMounts } from './pod-rack';
import type { PodState, Socket } from './types';
import { atOffset, groundOffset, halfTile, type Foundation, type WorkshopCamera } from './workshop-camera';

type Gauge = NonNullable<Socket['podGauge']>;
export interface Detent {
	readonly index: number;
	readonly value: number;
	readonly count: number;
	readonly title: string;
	readonly axis: Gauge['axis'];
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
	readonly clip: string;
}

/** Each detent covers a continuous part of one physical row. The back
 * five blades run left to right, the front five return in reverse. */
export function podGauge(camera: WorkshopCamera, base: Foundation, sockets: readonly Socket[]) {
	const index = sockets.findIndex(s => s.pad === base.pad && s.podGauge);
	if (index < 0) return;
	const { axis, stops } = sockets[index].podGauge!;
	// A controller occupies the rear two rows. Keep the front two for
	// the stamps. H1 has the same pattern raised on its service shelf.
	const { x, y } = camera.anchor(axis === 'units' ? base : atOffset(base, 0, 1, 0));
	const motor = camera.anchor(atOffset(base, 0, -1, 0));
	const rise = axis === 'units' ? groundOffset + 38 + 20 : groundOffset + 17;
	const cells = rackMounts(stops.at(-1)!).map(({ dx, dy, slot }) => ({
		x: x + dx, y: y - rise + dy, slot,
	}));
	const choices = stops.map((count, value): Detent => {
		const first = stops[value - 1] ?? 0;
		const a = cells[first], b = cells[count - 1];
		const end = halfTile.x * (count - first);
		const span = 2 * halfTile.x;
		const width = end + span;
		const height = (count - first + 2) * halfTile.y;
		const u = 100 * end / width;
		const v = 100 - u;
		return {
			index, value, count, axis,
			title: axis === 'units' ? count + (count === 1 ? ' slot per Pod' : ' slots per Pod')
				: 'Request ' + count + (count === 1 ? ' Pod' : ' Pods'),
			x: (a.x + b.x - width) / 2, y: (a.y + b.y - height) / 2,
			width, height, clip: `polygon(${v}% 0, 100% ${u}%, ${u}% 100%, 0 ${v}%)`,
		};
	});
	return { axis, index, stops, choices, motor, cells: cells.sort((a,b) => a.y - b.y) };
}

export type PodGauge = NonNullable<ReturnType<typeof podGauge>>;

/** Get an opening placement from the same measured run used for play.
 * A drag owns only this preview, without advancing or editing the live board. */
export function tryFit(play: Playback, choice: Detent, at = 0) {
	if (play.pins[choice.index] === choice.value) return;
	const pins = play.pins.with(choice.index, choice.value);
	const fitted = play.shift.measure(pins).fitted!;
	const controller = fitted.find(s => s.controller)?.controller?.findLast(state => state.at <= at);
	const host = fitted.find(s => s.host)?.host;
	if (!controller || !host) return;
	return { pins, controller, host: podRack(host), at,
		used: host.placements.findLast(state => state.at <= at)?.used };
}

export type PodPreview = ReturnType<typeof tryFit>;

type Pen = CanvasRenderingContext2D;
type Stamp = 'vacant' | 'requested' | 'ready' | 'pending';
const stamps: Partial<Record<Stamp, HTMLCanvasElement>> = {};
function die(status: Stamp) {
	const canvas = document.createElement('canvas');
	canvas.width = 36;
	canvas.height = 30;
	const c = canvas.getContext('2d')!;
	// A half-tile by one-tile shoe, with recessed holes when empty.
	function face(x: number, y: number, u: number, v: number, ink: string) {
		c.fillStyle = ink;
		for (let col = -v; col < u; col++) {
			const low = Math.max(0, col);
			const high = Math.min(u, v + col);
			const top = Math.round((2 * low - col) * halfTile.y / halfTile.x);
			const bottom = Math.round((2 * high - col) * halfTile.y / halfTile.x);
			c.fillRect(x + col, y + top, 1, bottom - top);
		}
	}
	face(24, 8, 12, 24, '#0a131d');
	face(24, 6, 12, 24, '#697c87');
	face(24, 7, 11, 22, '#15202c');
	if (status !== 'vacant') {
		const amber = status === 'pending';
		const ready = status === 'ready';
		face(23, 7, 10, 19, amber ? '#764735' : '#294560');
		face(23, 4, 10, 19, amber ? '#ffbf88' : ready ? '#97e2c1' : '#94bfdd');
		face(23, 6, 8, 16, amber ? '#6b4034' : ready ? '#397d71' : '#385c85');
		c.fillStyle = amber ? '#ffbe87' : ready ? '#bcffe3' : '#bde6ff';
		if (amber) {
			c.fillRect(17, 7, 3, 5);
			c.fillRect(17, 13, 3, 2);
		} else {
			face(22, 8, 5, 5, c.fillStyle);
			face(16, 12, 5, 5, '#192c40');
		}
	} else {
		face(20, 11, 6, 10, '#2d4052');
		face(20, 13, 4, 8, '#08121b');
	}
	return canvas;
}

export function paintStamps(c: Pen, gauge: PodGauge, pins: readonly number[], pods?: PodState) {
	const copies = gauge.stops[pins[gauge.index]];
	for (const cell of gauge.cells) {
		const state: Stamp = cell.slot >= copies ? 'vacant'
			: pods && cell.slot < pods.ready ? 'ready'
			: pods && cell.slot >= pods.desired - pods.pending && cell.slot < pods.desired ? 'pending'
			: 'requested';
		c.drawImage(stamps[state] ??= die(state), cell.x - 18, cell.y - 16);
	}
}
