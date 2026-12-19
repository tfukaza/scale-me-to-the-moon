import { modemClearance } from '../factory/desk-modem';
import { gridMachine, platformAt } from '../factory/topology';
import { cablePaths, project } from '../factory/isometric';
import { machineSprite } from '../factory/machine-sprites';
import type { FloorFrame } from '../factory/floor-renderer';
import { polylineLength } from '../game/polyline';
import { install, makeInstallation } from './equipment';
import type { StoryDiagram } from './guided-scripts';

/** A stop highlights one node before any outbound cable is used. */
export function diagramFloor(diagram: StoryDiagram, selected: number | { stop: string }): FloorFrame {
	const board = makeInstallation();
	for (const n of diagram.nodes) {
		const node = install(board, n.tool, n.x, n.y, n.id);
		if (n.art) node.art = n.art;
	}
	const links = new Set<string>();
	for (const { path } of diagram.routes) {
		for (let i = 1; i < path.length; i++) {
			const id = path[i - 1] + '>' + path[i];
			if (!links.has(id)) board.links.push([path[i - 1], path[i]]);
			links.add(id);
		}
	}
	const platforms = diagram.platforms.map(p => ({ ...p, base: p.width }));
	const width = Math.max(...platforms.map(p => p.x + p.width));
	const height = Math.max(...platforms.map(p => p.y + p.height));
	const deck = { x: 0, y: 0, width, height, base: width };
	const grid = board.nodes.map(node => gridMachine(node, platformAt(platforms, node) ?? deck));
	const corners = platforms.flatMap(p => [
		project(p), project({ x: p.x + p.width, y: p.y + p.height }),
		project({ x: p.x, y: p.y + p.height }), project({ x: p.x + p.width, y: p.y }),
	]);
	const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
	// Include the cantilevered modem pad and the lifted body above each platform.
	const left = Math.min(Math.min(...xs) - 14, ...grid.map(n => project(n).x - (n.tool === 'fiber' ? 24 + modemClearance.x : 73)));
	const top = Math.min(Math.min(...ys) - 50, ...grid.map(n => project(n).y - (n.tool === 'fiber' ? 14 + modemClearance.y : 109)));
	const paths = cablePaths(board.links, new Map(grid.map(n => [n.id, n])), deck);
	const path = typeof selected === 'number' ? diagram.routes[selected].path : [selected.stop];
	const active = new Set(path.slice(1).map((to, i) => path[i] + '>' + to));
	return {
		deck, platforms, fibers: [], paused: true, speed: 1, flow: new Map(), replyFlow: new Map(),
		frame: { left, top, width: Math.max(...xs) - left + 14, height: Math.max(...ys) - top + 34 },
		nodes: grid.map(n => ({
			id: n.id, kind: n.kind, ...project(n), sprite: machineSprite(n.kind, n.level, n.art),
		})).sort((a, b) => a.y - b.y),
		routes: Array.from(paths, ([id, pts]) => ({
			id, pts, length: polylineLength(pts), down: false, mismatch: '',
			jacket: active.has(id) ? '#ffdc8c' : '#536572',
		})),
		marked: [path[path.length - 1]], destination: path[path.length - 1],
	};
}
