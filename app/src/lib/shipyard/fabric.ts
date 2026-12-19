import type { Point } from '../game/polyline';
import { raisedCable } from '../factory/floor-cable';
import { drawFiber, fiberColors } from '../pallet/fiber-material';
import { cableSamples } from '../pallet/fiber';
import { planFibers } from '../pallet/works/fiber-bundles';
import { loom } from '../pallet/works/loom';
import { WorkshopCamera, groundOffset } from '../pallet/works/workshop-camera';
import { trunkGlassRise } from './cable-run';
import { berth, cable, database, replica, panel, feedPanel, trunk, type Wiring } from './layout';

export const cabinetSheet = '/machines/server-cabinet.png';
export const cabinetRise = 24;
export function cabinet(c: CanvasRenderingContext2D, sheet: CanvasImageSource, x: number, y: number, renderer: boolean) {
	c.drawImage(sheet, renderer ? 112 : 0, 0, 112, 108, x - 56, y - 72, 112, 108);
}

// Translate the same physical router into the yard camera's coordinate
// system. One patch per server. No adjacency test can create a connection.
export function patchCords(network: Wiring, centres: readonly Point[]) {
	const w = 7400, h = 5200;
	const camera = new WorkshopCamera({ w, h });
	const nodes: Point[] = [];
	const reserved: Point[] = [];
	const indices = new Map<number, number>();
	const compact = new Set<number>();
	const hosts: number[] = [];
	for (let id = 0; id < network.plan.length; id++) {
		const n = network.plan[id];
		if (!n) continue;
		const p = centres[id];
		if (trunk(n)) {
			const mask = network.ports[id];
			for (let i = 0; i < 2; i++) if (mask & (1 << i))
				for (let j = 0; j <= 2 * berth; j++) reserved.push({
					x: p.x + w / 2 + j * (i ? -12 : 12), y: p.y + h / 2 + j * 7,
				});
			if (n === cable) continue;
		}
		indices.set(id, nodes.length);
		if (id !== database && id !== replica) compact.add(nodes.length);
		nodes.push({ x: p.x + w / 2, y: p.y + h / 2 + groundOffset });
		if (n > cable && network.plan[feedPanel(id, n)] === panel) hosts.push(id);
	}
	const pairs: [number, number][] = hosts.map(id => [indices.get(id)!, indices.get(feedPanel(id, network.plan[id]))!]);
	const routes = loom(w, h, nodes, pairs, undefined, undefined, compact, camera, [], undefined, { trunkPoints: reserved });
	for (const path of routes) for (const p of path) {
		p.x -= w / 2;
		p.y -= h / 2;
	}
	const colors = hosts.map(id => network.parent[id] < 0 ? '#627183' : fiberColors[1]);
	const runs = planFibers(routes, colors, hosts).paths.map(path => 'mounts' in path ? path : raisedCable(path));
	const leads = new Map<number, Point[]>();
	for (const [i, run] of runs.entries()) {
		const host = hosts[i];
		const p = centres[feedPanel(host, network.plan[host])];
		// The jacket ends at the rim. The optical core continues under
		// the panel cover to meet the shared trunk at its centre.
		leads.set(host, cableSamples([...run.pts, { x: p.x, y: p.y - trunkGlassRise }]));
	}
	function paint(c: CanvasRenderingContext2D, sheet: HTMLImageElement, changed?: Set<number>, selected = -1) {
		for (const [i, run] of runs.entries()) {
			const host = hosts[i];
			if (selected >= 0) {
				if (host === selected || feedPanel(host, network.plan[host]) === selected)
					drawFiber(c, sheet, run.mounts, colors[i], 'fiber', network.parent[host] < 0 ? 'cut' : 'ready');
			} else if (!changed || changed.has(host)) drawFiber(c, sheet, run.mounts, colors[i]);
		}
	}
	return { leads, paint };
}
