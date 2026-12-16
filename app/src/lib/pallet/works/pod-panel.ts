import type { PodState, Socket } from './types';
import { atOffset, groundOffset, type Foundation, type WorkshopCamera } from './workshop-camera';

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
			const anchor = camera.anchor(atOffset(base, u, v, lift));
			seats.push({ slot, control, ordinal, x: anchor.x, y: anchor.y - groundOffset });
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
type Plate = 'empty' | 'requested' | 'ready' | 'pending' | 'open' | 'closed';

// The template carries stamps, not worker blades or cargo. Bake the
// enamel and nickel positions once onto their common native pixel grid.
function diamond(c: Pen, x: number, y: number, radius: number, color: string) {
	c.fillStyle = color;
	for (let i = -radius; i < radius; i++) {
		const h = Math.max(1, Math.round((radius - Math.abs(i + 0.5)) * 7 / 12));
		c.fillRect(x + i, y - h, 1, 2 * h);
	}
}

// The cap identifies the lever. The exposed contact shows its state.
function cap(c: Pen, control: Control, x: number, y: number) {
	if (control === 'hardware') {
		// A blue die with nickel pins.
		c.fillStyle = '#d0d2c3';
		c.fillRect(x - 10, y - 2, 20, 2);
		c.fillRect(x - 10, y + 1, 20, 2);
		diamond(c, x, y, 9, '#8db9df');
		diamond(c, x, y, 6, '#315981');
		diamond(c, x, y - 1, 3, '#c6daed');
	} else if (control === 'purchase') {
		// A milled copper coin.
		c.fillStyle = '#92654a';
		c.fillRect(x - 8, y - 2, 16, 7);
		c.fillStyle = '#fdba82';
		c.fillRect(x - 8, y - 2, 16, 5);
		c.fillRect(x - 5, y - 4, 10, 8);
		c.fillStyle = '#92654a';
		c.fillRect(x - 2, y - 2, 4, 4);
	} else {
		// A key for access to the reserved host.
		c.fillStyle = '#d0d2c3';
		c.fillRect(x - 8, y - 4, 8, 8);
		c.fillRect(x, y - 2, 9, 3);
		c.fillRect(x + 5, y + 1, 3, 3);
		c.fillStyle = '#111d28';
		c.fillRect(x - 6, y - 2, 4, 4);
	}
}

function bakePlate(control: Control, style: Plate) {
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
	if (style === 'open' || style === 'closed') {
		const on = style === 'closed';
		// A sliding contact and a contrasting witness mark reveal both detents.
		const x = on ? 31 : 17;
		const y = on ? 12 : 20;
		diamond(c, 48 - x, 32 - y, 7, on ? '#7edbbc' : '#dd9a7b');
		diamond(c, x, y, 10, '#0a131e');
		diamond(c, x, y - 2, 10, on ? '#427b78' : '#78584b');
		cap(c, control, x, y - 4);
	} else if (style !== 'empty') {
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
const tiles: Record<Control, Partial<Record<Plate, HTMLCanvasElement>>> = {
	hardware: {}, purchase: {}, toleration: {}, parallel: {},
};

export function paintPodPanel(c: Pen, seats: readonly SwitchSeat[], pins: readonly number[], pods?: PodState) {
	for (const { x, y, slot, ordinal, control } of seats) {
		const pin = pins[slot];
		let state: Plate;
		if (!ordinal) state = pin ? 'closed' : 'open';
		else if (ordinal > pin + 1) state = 'empty';
		else if (pods && ordinal <= pods.ready) state = 'ready';
		else if (pods && ordinal <= pods.desired && ordinal > pods.desired - pods.pending) state = 'pending';
		else state = 'requested';
		const tile = tiles[control][state] ??= bakePlate(control, state);
		c.drawImage(tile, x - 24, y - 16);
	}
}
