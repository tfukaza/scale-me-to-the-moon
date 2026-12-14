import { polylineLength } from '$lib/game/polyline';
import { cableColors } from './cable-colors';
import { drawFloor, type FloorFrame, type FloorNode } from './floor-renderer';
import { cablePaths, project } from './isometric';
import { machineSprite } from './machine-sprites';
import { titleDemo, titlePeriod, titleStep } from './title-demo';
import { tileSize, type Machine, type Kind } from './topology';
import { TrafficPlayback } from './traffic-playback';
import { alignedSpan, type TitleGrid } from './pixel-density';

// One grid, stepped along its two long edges on wide screens. In portrait
// the same backend folds into a shorter, deeper rectangular deck.
export function titleLayout(demo: ReturnType<typeof titleDemo>, compact: boolean) {
	const pitch = 5;
	function span(col: number, row: number, cols: number, rows: number) {
		return {
			x: col * tileSize,
			y: row * tileSize,
			width: cols * tileSize,
			height: rows * tileSize,
			base: cols * tileSize,
		};
	}
	const deck = compact ? span(0, 0, 30, 25) : span(0, 0, 40, 40);
	const platforms = compact
		? [deck]
		: Array.from({ length: 8 }, (_, i) => {
				const col = i * pitch;
				const row = Math.max(0, 21 - col);
				return span(col, row, pitch, Math.min(40, 50 - col) - row);
			});
	const machines = new Map<string, Machine>();
	function install(
		id: string,
		kind: Kind,
		wide: [number, number],
		narrow: [number, number],
		level = 1,
		art?: Machine['art'],
	) {
		const [col, row] = compact ? narrow : wide;
		const front = !compact && col + row === 8 ? 1 : 0;
		const x = ((col + 0.5) * pitch + front) * tileSize,
			y = ((row + 0.5) * pitch + front) * tileSize;
		machines.set(id, { id, kind, label: id, x, y, level, art });
	}
	install('modem', 'client', [0, 7], [0, 4]);
	install('edge', 'edge', [0, 6], [0, 3]);
	install('proxy', 'balance', [1, 6], [1, 3], 2);
	install('redis', 'cache', [2, 6], [2, 4], 2);
	install('pool', 'pooler', [2, 4], [1, 1]);
	install('postgres', 'primary', [1, 4], [1, 0], 3);
	install('replica1', 'replica', [0, 5], [0, 0], 2);
	install('replica2', 'replica', [2, 3], [2, 0], 2);
	for (let i = 0; i < 3; i++) {
		install('api' + i, 'app', [1 + i, 5], [i, 2], 3);
		install('worker' + i, 'counter', [4 + i, 1], [4, i], 2);
		install('encoder' + i, 'encoder', [5 + i, 0], [5, i], 2);
	}
	install('service', 'balance', [3, 4], [2, 3], 1, 'kube-service');
	install('server', 'app', [3, 3], [3, 1], 1, 'node-server');
	install('cloud', 'app', [4, 3], [3, 2], 1, 'node-cloud');
	install('burst', 'app', [4, 4], [3, 3], 1, 'node-mount');
	install('docker', 'app', [3, 2], [3, 0], 1, 'docker');
	install('queue', 'broker', [4, 2], [4, 3]);
	install('store', 'object', [5, 2], [5, 3]);
	install('mirror', 'object', [7, 1], [5, 4]);
	install('stream', 'stream', [5, 3], [3, 4]);
	install('reports', 'olap', [6, 2], [4, 4], 3);

	const paths = cablePaths(demo.links, machines, deck);
	const jackets = cableColors(paths);
	const routes = Array.from(paths, ([id, pts]) => ({
		id,
		pts,
		jacket: jackets.get(id),
		length: polylineLength(pts),
		down: false,
		mismatch: '',
	}));
	const nodes = Array.from(machines.values(), (node): FloorNode => ({
		id: node.id,
		kind: node.kind,
		sprite: machineSprite(node.kind, node.level, node.art),
		...project(node),
		active: false,
		fullPad: true,
	})).sort((a, b) => a.y - b.y);
	const scenes = demo.pods.map(([server, cloud, burst], i) =>
		nodes.map((n): FloorNode => {
			if (n.id === 'burst')
				return burst
					? { ...n, sprite: machineSprite('app', 1, 'node-cloud'), cluster: { kind: 'host', pods: burst } }
					: { ...n, cluster: { kind: 'socket' } };
			if (n.id === 'server' || n.id === 'cloud')
				return { ...n, cluster: { kind: 'host', pods: n.id === 'server' ? server : cloud } };
			if (n.id === 'queue') return { ...n, line: demo.queues[i] };
			return n;
		}),
	);

	const center = project({ x: deck.width / 2, y: deck.height / 2 });
	const width = (compact ? 55 : 80) * 24 + 286;
	const view = {
		left: center.x - width / 2,
		top: center.y - (compact ? 510 : 310),
		width,
		height: compact ? 960 : 566,
	};
	return { view, scenes, routes, deck, platforms };
}

export function drawTitleFloor(layer: HTMLElement, signal: AbortSignal, grid: () => TitleGrid) {
	const demo = titleDemo();
	const busy = new Set<string>();
	const clock = { previous: 0, playhead: 0 };
	let compact = grid().compact;
	let layout = titleLayout(demo, compact);
	const frame: FloorFrame = {
		frame: layout.view,
		deck: layout.deck,
		platforms: layout.platforms,
		routes: layout.routes,
		nodes: layout.scenes[0],
		traffic: demo.traffic,
		clock,
		flow: demo.traffic.flow,
		replyFlow: demo.traffic.replyFlow,
		paused: false,
		speed: 1,
		directCanvas: true,
	};
	return drawFloor(
		layer,
		(elapsed = 0) => {
			const size = grid();
			if (compact !== size.compact) {
				compact = size.compact;
				layout = titleLayout(demo, compact);
				frame.frame = layout.view;
				frame.deck = layout.deck;
				frame.platforms = layout.platforms;
				frame.routes = layout.routes;
			}
			const rasterScale = size.floor / layout.view.width;
			const rows = alignedSpan(Math.ceil(layout.view.height * rasterScale) + size.footer, size.unit);
			const height = Math.floor(rows / rasterScale);
			if (frame.rasterScale !== rasterScale || frame.frame.height !== height) {
				frame.rasterScale = rasterScale;
				// Invalidate even a stationary reduced-motion frame on resize.
				frame.frame = { ...layout.view, height };
			}
			clock.previous = clock.playhead;
			clock.playhead = elapsed % titlePeriod;
			frame.nodes = layout.scenes[Math.floor(clock.playhead / titleStep)];
			TrafficPlayback.busy(demo.traffic, clock.playhead, 70, busy);
			for (const node of frame.nodes) node.active = busy.has(node.id);
			return frame;
		},
		signal,
	);
}
