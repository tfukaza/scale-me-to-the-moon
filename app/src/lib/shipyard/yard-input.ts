import { fabricBranches } from '../pallet/works/cable-key';
import {
	capacity,
	trunk,
	cell,
	key,
	zone,
	fits,
	fixtureAt,
	type Layout,
	type Stroke,
	type Lease,
	type Tool,
} from './layout';
import type { Glyph } from '../factory/pixel-glyphs';

export const kit: { tool: Tool; name: string; icon: Glyph; tip: string }[] = [
	{ tool: 'look', name: 'Inspect', icon: 'Search', tip: 'Tap a host to check its queue. Drag to pan.' },
	{ tool: 'bank', name: 'Bank', icon: 'Layers3', tip: 'Drag from the trunk to install a panel and wired pairs.' },
	{ tool: 'api', name: 'API', icon: 'Server', tip: 'Place an API server, then use Fiber to reach a panel.' },
	{ tool: 'render', name: 'Render', icon: 'Cpu', tip: 'Place a renderer, then use Fiber to reach a panel.' },
	{
		tool: 'cable',
		name: 'Fabric',
		icon: 'Fabric',
		tip: 'Drag between panels. Buildings need a separate fiber.',
	},
	{ tool: 'panel', name: 'Panel', icon: 'PatchPanel', tip: 'Fit a panel on the fabric for up to ' + fabricBranches + ' fibers.' },
	{ tool: 'fiber', name: 'Fiber', icon: 'Cable', tip: 'Select a building and a panel. Repeat to unplug.' },
	{ tool: 'remove', name: 'Remove', icon: 'Trash2', tip: 'Drag to clear a row. Every edit can be undone.' },
];
export const rentals: { lease: Lease; name: string; tip: string }[] = [
	{ lease: 'warm', name: 'Warm', tip: 'Ready in 1 s · 0.08 cr/s' },
	{ lease: 'reserved', name: 'Reserved', tip: 'Ready in 4 s · 0.05 cr/s, even in shortages' },
	{ lease: 'elastic', name: 'Elastic', tip: 'Starts on demand in 4 s · 0.08 cr/s in use' },
];
// Find open space to stamp a pair of racks off a real live trunk. The
// resulting brush stroke is identical to the one the player can drag.
export function nextBank(plan: Layout, parent: Int16Array, lease: Lease, feed: 'A' | 'B') {
	let best: Stroke | undefined;
	let score = 0;
	let remaining = capacity;
	for (const n of plan) if (n > 1) remaining--;
	const available = Math.floor(remaining / 2);
	// Prefer expanding a spine from its last live junction. Continue
	// complete rows before widening one, and never cross another host.
	const dx = feed === 'A' ? -1 : 1;
	let last = 0;
	for (let y = 1; y <= 24 && available; y++) {
		const id = key(16, y);
		if (plan[id] > 1) break;
		if (parent[id] >= 0) last = y;
		if (y % 3) continue;
		const length = Math.min(6, available);
		let room = true;
		for (let offset = 1; offset <= length && room; offset++) {
			for (let v = y - 1; v <= y + 1; v++)
				if (fixtureAt(key(16 + offset * dx, v)) || plan[key(16 + offset * dx, v)]) room = false;
		}
		if (room)
			return {
				from: { x: 16, y },
				to: { x: 16 + dx * length, y },
				lead: { x: 16, y: last },
				tool: 'bank',
				lease,
			} satisfies Stroke;
	}
	for (let id = 0; id < plan.length; id++) {
		if (!trunk(plan[id]) || parent[id] < 0) continue;
		const from = cell(id);
		for (const [dx, dy] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		]) {
			for (let length = 1; length <= Math.min(6, available); length++) {
				const x = from.x + dx * length,
					y = from.y + dy * length;
				if (
					[-1, 0, 1].some(
						(s) =>
							!fits(x + s * dy, y + s * dx) ||
							zone(x + s * dy) !== feed ||
							fixtureAt(key(x + s * dy, y + s * dx)) ||
							plan[key(x + s * dy, y + s * dx)],
					)
				)
					break;
				const value = length - Math.abs(from.y - 13) * 0.01 - Math.abs(from.x - 16) * 0.02;
				if (value > score) {
					score = value;
					best = { from, to: { x, y }, tool: 'bank', lease };
				}
			}
		}
	}
	return best;
}
