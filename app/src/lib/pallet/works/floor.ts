import { registration, type Highlight } from './registration';
import { WorkshopCamera } from './workshop-camera';
import { localArt, localStack, localRise, localSeat } from './local-machine';
import { platformLayout, platformsFor } from './platform';
import { paintPodPanel, podPanel } from './pod-panel';
import { machineColumn } from '../../factory/machine-cycle';
import { registerChambers } from './chamber-mounts';
import type { ChamberTarget } from './chamber-targets';
import { platformFloor, outputOffset, outletHeight, type PlacementPreview } from './platform-floor';
import { sharedFiber, wirePairs, wireSlot, type Layout, type CutHandle } from './construction';
import { lossLabels, paintPacketBurst } from './packet-burst';
import { postgresPads, registerVault } from '../vault-mounts';
import { sockets as launchSockets } from './uplink.json';
import { chamberArt, platformArt, couplingArt, supportArt, fittingArt } from './platform-art';
import { logArt, logFloor } from './log-floor';
import { modem, modemArt } from './modem';
import { uplink, uplinkArt } from './uplink';
import { gpuFloor, gpuArt } from './gpu-floor';
import { gateArt, gateFloor } from './gate-floor';
import { wanArt, wanFloor } from './wan-floor';
import { encoderArt, encoderFloor } from './encoder-floor';
import { bucketArt, bucketFloor } from './bucket';
import { mysqlArt, mysqlFloor } from './mysql';
import { celeryFloor, celeryProgress, pressPlate, registerCelery, taskArt, taskFloor } from './task-machine';
import { printerArt } from './printer-floor';
import { assemble, assemblerArt } from './assembler';
import { modelCase, modelDeck, modelArt, prepareModels } from './model-art';
import { assets, board, deck, type Board, type YardArt } from '../scene';
import { caseArt, openCase } from './case';
import { press, pressArt } from './press';
import { processor, processorArt } from './processor';
import { powerTap, paintPowerTap } from './power-tap';
import { fixedStamps, paintStamps, podGauge, type PodPreview } from './pod-gauge';
import { rackDemand } from './rack-demand';
import { podArt, podRack, rackIntake } from './pod-rack';
import { scheduleFloor } from './schedule-floor';
import { coreFloor, coreLayout, intakeArt } from './core-floor';
import { replicate, replicatorArt } from './replicator';
import { cargoDeck, ingredientRack, partArt, jointArt, returnArt, receive } from './returns';
import { cutSites, fiberColors, planFibers } from './fiber-bundles';
import { crossingDepth } from './fiber-depth';
import { loom } from './loom';
import { branchWires, switchBody, switchShadow, switchSheet, type FiberSwitch } from './fiber-switches';
import { cableKey } from './cable-key';
import { brokerHead, dispatchArt as dispatch, fixedTrack, registerBroker, support } from './broker-floor';
import { floorAspectRatio } from '../../factory/isometric';
import { packetContents } from '../../game/packet-mark';

import { vault, vaultArt, drawDrives, waitingApron, waitingPickup, waitingRise } from '../vault';
import { drawEdge, edgeArt } from '../edge';
import { dispatchCopy, editionPlate } from './replication-floor';
import { intake, statusArt } from '../status-art';
import { receiptArt } from '../receipt-art';
import { messageHopMs } from '../../game/traffic';
import { fiber } from '../fiber';
import { dock, dockSlot, tray, box, stamp } from '../cargo';
import type { Point } from '../../game/polyline';
import type { Playback } from './playback';
import type { Mark, Pad, SiteMap } from './types';
import parts from './switchbank.json';
import { alignedSpan } from '../../factory/pixel-density';
import { deckTileSheet } from '../../factory/deck-sprites';
import { buildingTiles, groundOffset, nodeFootprint, taskFootprint, registerPads, workshopDeck } from './workshop-deck';

const bank = '/machines/pallet-switchbank.png';
// The drawer travels out along +X. Keep its back inside the eight-pixel guide.
const drawerTravel = [0, 2, 4, 5, 4, 2];
const types = new Map([
	['MySQL', 'mysql'],
	['FFmpeg', 'ffmpeg'],
	['Blender', printerArt],
	['S3', bucketArt],
	['Kafka', 'kafka'],
	['Elasticsearch', 'elasticsearch'],
	['Render farm', 'ffmpeg'],
	['Kubernetes Job', 'kube-service'],
	['H1', 'node-server'],
	['H2', 'node-server'],
	['Rentals', 'node-cloud'],
	['Depot', 'node-server'],
	['NGINX', 'nginx'],
	['WAN', wanArt],
	['GPU', gpuArt],
	['Billing', 'terminal'],
	['OTel', 'otel'],
	['Firewall', 'nftables'],
	['Gateway', 'envoy'],
]);
const groundTypes = new Set(['node-cloud', 'node-server', 'terminal', 'kube-service']);
function filmFor(pad: Pad) {
	if (pad.kind === 'cron') return 'terminal';
	return types.get(pad.name) ?? types.get(pad.name.split(' ')[0]);
}
// A named host, renderer or GPU may also be a worker. Only the exposed
// dispatch press uses the Celery silhouette, including generic order work.
export function hasPress(play: Playback, i: number) {
	const { card } = play.shift;
	const pad = card.pads[i];
	return pad.kind === 'worker' && !filmFor(pad) && !play.bays[i] && !play.stations[i].schedule &&
		!play.stations[i].encoder && !play.receipt.fitted?.[i]?.host && !play.receipt.fitted?.[i]?.controller && (card.cargo === 'order' || /^Celery\b/.test(pad.name));
}

export async function worksArt() {
	const art = await assets('steel');
	const films = [...new Set(types.values()), 'nodejs-2', 'nodejs-3', 'nodejs-4'];
	await Promise.all(
		[
			bank,
			deckTileSheet,
			switchSheet,
			platformArt,
			localArt,
			taskArt,
			intakeArt,
			chamberArt,
			couplingArt,
			supportArt,
			fittingArt,
			dispatch,
			uplinkArt,
			modemArt,
			logArt,
			mysqlArt,
			gateArt,
			gpuArt,
			encoderArt,
			processorArt,
			podArt,
			returnArt,
			partArt,
			jointArt,
			caseArt,
			pressArt,
			replicatorArt,
			modelArt,
			assemblerArt,
			...films,
		].map(async (name) => {
			const img = new Image();
			img.src = name.startsWith('/')
				? name
				: '/machines/' + (groundTypes.has(name) ? '' : 'stack/') + 'motion/' + name + '.png';
			await img.decode();
			art.all[name] = name === modelArt ? await prepareModels(img) : img;
		}),
	);
	return art;
}

export function geometry(
	width: number,
	height: number,
	dpr: number,
	count: number,
	crane = false,
	controls = false,
	banks = false,
	moduleRoom?: number,
	platforms: boolean | 'stamps' = false,
	stacked: readonly number[] = [],
	processors = false,
	localFloors = 0,
	site?: SiteMap,
) {
	if (site) {
		// Preserve native pixels at the widest pitch that fits one section.
		// Keep a scrollable world when the screen cannot hold a whole row.
		const pixels = Math.max(1, Math.min(Math.round(dpr), Math.floor(width * dpr / site.width)));
		const unit = pixels / dpr;
		const b = board(alignedSpan(site.width, unit), alignedSpan(site.height, unit));
		return { unit, b, positions: registerPads(b, site.anchors, 84, b.h) };
	}
	const wide = width >= 740;
	const minW = wide
		? count === 7 ? 820 : count > 3
			? 686
			: 586
		: platforms === 'stamps' || (platforms && count === 6)
			? 396
			: platforms
				? 302
				: 345;
	const target = wide ? Math.min(1.22, width / 1120) : platforms ? Math.min(1, Math.max(0.78, width / 455)) : 1;
	const pixels = Math.max(
		1,
		Math.min(
			Math.round(dpr * target),
			Math.floor((width * dpr) / minW),
			Math.floor(
				(Math.max(445, height - 224) * dpr) /
					(wide ? (platforms && count === 6 ? 480 : count > 3 ? 422 : 335) : 485),
			),
		),
	);
	const unit = pixels / dpr;
	const w = alignedSpan(Math.floor(width / unit) - 1, unit);
	// A one-device-pixel sprite can fit twice the art columns on a small
	// high-density phone. Its labels and touch targets still need CSS space.
	const compact = width < (banks || platforms || processors ? 740 : 578) || w < 578;
	if (platforms || processors) {
		const layout = processors ? coreLayout(w, unit, count, stacked, compact) : platformLayout(
			w,
			unit,
			compact,
			count,
			moduleRoom,
			platforms === 'stamps',
			stacked,
			banks,
		);
		const b = board(w, alignedSpan(layout.h, unit));
		b.compact = compact;
		const positions = registerPads(b, layout.positions, Math.max(128, Math.ceil(74 / unit)), b.h);
		return { unit, b, positions };
	}
	const rail = banks && (compact || width < 960);
	// Pins under a machine must clear the roof across the aisle. In
	// compact layouts the two filter rows stay large enough to tap.
	const pitch = (space: number, label: number) => Math.max(0, 172 + Math.ceil(label / unit) - space);
	const gap = controls && compact && count === 6 ? pitch(230, banks ? 140 : 70) : 0;
	const lower = controls && compact && count === 6 ? pitch(255, banks ? 105 : 70) : 0;
	const foot = controls ? Math.max(110, 37 + Math.ceil((banks ? 102 : 70) / unit)) : 110;
	const partsGap = rail && compact && count === 5 ? pitch(234, 162) : 0;
	const gateGap = rail && compact && count === 5 ? pitch(230, 197) : 0;
	// The second row may carry a double broker. Keep the top of the
	// raised head clear of the controls above, even at fractional density.
	// Allow the two rows to snap inward by one projected pitch in total.
	const aisle = 197 + 14 + Math.ceil((banks ? 140 : 70) / unit);
	// The crane roof needs 200 native pixels above its anchor on a phone.
	const clearance = count === 5 && crane ? 54 : 0;
	// Tall rocket tips need three more half steps below the receipt.
	const recipeBank = banks && crane && count === 3;
	// Leave the fixed ticket and bottom transport on screen during edits.
	const rackHeight = recipeBank ? Math.max(305, Math.min(365, Math.floor((height - 204) / unit))) : 365;
	const roof = localFloors ? localRise(localFloors) + 124 : 0;
	const h = alignedSpan(
		roof ? roof + foot + 26 : count === 7
			? compact ? 1060 + foot : Math.max(520, 163 + aisle + foot)
			: count === 6
			? compact
				? 695 + gap + lower + foot
				: controls
					? Math.max(510, 163 + aisle + foot)
					: 510
			: compact
				? count > 4
					? 744 + clearance + partsGap + gateGap + (banks ? foot - 110 : 0)
					: count === 4
						? 579
						: count === 2
							? 353
							: controls && !crane
								? 467
								: 518
				: count > 3
					? banks
						? Math.max(465, 134 + 172 + Math.ceil((rail ? 162 : 118) / unit) + foot)
						: 465
					: moduleRoom === undefined || count !== 3 || crane
						? rackHeight
						: Math.max(280, Math.min(365, Math.floor(moduleRoom / unit))),
		unit,
	);
	const b = board(w, h);
	b.compact = compact;
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	// A recipe has two touch sockets and the assembled output. Stagger
	// the press and the store on narrow decks so the sockets clear the ram.
	const paired = compact && recipeBank;
	const left = Math.max(83, w * 0.19, banks ? Math.ceil((paired ? 84 : 74) / unit) : 0),
		right = w - left;
	let positions: Point[];
	if (count === 7) {
		// Two independent application decks share the client apron.
		positions = b.compact
			? [
					pt(left, 210), pt(right, 153), pt(left, 470), pt(left, h - foot),
					pt(right, h - foot), pt(left, 715), pt(right, 447),
				]
			: [
					pt(w * 0.125, 246), pt(w * 0.38, 152), pt(w * 0.615, 146),
					pt(w * 0.62, h - foot), pt(w * 0.855, h - foot),
					pt(w * 0.855, 150), pt(w * 0.38, h - foot),
				];
	} else if (count === 6) {
		positions = b.compact
			? [
					pt(left, crane ? 211 : 155),
					pt(right, 167),
					pt(left, 440 + gap),
					pt(left, h - foot),
					pt(right, h - foot - 5),
					pt(right, 397 + gap),
				]
			: [
					pt(w * 0.14, crane ? 218 : 163),
					pt(w * 0.445, 163),
					pt(w * 0.175, h - 105),
					pt(w * 0.52, h - 105),
					pt(w * 0.83, h - 110),
					pt(w * 0.81, 154),
				];
	} else if (b.compact) {
		const y = Math.min(h - 99, 173);
		positions =
			count === 2
				? [pt(left, y + 28), pt(right, y + 51)]
				: count === 3
					? [pt(left, controls && !crane ? 148 : y + 37), pt(paired ? Math.max(left, w * 0.31) : w / 2, h - 116), pt(right, y - 24)]
					: count === 4
						? [pt(left, y + 36), pt(left, h - 124), pt(right, y - 20), pt(right, h - 169)]
						: [
								pt(left, 159 + clearance),
								pt(w * 0.54, 387 + clearance + partsGap),
								pt(right, 153),
								pt(left, h - 117),
								pt(right, h - 127),
							];
	} else {
		positions =
			count === 2
				? [pt(w * 0.29, 219), pt(w * 0.71, 190)]
				: count === 3
					? [pt(w * 0.16, roof || (recipeBank ? 228 : 207)), pt(w * 0.49, h - 99), pt(w * 0.825, 167)]
					: count === 4
						? [pt(w * 0.145, 238), pt(w * 0.45, 286), pt(w * 0.755, 142), pt(w * 0.81, h - 96)]
						: [
								pt(w * 0.13, 240),
								pt(w * 0.375, 228),
								pt(w * 0.613, 134),
								pt(w * 0.613, h - 96),
								pt(w * 0.86, 245),
							];
	}
	// The floor buttons are sized for fingertips in CSS pixels. Reserve
	// their actual footprint even at fractional DPR on narrow screens.
	// The recipe icons scale with the native grid, while the labels and
	// hit targets keep their screen height. Reserve both before snapping.
	const mountHeight = recipeBank ? 82 + 24 * unit : banks ? 102 : 70;
	const bottom = controls ? h - 37 - Math.ceil(mountHeight / unit) : h;
	const inset = Math.max(80, Math.ceil((paired ? 84 : banks ? 74 : 56) / unit));
	return { unit, b, positions: registerPads(b, positions, inset, bottom) };
}
// A lookup brings its address on an empty tray. Only the lift can
// fill it. Other waits keep their cartons, including queued writes.
export function waitingStack(c: CanvasRenderingContext2D, x: number, y: number, waiting: readonly Mark[]) {
	for (let j = 0; j < Math.min(3, waiting.length); j++) {
		const mark = waiting[j];
		if (mark.waitingFor === 'read') {
			tray(c, x, y, mark.stockKey ?? mark.key, 1, false, false);
			y -= 7;
		} else {
			box(c, x, y, mark.stockKey ?? mark.key, mark.version ?? 1);
			y -= 11;
		}
	}
}

const light = {
	fault: '#ff695e',
	reply: '#a5edff',
	urgent: '#f2a8ab',
	job: '#82e5c4',
	request: '#d2d9ce',
};
const duplexLight = { ...light, request: '#fff5dc', reply: '#64f6ff' };
const noop = () => {};
export function printFloor(
	canvas: HTMLCanvasElement,
	b: Board,
	sites: Point[] | ReturnType<WorkshopCamera['register']>,
	art: YardArt,
	play: Playback,
	surface?: HTMLCanvasElement,
	{ layout, sample, candidate, cuts, switches = [], ghosts, removing, moduleTargets }: {
		moduleTargets?: ReadonlyMap<number, readonly ChamberTarget[]>;
		switches?: readonly FiberSwitch[];
		ghosts?: readonly FiberSwitch[];
		removing?: boolean;
		layout?: Layout;
		sample?: number;
		candidate?: [number, number];
		cuts?: CutHandle[];
	} = {},
) {
	const { c, a, pad, ground, frame, machine, spindle } = deck(canvas, b, art);
	const { all, conveyor } = art;
	const { stations, shift, receipt, span } = play;
	// Recordings and the stock sampler can supply a list of sprite anchors.
	// The live floor passes its registered world, shared with pointer input.
	const camera = Array.isArray(sites) ? new WorkshopCamera(b) : sites.camera;
	const scene = Array.isArray(sites) ? camera.register(sites.map((point, pad) => ({
		...camera.feet(point), pad, tiles: buildingTiles(shift.card.pads[pad]),
	}))) : sites;
	const { positions: coords, bases: foundations } = scene;
	const brokers = stations.map((s, i) => s.broker && registerBroker(camera, foundations[i], s.broker));
	const taps = foundations.map(base => powerTap(camera, base, receipt.fitted?.[base.pad]?.host, shift.card.sockets));
	const gauges = foundations.map((base) => podGauge(camera, base, shift.card.sockets));
	const displays = foundations.map(base => fixedStamps(camera, base, receipt.fitted?.[base.pad]?.fixedPods));
	const shortages = foundations.map(base => {
		const host = receipt.fitted?.[base.pad]?.host;
		return host && rackDemand(camera, base, host);
	});
	const panels = foundations.map((base) => podPanel(camera, base, shift.card.sockets));
	const faces = shift.card.pads.map(filmFor);
	const racks = stations.map((station, i) => {
		const host = receipt.fitted?.[i]?.host;
		if (host && host.placements.length && host.capacity > 0 && host.capacity <= 10)
			return podRack(host, station.worker);
	});
	// Only the casing varies. Both caches use the same registered moving parts.
	const casings = shift.card.pads.map((pad) => (pad.name === 'Redis' ? 'redis' : 'edge'));
	const postgres = postgresPads(shift.card.pads);
	const vaults = stations.map(({ kind }, i) => kind === 'store' || kind === 'replica'
		? registerVault(camera, foundations[i]) : undefined);
	// Only the front lift can change the visible pair. Give a moving
	// stock window a shutter, leaving ordinary two-row racks open.
	const magazines = postgres.map((warehouse, pad) => {
		const lower = receipt.fitted?.[pad]?.initialShelf?.[1];
		return warehouse && !!lower && receipt.marks.some(
			(m) => m.pad === pad && m.diskLane === 0 && m.shelf?.[1] && m.shelf[1].key !== lower.key,
		);
	});
	const cargo = shift.card.cargo;
	const ingredients = coords.map((_, i) =>
		cargo === 'assemblies'
			? receipt.marks.filter((m) => m.pad === i && m.connector !== undefined && m.component !== undefined)
			: [],
	);
	const partSheet = all[partArt],
		jointSheet = all[jointArt];
	const order = scene.order.filter((pad) => sample === undefined ? layout?.[pad] !== null : pad === sample);
	const feet = foundations.map((base) => camera.project(base));
	const roofs = foundations.map((base, i) => localSeat(camera, base, receipt.fitted?.[i]?.localCpus));
	const localDecks = foundations.map((base, i) => play.bays[i] &&
		localStack(c, all[localArt], all[supportArt], camera, base, stations[i], !!receipt.fitted?.[i]?.offline, partSheet));
	const storage = coords.map(({ x, y }) => intake(c, all[statusArt], all[receiptArt], x, y, 'pallet'));
	const lines = new Map<number, ReturnType<typeof fiber>>();
	const links = new Map<number, ReturnType<ReturnType<typeof fiber>['switchable']>>();
	const fixed = new Map<number, (ctx: CanvasRenderingContext2D) => void>();
	const aprons = coords.map((): (() => void)[] => []);
	const platforms = new Map<number, ReturnType<typeof platformFloor>>();
	const outlets = new Map<number, number>();
	for (const platform of platformsFor(shift.card)) {
		platforms.set(platform.pad, platformFloor(
			c, all, coords[platform.pad], platform, play.pins, shift.card,
			registerChambers(camera, foundations[platform.pad]), moduleTargets?.get(platform.pad),
		));
		if (platform.bays[0].patch < 0)
			platform.bays.forEach((bay, side) => outlets.set(bay.index, outputOffset(side)));
	}
	for (const [i, station] of stations.entries()) {
		if (station.cores) platforms.set(i, coreFloor(c, all, coords[i], station.cores, play, registerChambers(camera, foundations[i])));
	}
	const port =
		order.includes(0) && cargo === 'order' && stations[0].kind === 'client' ? modem(all[modemArt], camera, foundations[0]) : undefined;
	const wires = sample !== undefined ? [] : play.wires.filter(([i, j]) => layout?.[i] !== null && layout?.[j] !== null);
	const planned = candidate ? wireSlot(shift.card, candidate[0], candidate[1], receipt.fitted) : -1;
	if (planned >= 0 && !play.pins[planned]) {
		for (const pair of wirePairs(shift.card, planned, receipt.fitted)) {
			if (!wires.some(([i, j]) => i === pair[0] && j === pair[1])) wires.push(pair);
		}
	}
	// The same site supports an open rack, local tool or fixed application.
	const decks = new Set(platforms.keys());
	const tasks = new Set<number>();
	for (const [i, pad] of shift.card.pads.entries()) {
		const size = buildingTiles(pad);
		if (size === 4) decks.add(i);
		if (size === 2) tasks.add(i);
	}
	const presses = foundations.map((base, i) => hasPress(play, i) ? registerCelery(camera, base) : undefined);
	const routed = branchWires(coords, wires, switches);
	const routes = loom(b.w, b.h, routed.coords, routed.pairs, decks, postgres, tasks, camera, switches);
	const [teal, blue, copper] = fiberColors;
	const jackets = wires.map(([i, j]) => {
		// A scheduling lead can run alongside a worker's return fiber.
		// Only the data path carries the order or the finished film.
		const a = receipt.fitted?.[i], b = receipt.fitted?.[j];
		if ((a?.controller && b?.host) || (b?.controller && a?.host)) return teal;
		return stations[j].kind === 'queue' ? copper : stations[i].kind === 'store' ? teal : blue;
	});
	const sleeves: (string | undefined)[] = [...jackets];
	const branches: Parameters<typeof cutSites>[0] = [];
	const cutLines = new Map<number, number[]>();
	for (const [k, [i, j]] of wires.entries()) {
		const key = cableKey(i, j);
		const trunk = routed.trunk.get(key);
		if (trunk !== undefined) sleeves[trunk] ??= jackets[k];
	}
	const ids = wires.map(([i, j]) => cableKey(i, j));
	for (const { owner, bay } of switches) ids.push(-1 - 4 * owner - bay);
	const loomPlan = planFibers(routes, sleeves, ids);
	const runs = loomPlan.paths;
	const lamps = new Uint8Array(switches.length);
	const switchPlugs = switches.map((): (() => void)[] => []);
	// A machine can stand on the floor before being plugged in. Nothing
	// runs on an unpowered installation. Its idle housing remains visible.
	const unplugged = (i: number) => !!receipt.fitted?.[i]?.offline && !layout?.[i] && sample === undefined;
	if (sample !== undefined) a.clearRect(0, 0, b.w, b.h);
	if (surface) {
		workshopDeck(surface, all[deckTileSheet], b, coords, decks, routes, port, tasks);
		a.clearRect(0, 0, b.w, b.h);
	}
	for (const i of order) {
		const { x, y } = coords[i];
		pad(feet[i].x, feet[i].y, !decks.has(i) && unplugged(i), decks.has(i), !!port && i === 0, tasks.has(i));
		if (decks.has(i) && !platforms.has(i) && !play.bays[i])
			stamp(a, all[platformArt], x, y, pressPlate);
		const first = brokers[i]?.rows[0];
		if (first && !first.raised) stamp(a, all.foundation, first.pivot.x, first.pivot.y, fixedTrack);
	}
	for (const [n, s] of switches.entries()) {
		switchShadow(a, s);
		const cable = fiber(a, all, sleeves[wires.length + n] ?? '#b2c4ba', runs[wires.length + n]);
		const id = ids[wires.length + n];
		fixed.set(id, ctx => cable.install(ctx));
		aprons[s.owner].push(() => cable.frontPlug(c, false));
		switchPlugs[n].push(() => cable.frontPlug(c, true));
	}
	for (const [k, [i, j]] of wires.entries()) {
		const key = cableKey(i, j);
		const trunk = routed.trunk.get(key);
		const cable = fiber(
			a,
			all,
			jackets[k],
			runs[k],
			play.flights.duplex.has(key),
			trunk === undefined ? undefined : { path: runs[trunk], first: routed.pairs[trunk][0] === i },
		);
		const index = wireSlot(shift.card, i, j, receipt.fitted);
		if (planned >= 0 && index === planned) {
			// Preview the same projected bends and jacks that will be installed.
			// A red jacket marks a proposed removal, never a measured fault.
			fixed.set(key, ctx => {
				ctx.save();
				ctx.globalAlpha = 0.78;
				cable.install(ctx, play.pins[planned] ? '#ff907f' : '#8fffc5');
				ctx.restore();
			});
			continue;
		}
		if (play.flights.cuts.has(key)) {
			links.set(key, cable.switchable());
		} else fixed.set(key, ctx => cable.install(ctx));
		const [from, to] = routed.pairs[k];
		if (from >= coords.length) switchPlugs[from - coords.length].push(() => cable.frontPlug(c, false));
		else if (decks.has(i) || tasks.has(i) || stations[i].bucket) aprons[i].push(() => cable.frontPlug(c, false));
		if (to >= coords.length) switchPlugs[to - coords.length].push(() => cable.frontPlug(c, true));
		else if (decks.has(j) || tasks.has(j) || stations[j].bucket) aprons[j].push(() => cable.frontPlug(c, true));
		// Use the same routed strand for the cut marker and its hit area.
		if (cuts && cable.branch.length && index >= 0 && play.pins[index]) {
			const label = sharedFiber(shift.card, index, receipt.fitted)?.label ??
				shift.card.pads[i].name + ' → ' + shift.card.pads[j].name;
			branches.push({ index, label, samples: cable.branch });
			const group = cutLines.get(index);
			if (group) group.push(key);
			else cutLines.set(index, [key]);
		}
		lines.set(key, cable);
	}
	const depth = crossingDepth(runs, ids, fixed, links, b.w, b.h);
	for (const [key, install] of fixed) {
		const behind = depth.clip(a, key);
		install(a);
		if (behind) a.restore();
	}
	const failedLinks = new Set<number>();
	const severed = (key: number) => failedLinks.has(key);
	if (cuts) cuts.push(...cutSites(branches, coords, switches));
	const dockBays = coords.map(({ x, y }) => [dockSlot(x, y, 0), dockSlot(x, y, 1)]);
	const moduleBank = shift.card.sockets.some((s) => s.module);
	const split = stations.some((s) => s.broker?.lines.length === 2);
	const sources = stations.map((_, i) => (split ? receipt.fitted?.[i]?.sources : undefined));
	const plugs = play.pinsByPad.map((sockets, i) => {
		// The cache release chamber, encoder drawer and sorter gate
		// already occupy the front service wall.
		if (
			platforms.has(i) || play.bays[i] ||
			racks[i] || panels[i] || receipt.fitted?.[i]?.controller || faces[i] === 'nginx' || faces[i] === gpuArt || faces[i] === wanArt ||
			// The service hatches replace the generic strip of fitted parts.
			(postgres[i] && receipt.fitted?.[i]?.diskLanes) ||
			stations[i].kind === 'cache' ||
			receipt.fitted?.[i]?.offline ||
			stations[i].encoder ||
			stations[i].bucket ||
			stations[i].log ||
			stations[i].mysql ||
			stations[i].schedule ||
			tasks.has(i) ||
			receipt.fitted?.[i]?.slotSources ||
			sources[i]?.length ||
			brokers[i]?.rows[0].raised
		)
			return [];
		const modules: { piece: number; socket?: number; vacant?: boolean }[] = [];
		for (const socket of sockets) {
			const { toggles: keys, module, jack } = shift.card.sockets[socket];
			const pin = play.pins[socket];
			// A fiber already has a physical jack. It doesn't rent a module bay.
			if (jack !== undefined || shift.card.sockets[socket].local) continue;
			if (module)
				modules.push({ piece: module.sprites[pin], socket, vacant: module.input === 'cpu' && !pin });
			else if (keys) {
				for (let key = 0; key < keys.length; key++)
					if (pin & (1 << key)) modules.push({ piece: (key + 1) % parts.length });
			} else modules.push({ piece: pin % parts.length });
		}
		// The 3-tile fascia has room for five half-tile drawers between
		// its bevels. Project the ledge once, with extra bays resting on it.
		// RabbitMQ already has a roller bed there. Its two-bay strip sits
		// on the lower service door, between the two corner struts.
		const broker = brokers[i];
		const count = Math.min(broker ? 2 : 5, modules.length);
		const railX = broker?.door.x ?? (coords[i].x + 36);
		const railY = broker?.door.y ?? (coords[i].y + 21);
		// A center jack occupies the same sill. Slide a two-bay bank to
		// the far end, so even an extended drawer clears the fiber.
		const corner =
			moduleBank &&
			count === 2 &&
			wires.some(([from, to], k) => {
				const tip = i === from ? routes[k][0] : i === to ? routes[k].at(-1) : undefined;
				return tip && Math.round(tip.x) === railX && Math.round(tip.y) === railY - 16;
			});
		return modules
			.map(({ piece, socket, vacant }, j) => {
				const row = Math.floor(j / count);
				const along = (j % count) - (corner ? 2 : (count - 1) / 2);
				return {
					x: railX - 12 * along,
					y: railY + 7 * along - 13 * row,
					sheet: parts[piece],
					socket,
					vacant,
					row,
				};
			})
			.sort((a, b) => b.row - a.row);
	});
	function film(name: string, x: number, y: number, pose: number, work: boolean, alarm: boolean) {
		const img = all[name],
			width = img.width / 6,
			height = img.height / 3;
		c.drawImage(
			img,
			pose * width,
			(alarm ? 2 : work ? 1 : 0) * height,
			width,
			height,
			x - width / 2,
			y - height,
			width,
			height,
		);
	}
	const labels = lossLabels(c);
	// Register captions and fragments to the same socket, including
	// distinct left and right outlets on a single Node.js platform.
	const seats = stations.map(({ kind, cores }, i) => {
		if (kind === 'client') return launchSockets[0][0];
		if (racks[i]) return [rackIntake.edge, groundOffset + rackIntake.y];
		// Keep the counter over the actual rejection chute instead of
		// covering a busy CPU, including on the upper editable floor.
		if (cores?.bank.rack !== undefined) return [-88, groundOffset - 54];
		if (play.bays[i]) return [-92, groundOffset - 21];
	});
	function contactX(i: number, output?: number) {
		return vaults[i]?.receiver.x ?? coords[i].x + (seats[i]?.[0] ?? (output === undefined ? 0 : outlets.get(output) ?? 0));
	}
	function contactY(i: number) {
		const seat = seats[i];
		return vaults[i]?.receiver.y ?? coords[i].y + (seat ? seat[1] - groundOffset : -outletHeight);
	}
	// Draw within the owning machine's depth pass. A foreground station
	// can hide the sparks just as it hides the receiver or the fiber.
	function contacts(i: number, still: boolean) {
		for (const hit of play.flights.impacts) {
			if (hit.cable !== undefined || hit.pad !== i) continue;
			paintPacketBurst(c, contactX(i, hit.output), contactY(i), hit.age, still);
		}
	}
	return (now: number, reduced: boolean, preview?: PlacementPreview, marks?: readonly (Highlight | undefined)[], cutting = -1, seat = -1, recordKey?: number, projection?: PodPreview) => {
		if (surface) c.clearRect(0, 0, b.w, b.h);
		c.drawImage(ground, 0, 0);
		failedLinks.clear();
		for (const key of links.keys()) if (play.flights.disconnected(key, now)) failedLinks.add(key);
		for (const [key, draw] of links) {
			const behind = depth.clip(c, key, severed);
			draw(c, severed(key));
			if (behind) c.restore();
		}
		const highlighted = cutting >= 0 ? cutLines.get(cutting) : undefined;
		if (highlighted) for (const key of highlighted) {
			const behind = depth.clip(c, key, severed);
			lines.get(key)?.install(c, '#ff907f');
			if (behind) c.restore();
		}
		if (cuts) for (const { index, point } of cuts) {
			registration(c, point.x, point.y, 22, index === cutting ? 'selected' : 'remove');
		}
		const screen = play.pace.screenAt(now);
		const t = reduced ? 0 : screen;
		lamps.fill(0);
		for (const f of play.flights.visible) {
			if (play.flights.disconnected(f.cable, now)) continue;
			const trunk = routed.trunk.get(f.cable);
			if (trunk !== undefined) lamps[trunk - wires.length] = reduced ? 1 : 1 + Math.min(2, Math.floor(f.elapsed * 3 / messageHopMs));
			const palette = play.flights.duplex.has(f.cable) ? duplexLight : light;
			const behind = depth.clip(c, f.cable, severed);
			const behindTrunk = trunk !== undefined && depth.clip(c, ids[trunk], severed);
			lines.get(f.cable)?.pulse(
				c, f.elapsed, f.reverse, f.mixed ? palette.fault : palette[f.hue], f.strength,
				f.mixed ? palette.reply : undefined,
			);
			if (behindTrunk) c.restore();
			if (behind) c.restore();
		}
		// A socket sits in the service aisle, clear of the full-size
		// housings. The cover masks the connection between the two leads.
		for (let n = 0; n < switches.length; n++) {
			const s = switches[n];
			switchBody(c, all[switchSheet], s, lamps[n]);
			for (const plug of switchPlugs[n]) plug();
			if (removing) registration(c, s.x, s.y - groundOffset, 28, 'remove');
		}
		if (ghosts) for (const s of ghosts) {
			switchBody(c, all[switchSheet], s, 0, true);
			registration(c, s.x, s.y - groundOffset, 28, 'available');
		}
		for (const hit of play.flights.impacts) {
			if (hit.cable === undefined) continue;
			const tip = lines.get(hit.cable)?.impact(hit.reverse, hit.progress);
			if (tip) {
				const behind = depth.clip(c, hit.cable, severed);
				paintPacketBurst(c, tip.x, tip.y, hit.age, reduced);
				if (behind) c.restore();
			}
		}
		for (const i of order) {
			const { x, y } = coords[i],
				s = stations[i],
				m = s.worker ? s.worker.active : s.work?.mark;
			const active = !!m,
				failed = !!s.reject || !!s.loss;
			const ratio =
				s.worker?.ratio ??
				(s.kind === 'cache'
					? s.cacheProgress
					: s.work && m
						? Math.min(0.999, Math.max(0, (now - m.at) / (s.work.until - m.at)))
						: 0);
			const platform = platforms.get(i);
			const modules = s.cores?.frame ?? play.modules;
			const mark = sample === i ? 'available' : marks?.[i];
			if (mark && i !== seat) registration(c, feet[i].x, feet[i].y, decks.has(i) ? nodeFootprint.halfWidth + 6 : tasks.has(i) ? taskFootprint.halfWidth + 6 : 78, mark);
			if (platform && modules) {
				platform(modules, reduced, preview, screen);
				for (const draw of aprons[i]) draw();
				contacts(i, reduced);
				continue;
			}
			const inUse = receipt.fitted?.[i];
			const gauge = gauges[i];
			const previewRack = projection?.hosts[i];
			const rackPhase = (previewRack?.reservation ?? s.reservation)?.phase;
			const outage = rackPhase ? rackPhase === 'offline' || rackPhase === 'unavailable' : !!s.loss;
			const phase = active ? (reduced ? 2 : Math.floor(ratio * 6)) : 0;
			if (!unplugged(i)) {
				if (outage && !play.bays[i]) c.globalAlpha = 0.4;
				const skin = faces[i];
				const bay = play.bays[i];
				if (inUse?.controller && (gauge || displays[i] || panels[i] || s.kind === 'worker')) {
					// The controller issues placements. It never consumes the queue's cargo.
					const issuing = !!(projection?.templates[i] ?? s.pods)?.starting;
					const motor = (gauge ?? displays[i])?.motor;
					film('kube-service', motor?.x ?? x, motor?.y ?? y - 14, machineColumn(t, issuing), issuing, false);
				} else if (bay) {
					localDecks[i]!(bay.installed ? bay.machine : undefined, reduced,
						active && !m.localWorkKind ? ratio : -1);
					if (i === seat) registration(c, roofs[i].x, roofs[i].y, roofs[i].radius, bay.installed ? 'remove' : 'available');
				} else if (s.log) logFloor(c, all['kafka'], all[logArt], x, y, s.log, screen, play.pace, reduced);
				else if (tasks.has(i))
					taskFloor(c, all[taskArt], all[localArt], x, y, skin === printerArt ? 'blender' : 'ffmpeg',
						inUse?.tier ?? 1, s.worker, reduced, active ? ratio : -1, s.encoder, screen, play.pace, m,
						s.last?.product === 'rendered' ? partSheet : undefined);
				else if (skin === gpuArt && !inUse?.host)
					gpuFloor(c, all[gpuArt], x, y, inUse?.tier ?? 0, s.worker, now, screen, reduced);
				else if (skin === 'nginx')
					gateFloor(c, all[gateArt], x, y, s.last, now, reduced);
				else if (skin === wanArt)
					wanFloor(c, all[wanArt], x, y, i, !!play.pins[play.pinsByPad[i][0]], play.flights, now, reduced);
				else if (s.mysql) mysqlFloor(c, all[mysqlArt], x, y, s.mysql, reduced);
				else if (s.bucket) bucketFloor(c, all[bucketArt], x, y, s.bucket, reduced);
				else if (s.encoder) encoderFloor(c, all[encoderArt], x, y, s.encoder, screen, play.pace, reduced);
				else if (s.schedule)
					scheduleFloor(c, all[podArt], all[receiptArt], x, y, s.schedule, reduced, now >= receipt.duration, film);
				else if ((skin === 'elasticsearch' || skin === 'otel') && active)
					// One lens sweep per observed lookup or log entry, including when rewound.
					film(skin, x, y, phase, true, failed);
				else if (racks[i]) {
					film('node-server', x, y, machineColumn(t, active), active, outage || !!s.reject);
					if (!outage) {
						if (previewRack && projection) {
							previewRack.paint(c, all[podArt], x, y, projection.at, true);
							previewRack.demand?.(c, projection.at);
						} else {
							racks[i]!(c, all[podArt], x, y, now, reduced, s.waiting);
							shortages[i]?.(c, now);
						}
					}
					c.globalAlpha = 1;
					if (taps[i]) paintPowerTap(c, taps[i]!, outage);
				}
				else if (skin) film(skin, x, y, machineColumn(t, active), active, failed);
				else
					switch (s.kind) {
						case 'client': {
							if (cargo === 'order') {
								const reply = play.liftReply;
								if (i === 0)
									port?.paint(
										c,
										screen,
										reduced || now === 0,
										play.dispatched?.request
											? screen - play.pace.screenAt(play.dispatched.request.at)
											: Infinity,
										reply ? screen - play.pace.screenAt(reply.at) : Infinity,
									);
								uplink(
									c,
									all[uplinkArt],
									partSheet,
									all[returnArt],
									all[receiptArt],
									all[modelArt],
									x,
									y,
									play.dispatched,
									reply,
									now,
									packetContents(play.preview, true),
									play.dock,
									reduced || now === receipt.duration || play.chosen?.bufferFull || (reply && play.chosen === reply)
										? undefined
										: play.pace,
								);
								break;
							}
							frame(c, 0, x, y - 18);
							const card = play.chosen?.pad === i && play.chosen.slip ? play.chosen : s.last;
							if (cargo === 'models') {
								modelDeck(
									c,
									all[returnArt],
									all[modelArt],
									x,
									y,
									card?.models,
									false,
									reduced || now >= receipt.duration || play.chosen?.slip
										? 5
										: Math.min(5, Math.floor(((now - (card?.at ?? 0)) * 10) / span)),
								);
							} else if (cargo)
								cargoDeck(
									c,
									all[returnArt],
									partSheet,
									jointSheet,
									x,
									y,
									card,
									cargo === 'assemblies',
									reduced || now >= receipt.duration || play.chosen?.slip
										? 5
										: Math.max(0, Math.min(5, Math.floor(((now - (card?.at ?? 0)) * 10) / span))),
								);
							else if (play.pages)
								receive(c, all[returnArt], x, y, card, (now - (card?.at ?? 0)) / span, reduced);
							else dock(c, x, y, 2);
							machine('client', x, y - 16, active, t, failed);
							if (!play.pages && card && card.op !== 'drop' && card.op !== 'off') {
								const [u, v] = dockBays[i][card.key % 2];
								tray(
									c,
									u,
									v,
									card.key % 3,
									card.version ?? 1,
									card.op === 'reply' || card.op === 'write',
									card.op === 'write',
								);
							}
							break;
						}
						case 'app': {
							if (cargo === 'models') {
								assemble(
									c,
									all[assemblerArt],
									all[modelArt],
									x,
									y,
									m?.component ?? 0,
									m?.component !== undefined ? (reduced ? 0.4 : ratio) : -1,
									partSheet,
									m?.assembly,
									m?.holdAssembly,
								);
							} else if (cargo === 'parts')
								replicate(c, all[replicatorArt], partSheet, x, y, m, phase);
							else if (cargo === 'assemblies')
								press(
									c,
									all[pressArt],
									partSheet,
									jointSheet,
									x,
									y,
									m?.pair ?? m?.comparison ?? s.last?.pair,
									m?.comparison ? 0 : play.chosen?.pair ? 1 : m?.pair ? (reduced ? 0.5 : ratio) : s.last?.pair ? 1 : -1,
								);
							else if (cargo === 'order')
								processor(
									c,
									all[processorArt],
									x,
									y,
									inUse?.tier ?? 1,
									t,
									active ? ratio : undefined,
									failed,
									reduced,
									m,
									all[receiptArt],
								);
							else if (inUse?.tier && inUse.tier > 1)
								film('nodejs-' + Math.min(4, inUse.tier), x, y, machineColumn(t, active), active, failed);
							else if (active) spindle(x, y, m.op === 'read', reduced ? 7 : Math.floor(24 * ratio));
							else machine('nodejs', x, y - 16, false, t, failed);
							storage[i](s.intake, now, reduced);
							break;
						}
						case 'queue': {
							const { rows, head } = brokers[i]!;
							const still = reduced || now >= receipt.duration;
							// Close each near lip over its load before painting the next tier.
							for (let row = 0; row < rows.length; row++) {
								const { line, rail, raised, lamp, pivot, lens, lit } = rows[row];
								const top = row === rows.length - 1;
								const bed = top ? conveyor : conveyor.lower;
								if (raised) {
									bed.railing(c, rail.x, rail.y, false);
									if (!row && line.sharedHead) stamp(c, all['pallet-frames'], pivot.x, pivot.y, support);
								}
								if (top) {
									const body = brokerHead(play, i, now, reduced);
									stamp(c, all[body.sheet], head.x, head.y, body.frame);
								}
								bed.unload(c, line, rail.x, rail.y, now, still, play.pace);
								if (line.sharedHead) {
									// A direct pickup opens the lane without inventing a waiting box.
									const open = !still && screen - play.pace.screenAt(line.lastDispatch) < 420;
									stamp(c, all['pallet-frames'], lamp.x, lamp.y, open ? lit : lens);
								}
							}
							break;
						}
						case 'store':
						case 'replica':
							if (ingredients[i].length || (cargo === 'models' && i === 3)) {
								// Reuse the braced lower section of the crane. This deck sits 79 pixels lower.
								c.drawImage(all['pallet-frames'], 0, 127, 160, 64, x - 80, y - 69, 160, 64);
								frame(c, 1, x, y - 16);
								if (cargo === 'models')
									modelDeck(
										c,
										all[returnArt],
										all[modelArt],
										x,
										y,
										play.edit?.models ?? s.last?.models ?? play.preview?.models,
										true,
										phase,
									);
								else
									ingredientRack(
										c,
										all[returnArt],
										partSheet,
										jointSheet,
										x,
										y,
										ingredients[i],
										m,
										phase,
										play.currentPair?.pair ?? play.currentPair?.comparison,
										i === 2,
									);
								break;
							}
							if (postgres[i] && s.drives.length) stamp(c, all[vaultArt], x, y, waitingApron);
							vault(
								c,
								all[vaultArt],
								x,
								y,
								s.kind === 'replica',
								s.exposedShelf,
								s.work?.tray,
								now,
								reduced,
								m?.op === 'copy' ? Math.min(4, phase) : -1,
								false,
								failed,
								noop,
								m?.op === 'copy',
								!postgres[i]
									? undefined
									: m?.withdrawal ? 'delete'
									: m?.op === 'read' || m?.op === 'write' || m?.op === 'copy'
										? m.op
										: 'idle',
								magazines[i],
								waitingPickup(m),
								s.batchPhase,
							);
							if (s.hasOutbox) dispatchCopy(c, all[vaultArt], vaults[i]!, s.outgoing, screen, play.pace, reduced);
							if (s.drives.length > 1 && postgres[i]) drawDrives(c, all[vaultArt], vaults[i]!, s.drives, now, reduced);
							if (recordKey !== undefined && !failed && postgres[i]) editionPlate(c, vaults[i]!, s, recordKey);
							break;
						case 'cache':
							drawEdge(
								c,
								all[edgeArt],
								x,
								y,
								s.shelf,
								m?.purge || m?.stage === 'Refused' ? undefined : s.cachePose?.tray,
								now,
								reduced,
								m?.op === 'copy' || m?.purge ? Math.min(4, phase) : 0,
								!!m?.purge,
								failed,
								noop,
								m?.op === 'copy' && !m.purge && m.cacheSlot !== -1,
								s.cacheProgress,
								s.work?.removed,
								s.cachePose?.mark.cacheSlot,
								casings[i],
							);
							break;
						case 'worker':
							if (presses[i]) celeryFloor(c, all[dispatch], presses[i], m, celeryProgress(s, now, play.pace), reduced);
							else machine('celery', x, y - 16, active, t, failed);
							break;
					}
				c.globalAlpha = 1;
				// An installed serializer already owns the waiting and spilled
				// loads. Never draw a second generic stack on the other side.
				if (s.kind !== 'queue' && s.kind !== 'app' && !s.encoder && !s.schedule && !(s.kind === 'client' && play.dock?.sender)) {
					if (s.waiting.length && !racks[i] && !inUse?.controller) {
						// Keep the top tray clear of the fork. The warehouse landing
						// is one tray pitch (32 across, 19 down) from its lift.
						const warehouse = vaults[i];
						const rise = warehouse ? waitingRise(s.drives, now, reduced) : 0;
						waitingStack(c, warehouse?.apron.x ?? x - 51, (warehouse?.apron.y ?? y + 13) - rise, s.waiting);
					}
					// Rejected receipts and obsolete parts stay in the dock's latches.
					if (s.reject && !(s.kind === 'client' && (s.reject.contents === 'receipts' || s.reject.stale?.length))) {
						const f = reduced ? 0.55 : (now - s.reject.at) / span;
						box(c, x - 54 - Math.round(17 * f), y + 11 + Math.round(43 * f * f), s.reject.stockKey ?? s.reject.key, s.reject.version ?? 1);
					}
				}
			}
			if (gauge && gauge.axis !== 'units')
				paintStamps(c, gauge, projection?.pins ?? play.pins, projection?.templates[i] ?? s.pods ?? inUse?.controller?.[0]);
			displays[i]?.paint(c, projection?.templates[i] ?? s.pods ?? inUse?.controller?.[0]);
			const seats = panels[i];
			if (seats) paintPodPanel(c, seats, play.pins, s.pods);
			if (s.loss) c.globalAlpha = 0.4;
			// Match the queue's lenses on the consumer's service wall.
			// The near socket is primary. A second socket accepts overflow.
			// Dedicated slots keep their own source even while a different lane is busy.
			const slots = inUse?.slotSources;
			if (slots && !inUse?.offline) {
				for (let k = 0; k < slots.length; k++) {
					const lane = slots[k];
					const lit = !!s.worker?.slots[k];
					frame(c, 3 + lane + (lit ? 2 : 0), x + (lane ? -36 : 12 + 24 * k), y + (lane ? 0 : 14 - 14 * k));
				}
			}
			const inputs = sources[i];
			if (inputs && !inUse?.offline) {
				for (let k = 0; k < inputs.length; k++) {
					const lane = inputs[k];
					const lit = !reduced && now < receipt.duration && screen - play.pace.screenAt(s.pickup[lane]) < 420;
					frame(c, 3 + lane + (lit ? 2 : 0), x + (tasks.has(i) ? 10 + k * 17 : 15 + k * 28), y - (tasks.has(i) ? 11 + k * 10 : 4 + k * 16));
				}
			}
			for (const p of plugs[i]) {
				// A vacant CPU leaves its gap in the rail, even if its neighbour works.
				if (p.vacant) continue;
				const turn = p.socket === undefined ? phase : (play.modules?.sockets[p.socket]?.phase ?? 0);
				const pose = s.loss ? 0 : reduced && turn ? 2 : turn;
				const out = p.socket === undefined ? 0 : drawerTravel[pose];
				stamp(c, all[bank], p.x + out, Math.round(p.y + out * floorAspectRatio), p.sheet[pose]);
			}
			c.globalAlpha = 1;
			for (const draw of aprons[i]) draw();
			contacts(i, reduced);
		}
		if (sample !== undefined) return;
		labels.reset();
		for (const { impact, count } of play.flights.losses) {
			const { pad, output, screen: start, cable, reverse, progress } = impact;
			if (cable !== undefined) {
				const line = lines.get(cable);
				const tip = progress === undefined ? line?.midpoint : line?.impact(reverse, progress);
				if (tip) labels.draw(tip.x, tip.y, count, screen - start, reduced);
			} else if (layout?.[pad] !== null) {
				const wait = stations[pad].reservation?.waiting;
				const blocked = wait && wait.free > 0 && wait.units > wait.free;
				const above = racks[pad] && !blocked ? rackIntake.labelRise : 0;
				const side = racks[pad] && blocked ? rackIntake.labelShoulder : 0;
				labels.draw(contactX(pad, output) + side, contactY(pad) - above, count, screen - start, reduced);
			}
		}
	};
}

export function examine(
	canvas: HTMLCanvasElement,
	art: YardArt,
	play: Playback,
	now: number,
	still: boolean,
	saved = false,
	orderPage = 0,
	input = false,
	reviewResult = false,
) {
	const c = canvas.getContext('2d')!;
	const result = reviewResult ? play.receipt.marks[play.resultBox] : undefined;
	const pending = result ? undefined : play.pendingOrder;
	const m =
		play.shift.card.cargo === 'order'
			? (result ?? pending ?? play.box ?? play.preview)
			: play.chosen?.slip
				? play.chosen
				: play.stations[0].last;
	const reply = m?.slip || m?.order ? m : undefined;
	c.clearRect(0, 0, canvas.width, canvas.height);
	c.imageSmoothingEnabled = false;
	const draw = (x: number, y: number) => {
		const tray = play.edit?.models ?? reply?.models ?? play.preview?.models;
		if (tray) {
			const pose =
				still || now >= play.receipt.duration || !reply || play.chosen?.slip
					? 5
					: Math.min(5, Math.floor(((now - reply.at) * 10) / play.span));
			return modelCase(
				c,
				art.all[caseArt],
				art.all[modelArt],
				x,
				y,
				tray,
				!!play.edit || saved || !reply,
				pose,
				(input || tray.engineOnly) && !play.edit ? art.all[partArt] : undefined,
			);
		}
		openCase(
			c,
			art.all[caseArt],
			art.all[partArt],
			art.all[jointArt],
			art.all[receiptArt],
			art.all[modelArt],
			x,
			y,
			reply,
			play.comparisons,
			play.currentPair,
			still || !reply || saved || play.chosen?.slip ? 5 : Math.floor(((now - reply.at) * 10) / play.span),
			saved || !!pending || (play.shift.card.cargo === 'order' && !play.box),
			orderPage,
			input && !pending,
		);
	};
	if (canvas.width < 316) {
		// The center latch is the seam. Keep only the first row on short orders.
		const seam = Math.floor(canvas.height / play.drawerRows),
			left = Math.floor((canvas.width - 160) / 2);
		for (let row = 0; row < play.drawerRows; row++) {
			c.save();
			c.beginPath();
			c.rect(left, seam * row, 160, seam);
			c.clip();
			draw(left + (1 - row) * 160, seam * row + Math.floor(seam / 2));
			c.restore();
		}
	} else draw(canvas.width / 2, canvas.height / 2);
}
