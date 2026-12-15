import { cableSheet, drawCable, cableCurve } from '../../factory/ethernet-jack';
import type { Point } from '../../game/polyline';
import { cableSamples } from '../fiber';
import { cargoArt, tray } from '../cargo';
import type { ModuleFrame } from './module-trace';
import { leadMode, platformMount as mount, toolAt, type Platform } from './platform';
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
		if (b.module.input === 'stamp-cpu') return pins[secondary] ? 'both' : 'a';
		const mode = pins[b.index];
		return mode === 0 ? 'a' : mode === 1 ? 'b' : mode === 2 ? 'both' : 'unwired';
	};
	const leads = bays.map((b, i) => {
		if (b.patch < 0 && gate < 0) return;
		const shared = b.unplug === 0;
		const side = i ? 1 : -1;
		const mode = leadMode(b, pins[b.patch] ?? 0);
		const chain = mode === 'peer';
		const open = mode === 'open' && (!shared || tools[i] === 'filter');
		const run = leadPath(x, y, side, chain);
		const curve = cableSamples(cableCurve(run));
		curve.push(run[run.length - 1]);
		const alternate = leadPath(x, y, side, !chain);
		const jack = run[0];
		const input = run[run.length - 1];
		const attached = shared ? chain : mode !== 'open' && tools[i] !== 'empty';
		const dir = -side;
		const color = chain || (b.module.input === 'read-cpu' && tools[i] === 'clone') ? '#8cccb3' : '#90b5d2';
		const anchor = x + side * 92;
		return (frame: ModuleFrame, reduced: boolean, preview: number, screen: number) => {
			const state = frame.sockets[b.index];
			const blocked = state.blocked || (shared && chain && frame.sockets[b.peer].blocked);
			const hot = state.signal || (gate >= 0 && state.phase);
			if (attached && !(shared && preview === b.peer)) {
				drawCable(c, all[cableSheet], run, blocked ? '#f68776' : hot ? '#cef8e6' : color);
				if (chain) {
					// Direction of flow into the receiving worker, visible even while paused.
					c.fillStyle = blocked ? '#46292b' : '#122532';
					c.fillRect(input.x - 7, input.y - 6, 15, 13);
					c.fillStyle = blocked ? '#ff9783' : '#b5f1d6';
					// The chevron points into the receiving bay. A bad lead
					// leaves a crossed contact, even with motion disabled.
					for (let n = -4; n <= 4; n++) {
						const off = 2 - Math.abs(n);
						c.fillRect(input.x + (blocked ? n : off * dir) - 1, input.y + n, 3, 1);
						if (blocked) c.fillRect(input.x - n - 1, input.y + n, 3, 1);
					}
				}
				if (!chain && !state.transfer && !reduced && state.signal) {
					const p = curve[Math.round(((curve.length - 1) * (state.signal - 1)) / 4)];
					c.fillStyle = '#ebfff2';
					c.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 5, 5);
				}
			}
			if (preview === b.index && (!shared || !attached)) {
				// Trace the alternate connection on the actual deck without fitting it.
				const alpha = c.globalAlpha;
				c.globalAlpha = 0.7;
				drawCable(c, all[cableSheet], alternate, '#92f5b7');
				if (!shared && mode === 'open') drawCable(c, all[cableSheet], run, '#92f5b7');
				c.globalAlpha = alpha;
			}
			if (gate < 0) {
				c.fillStyle = blocked || open ? '#f19583' : hot ? '#effff3' : attached ? color : '#6a7e85';
				c.fillRect(jack.x - 3, jack.y - 2, 7, 4);
			} else {
				tray(c, anchor, y - 6, 0, 1, b.module.input === 'loaded', b.module.input === 'loaded');
			}
			const cargo = state.transfer;
			if (attached && cargo && !(shared && preview === b.peer)) {
				const t = reduced ? 1 : Math.max(0, Math.min(1, (screen - cargo.start) / (cargo.end - cargo.start)));
				// Seat the parcel in both sockets even on a short transfer.
				const eased = t * t * (3 - 2 * t);
				const p = curve[Math.round((curve.length - 1) * eased)];
				if (cargo.column >= 3)
					c.drawImage(all[cargoArt], (cargo.column - 3) * 44 + 10, 235, 24, 24, p.x - 12, p.y - 18, 24, 24);
				else c.drawImage(all[cargoArt], cargo.column * 44 + 12, 308, 20, 17, p.x - 10, p.y - 13, 20, 17);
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
	return (frame: ModuleFrame, reduced: boolean, preview: number, screen: number) => {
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
		for (const lead of leads) lead?.(frame, reduced, preview, screen);
		c.globalAlpha = 1;
	};
}
