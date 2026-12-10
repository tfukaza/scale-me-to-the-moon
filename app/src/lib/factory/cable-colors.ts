import type { Point } from '$lib/game/polyline';
import { unproject } from './isometric';

const jackets = ['#83aaa6', '#849fb8', '#9aa981', '#ab96b0', '#b8aa89'];

// Prefer different jackets on a shared machine and on nearby parallel runs.
// This runs only when routed geometry changes.
export function cableColors(paths: ReadonlyMap<string, readonly Point[]>) {
	const colors = new Map<string, string>();
	const used = new Map<string, number[]>();
	for (const id of [...paths.keys()].sort()) {
		const points = paths.get(id)!;
		const neighbors = new Set<string>(id.split('>').map(node => 'port:' + node));
		for (let i = 1; i < points.length; i++) {
			const a = unproject(points[i - 1]), b = unproject(points[i]);
			const horizontal = Math.abs(a.y - b.y) < 0.001;
			const lane = Math.floor((horizontal ? a.y : a.x) / 48);
			const start = horizontal ? a.x : a.y, end = horizontal ? b.x : b.y;
			for (let t = Math.floor(Math.min(start, end) / 64); t <= Math.floor(Math.max(start, end) / 64); t++)
				neighbors.add((horizontal ? 'h' : 'v') + lane + ',' + t);
		}
		const scores = jackets.map(() => 0);
		for (const key of neighbors)
			for (const index of used.get(key) ?? []) scores[index] += key.startsWith('port:') ? 20 : 1;
		let hash = 0;
		for (const ch of id) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
		let best = hash % jackets.length;
		for (let i = 0; i < scores.length; i++) if (scores[i] < scores[best]) best = i;
		colors.set(id, jackets[best]);
		for (const key of neighbors) {
			const entries = used.get(key);
			if (entries) entries.push(best);
			else used.set(key, [best]);
		}
	}
	return colors;
}

export function cableJacket(route: { down: boolean; mismatch: string; jacket?: string }) {
	return route.down ? '#d08a76' : route.mismatch ? '#d7a268' : route.jacket ?? jackets[0];
}
