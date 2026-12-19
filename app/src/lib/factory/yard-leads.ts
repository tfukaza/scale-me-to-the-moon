import { type InfrastructureFrame } from '../game/infrastructure/runtime';
import { deck, fiberArea, type Area, type HostPlan, type Region } from '../game/infrastructure/plan';
import { polylineLength } from '../game/polyline';
import { type FloorRoute } from './floor-renderer';
import { cablePaths, project, type CableNode } from './isometric';
import { tileSize, type Board } from './topology';

const origin = project({ x: 0, y: 0 });

// The adapter occupies two courses inside the reserved landing.
export const fiberBase = { ...fiberArea, height: 2 };

// Use the same sockets and bends as the larger floor. Only the camera
// origin differs. Keep paths until a lease, traffic lane or layout changes.
export class YardLeads {
	private hosts?: HostPlan[];
	private routes: FloorRoute[] = [];
	private readonly active = new Set<string>();
	private readonly pending = new Set<string>();

	read(hosts: HostPlan[], region: Region, frame: InfrastructureFrame, offset: { x: number; y: number }) {
		const district = frame.districts.find((d) => d.id === region.id);
		this.pending.clear();
		for (const n of frame.nodes) {
			if (n.region !== region.id || n.managed) continue;
			if (district?.fiber && n.ingress) this.pending.add('fiber>' + n.id);
			if (district?.waiting !== undefined && n.pods.some((p) => p.image === 'ffmpeg')) this.pending.add('queue>' + n.id);
		}
		let changed = hosts !== this.hosts || this.active.size !== this.pending.size;
		for (const key of this.pending) if (!this.active.has(key)) changed = true;
		if (!changed) return this.routes;
		this.hosts = hosts;
		this.active.clear();
		const links: Board['links'] = [];
		const nodes = new Map<string, CableNode>();
		function add(id: string, rect: Area) {
			const { x, y, width, height } = rect;
			nodes.set(id, {
				id, kind: 'app', x: (x + width / 2) * tileSize, y: (y + height / 2) * tileSize,
				span: { width: width * tileSize, height: height * tileSize },
			});
		}
		add('fiber', fiberBase);
		// Queue sits just outside the north side of the playable rectangle.
		if (district?.waiting !== undefined) add('queue', { x: 5, y: -3.5, width: 1, height: 1 });
		if (region.control) add('control', { ...region.control, width: 3, height: 3 });
		for (const h of hosts) {
			add(h.id, h);
			for (const from of ['fiber', 'queue']) {
				const key = from + '>' + h.id;
				if (this.pending.has(key)) {
					links.push([from, h.id]);
					this.active.add(key);
				}
			}
		}
		const paths = cablePaths(links, nodes, {
			x: 0, y: -4 * tileSize, width: deck.width * tileSize,
			height: (deck.height + 4) * tileSize, base: deck.width * tileSize,
		});
		this.routes = Array.from(paths, ([id, pts]) => {
			for (const p of pts) {
				p.x += offset.x - origin.x;
				p.y += offset.y - origin.y;
			}
			return { id, pts, length: polylineLength(pts), down: false, mismatch: '', yardStart: id.startsWith('fiber>'), yardEnd: true,
				jacket: id.startsWith('queue>') ? '#a59980' : '#769795' };
		});
		return this.routes;
	}
}
