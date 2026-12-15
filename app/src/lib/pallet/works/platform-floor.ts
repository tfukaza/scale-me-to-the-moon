import { cableSheet, drawCable, cableCurve } from '../../factory/ethernet-jack';
import type { Point } from '../../game/polyline';
import { cargoArt, tray } from '../cargo';
import type { ModuleFrame } from './module-trace';
import { platformMount as mount, toolAt, type Platform } from './platform';
import { paintPlatform, platformArt, type PlatformRoute } from './platform-art';

type Pen = CanvasRenderingContext2D;

/** A local lead has no network delay. The illuminated core trails a measured
 * handoff, including one that enters the next CPU's queue immediately. */
export function leadPath(x: number, y: number, side: number, chain: boolean) {
	const at = (dx: number, dy: number) => ({ x: x + dx * side, y: y + dy });
	const start = at(mount.spacing, mount.output);
	return chain ? [start, at(24, 11), at(-24, -17)] : [start, at(12, 18)];
}

export function platformFloor(
	c: Pen,
	all: Record<string, HTMLImageElement>,
	{ x, y }: Point,
	{ pad, bays, gate, secondary }: Platform,
	pins: readonly number[],
) {
	const tools = bays.map((b) => toolAt(b, pins[b.index]));
	const direction = (frame: ModuleFrame, i: number): PlatformRoute => {
		const b = bays[i];
		if (!b.module.outputs) return 'unwired';
		const [a, other] = b.module.outputs;
		const live = frame.sockets[b.index].destinations;
		if (live.length) return live.includes(a) ? (live.includes(other) ? 'both' : 'a') : 'b';
		if (b.module.input === 'router') return pins[secondary] ? 'both' : 'a';
		const mode = pins[b.index];
		return mode === 0 ? 'a' : mode === 1 ? 'b' : mode === 2 ? 'both' : 'unwired';
	};
	const leads = bays.map((b, i) => {
		if (b.patch < 0 && gate < 0) return;
		const matcher = b.module.input === 'matcher';
		const side = i ? 1 : -1;
		const setting = pins[b.patch] ?? 0;
		const run = leadPath(x, y, side, setting === 1);
		const curve = cableCurve(run);
		const alternate = leadPath(x, y, side, setting !== 1);
		const jack = run[0];
		const input = run[run.length - 1];
		const attached = (matcher ? setting === 1 : setting !== 2) && tools[i] !== 'empty';
		const dir = -side;
		const color = setting === 1 ? '#8cccb3' : '#90b5d2';
		const anchor = x + side * 92;
		return (frame: ModuleFrame, reduced: boolean, preview: number) => {
			const state = frame.sockets[b.index];
			const hot = state.signal || (gate >= 0 && state.phase);
			if (attached) {
				drawCable(c, all[cableSheet], run, state.blocked ? '#db786e' : hot ? '#cef8e6' : color);
				if (setting === 1) {
					// Direction of flow into the receiving worker, visible even while paused.
					c.fillStyle = '#122532';
					c.fillRect(input.x - 5, input.y - 4, 11, 9);
					c.fillStyle = '#b5f1d6';
					for (let n = 0; n < 4; n++) c.fillRect(input.x + (n - 1) * dir, input.y - 3 + n, 1, 7 - n * 2);
				}
				if (hot && !reduced && state.signal) {
					const p = curve[Math.round(((curve.length - 1) * (state.signal - 1)) / 4)];
					c.fillStyle = '#ebfff2';
					c.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 5, 5);
				}
			}
			if (preview === b.index && (!matcher || !attached)) {
				// Trace the alternate connection on the actual deck without fitting it.
				const alpha = c.globalAlpha;
				c.globalAlpha = 0.7;
				drawCable(c, all[cableSheet], alternate, '#92f5b7');
				if (setting === 2) drawCable(c, all[cableSheet], run, '#92f5b7');
				c.globalAlpha = alpha;
			}
			if (gate < 0) {
				c.fillStyle =
					state.blocked || setting === 2 || (matcher && !attached)
						? '#f19583'
						: hot
							? '#effff3'
							: attached
								? color
								: '#6a7e85';
				c.fillRect(jack.x - 3, jack.y - 2, 7, 4);
			} else {
				tray(c, anchor, y - 6, 0, 1, b.module.input === 'loaded', b.module.input === 'loaded');
			}
			for (let j = 0; j < state.parcels.length; j++)
				c.drawImage(
					all[cargoArt],
					state.parcels[j] * 44 + 12,
					308,
					20,
					17,
					anchor - 10,
					y - 26 - 10 * j,
					20,
					17,
				);
		};
	});
	return (frame: ModuleFrame, reduced: boolean, preview: number) => {
		const host = frame.hosts[pad];
		const a = frame.sockets[bays[0].index].phase,
			b = frame.sockets[bays[1].index].phase;
		const reply = gate >= 0 ? (pins[gate] ? frame.sockets[gate].phase : -1) : host.returning ? 3 : 0;
		paintPlatform(
			c,
			all[platformArt],
			x,
			y,
			tools[0],
			tools[1],
			reduced && a ? 2 : a,
			reduced && b ? 2 : b,
			reduced && reply > 0 ? 2 : reply,
			host.offline,
			direction(frame, 0),
			direction(frame, 1),
		);
		if (host.offline) c.globalAlpha = 0.48;
		for (const lead of leads) lead?.(frame, reduced, preview);
		c.globalAlpha = 1;
	};
}
