import type { Socket } from './types';
import type { Playback } from './playback';
import { drawPodSwitch } from './pod-switches';
import { atOffset, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';

type Control = NonNullable<Socket['podControl']>;
export interface SwitchSeat {
	readonly slot: number;
	readonly control: Control;
	readonly x: number;
	readonly y: number;
	/** Press a stamp to extend the template. Press the last one to retract it. */
	readonly ordinal: number;
}

export function podPanel(camera: WorkshopCamera, base: Foundation, sockets: readonly Socket[]) {
	const seats: SwitchSeat[] = [];
	for (let slot = 0; slot < sockets.length; slot++) {
		const { pad, podControl, options } = sockets[slot];
		if (pad !== base.pad || !podControl) continue;
		function seat(control: Control, u: number, v: number, ordinal = 0, lift = 6) {
			const { x, y } = camera.pixel(atOffset(base, u, v, lift));
			seats.push({ slot, control, ordinal, x, y });
		}
		switch (podControl) {
			case 'hardware': seat(podControl, -0.5, 1, 0, 26); break;
			case 'purchase': seat(podControl, 1, -0.5, 0, 26); break;
			case 'toleration': seat(podControl, 1, -0.5); break;
			case 'parallel':
				for (let i = 0; i < options.length; i++) seat(podControl, i - 1, 1, i + 1);
				break;
		}
	}
	return seats.length ? seats : undefined;
}

export function pressSeat(seat: SwitchSeat, pin: number) {
	if (!seat.ordinal) return 1 - pin;
	return seat.ordinal === pin + 1 ? Math.max(0, pin - 1) : seat.ordinal - 1;
}

type Pen = CanvasRenderingContext2D;
type Plate = 'empty' | 'requested' | 'ready' | 'pending';

// The template carries stamps, not worker blades or cargo. Bake the
// enamel and nickel positions once onto their common native pixel grid.
function diamond(c: Pen, x: number, y: number, radius: number, color: string) {
	c.fillStyle = color;
	for (let i = -radius; i < radius; i++) {
		const h = Math.max(1, Math.round((radius - Math.abs(i + 0.5)) * 7 / 12));
		c.fillRect(x + i, y - h, 1, 2 * h);
	}
}

function bakePlate(style: Plate) {
	const tile = document.createElement('canvas');
	tile.width = 48;
	tile.height = 36;
	const c = tile.getContext('2d')!;
	diamond(c, 24, 22, 23, '#09121ab0');
	diamond(c, 24, 20, 22, '#101925');
	diamond(c, 24, 18, 22, '#394554');
	diamond(c, 24, 15, 22, '#8a9baa');
	diamond(c, 24, 16, 21, '#465565');
	diamond(c, 24, 16, 18, '#111d28');
	diamond(c, 24, 17, 16, '#243445');
	if (style !== 'empty') {
		const pending = style === 'pending';
		const ready = style === 'ready';
		diamond(c, 24, 15, 14, '#0f1d29');
		diamond(c, 24, 13, 14, pending ? '#92654a' : '#315981');
		diamond(c, 24, 11, 14, pending ? '#fdba82' : ready ? '#a9efd0' : '#c6daed');
		diamond(c, 24, 11, 11, pending ? '#2d2d37' : ready ? '#3d8a79' : '#4677a9');
		if (pending) {
			c.fillStyle = '#ffbf88';
			c.fillRect(22, 7, 4, 5);
			c.fillRect(22, 13, 4, 2);
		} else {
			diamond(c, 24, 10, 7, ready ? '#ceffeb' : '#8db9df');
		}
	}
	return tile;
}
const tiles: Partial<Record<Plate, HTMLCanvasElement>> = {};

export function paintPodPanel(
	c: Pen, sheet: HTMLImageElement, seats: readonly SwitchSeat[], play: Playback, pad: number,
) {
	const station = play.stations[pad];
	const pods = station.pods ?? play.receipt.fitted?.[pad].controller?.[0];
	for (const { x, y, slot, ordinal, control } of seats) {
		const pin = play.pins[slot];
		if (control !== 'parallel') {
			let blocked = false;
			if (control === 'toleration') blocked = pods?.blocked?.by === 'taint';
			else if (control === 'purchase') blocked = station.reservation?.phase === 'offline';
			else for (const source of play.stations) {
				const issue = (source.pods ?? play.receipt.fitted?.[source.indexOnDeck].controller?.[0])?.blocked;
				if (issue?.by === 'gpu' && issue.host === pad) { blocked = true; break; }
			}
			drawPodSwitch(c, sheet, x, y, control, !!pin, blocked);
			continue;
		}
		let state: Plate;
		if (ordinal > pin + 1) state = 'empty';
		else if (pods && ordinal <= pods.ready) state = 'ready';
		else if (pods && ordinal <= pods.desired && ordinal > pods.desired - pods.pending) state = 'pending';
		else state = 'requested';
		const tile = tiles[state] ??= bakePlate(state);
		c.drawImage(tile, x - 24, y - 16);
	}
}
