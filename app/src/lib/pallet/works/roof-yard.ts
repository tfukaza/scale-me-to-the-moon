import { roofFibers } from './roof-fibers';
import type { Point } from '../../game/polyline';
import type { Grid, Trace } from '../../game/resources/module-grid';
import { drawStationFile, sqliteFooting, sqliteMountArt } from '../sqlite-mount';
import { board, type YardArt } from '../scene';
import { WorkshopCamera, groundOffset, halfTile } from '$lib/render/workshop-camera';
import { buildingTiles, modemPad } from './workshop-deck';
import { modemClearance } from './modem';
import { printFloor } from './floor';
import { hasModelHead } from './look';
import { modelHeadroom } from './task-machine';
import { brokerHeadroom } from './broker-floor';
import { switchSites } from './fiber-switches';
import type { Layout } from './construction';
import type { Playback } from './playback';

export interface OpenHost {
	readonly pad: number;
	readonly play: Playback;
	readonly layout: Layout;
	readonly art?: YardArt;
	readonly inspect: (pad: number) => void;
	readonly dismiss?: () => void;
}

export interface LineMount {
	readonly pad: number;
	readonly indices: readonly number[];
}

/** Only retire the separate floor if both ends of the link and all
 * its equipment can be adjusted beside the working program. */
export function lineControls(play: Playback): LineMount[] | undefined {
	const { program, fitted } = play.receipt;
	if (!play.uplink || program?.hosts.length !== 1) return;
	const dock = fitted?.findIndex(p => p?.sendSlots !== undefined) ?? -1;
	const host = program.hosts[0].pad;
	if (dock < 0 || dock === host) return;
	const { sockets } = play.shift.card;
	const mounts = [dock, host].map(pad => ({ pad, indices: play.pinsByPad[pad] }));
	const [send, receive] = mounts;
	if (send.indices.length !== 2 || receive.indices.length !== 2 ||
		!receive.indices.some(i => sockets[i].waitingRack) || !receive.indices.some(i => sockets[i].coreSizes)) return;
	if (sockets.slice(0, program.offset).every((_, i) => send.indices.includes(i) || receive.indices.includes(i))) return mounts;
}

/** Find a split and rejoin with a single lead to the open roof. */
function pairedCircuit(peers: number[], roof: number, wires: readonly (readonly [number, number])[]) {
	if (peers.length !== 4) return;
	const nodes = new Set([roof, ...peers]);
	const links = wires.filter(([a, b]) => nodes.has(a) && nodes.has(b));
	if (links.length !== 5) return;
	const neighbors = (i: number) => links.flatMap(([a, b]) => a === i ? [b] : b === i ? [a] : []);
	const [feed, extra] = neighbors(roof);
	if (feed === undefined || extra !== undefined) return;
	const branches = neighbors(feed).filter(peer => peer !== roof).sort((a, b) => peers.indexOf(a) - peers.indexOf(b));
	if (branches.length !== 2) return;
	const [left, right] = branches;
	const far = peers.find(peer => peer !== feed && peer !== left && peer !== right);
	if (far === undefined || !neighbors(far).includes(left) || !neighbors(far).includes(right)) return;
	return { feed, left, right, far };
}

/** Unfold the chosen host toward the camera. Fixed connections stay on
 * the deck behind its editable footprint. Only the view changes. */
export function roofYard(host: OpenHost, columns: number, rows: number, availableWidth = Infinity) {
	const { play, pad, layout } = host;
	const { pads } = play.shift.card;
	const peers = pads.flatMap((_, i) => i !== pad && layout[i] !== null ? [i] : []);
	const ingress = peers.indexOf(modemPad(pads));
	const boom = ingress >= 0;
	if (ingress > 0) [peers[0], peers[ingress]] = [peers[ingress], peers[0]];
	// Align the rear corner of a rectangular roof between the banks.
	// The crane needs a clear aisle to the first jack, even on a short roof.
	const half = columns + rows;
	const tile = 2 * halfTile.x;
	const bias = Math.max(boom ? 2 * tile : 0, (columns - rows) * halfTile.x / 2);
	// Include the service aisle as well as the case. A two-tile head
	// needs less room at the wall than a full four-tile workbench.
	const radius = (i: number) => ((pads[i] ? buildingTiles(pads[i]) : 2) + 1) * tile;
	const left = boom ? modemClearance.x : radius(peers[0]);
	const right = radius(peers[peers.length - 1]);
	const bank = left + right + Math.max(0, peers.length - 1) * 6 * tile;
	// The boom occupies the outer half pitch. An odd number of pitches
	// puts its bearing on that column and keeps a cable aisle to the roof.
	const span = Math.max(bank, (half + 4) * tile, (half + 2) * tile + 2 * Math.abs(bias));
	const perBank = Math.ceil(peers.length / 2);
	const inset = Math.max(left, right, ...peers.map(radius));
	const narrowSpan = Math.floor(availableWidth / tile) * tile;
	// Fold a broad bank into two rows when both can retain their full
	// footprints. Keep long booms and paired archives on their own axes.
	const wrapped = peers.length >= 4 && !boom && !play.pair && span > availableWidth &&
		narrowSpan >= Math.max((half + 4) * tile, 2 * inset + (perBank - 1) * 6 * tile);
	const w = wrapped ? narrowSpan : boom ? (2 * Math.ceil((Math.max(21, span / tile) - 1) / 2) + 1) * tile : span;
	const circuit = boom || play.pair ? undefined : pairedCircuit(peers, pad, play.wires);
	// Keep both branches on the perimeter when the bank folds.
	const bankOrder = wrapped && circuit ? [circuit.left, circuit.far, circuit.feed, circuit.right] : peers;
	// Reserve the tallest installed silhouette on the rear bank, including
	// moving ears and drive heads. Keep a half-step free for grid snapping.
	let rear = 125;
	for (const i of peers) {
		const broker = play.stations[i].broker;
		if (broker) rear = Math.max(rear, brokerHeadroom(broker) + halfTile.y);
		if (hasModelHead(pads[i]))
			rear = Math.max(rear, modelHeadroom(play.receipt.fitted?.[i]?.tier ?? 1) + halfTile.y);
	}
	// Spend the empty cable aisle first. Leave two diagonal tile pitches
	// between a middle peer and the rear corner of the open roof.
	const rise = 2 * halfTile.y;
	const bankPitch = wrapped ? Math.ceil((rear + 3 * rise) / rise) * rise : 0;
	const shoulder = bankPitch + (peers.length > 2
		? Math.max(196, rear + 8 * halfTile.y)
		: Math.max(154, rear + 4 * halfTile.y) + Math.abs(columns - rows) * rise);
	const h = shoulder + (half + 2) * 2 * halfTile.y;
	const b = board(w, h);
	b.compact = false;
	const camera = new WorkshopCamera(b);
	// A paired bank should keep both far-side dials in the initial crop.
	// Draw the rear row inward while retaining six tile pitches between
	// centres, enough to clear the fork and neighbouring dispatch jaw.
	const gap = (w - left - right) / Math.max(1, peers.length - 1);
	const spacing = play.pair ? Math.min(gap, 6 * tile) : gap;
	const targets = pads.map((_, i) => {
		if (i === pad) return { x: w / 2 + bias, y: shoulder + half * halfTile.y + groundOffset };
		const n = bankOrder.indexOf(i);
		if (n < 0) return { x: w / 2, y: 0 };
		if (wrapped) {
			const row = Math.floor(n / perBank);
			const count = Math.min(perBank, peers.length - row * perBank);
			return { x: count === 1 ? w / 2 : inset + (w - 2 * inset) * (n % perBank) / (count - 1),
				y: rear + row * bankPitch };
		}
		if (play.pair && n === 0 && boom) return { x: left, y: modemClearance.y + 4 * halfTile.y };
		if (i === play.pair?.writer) return { x: left + spacing * n - tile, y: rear };
		if (i === play.pair?.replica) return { x: left + spacing * n - halfTile.x, y: rear + 3 * halfTile.y };
		// Stagger the first branch toward the roof to keep its return clear of the second branch's feed.
		const offset = i === circuit?.left && bankOrder[n - 1] === circuit.feed ? 4 * rise : 0;
		return { x: left + spacing * n, y: n === 0 && boom ? modemClearance.y + 6 * halfTile.y : rear + offset };
	});
	const scene = camera.register(targets.map((anchor, i) => {
		const tiles = i === pad ? columns : buildingTiles(pads[i]);
		const depth = i === pad ? rows : undefined;
		const base = camera.foundation(anchor, tiles, depth, i === pad ? 0 : anchor.y - 2 * halfTile.y);
		return { ...base, pad: i, tiles, depth };
	}));
	const center = scene.feet[pad];
	const sites = bankOrder.map(i => ({
		pad: i, name: pads[i].name, kind: pads[i].kind, anchor: scene.positions[i],
		offline: play.receipt.fitted?.[i]?.offline,
	}));
	// A single place on the near edge belongs to the local file. Its
	// socket touches the last column and follows the roof when it resizes.
	const file = play.receipt.fitted?.[pad]?.initialShelf
		? camera.pixel(sqliteFooting(scene.bases[pad]))
		: undefined;
	return { w, h, center, sites, scene, b, file };
}

/** Reuse all of the service floor's real stations and measured cable
 * flights. A second backing raster keeps the responsive viewport separate
 * from the native deck that printFloor registers. */
export function yardPainter(host: OpenHost, yard: ReturnType<typeof roofYard>) {
	if (!host.art) return;
	const surface = document.createElement('canvas');
	const { layout, play, pad } = host;
	const contacts = new Map<number, Point>();
	const apron: ((ctx: CanvasRenderingContext2D) => void)[] = [];
	const draw = printFloor(surface, yard.b, yard.scene, host.art, play, undefined, {
		roofContacts: contacts, roofApron: apron, layout, openPad: pad,
		switches: switchSites(play, layout, yard.scene.positions, yard.scene.camera).installed,
	});
	const station = play.stations[pad];
	const { file } = yard;
	const mount = host.art.all[sqliteMountArt];
	return {
		connect(centers: Point[], grid: Grid, traces: readonly Trace[]) {
			return roofFibers(yard.scene.camera, contacts, pad, play.flights, centers, grid, traces);
		},
		floor(ctx: CanvasRenderingContext2D, now: number, reduced: boolean) {
			draw(now, reduced);
			ctx.drawImage(surface, 0, 0);
		},
		front(ctx: CanvasRenderingContext2D, reduced: boolean) {
			for (const paint of apron) paint(ctx);
			if (file) drawStationFile(ctx, mount, file, station, reduced);
		},
	};
}
