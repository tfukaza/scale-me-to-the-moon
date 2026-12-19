import type { Playback } from './playback';
import { rackDemand } from './rack-demand';
import { podRack, rackSurface, rackLayout } from './pod-rack';
import type { Fitted, PodState, Socket } from './types';
import { atOffset, groundOffset, halfTile, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';

/** The two-slot rack has a two-tile service lid, 38 pixels above the
 * deck plus 20 for the blades. Its target leaves the power tap exposed. */
export function rackRoof(camera: WorkshopCamera, base: Foundation) {
	const { x, y } = rackSurface(camera, base, 'lid');
	const width = 8 * halfTile.x, height = 8 * halfTile.y;
	return { x: x - width / 2, y: y - height / 2, width, height };
}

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

function stampRow(camera: WorkshopCamera, base: Foundation, count: number) {
	return Array.from({ length: count }, (_, slot) => ({
		...camera.anchor(atOffset(base, slot - (count - 1) / 2, 1, groundOffset + 17)), slot,
	}));
}

// The bare plate sits ten pixels above the deck. The motor's skid
// projects 26 pixels toward the operator. Register its front edge for
// picking, keeping the sheet's transparent bottom margin out of the hit.
function motorFoot(camera: WorkshopCamera, base: Foundation) {
	return camera.pixel(atOffset(base, 0, -1, 10), { x: 0, y: 26 });
}
export const motorMargin = 11;

/** A fixed template shows the controller's requests without offering
 * a second set of handles for changing the worker's reservations. */
export function fixedStamps(camera: WorkshopCamera, base: Foundation, template?: Fitted['fixedPods']) {
	if (!template) return;
	const cells = stampRow(camera, base, Math.min(4, template.maximum));
	return {
		motor: motorFoot(camera, base),
		paint: (c: Pen, pods?: PodState) => paintDies(c, cells, template.base, true, pods),
	};
}

/** Each detent covers a continuous part of one physical row. The back
 * five blades run left to right, the front five return in reverse. */
export function podGauge(camera: WorkshopCamera, base: Foundation, sockets: readonly Socket[]) {
	const index = sockets.findIndex(s => s.pad === base.pad && s.podGauge);
	if (index < 0) return;
	const { axis, stops, unitLabel = 'Pod' } = sockets[index].podGauge!;
	const motor = motorFoot(camera, base);
	if (axis === 'minimum') {
		// One whole tile per die. Project each center directly so a drag
		// follows the same four faces even at a fractional display density.
		const width = halfTile.x * 4, height = halfTile.y * 4;
		const cells = stampRow(camera, base, stops.length);
		const choices = cells.map(({ x, y, slot }): Detent => ({
			index, value: slot, count: stops[slot], axis, title: 'Base Pods · ' + stops[slot],
			x: x - width / 2, y: y - height / 2, width, height,
			clip: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)',
		}));
		return { axis, index, stops, choices, motor, cells };
	}
	// A controller occupies the rear two rows. Keep the front two for
	// the stamps. H1 has the same pattern raised on its service shelf.
	const { x, y } = axis === 'units' ? rackSurface(camera, base, 'lid') : camera.pixel(atOffset(base, 0, 1, 17));
	const { mounts, order } = rackLayout(stops.at(-1)!);
	const cells = mounts.map(({ dx, dy, slot }) => ({
		x: x + dx, y: y + dy, slot,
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
			title: axis === 'units' ? count + (count === 1 ? ' slot per ' : ' slots per ') + unitLabel
				: 'Request ' + count + (count === 1 ? ' Pod' : ' Pods'),
			x: (a.x + b.x - width) / 2, y: (a.y + b.y - height) / 2,
			width, height, clip: `polygon(${v}% 0, 100% ${u}%, ${u}% 100%, 0 ${v}%)`,
		};
	});
	return { axis, index, stops, choices, motor, cells: order.map((slot) => cells[slot]) };
}

export type PodGauge = NonNullable<ReturnType<typeof podGauge>>;

/** Get placements at the edit instant from the same measured run used for play.
 * A drag owns only this preview, without advancing or editing the live board. */
export function tryFit(play: Playback, choice: Pick<Detent, 'index' | 'value'>, at: number, camera: WorkshopCamera, bases: readonly Foundation[]) {
	if (play.pins[choice.index] === choice.value) return;
	const pins = play.pins.with(choice.index, choice.value);
	const receipt = play.shift.measure(pins);
	const fitted = receipt.fitted!;
	const templates = fitted.map(s => s.controller?.findLast(state => state.at <= at));
	// Each host owns its own reservations and power state. Starting a rental
	// in the preview must not depend on whether it was leased in the live run.
	const hosts = fitted.map(({ host }, pad) => {
		if (!host || !host.placements.length) return;
		const reservation = host.placements.findLast(state => state.at <= at);
		return { reservation, paint: podRack(host, undefined, undefined, undefined, play.addresses?.counters), demand: rackDemand(camera, bases[pad], host) };
	});
	const counters = new Map<number, { installed: boolean; ready: boolean }>();
	if (receipt.addresses?.hosts) for (const [service, pads] of receipt.addresses.hosts) {
		counters.set(service, {
			installed: pads.length > 0,
			ready: pads.some(pad => hosts[pad]?.reservation?.pods.some(p =>
				p.servicePad === service && p.ready && !p.failed)),
		});
	}
	return { index: choice.index, pins, templates, hosts, at, counters };
}

export type PodPreview = ReturnType<typeof tryFit>;

type Pen = CanvasRenderingContext2D;
type Stamp = 'vacant' | 'requested' | 'ready' | 'pending';
type Dies = Partial<Record<Stamp, HTMLCanvasElement>>;
const stamps: Dies = {}, service: Dies = {};
function die(status: Stamp, wide: boolean) {
	const canvas = document.createElement('canvas');
	canvas.width = wide ? 48 : 36;
	canvas.height = wide ? 34 : 30;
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
	if (wide) {
		face(24, 5, 24, 24, '#081322');
		face(24, 3, 24, 24, '#394c5e');
		face(24, 2, 23, 23, '#96a5a2');
		face(24, 3, 21, 21, '#34485b');
		face(32, 10, 7, 18, '#1b2b3c');
		face(32, 12, 4, 14, status === 'ready' ? '#81dab8' : status === 'pending' ? '#efad84' : '#65839a');
		c.translate(2, -2);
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
	paintDies(c, gauge.cells, copies, gauge.axis === 'minimum', pods);
}

function paintDies(c: Pen, cells: PodGauge['cells'], copies: number, wide: boolean, pods?: PodState) {
	const dies = wide ? service : stamps;
	for (const cell of cells) {
		// The minimum is a policy. A scale-down can leave more ready Pods
		// than requested until the next release. Keep their dies visible.
		const state: Stamp = pods && cell.slot < pods.ready ? 'ready'
			: pods && cell.slot < pods.ready + pods.starting ? 'requested'
			: pods && cell.slot < pods.ready + pods.starting + pods.pending ? 'pending'
			: cell.slot < copies ? 'requested' : 'vacant';
		c.drawImage(dies[state] ??= die(state, wide), cell.x - (wide ? 24 : 18), cell.y - 16);
		if (wide && cell.slot < copies) {
			// Retaining pin on the near edge marks the fixed floor.
			c.fillStyle = '#0c1620';
			c.fillRect(cell.x - 10, cell.y + 4, 6, 5);
			c.fillStyle = '#faf5d1';
			c.fillRect(cell.x - 9, cell.y + 5, 4, 3);
		}
	}
}
