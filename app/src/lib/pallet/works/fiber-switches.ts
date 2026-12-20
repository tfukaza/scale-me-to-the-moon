import type { Point } from '../../game/polyline';
import { cableKey, fabricBranches, fiberPitchLimit } from './cable-key';
import type { Layout } from './construction';
import type { Playback } from './playback';
import { groundOffset, halfTile, type WorkshopCamera } from '$lib/render/workshop-camera';
import { contactShadow } from './workshop-deck';

export const fabricSheet = '/machines/fabric.png';
export { fabricBranches } from './cable-key';
export const switchSheet = '/machines/fiber-switch.png';

/** Distance from the glass centre, as a fraction of the contact's reach. */
export function fabricPose(distance: number, reduced = false) {
	if (distance >= 1) return 0;
	return reduced ? 3 : Math.min(3, Math.ceil(4 * (1 - distance)));
}

export function fabricBody(
	c: CanvasRenderingContext2D, sheet: CanvasImageSource, x: number, y: number, pose: number,
) {
	c.drawImage(sheet, pose * 112, 0, 112, 88, x - 56, y - 52, 112, 88);
}

export interface FiberSwitch extends Point {
	fabric: boolean;
	owner: number;
	bay: number;
	peers: number[];
}

export function toggleSwitch(layout: Layout, { owner, bay, fabric }: FiberSwitch): Layout {
	const site = layout[owner];
	if (!site) return layout;
	if (fabric) return layout.with(owner, { ...site, fabric: site.fabric === bay ? undefined : bay });
	const current = site.switches ?? [];
	const switches = current.includes(bay) ? current.filter(b => b !== bay) : [...current, bay];
	return layout.with(owner, { ...site, switches: switches.length ? switches : undefined });
}

// The switch lives in a service aisle beside the machine. Keep every other
// foundation (including vacant sites), its casing and its controls clear.
// Reserve one contact for the trunk. The others take individual fibers.
export function switchSites(play: Playback, layout: Layout, positions: readonly Point[], camera: WorkshopCamera) {
	const installed: FiberSwitch[] = [];
	const choices: FiberSwitch[] = [];
	// A fixed site has edges to keep clear; the open floor has none.
	const site = play.shift.card.site;
	const feeds = new Map<number, number[]>();
	for (const [i, s] of play.shift.card.sockets.entries()) {
		if (s.jack === undefined || !play.pins[i] || play.flights.cuts.has(cableKey(s.jack, s.pad))) continue;
		let peers = feeds.get(s.jack);
		if (!peers) feeds.set(s.jack, peers = []);
		peers.push(s.pad);
	}
	function fitting(owner: number, bay: number, peers: number[], fabric: boolean) {
		const here = positions[owner];
		const steps = fabric ? 14 : 12;
		const anchor = {
			x: here.x + (bay % 2 ? 8 : -8) * halfTile.x,
			y: here.y + (bay >= 2 ? steps : -steps) * halfTile.y,
		};
		const { x, y } = camera.anchor(camera.foundation(anchor, fabric ? 2 : 1));
		const distance = (i: number) => Math.hypot(positions[i].x - x, (positions[i].y - y) * halfTile.x / halfTile.y);
		const nearest = peers.slice().sort((a, b) => distance(a) - distance(b) || a - b).slice(0, fabric ? fabricBranches : fiberPitchLimit - 1);
		return { owner, bay, fabric, x, y, peers: nearest };
	}
	function install(owner: number, bay: number, fabric: boolean) {
		const peers = feeds.get(owner) ?? [];
		const s = fitting(owner, bay, peers, fabric);
		installed.push(s);
		feeds.set(owner, peers.filter(i => !s.peers.includes(i)));
	}
	for (const [owner, pad] of layout.entries()) {
		for (const bay of pad?.switches ?? []) install(owner, bay, false);
		if (pad?.fabric !== undefined) install(owner, pad.fabric, true);
	}
	for (const [owner, peers] of feeds) {
		if (peers.length < 2) continue;
		for (const fabric of [false, true]) {
			if (fabric && layout[owner]?.fabric !== undefined) continue;
			for (let bay = 0; bay < 4; bay++) {
				const s = fitting(owner, bay, peers, fabric);
				const edge = fabric ? 60 : 48;
				if (site && (s.x < edge || s.x > site.width - edge || s.y < 64 || s.y > site.height - 42)) continue;
				if (positions.some(p => Math.abs(p.x - s.x) < 88 && Math.abs(p.y - s.y) < 135)) continue;
				if (installed.some(p => Math.abs(p.x - s.x) < (p.fabric || fabric ? 106 : 72) &&
					Math.abs(p.y - s.y) < (p.fabric || fabric ? 75 : 58))) continue;
				choices.push(s);
			}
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
	if (s.fabric) fabricBody(c, sheet, s.x, y, activity);
	else c.drawImage(sheet, activity * 64, 0, 64, 64, s.x - 32, y - 42, 64, 64);
	if (ghost) c.globalAlpha = 1;
}

export function switchShadow(c: CanvasRenderingContext2D, s: FiberSwitch) {
	contactShadow(c, s.x, s.y - groundOffset, s.fabric ? 2 : 1);
}
