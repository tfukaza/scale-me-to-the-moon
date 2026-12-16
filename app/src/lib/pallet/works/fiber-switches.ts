import type { Point } from '../../game/polyline';
import { cableKey, fiberPitchLimit } from './cable-key';
import type { Layout } from './construction';
import type { Playback } from './playback';
import { groundOffset, halfTile } from './workshop-camera';

export const switchSheet = '/machines/fiber-switch.png';
export interface FiberSwitch extends Point {
	owner: number;
	bay: number;
	peers: number[];
}

export function toggleSwitch(layout: Layout, { owner, bay }: FiberSwitch): Layout {
	const site = layout[owner];
	if (!site) return layout;
	const current = site.switches ?? [];
	const switches = current.includes(bay) ? current.filter(b => b !== bay) : [...current, bay];
	const { x, y } = site;
	return layout.with(owner, switches.length ? { x, y, switches } : { x, y });
}

// The switch lives in a service aisle beside the machine. Keep every other
// foundation (including vacant sites), its casing and its controls clear.
// Reserve one contact for the trunk. The others take individual fibers.
export function switchSites(play: Playback, layout: Layout, positions: readonly Point[]) {
	const installed: FiberSwitch[] = [];
	const choices: FiberSwitch[] = [];
	const site = play.shift.card.site;
	if (!site) return { installed, choices };
	const feeds = new Map<number, number[]>();
	for (const [i, s] of play.shift.card.sockets.entries()) {
		if (s.jack === undefined || !play.pins[i] || play.flights.cuts.has(cableKey(s.jack, s.pad))) continue;
		let peers = feeds.get(s.jack);
		if (!peers) feeds.set(s.jack, peers = []);
		peers.push(s.pad);
	}
	function fitting(owner: number, bay: number, peers: number[]) {
		const here = positions[owner];
		const x = here.x + (bay % 2 ? 8 : -8) * halfTile.x;
		const y = here.y + (bay >= 2 ? 12 : -12) * halfTile.y;
		const distance = (i: number) => Math.hypot(positions[i].x - x, (positions[i].y - y) * halfTile.x / halfTile.y);
		const nearest = peers.slice().sort((a, b) => distance(a) - distance(b) || a - b).slice(0, fiberPitchLimit - 1);
		return { owner, bay, x, y, peers: nearest };
	}
	for (const [owner, pad] of layout.entries()) {
		for (const bay of pad?.switches ?? []) {
			const peers = feeds.get(owner) ?? [];
			const s = fitting(owner, bay, peers);
			installed.push(s);
			feeds.set(owner, peers.filter(i => !s.peers.includes(i)));
		}
	}
	for (const [owner, peers] of feeds) {
		if (peers.length < 2) continue;
		for (let bay = 0; bay < 4; bay++) {
			const s = fitting(owner, bay, peers);
			if (s.x < 48 || s.x > site.width - 48 || s.y < 64 || s.y > site.height - 42) continue;
			if (positions.some(p => Math.abs(p.x - s.x) < 88 && Math.abs(p.y - s.y) < 135)) continue;
			if (installed.some(p => Math.abs(p.x - s.x) < 72 && Math.abs(p.y - s.y) < 58)) continue;
			choices.push(s);
		}
	}
	return { installed, choices };
}

/** Keep a one-to-one mapping from logical fibers to removable branches.
 * The appended shared trunks have no independent calls, events or clocks. */
export function branchWires(
	positions: readonly Point[], wires: [number, number][], switches: readonly FiberSwitch[],
) {
	const trunk = new Map<number, number>();
	const pairs = wires.slice();
	const coords = positions.slice();
	for (const s of switches) {
		const pad = coords.push(s) - 1;
		const index = pairs.push([s.owner, pad]) - 1;
		for (const peer of s.peers) trunk.set(cableKey(s.owner, peer), index);
	}
	for (const [k, [i, j]] of wires.entries()) {
		const t = trunk.get(cableKey(i, j));
		if (t === undefined) continue;
		const [owner, box] = pairs[t];
		pairs[k] = owner === i ? [box, j] : [i, box];
	}
	return { coords, pairs, trunk };
}

export function switchBody(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, s: FiberSwitch, activity: number, ghost = false,
) {
	const y = s.y - groundOffset;
	if (ghost) c.globalAlpha = 0.62;
	c.drawImage(sheet, activity * 64, 0, 64, 64, s.x - 32, y - 42, 64, 64);
	if (ghost) c.globalAlpha = 1;
}

export function switchShadow(c: CanvasRenderingContext2D, s: FiberSwitch) {
	const y = s.y - groundOffset;
	for (let edge = 3; edge >= 0; edge--) {
		c.fillStyle = edge === 0 ? '#09121dcc' : '#080f1b32';
		const h = 14 + edge;
		for (let j = -h; j <= h; j++) {
			const w = Math.round((h - Math.abs(j)) * 24 / 14);
			c.fillRect(s.x - w, y + j + 2, w * 2 + 1, 1);
		}
	}
}
