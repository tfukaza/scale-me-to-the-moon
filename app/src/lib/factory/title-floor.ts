import { polylineLength } from '$lib/game/polyline';
import { cableColors } from './cable-colors';
import { drawFloor, type FloorFrame, type FloorNode } from './floor-renderer';
import { cablePaths, project, type CableNode } from './isometric';
import { machineSprite } from './machine-sprites';
import { titleBays, titleYard, titlePods } from './title-yard';
import { loadSprites } from './infrastructure-art';
import { titleDemo, titleIntro, titlePeriod, titleStep } from './title-demo';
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
				// An extra two tiles around the temporary host, clear of the foot of the deck.
				return span(col, row, pitch, (i === 5 ? 27 : Math.min(40, 50 - col)) - row);
			});
	// Tile indices refer to the center cell, including the larger yard bays.
	const machines = new Map<string, Machine & { introAt: number }>();
	function install(
		id: string,
		introAt: number,
		kind: Kind,
		wide: [number, number],
		narrow: [number, number],
		level = 1,
		art?: Machine['art'],
	) {
		const [col, row] = compact ? narrow : wide;
		machines.set(id, {
			id,
			introAt,
			kind,
			label: id,
			x: (col + 0.5) * tileSize,
			y: (row + 0.5) * tileSize,
			level,
			art,
		});
	}
	install('modem', 260, 'client', [2, 37], [2, 22]);
	install('edge', 380, 'edge', [2, 32], [2, 17]);
	install('proxy', 510, 'balance', [7, 32], [6, 17], 2);
	install('redis', 660, 'cache', [13, 33], [11, 22], 2);
	install('pool', 610, 'pooler', [11, 22], [7, 7]);
	install('postgres', 740, 'primary', [6, 22], [7, 2], 3);
	install('replica1', 825, 'replica', [2, 27], [2, 2], 2);
	install('replica2', 900, 'replica', [12, 17], [12, 2], 2);
	for (let i = 0; i < 3; i++) {
		install(
			'api' + i,
			630 + i * 110,
			'app',
			[7 + i * 5 + (i === 2 ? 1 : 0), i === 2 ? 28 : 27],
			i === 2 ? [12, 6] : [2 + i * 5, 12],
			3,
		);
		install('worker' + i, 860 + i * 110, 'counter', [22 + i * 5, 7], [23, i * 5 + 2], 2);
		install('encoder' + i, 1070 + i * 110, 'encoder', [27 + i * 5, 2], [28, i * 5 + 2], 2);
	}
	install('service', 1350, 'balance', [17, 17], [13, 10], 1, 'kube-service');
	install('server', titleIntro - 800, 'app', [16, 23], [12, 16], 1, 'node-server');
	install('cloud', titleIntro - 800, 'app', [23, 16], [18, 11], 1, 'node-cloud');
	install('burst', titleIntro - 800, 'app', [23, 23], [18, 18], 1, 'node-mount');
	install('docker', 1100, 'app', [17, 12], [17, 2], 1, 'docker');
	install('queue', 990, 'broker', [22, 11], [23, 17]);
	install('store', 1310, 'object', [27, 12], [28, 17]);
	install('mirror', 1390, 'object', [38, 8], [28, 22]);
	install('stream', 1150, 'stream', [28, 18], [16, 23]);
	install('reports', 1240, 'olap', [33, 13], [22, 22], 3);

	const routing = new Map<string, CableNode>(machines);
	for (const { name, width, height } of titleBays) {
		routing.set(name, { ...machines.get(name)!, span: { width: width * tileSize, height: height * tileSize } });
	}
	const paths = cablePaths(demo.links, routing, deck);
	const jackets = cableColors(paths);
	const routes = Array.from(paths, ([id, pts]) => ({
		id,
		pts,
		jacket: jackets.get(id),
		yardStart: !!routing.get(id.split('>')[0])?.span,
		yardEnd: !!routing.get(id.split('>')[1])?.span,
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
		introAt: node.introAt,
		park: node.id === 'server' || node.id === 'cloud' || node.id === 'burst',
		fullPad: true,
	})).sort((a, b) => a.y - b.y);
	const scenes = demo.queues.map((line) => nodes.map((n) => (n.id === 'queue' ? { ...n, line } : n)));
	const wired = routes.filter((r) => !r.id.split('>').includes('burst'));
	const connects = wired.map((r) => Math.max(...r.id.split('>').map((id) => machines.get(id)!.introAt)) + 800);
	const stages = [...new Set([0, ...connects])]
		.sort((a, b) => a - b)
		.map((at) => ({
			at,
			routes: wired.filter((_, i) => connects[i] <= at),
		}));
	function liveRoutes(age: number, burst: boolean) {
		if (age >= titleIntro) return burst ? routes : wired;
		for (let i = stages.length - 1; i > 0; i--) if (age >= stages[i].at) return stages[i].routes;
		return stages[0].routes;
	}

	const center = project({ x: deck.width / 2, y: deck.height / 2 });
	const width = (compact ? 55 : 80) * 24 + 286;
	const view = {
		left: center.x - width / 2,
		top: center.y - (compact ? 510 : 310),
		width,
		height: compact ? 960 : 566,
	};
	return { view, scenes, routes, liveRoutes, deck, platforms };
}

export async function drawTitleFloor(layer: HTMLElement, signal: AbortSignal, grid: () => TitleGrid) {
	const [sprites, pods] = await Promise.all([loadSprites(true), titlePods()]);
	if (signal.aborted) return;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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
		yard: titleYard(layout.scenes[0], demo, sprites, pods),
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
				frame.yard = titleYard(layout.scenes[0], demo, sprites, pods);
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
			const age = reduced.matches ? titleIntro : elapsed;
			const opening = age < titleIntro;
			clock.playhead = opening ? 0 : (age - titleIntro) % titlePeriod;
			const index = Math.floor(clock.playhead / titleStep);
			frame.nodes = layout.scenes[index];
			frame.routes = layout.liveRoutes(age, !!demo.pods[index][2]);
			frame.traffic = opening ? undefined : demo.traffic;
			if (opening) busy.clear();
			else TrafficPlayback.busy(demo.traffic, clock.playhead, 70, busy);
			for (const node of frame.nodes) node.active = busy.has(node.id);
			return frame;
		},
		signal,
	);
}
