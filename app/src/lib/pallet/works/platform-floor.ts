import { cableSheet, drawCable } from '../../factory/ethernet-jack';
import type { Point } from '../../game/polyline';
import { cargoArt, tray } from '../cargo';
import type { ModuleFrame } from './module-trace';
import { platformMount as mount, mounts, toolAt, type Platform } from './platform';
import { deckTiles } from './placement';
import { paintPlatform, platformArt, paintTool, type PlatformRoute } from './platform-art';

type Pen = CanvasRenderingContext2D;
export type MountMark = 'selected' | 'hover' | 'available' | undefined;
export interface PlacementPreview {
	readonly marks: ReadonlyMap<number, readonly MountMark[]>;
	readonly pins?: readonly number[];
}

// Highlight the perimeter of the actual mounting plate. Four short
// registration marks leave the center and the moving payload clear.
function corners(c: Pen, x: number, y: number, color: string, length: number) {
	c.fillStyle = color;
	for (let n = 0; n < length; n++) {
		const d = Math.round((n * 7) / 12);
		for (let sign = -1; sign <= 1; sign += 2) {
			c.fillRect(x + sign * (41 - n) - 1, y + d - 1, 3, 2);
			c.fillRect(x + sign * (41 - n) - 1, y - d - 1, 3, 2);
			c.fillRect(x + sign * n, y - 24 + d - 1, 2, 2);
			c.fillRect(x + sign * n, y + 24 - d - 1, 2, 2);
		}
	}
}

// The two fixed, independent request lanes on the introductory platform.
export function replyPath(x: number, y: number, side: number) {
	return [
		{ x: x + mount.spacing * side, y: y + mount.output },
		{ x: x + 12 * side, y: y + 18 },
	];
}

// Registered with the exposed shoe on each tool. One lattice step is 12:7.
export function slidePoint(x: number, y: number, side: number, progress: number) {
	return { x: x + side * Math.round(48 - 36 * progress), y: y + Math.round(-9 + 21 * progress) };
}

function directionMark(c: Pen, x: number, y: number, side: number, lit: boolean, blocked: boolean) {
	c.fillStyle = blocked ? '#ff9783' : lit ? '#fcfff1' : '#8ce4c5';
	if (blocked) {
		for (let i = -4; i <= 4; i++) {
			c.fillRect(x + i - 1, y + i, 3, 1);
			c.fillRect(x - i - 1, y + i, 3, 1);
		}
		return;
	}
	// Project a broad arrow along the working surface of the steel slide.
	for (let n = -5; n <= 4; n++) {
		const ry = Math.round((n * 7) / 12);
		c.fillRect(x - side * n - 1, y + ry - 1, 2, 2);
	}
	c.fillRect(x - side * 3 - 1, y - 2, 2, 6);
	c.fillRect(x + (side > 0 ? -4 : -3), y + 2, 8, 2);
}

export function platformFloor(
	c: Pen,
	all: Record<string, HTMLImageElement>,
	{ x, y }: Point,
	host: Platform,
	pins: readonly number[],
) {
	const { pad, bays, gate, secondary } = host;
	const img = all[platformArt];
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
	if (bays[0].patch < 0) {
		const tools = bays.map((b) => toolAt(b, pins[b.index]));
		const paths = gate >= 0 ? [-1, 1].map((side) => replyPath(x, y, side)) : [];
		return (frame: ModuleFrame, reduced: boolean) => {
			const state = frame.hosts[pad];
			const a = frame.sockets[bays[0].index].phase,
				b = frame.sockets[bays[1].index].phase;
			const reply = gate >= 0 ? (pins[gate] ? frame.sockets[gate].phase : -1) : state.returning ? 3 : 0;
			paintPlatform(
				c,
				img,
				x,
				y,
				tools[0],
				tools[1],
				reduced && a ? 2 : a,
				reduced && b ? 2 : b,
				reduced && reply > 0 ? 2 : reply,
				state.offline,
				direction(frame, 0),
				direction(frame, 1),
			);
			for (let i = 0; i < paths.length; i++) {
				const loaded = bays[i].module.input === 'loaded';
				drawCable(c, all[cableSheet], paths[i], frame.sockets[bays[i].index].phase ? '#cef8e6' : '#90b5d2');
				tray(c, x + (i ? 92 : -92), y - 6, 0, 1, loaded, loaded);
			}
		};
	}

	// Project the same saved CPU positions used for input. A preview has
	// no traffic of its own and never modifies the measured frame.
	const arrange = (settings: readonly number[]) => {
		const tiles = deckTiles(host, settings);
		const sockets = tiles.map((bay, tile) => {
			if (!bay) return;
			const tool = toolAt(bay, settings[bay.index]);
			if (tool === 'empty') return;
			const side = tile === 2 ? 0 : tile ? 1 : -1;
			return {
				tool,
				bay,
				side,
				x: x + mounts[tile].x,
				y: y + mounts[tile].y,
				route: bay === bays[0] ? 0 : 1,
			};
		});
		const head = sockets[0] ?? sockets[1];
		const tail = sockets[2];
		const side = head?.side ?? 0;
		const path =
			head && tail ? Array.from({ length: 37 }, (_, i) => slidePoint(x, y, side, i / 36)) : undefined;
		return { sockets, head, tail, path };
	};
	const installed = arrange(pins);
	let last: PlacementPreview | undefined;
	let ghost: ReturnType<typeof arrange> | undefined;
	return (frame: ModuleFrame, reduced: boolean, preview: PlacementPreview | undefined, screen: number) => {
		if (preview !== last) {
			last = preview;
			const next = preview?.pins;
			ghost =
				next && bays.some((b) => next[b.index] !== pins[b.index] || next[b.patch] !== pins[b.patch])
					? arrange(next)
					: undefined;
		}
		const { sockets, head, tail, path } = ghost ?? installed;
		const state = frame.hosts[pad];
		const offline = state.offline && !ghost;
		c.drawImage(img, 0, offline ? 1248 : 1088, 256, 160, x - 128, y - 101, 256, 160);
		if (offline) c.drawImage(img, 304, 96, 48, 48, x - 24, y - 103, 48, 48);
		const alpha = c.globalAlpha;
		for (let i = 0; i < sockets.length; i++) {
			const item = sockets[i];
			if (!item) continue;
			const current = frame.sockets[item.bay.index];
			const phase = ghost ? 0 : current.phase;
			if (ghost && installed.sockets[i]?.tool !== item.tool) c.globalAlpha = alpha * 0.65;
			paintTool(
				c,
				img,
				item.x,
				item.y,
				item.tool,
				reduced && phase ? 2 : phase,
				offline,
				direction(frame, item.route),
			);
			c.globalAlpha = alpha;
			if (ghost || offline) continue;
			const waiting = current.parcels;
			const stackX = item.side ? x + item.side * 88 : x - (head?.side ?? -1) * 48;
			const stackY = item.side ? y - 8 : y + 23;
			for (let j = 0; j < waiting.length; j++)
				c.drawImage(
					all[cargoArt],
					waiting[j] * 44 + 12,
					308,
					20,
					17,
					stackX - 10,
					stackY - 17 - 10 * j,
					20,
					17,
				);
		}
		if (path && head && tail) {
			const from = frame.sockets[head.bay.index];
			const to = frame.sockets[tail.bay.index];
			const blocked = !ghost && (from.blocked || to.blocked);
			const moving = !ghost && !offline && from.transfer;
			c.drawImage(
				img,
				head.side < 0 ? 256 : 320,
				offline ? 1232 : 1184,
				64,
				48,
				x + head.side * 30 - 32,
				y - 22,
				64,
				48,
			);
			if (offline) c.globalAlpha = alpha * 0.4;
			directionMark(c, x + head.side * 30, y + 2, head.side, !!moving || !!ghost, blocked);
			c.globalAlpha = alpha;
			if (moving) {
				const t = reduced
					? 1
					: Math.max(0, Math.min(1, (screen - moving.start) / (moving.end - moving.start)));
				const p = path[Math.round((path.length - 1) * t * t * (3 - 2 * t))];
				if (moving.column >= 3)
					c.drawImage(all[cargoArt], (moving.column - 3) * 44 + 10, 235, 24, 24, p.x - 12, p.y - 18, 24, 24);
				else c.drawImage(all[cargoArt], moving.column * 44 + 12, 308, 20, 17, p.x - 10, p.y - 13, 20, 17);
			}
		}
		const marks = preview?.marks.get(pad);
		for (let i = 0; i < mounts.length; i++) {
			const item = sockets[i];
			const failed = !ghost && !!item && (state.refused || frame.sockets[item.bay.index].blocked);
			const mark = marks?.[i];
			if (!mark && !failed) continue;
			const color = failed
				? '#ff9783'
				: mark === 'selected'
					? '#fff9e7'
					: mark === 'hover'
						? '#a4e3ff'
						: '#79e6b2';
			corners(c, x + mounts[i].x, y + mounts[i].y - 4, color, mark === 'available' ? 9 : 16);
		}
		const reply = offline ? 7 : state.returning && !ghost ? (reduced ? 3 : 1 + state.returnPhase) : 1;
		c.drawImage(
			img,
			256 + (reply % 4) * 48,
			1088 + Math.floor(reply / 4) * 48,
			48,
			48,
			x - 24,
			y + 8,
			48,
			48,
		);
	};
}
