import { postgresPads, registerVault, vaultRoofHeight } from '../vault-mounts';
import { drawStationFile, sqliteFooting, sqliteMountArt } from '../sqlite-mount';
import { wireSlot, wirePairs, sharedFiber, type Layout, type CutHandle } from './construction';
import { paintPacketBurst, lossLabels } from './packet-burst';
import { registration, type Highlight } from './registration';
import { dnsArt, drawDns } from './dns-machine';
import { checkArt, checkBase, checkPinFrame, checkPins, drawCallSign, signArt } from './call-sign';
import { clockArt, drawAddressClock } from './address-clock';
import { entranceArt, drawEntrance } from './entrance';
import { sealArt, sealIntake, drawSeal } from './seal-press';
import { atOffset, halfTile, machinePivot, WorkshopCamera } from '$lib/render/workshop-camera';
import { localArt, localStack, localRise, localSeat, paintLocalTool } from './local-machine';
import { handoffSeats, gaugeArt, drawGauge, type WorkSide } from './worker-handoff';
import { gridCargo } from './grid-cargo';
import { conveyorPhase, intakeShutterArt } from './grid-floor';
import { assemblyRail, jobRail, productionRail } from '../queue-carton';
import { jobArt } from './job-cargo';
import { drawProvider, providerArt } from './provider-gauge';
import { hostArt } from './scale-host';
import { scaleYard, type YardAim } from './scale-yard';
import { jobLoad, onPress, partLoad } from './job-load';
import { drawTableReader, readerArt } from './table-reader';
import { cableJackFacing } from '../../factory/ethernet-jack';
import { cableUnderpassArt, cableUnderpasses, paintUnderpass } from '../../factory/cable-underpass';
import { socketRise } from '../../factory/floor-cable';
import { tileSize } from '../../factory/topology';
import { drawReceiver, receiverArt } from './roof-receiver';
import { podSwitchArt } from './pod-switches';
import { boothArt, projectionTerminal } from './screening-booth';
import { paintPodPanel, podPanel } from './pod-panel';
import { machineColumn } from '../../factory/machine-cycle';
import { platformArt, supportArt, fittingArt } from './platform-art';
import { logArt, logFloor } from './log-floor';
import { modem, modemArt, modemClearance, modemPose } from './modem';
import { dockPipe } from './uplink';
import { busySlot } from './stream-trace';
import { drawPrinter, drawStreamSign, teletypeArt } from './stream-printer';
import { gpuFloor, gpuArt, gpuFeederPort, gpuOutputPort } from './gpu-floor';
import { paintSearch, searchArt } from './search-reader';
import { gateArt, gateFloor } from './gate-floor';
import { releasedFiber } from './gate-trace';
import { WanCircuit, wanArt, wanFloor } from './wan-floor';
import { encoderArt, encoderFloor } from './encoder-floor';
import { bucketArt, bucketFloor } from './bucket';
import { mysqlArt, mysqlFloor } from './mysql';
import { celeryFloor, celeryProgress, pressPlate, registerCelery, instrumentPlate, taskArt, taskFloor, drawTimer } from './task-machine';
import { printerArt } from './printer-floor';
import { assemble, assemblerArt } from './assembler';
import { modelCase, modelDeck, modelArt, prepareModels } from './model-art';
import { assets, board, deck, type Board, type YardArt } from '../scene';
import { caseArt, openCase } from './case';
import { press, pressArt } from './press';
import { paintService, moduleArt, serviceArt, serviceInlet, serviceCoversJack } from './service-grid';
import { standardProgram } from './service-lanes';
import { paintServiceChannels, serviceChannel, type ServiceChannel } from './service-channel';
import { roofAssets, roofRenderer } from '../../factory/open-roof';
import { processor, processorArt } from './processor';
import { powerTap, paintPowerTap } from './power-tap';
import { fixedStamps, motorMargin, paintStamps, podGauge, type PodPreview } from './pod-gauge';
import { rackDemand } from './rack-demand';
import { podArt, podRack, rackIntake } from './pod-rack';
import { drawCollector, PaperRoll } from './telemetry';
import { diskArt, paintVolume } from './disk-floor';
import { drawPodPress, podPressArt, pressHour } from './pod-press';
import { hostBankArt } from './host-bank';
import { scheduleFloor } from './schedule-floor';
import { coreLayout, platformLayout } from './host-layout';
import { replicate, replicatorArt } from './replicator';
import { ingredientRack, partArt, jointArt, returnArt } from './returns';
import { cutSites, fiberColors, planFibers } from './fiber-bundles';
import { crossingDepth, crossingOrder } from './fiber-depth';
import { loom, type FixedJack } from './loom';
import { branchWires, switchBody, switchShadow, switchSheet, fabricSheet, fabricPose, type FiberSwitch } from './fiber-switches';
import { cableKey } from './cable-key';
import { paintFlight, beamTint, fiberElapsed, flightRelease } from './flight-light';
import type { Flight, PacketImpact } from './flight-trace';
import { paintBroker, dispatchArt as dispatch, fixedTrack, registerBroker } from './broker-floor';

import { vault, vaultArt, drawDrives, drawQueueRegister, queueShutter } from '../vault';
import { drawEdge, edgeArt } from '../edge';
import { driveArt, diskTray } from './owner-floor';
import { markerArt, ownerStations, registeredRail, type OwnerStations, type RingFocus } from './ownership-floor';
import { drawStampReader, stampReaderArt } from './stamp-reader';
import { dispatchCopy, editionPlate } from './replication-floor';
import { localVault, registerArt, shadeVault, unlitVault, vaultRegister } from './vault-register';
import { intake, statusArt } from '../status-art';
import { receiptArt } from '../receipt-art';
import { messageHopMs } from '../../game/traffic';
import { fiber } from '../fiber';
import { tray, box, stamp } from '../cargo';
import type { Point } from '../../game/polyline';
import type { cartonContacts } from './carton-contacts';
import type { Playback } from './playback';
import type { Mark, Pad, SiteMap } from './types';
import parts from './switchbank.json';
import { alignedSpan, fittedSpan } from '../../factory/pixel-density';
import { deckTileSheet } from '../../factory/deck-sprites';
import { padDef } from './pad-type';
import { buildingTiles, instrument, modemPad, groundOffset, nodeFootprint, registerPads, workshopDeck, paintDeck } from './workshop-deck';

const bank = '/machines/pallet-switchbank.png';
// The drawer travels out along +X. Keep its back inside the eight-pixel guide.
// Art families drawn as a filmstrip, keyed by the catalog's art field.
const filmsByArt = new Map<string, string>([
	['mysql', 'mysql'], ['ffmpeg', 'ffmpeg'], ['printer', printerArt], ['bucket', bucketArt],
	['kafka', 'kafka'], ['search', searchArt],
	['kube-service', 'kube-service'], ['node-server', 'node-server'], ['node-cloud', 'node-cloud'],
	['nginx', 'nginx'], ['wan', wanArt], ['gpu', gpuArt], ['terminal', 'terminal'],
	['otel', 'otel'], ['nftables', 'nftables'], ['envoy', 'envoy'],
]);
const groundTypes = new Set(['node-cloud', 'node-server', 'terminal', 'kube-service']);
function filmFor(pad: Pad) {
	return filmsByArt.get(padDef(pad).art);
}
export function hasModelHead(pad: Pad) {
	return filmFor(pad) === printerArt;
}
// A named host, renderer or GPU may also be a worker. Only the exposed
// dispatch press uses the Celery silhouette, including generic order work.
export function hasPress(play: Playback, i: number) {
	if (play.receipt.scale) return false;
	const { card } = play.shift;
	const pad = card.pads[i];
	return pad.kind === 'worker' && !pad.volumeBay && !play.receipt.fitted?.[i]?.vacant && !filmFor(pad) && !play.bays[i] && !play.stations[i].schedule &&
		!play.stations[i].encoder && !play.receipt.fitted?.[i]?.host && !play.receipt.fitted?.[i]?.controller && (!pad.equipment || pad.equipment === 'celery');
}

export async function worksArt() {
	const art = await assets('steel');
	const films = [...new Set(filmsByArt.values())];
	await Promise.all(
		[
			bank,
			deckTileSheet,
			cableUnderpassArt,
			driveArt,
			markerArt,
			diskArt,
			stampReaderArt,
			registerArt,
			receiverArt,
			switchSheet,
			fabricSheet,
			localArt,
			gaugeArt,
			jobArt,
			providerArt,
			hostArt.api,
			gridCargo,
			readerArt,
			taskArt,
			platformArt,
			fittingArt,
			...serviceArt,
			...roofAssets,
			supportArt,
			dispatch,
			modemArt,
			dnsArt,
			clockArt,
			entranceArt,
			sealArt,
			signArt,
			teletypeArt,
			checkArt,
			logArt,
			mysqlArt,
			gateArt,
			hostBankArt,
			podPressArt,
			gpuArt,
			encoderArt,
			processorArt,
			podArt,
			podSwitchArt,
			boothArt,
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

// Room for the boom to turn, the neighboring plinth and its controls.
const dockAisle = 2 * nodeFootprint.halfWidth;
const dockWidth = modemClearance.x + dockAisle + nodeFootprint.halfWidth;
function registerFloor(
	unit: number, b: Board, targets: readonly Point[], inset: number, bottom: number, dockPad: number,
) {
	const positions = registerPads(b, targets, inset, bottom);
	if (dockPad < 0) return { unit, b, positions, dockPad };
	// Place the client's foundation at the west edge. Swapping anchors
	// leaves the actual pad IDs, wiring and controller assignments intact.
	if (dockPad > 0) [positions[0], positions[dockPad]] = [positions[dockPad], positions[0]];
	const dock = positions[dockPad];
	// Keep a fitting desktop layout untouched. Otherwise move the entire
	// foundation in pairs of half steps so its sockets stay on the lattice.
	const shift = (gap: number, step: number) => Math.ceil(Math.max(0, gap) / step) * step;
	dock.x += shift(modemClearance.x - dock.x, 2 * halfTile.x);
	dock.y += shift(modemClearance.y - dock.y, 2 * halfTile.y);
	// A narrow display at the one-physical-pixel minimum can require a
	// separate row. Keep all remaining plinths together below the dock.
	let extra = 0;
	for (let i = 0; i < positions.length; i++) {
		const dx = positions[i].x - dock.x;
		const dy = positions[i].y - dock.y;
		// A staggered bank can pass the open front corner of the dock.
		// Keep the full aisle on the boom side and behind the adapter.
		if (dx >= nodeFootprint.halfWidth && dy >= 2 * nodeFootprint.halfHeight) continue;
		if (i !== dockPad && Math.abs(dx) < dockAisle)
			extra = Math.max(extra, dockAisle - dy);
	}
	if (extra) {
		const h = alignedSpan(b.h + extra + 2 * halfTile.y, unit);
		const moved = positions.map(({ x, y }, i) => i !== dockPad
			? { x, y: y + h - b.h }
			: { x, y: Math.max(y, modemClearance.y + halfTile.y) });
		const taller = { ...b, h };
		return { unit, b: taller, positions: registerPads(taller, moved, inset, bottom + h - b.h), dockPad };
	}
	return { unit, b, positions, dockPad };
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
	dockPad = -1,
	aisles?: readonly (readonly [number] | readonly [number, number])[],
	fleet?: Playback['fleet'],
	scale?: Playback['receipt']['scale'],
	storage?: Playback['receipt']['fitted'],
	owners?: OwnerStations,
) {
	if (owners) {
		// Both shelves share one row, so the source and destination stay
		// together on a short screen. Keep the control rail at the router.
		const wide = width >= 800;
		const step = Math.max(1, Math.min(Math.round(dpr * (wide ? 1.15 : 1)),
			Math.floor(width * dpr / (wide ? 820 : 404))));
		const unit = step / dpr;
		const w = fittedSpan(width, unit);
		const spread = wide && w >= 795;
		const mid = w / 2;
		const offset = spread ? Math.min(339, mid - 100) : Math.max(91, w / 4);
		const top = 148;
		const app = spread ? Math.ceil(158 + 60 / unit) : top + Math.ceil(Math.max(216, 68 + 190 / unit));
		const disks = spread ? 377 : app + Math.ceil(242 + 114 / unit);
		const h = disks + 62 + Math.ceil(170 / unit);
		const b = board(w, alignedSpan(h, unit));
		b.compact = !spread;
		const points = Array.from({ length: count }, (_, i) => {
			if (i === owners.router) return { x: mid, y: app };
			if (i === owners.destination) return { x: mid + offset, y: disks };
			if (i === owners.source) return { x: mid - offset, y: disks };
			return { x: Math.max(modemClearance.x, spread ? mid - offset : mid - 124), y: top };
		});
		return registerFloor(unit, b, points, 68, b.h, dockPad);
	}
	if (scale) {
		// Large arrays retain one full native tile per host. On phones move
		// the whole bank below the crane and controller, with room for grips.
		const pitch = Math.max(1, Math.min(Math.round(dpr * 1.3),
			Math.floor(width * dpr / (width >= 780 ? 818 : 451)),
			Math.floor(Math.max(430, height - 193) * dpr / (width >= 780 ? 450 : 637))));
		const unit = pitch / dpr;
		const w = fittedSpan(width, unit);
		const compact = width < 740 || w < 778;
		const thin = w < 448;
		const x = w / 2;
		const dock = Math.max(187, x - 330);
		const control = compact ? w * .76 : dock + Math.min(153, w - 690);
		const ring = compact ? x : x + Math.min(174, x - 242);
		const top = compact ? 138 + Math.ceil(108 / unit) : 156;
		const down = compact ? top + (thin ? 433 : 235) : 220;
		const h = alignedSpan(down + (thin ? 215 : compact ? 149 : 184) + Math.ceil(108 / unit), unit);
		const b = board(w, h);
		b.compact = compact;
		const positions = registerPads(b, [
			{ x: compact ? Math.max(184, w * .25) : dock, y: top },
			{ x: control, y: compact ? thin ? top + 115 : top : 348 },
			{ x: ring, y: down },
		], 60, b.h);
		return { b, unit, positions, dockPad };
	}
	if (site) {
		// Preserve native pixels at the widest pitch that fits one section.
		// Keep a scrollable world when the screen cannot hold a whole row.
		const pixels = Math.max(1, Math.min(Math.round(dpr), Math.floor(width * dpr / site.width)));
		const unit = pixels / dpr;
		const b = board(alignedSpan(site.width, unit), alignedSpan(site.height, unit));
		return registerFloor(unit, b, site.anchors, 84, b.h, dockPad);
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
	// Reserve the goal and transport on portrait floors. Control strips
	// use CSS pixels even when the banks step down one physical pixel.
	const rows = !wide && aisles?.length;
	const bankLimit = rows ? Math.floor((height - 224 - (rows - 1) * (banks ? 76 : 63) - (banks ? 78 : 74))
		* dpr / (127 + 151 * (rows - 1) + 40)) : Infinity;
	const pixels = Math.max(
		1,
		Math.min(
			bankLimit,
			Math.round(dpr * target),
			Math.floor((width * dpr) / (dockPad >= 0 ? Math.max(minW, dockWidth) : minW)),
			Math.floor(
				(Math.max(445, height - 224) * dpr) /
					(wide ? (platforms && count === 6 ? 480 : count > 3 ? 422 : 335) : 485),
			),
		),
	);
	const unit = pixels / dpr;
	const w = fittedSpan(width, unit);
	// A one-device-pixel sprite can fit twice the art columns on a small
	// high-density phone. Its labels and touch targets still need CSS space.
	const compact = width < (banks || platforms || processors ? 740 : 578) || w < 578;
	if (storage) {
		// A vacant host needs no aisle. Leave the volume bed accessible
		// even before a disk is fitted. The two cable families approach
		// from different directions, around the scheduler on small decks.
		const tall = compact || w < 805;
		const edge = Math.max(91, Math.ceil(68 / unit));
		const rackCount = storage.filter(s => s.host).length;
		const pitch = (tall ? 141 : 156) + Math.ceil(51 / unit);
		const top = 143;
		const last = top + (tall ? rackCount : Math.max(0, rackCount - 1)) * pitch;
		const front = Math.max(last, tall ? top + pitch : 264);
		const b = board(w, alignedSpan(front + 44 + Math.ceil(53 / unit), unit));
		b.compact = compact;
		const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
		let n = 0;
		const targets = storage.map((site, i) => {
			if (i === 0) return pt(tall ? Math.max(edge, w * .28, dockPad >= 0 ? modemClearance.x + 6 : 0) : w * .15, tall ? 149 : 218);
			if (site.controller) return pt(tall ? w * (rackCount > 1 ? .54 : .29) : w * .38, tall ? top + pitch : front - 14);
			if (site.host || site.vacant) {
				const row = n++;
				return pt(tall ? row ? Math.max(edge, w * .27) : w - edge : w * .62,
					site.vacant ? front : top + (tall && row ? row + 1 : row) * pitch);
			}
			return pt(w - (tall ? edge : w * .14), tall ? front - (rackCount > 1 ? 69 : 0) : (top + front) / 2);
		});
		return registerFloor(unit, b, targets, edge, b.h - Math.ceil(47 / unit) - 30, dockPad);
	}
	if (platforms || processors) {
		const layout = processors ? coreLayout(w, unit, count, stacked, compact, aisles) : platformLayout(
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
		return registerFloor(unit, b, layout.positions, Math.max(128, Math.ceil(74 / unit)), b.h, dockPad);
	}
	// The rental bank has four dials below its feet. Stagger the printer
	// and the second bank to keep each mechanism and cable in sight.
	if (fleet) {
		const spread = w >= 940 && width >= 870;
		const narrow = width < 590 || w < 600;
		const origin = w / 2;
		// Reserve the crane sweep before spacing the other instruments.
		const dock = Math.max(modemClearance.x + 10, origin - 377);
		const service = dock + dockAisle + 12;
		const stride = Math.min((w - 92 - service) / 3, 180);
		const rear = 160;
		const lower = rear + 188 + Math.ceil(127 / unit);
		const middle = narrow ? rear + Math.max(188, Math.ceil(175 / unit)) : rear + 94;
		const front = narrow ? middle + Math.max(202, Math.ceil(149 / unit)) : lower;
		const bottom = spread ? 340 : front;
		const b = board(w, alignedSpan(bottom + 48 + Math.ceil(95 / unit), unit));
		b.compact = compact;
		const edge = Math.max(85, Math.round(69 / unit));
		const left = narrow ? edge : Math.floor(w * 0.20);
		const right = w - left;
		const pt = (x: number, y: number) => ({ x: Math.round(x), y });
		const targets = fleet.active.schedules.map((schedule, i) => {
			if (i === fleet.client) return spread ? pt(dock, 260) : pt(left, rear);
			if (i === fleet.press) return spread ? pt(service, 211) : pt(origin, middle);
			if (schedule?.kind === 'rentals') return spread ? pt(service + stride, rear) : pt(right, rear);
			if (schedule?.kind === 'depot') return spread ? pt(service + stride * 3, 206) : pt(right, front);
			return spread ? pt(service + stride * 2, bottom) : pt(left, front);
		});
		return registerFloor(unit, b, targets, 80, bottom + 6, dockPad);
	}
	// Keep neighboring circuits on the same two banks at any aspect ratio.
	// Register in pad order so art, terminals and routes share the same homes.
	if (aisles?.length && aisles.reduce((n, bank) => n + bank.length, 0) === count) {
		const left = Math.max(85, Math.round(w * 0.25));
		const top = dockPad >= 0 ? modemClearance.y : 127;
		const pitch = 151 + Math.ceil((banks ? 76 : 63) / unit);
		const foot = 40 + Math.ceil((banks ? 78 : 74) / unit);
		const rows = compact ? aisles.length : 2;
		const stride = compact ? pitch : Math.max(pitch, 350 - top);
		const b = board(w, alignedSpan(top + stride * (rows - 1) + foot, unit));
		b.compact = compact;
		const targets: Point[] = Array(count);
		aisles.forEach((pair, bay) => pair.forEach((pad, side) => {
			targets[pad] = {
				x: compact ? pair.length === 1 ? Math.round(w / 2) : side ? w - left : left : Math.round(w * (bay + 0.5) / aisles.length),
				y: top + stride * (compact ? bay : pair.length === 1 ? 0.5 : side),
			};
		}));
		return registerFloor(unit, b, targets, 80, b.h - foot + 6, dockPad);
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
	// Three compact plinths can share the front row once there is
	// clearance for both outer walls and the middle host's controls.
	const shallow = !compact && !banks && w >= 772 && (height <= 550 || w < 980);
	const threeAcross = compact && count === 7 && w >= 492 && !banks;
	const roof = localFloors ? localRise(localFloors) + 124 : 0;
	const h = alignedSpan(
		roof ? roof + foot + 26 : count === 7
			? compact ? (threeAcross ? 652 : 912) + foot : shallow ? 318 + foot : Math.max(520, 163 + aisle + foot)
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
		// Preserve the full crane reach at the left edge. Keep both rows
		// beyond the boom so the dock does not displace the entire bank.
		const along = Math.max(modemClearance.x + dockAisle + 36, w * 0.38);
		const far = w - Math.max(90, w * 0.12);
		const mid = (along + far) / 2;
		positions = shallow ? [
			pt(modemClearance.x + 6, 167), pt(along, 135), pt(mid, 135), pt(mid - 72, h - foot),
			pt(far - 72, h - foot), pt(far, 135), pt(along - 72, h - foot),
		] : b.compact
			? [
					pt(left, 194), pt(right, 153), pt(left, 414), pt(threeAcross ? w / 2 : left, h - foot),
					pt(right, h - foot), pt(left, threeAcross ? h - foot : 665), pt(right, 412),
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
	return registerFloor(unit, b, positions, inset, bottom, dockPad);
}
// The seal press has physical intake rollers on the front casting.
function sealQueue(c: CanvasRenderingContext2D, x: number, y: number, waiting: readonly Mark[]) {
	for (let j = 0; j < Math.min(3, waiting.length); j++) {
		const mark = waiting[j];
		if (mark.waitingFor === 'read') {
			tray(c, x, y, mark.stockKey ?? mark.key, 1, false, false);
			y -= 7;
		} else {
			box(c, x, y, mark.stockKey ?? mark.key, mark.version ?? 1, false, mark.kitPart);
			y -= 11;
		}
	}
}

const noop = () => {};
export function printFloor(
	canvas: HTMLCanvasElement,
	b: Board,
	sites: Point[] | ReturnType<WorkshopCamera['register']>,
	art: YardArt,
	play: Playback,
	surface?: HTMLCanvasElement,
	{ layout, sample, candidate, cuts, switches = [], ghosts, removing, openPad, mounted, roofContacts, roofApron, cartons }: {
		cartons?: ReturnType<typeof cartonContacts>;
		roofContacts?: Map<number, Point>;
		roofApron?: ((ctx: CanvasRenderingContext2D) => void)[];
		mounted?: boolean;
		openPad?: number;
		switches?: readonly FiberSwitch[];
		ghosts?: readonly FiberSwitch[];
		removing?: boolean;
		layout?: Layout;
		sample?: number;
		candidate?: [number, number];
		cuts?: CutHandle[];
	} = {},
) {
	const { c, a, pad, ground, frame, machine } = deck(canvas, b, art);
	const { all } = art;
	const { stations, shift, receipt } = play;
	// Recordings and the stock sampler can supply a list of sprite anchors.
	// The live floor passes its registered world, shared with pointer input.
	const camera = Array.isArray(sites) ? new WorkshopCamera(b) : sites.camera;
	const scene = Array.isArray(sites) ? camera.register(sites.map((point, pad) => ({
		...camera.feet(point), pad, tiles: buildingTiles(shift.card.pads[pad]),
	}))) : sites;
	const { positions: coords, bases: foundations, feet } = scene;
	const owners = ownerStations(play);
	const ring = owners && receipt.ownership && registeredRail(all[markerArt], feet[owners.router], receipt.ownership);
	const yard = receipt.scale && scaleYard(camera, foundations[2], b.w);
	const rail = jobRail(play, art.all[jobArt]) ?? assemblyRail(play.assembly, art.all[gridCargo]) ?? productionRail(art.all[gridCargo], receipt.program, play.production);
	const brokers = stations.map((s, i) => s.broker && registerBroker(camera, foundations[i], s.broker, rail));
	const taps = foundations.map(base => powerTap(camera, base, receipt.fitted?.[base.pad]?.host, shift.card.sockets));
	const gauges = foundations.map((base) => podGauge(camera, base, shift.card.sockets));
	const displays = foundations.map(base => fixedStamps(camera, base, receipt.fitted?.[base.pad]?.fixedPods));
	const shortages = foundations.map(base => {
		const host = receipt.fitted?.[base.pad]?.host;
		return host && rackDemand(camera, base, host);
	});
	const panels = foundations.map((base) => podPanel(camera, base, shift.card.sockets));
	// A service pad can carry the controller and its row of request dies.
	// Those fittings need the bare plate normally supplied by the program.
	const controllers = stations.map((s, i) => !!receipt.fitted?.[i]?.controller &&
		!!(gauges[i] || displays[i] || panels[i] || s.kind === 'worker'));
	const faces = shift.card.pads.map(filmFor);
	const wan = faces.map((face, pad) => face === wanArt
		? new WanCircuit(pad, !!play.pins[play.pinsByPad[pad][0]], play.flights) : undefined);
	const recorder = play.reads && faces.includes('otel') ? new PaperRoll(play.pace) : undefined;
	if (recorder && play.reads) for (const at of play.reads.printTimes) recorder.add(at);
	function hasRecorder() {
		for (const station of stations) {
			if (!station.reservation) continue;
			for (const pod of station.reservation.pods) if (pod.sidecar || pod.image === 'otel') return true;
		}
		return false;
	}
	const modelHeads = shift.card.pads.map(hasModelHead);
	const racks = stations.map((station, i) => {
		const host = receipt.fitted?.[i]?.host;
		if (host && host.placements.length && host.capacity > 0 && host.capacity <= 10)
			return podRack(host, station.worker, play.pace, all[gridCargo], play.addresses?.counters,
				receipt.disks && { log: receipt.disks, pad: i, sheet: all[diskArt] });
	});
	// Only the casing varies. Both caches use the same registered moving parts.
	const casings = shift.card.pads.map((pad) => (pad.equipment === 'redis' ? 'redis' : 'edge'));
	const postgres = postgresPads(shift.card.pads);
	const vaults = stations.map(({ kind }, i) => kind === 'store' || kind === 'replica'
		? registerVault(camera, foundations[i]) : undefined);
	const readers = foundations.map((base, i) => {
		const journal = receipt.fitted?.[i]?.batches;
		if (!journal) return;
		const at = camera.pixel(atOffset(base, 0, 0, vaultRoofHeight));
		return (now: number, still: boolean) => {
			const { connected, logged, counter, counted, stroke } = journal.at(now);
			// The geared reel advances one notch per eight retained stamps.
			// Only a measured batch stroke closes the separate tally press.
			const tape = !connected ? 0 : !logged ? 1 : still ? 2 : 2 + Math.floor((logged - 1) / 8) % 8;
			const press = !counter ? 0 : stroke === undefined ? (counted ? 8 : 1)
				: still ? 5 : 2 + Math.min(5, Math.floor(stroke * 6));
			drawStampReader(c, all[stampReaderArt], at.x, at.y, tape, press);
		};
	});
	const diskTrays = stations.map((s, i) => s.diskBank && diskTray(camera, foundations[i], s.diskBank));
	// Only the front lift can change the visible pair. Give a moving
	// stock window a shutter, leaving ordinary two-row racks open.
	const magazines = postgres.map((warehouse, pad) => {
		const lower = receipt.fitted?.[pad]?.initialShelf?.[1];
		return warehouse && !!lower && receipt.marks.some(
			(m) => m.pad === pad && m.diskLane === 0 && m.shelf?.[1] &&
				(m.shelf[1].key !== lower.key || m.shelf[1].code !== lower.code),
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
	const order = scene.order.filter((pad) => !receipt.fitted?.[pad]?.vacant && (sample === undefined ? layout?.[pad] !== null : pad === sample));
	const installed = new Set(order);
	const fileBases = order.flatMap(pad => stations[pad].kind === 'app' && receipt.fitted?.[pad]?.initialShelf
		? [sqliteFooting(foundations[pad])] : []);
	const files = new Map(fileBases.map(base => [base.pad, camera.pixel(base)]));
	const roofs = foundations.map((base, i) => localSeat(camera, base, receipt.fitted?.[i]?.localCpus));
	const handoffs = handoffSeats(play, camera, foundations);
	const localDecks = foundations.map((base, i) => play.bays[i] &&
		localStack(c, all[localArt], all[supportArt], camera, base, stations[i], !!receipt.fitted?.[i]?.offline, partSheet, all[gridCargo],
			play.jobs ? all[jobArt] : undefined));
	const storage = coords.map(({ x, y }) => intake(c, all[statusArt], all[receiptArt], x, y, 'pallet'));
	const lines = new Map<number, ReturnType<typeof fiber>>();
	const publicLines = new Map<number, ReturnType<typeof fiber>>();
	const links = new Map<number, ReturnType<ReturnType<typeof fiber>['switchable']>>();
	const fixed = new Map<number, (ctx: CanvasRenderingContext2D) => void>();
	const aprons = coords.map((_, i): ((ctx: CanvasRenderingContext2D) => void)[] => i === openPad && roofApron ? roofApron : []);
	const drawRoof = roofRenderer(url => all[url]);
	const programs = new Map(receipt.installedPrograms?.map(host => [host.pad, host]));
	const program = receipt.program;
	if (program) {
		for (const { pad, traces } of program.hosts) {
			programs.set(pad, { pad, grid: program.grid, width: program.width, traces });
		}
	}
	const dockPad = modemPad(shift.card.pads);
	const port = order.includes(dockPad)
		? { pad: dockPad, ...modem(all[modemArt], camera, foundations[dockPad]) } : undefined;
	const projector = port && play.assembly?.films &&
		play.assembly.kits.some(v => v.product === 'rendered' && v.queued.from === dockPad)
		? projectionTerminal(camera, foundations[dockPad]) : undefined;
	const wires = sample !== undefined ? [] : play.wires.filter(([i, j]) => layout?.[i] !== null && layout?.[j] !== null);
	// A disk mount is neither a customer cable nor a permanent link to the
	// scheduler. Route the possible leads once and expose only the live one.
	const bay = shift.card.pads.findIndex(p => p.volumeBay);
	const mounts = new Map<number, number>();
	if (receipt.disks && order.includes(bay)) {
		for (const pad of order) {
			if (!receipt.fitted?.[pad]?.host) continue;
			mounts.set(cableKey(pad, bay), pad);
			wires.push([pad, bay]);
		}
	}
	const planned = candidate ? wireSlot(shift.card, candidate[0], candidate[1], receipt.fitted) : -1;
	if (planned >= 0 && !play.pins[planned]) {
		for (const pair of wirePairs(shift.card, planned, receipt.fitted)) {
			if (!wires.some(([i, j]) => i === pair[0] && j === pair[1])) wires.push(pair);
		}
	}
	// The same site supports an open rack, local tool or fixed application.
	const decks = new Set(programs.keys());
	const tasks = new Set<number>();
	const instruments = new Set<number>();
	for (const i of foundations.keys()) {
		// A slot host carries the compact chassis, even when the pad also
		// accommodates a four-tile program. Seat its feet and cable jacks
		// on the regular pedestal instead of leaving a hole in the shadow.
		if (racks[i]) {
			decks.delete(i);
			continue;
		}
		const size = foundations[i].tiles;
		if (size >= 4) decks.add(i);
		if (size === 2) {
			tasks.add(i);
			if (instrument(shift.card.pads[i])) instruments.add(i);
		}
	}
	const presses = foundations.map((base, i) => hasPress(play, i) ? registerCelery(camera, base) : undefined);
	const routed = branchWires(coords, wires, switches);
	const receiver = openPad ?? (yard ? 2 : undefined);
	const receivers = stations.map((s, i) => !!vaults[i] || s.kind === 'cache');
	const frontIntakes = new Set<number>();
	for (let i = 0; i < stations.length; i++) if (stations[i].bucket) frontIntakes.add(i);
	const fixedJacks = new Map<number, readonly FixedJack[]>();
	const gpuReturns = new Map<number, FixedJack>();
	const standaloneGpu = (i: number) => faces[i] === gpuArt && !receipt.fitted?.[i]?.host;
	function dockWorker(worker: number, feed: number) {
		if (worker === receiver || stations[worker]?.kind !== 'worker') return;
		if (standaloneGpu(worker)) {
			if (feed === dockPad) gpuReturns.set(worker, { peer: feed, port: gpuOutputPort });
			else if (stations[feed]?.kind === 'queue' && !fixedJacks.has(worker))
				fixedJacks.set(worker, [{ peer: feed, port: gpuFeederPort }]);
			return;
		}
		if (fixedJacks.has(worker) || !decks.has(worker) ||
			shift.card.pads[worker].equipment !== 'nodejs' || programs.has(worker) || play.bays[worker] ||
			shift.card.pads[feed]?.equipment !== 'nginx') return;
		fixedJacks.set(worker, [{ peer: feed, port: serviceInlet }]);
	}
	for (const [i, j] of routed.pairs) {
		dockWorker(i, j);
		dockWorker(j, i);
	}
	const [teal, blue, copper] = fiberColors;
	const jackets = wires.map(([i, j]) => {
		if (j === bay) return copper;
		// A scheduling lead can run alongside a worker's return fiber.
		// Only the data path carries the order or the finished film.
		const a = receipt.fitted?.[i], b = receipt.fitted?.[j];
		if ((a?.controller && (b?.host || (yard && j === 2))) ||
			(b?.controller && (a?.host || (yard && i === 2)))) return teal;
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
	function cablePlan(jacks: ReadonlyMap<number, readonly FixedJack[]>) {
		const routes = loom(b.w, b.h, routed.coords, routed.pairs, decks, receivers, tasks, camera, switches,
			receiver === undefined ? undefined : foundations[receiver], { fixedJacks: jacks, footprints: foundations, frontIntakes });
		return { routes, runs: planFibers(routes, sleeves, ids).paths };
	}
	let plan = cablePlan(fixedJacks);
	if (gpuReturns.size) {
		const cheekJacks = new Map(fixedJacks);
		for (const [pad, jack] of gpuReturns) cheekJacks.set(pad, [...(fixedJacks.get(pad) ?? []), jack]);
		let crossings = crossingOrder(plan.runs, ids).length;
		function compare(candidate: typeof plan, preferTie = false) {
			const count = crossingOrder(candidate.runs, ids).length;
			if (count < crossings || (preferTie && count === crossings)) {
				plan = candidate;
				crossings = count;
			}
		}
		// Prefer the visible return collar when it adds no overpasses.
		// Keep that choice fixed throughout playback.
		compare(cablePlan(cheekJacks), true);
		const reversedJacks = new Map(cheekJacks);
		let paired = false;
		for (const [pad, reply] of gpuReturns) {
			const queue = fixedJacks.get(pad)?.[0];
			if (!queue) continue;
			// Identical collars can take either lead. The approach order
			// on this installation determines which lead needs to turn.
			reversedJacks.set(pad, [{ peer: queue.peer, port: reply.port }, { peer: reply.peer, port: queue.port }]);
			paired = true;
		}
		if (paired && crossings) compare(cablePlan(reversedJacks));
	}
	const { routes, runs } = plan;
	const focusedWires = coords.map(() => new Set<number>());
	const focusable = new Map<number, ReturnType<ReturnType<typeof fiber>['switchable']>>();
	const lamps = new Uint8Array(switches.length);
	const transmitting = new Uint8Array(stations.length);
	const switchPlugs = switches.map((): (() => void)[] => []);
	// A machine can stand on the floor before being plugged in. Nothing
	// runs on an unpowered installation. Its idle housing remains visible.
	const unplugged = (i: number) => receipt.fitted?.[i]?.installedSlots === undefined && !!receipt.fitted?.[i]?.offline && !layout?.[i] && sample === undefined;
	a.clearRect(0, 0, b.w, b.h);
	const supports = foundations.flatMap(base => {
		if (base.pad === sample && installed.has(base.pad)) return [{ ...base, depth: base.depth ?? base.tiles }];
		if (installed.has(base.pad)) return [base.pad === owners?.router ? { ...base, tiles: 8 } : base];
		// Site construction exposes its vacant lots in place. The general
		// toolbox instead shows the selected mount as a placement preview.
		return (mounted || (surface && shift.card.site)) && layout?.[base.pad] === null
			? [{ ...base, depth: base.depth ?? base.tiles }] : [];
	});
	const fittings = switches.map(s => {
		const tiles = s.fabric ? 2 : 1;
		return { ...camera.feet(s), pad: s.owner, tiles, depth: tiles };
	});
	const tunnels = cableUnderpasses(
		[...supports.filter(base => installed.has(base.pad)), ...fittings.map((base, index) => ({ ...base, pad: coords.length + index }))].map(base => ({
			...camera.pixel(base), id: base.pad, halfWidth: base.tiles * tileSize / 2, halfDepth: (base.depth ?? base.tiles) * tileSize / 2,
		})),
		routed.pairs.map(([from, to], index) => {
			const line = runs[index];
			return { from, to, pts: 'mounts' in line ? line.mounts.map(p => ({ x: p.x, y: p.y + socketRise })) : line };
		}),
	);
	const extensions = [...fileBases, ...fittings, ...(projector ? [projector.footing] : [])];
	if (surface) workshopDeck(surface, all[deckTileSheet], b,
		{ ...scene, bases: [...supports, ...extensions] }, routes, port);
	else {
		paintDeck(a, all[deckTileSheet], b, { camera, bases: [...supports, ...extensions] }, routes, port);
		if (mounted) for (const i of scene.order) {
			if (layout?.[i] !== null) continue;
			pad(feet[i].x, feet[i].y, true, false, false, false, foundations[i]);
			// The stencil crosses the two tile axes on the vacant bed.
			const center = camera.pixel(atOffset(foundations[i], 0, 0, 21));
			a.fillStyle = '#c5d2bb';
			for (let dx = -halfTile.x; dx <= halfTile.x; dx++) {
				const dy = Math.round(dx * halfTile.y / halfTile.x);
				a.fillRect(center.x + dx, center.y + dy - 2, 1, 5);
				a.fillRect(center.x + dx, center.y - dy - 2, 1, 5);
			}
		}
	}
	if (receiver !== undefined) {
		// Resolve the logical wire back to the physical receiver, even
		// when several branches share the same plug on this roof.
		if (roofContacts) for (const [k, [i, j]] of wires.entries()) {
			if (i !== receiver && j !== receiver) continue;
			const key = ids[k], trunk = routed.trunk.get(key);
			const n = trunk !== undefined && routed.pairs[trunk].includes(receiver) ? trunk : k;
			const path = routes[n];
			roofContacts.set(key, path[routed.pairs[n][0] === receiver ? 0 : path.length - 1]);
		}
		// The opened machine no longer has a cabinet to surround its jacks.
		// Bolt the receiver to each actual termination, including switch trunks.
		for (const [k, [i, j]] of routed.pairs.entries()) {
			if (i !== receiver && j !== receiver) continue;
			const path = routes[k];
			const anchor = path[j === receiver ? path.length - 1 : 0];
			const facing = cableJackFacing(path, j === receiver);
			// The rear plugs are inside the receiver. The front plugs below
			// register on top of it, just as on a closed cabinet.
			if (receiver === openPad && roofApron && (facing === 'left' || facing === 'top'))
				drawReceiver(a, all[receiverArt], anchor, facing);
			else aprons[receiver].push(ctx => drawReceiver(ctx, all[receiverArt], anchor, facing));
		}
	}
	for (const i of order) {
		if (i === openPad || (yard && i === 2)) continue;
		const { x, y } = coords[i];
		pad(feet[i].x, feet[i].y, !decks.has(i) && unplugged(i), decks.has(i), i === port?.pad, tasks.has(i), foundations[i]);
		if (instruments.has(i)) stamp(a, all[taskArt], x, y, instrumentPlate);
		if (decks.has(i) && !programs.has(i) && !play.bays[i] && (controllers[i] || shift.card.pads[i].equipment !== 'nodejs'))
			stamp(a, all[platformArt], x, y, pressPlate);
		const first = brokers[i]?.rows[0];
		if (first && !first.raised) stamp(a, all.foundation, first.pivot.x, first.pivot.y, fixedTrack);
	}
	projector?.feed(a, all);
	for (const [owner, { rear, front }] of tunnels) {
		for (const pass of rear) paintUnderpass(a, all[cableUnderpassArt], pass);
		for (const pass of front) {
			if (owner < coords.length) aprons[owner].push(ctx => paintUnderpass(ctx, all[cableUnderpassArt], pass));
			else switchPlugs[owner - coords.length].push(() => paintUnderpass(c, all[cableUnderpassArt], pass));
		}
	}
	// A front plug is repainted over the machine skirting. Reuse the
	// same arrived pulse in that pass, including its measured fade.
	const contactsByEnd = new Map<number, Flight>();
	const serviceChannels = coords.map((): ServiceChannel[] => []);
	function impactTip(hit: PacketImpact) {
		const { cable, reverse, progress, mark } = hit;
		if (cable === undefined) return;
		const line = lines.get(cable);
		if (progress === undefined) return line?.midpoint;
		const released = releasedFiber(progress, flightRelease(mark, stations));
		if (released >= 0) return line?.impact(reverse, released);
		// An interruption before the shutter closes belongs to the sender.
		const sender = mark.loss?.from ?? mark.from;
		if (sender !== undefined) return { x: feet[sender].x, y: feet[sender].y - 18 };
	}
	function frontJack(cable: ReturnType<typeof fiber>, key: number, end: boolean) {
		const pin = 2 * key + Number(end);
		return (ctx: CanvasRenderingContext2D) => {
			const f = contactsByEnd.get(pin);
			cable.frontPlug(ctx, end, f && beamTint(f, play.flights.duplex.has(f.cable)), f?.elapsed);
		};
	}
	function fixedServiceReceiver(i: number, path: readonly Point[], key: number, end: boolean) {
		if (i === receiver || shift.card.pads[i]?.equipment !== 'nodejs' || !decks.has(i) ||
			programs.has(i) || racks[i] || play.bays[i] || controllers[i]) return;
		const anchor = path[end ? path.length - 1 : 0];
		const side = cableJackFacing(path, end);
		const p = camera.onPlane(anchor, 0), base = foundations[i];
		const along = side === 'left' || side === 'right' ? p.v - base.v : p.u - base.u;
		const station = stations[i], fitting = receipt.fitted?.[i];
		if (serviceCoversJack(side, along, station.worker, fitting?.tier)) return;
		if (station.kind === 'app' && !station.worker) {
			const channel = serviceChannel(camera, base, anchor, side, fitting?.activity ?? receipt.marks, play.flights,
				cable => cable === key || ids[routed.trunk.get(cable) ?? -1] === key);
			if (!end || channel.dispatches.length) serviceChannels[i].push(channel);
		}
		aprons[i].push(ctx => drawReceiver(ctx, all[receiverArt], anchor, side));
	}
	for (const [n, s] of switches.entries()) {
		switchShadow(a, s);
		const index = wires.length + n;
		const cable = fiber(a, all, sleeves[index] ?? '#b2c4ba', runs[index]);
		const id = ids[index];
		fixed.set(id, ctx => cable.install(ctx));
		focusable.set(id, ctx => cable.install(ctx, undefined, 'fiber', 'ready'));
		fixedServiceReceiver(s.owner, routes[index], id, false);
		aprons[s.owner].push(frontJack(cable, id, false));
		switchPlugs[n].push(() => cable.frontPlug(c, true));
	}
	for (const [k, [i, j]] of wires.entries()) {
		const key = cableKey(i, j);
		const trunk = routed.trunk.get(key);
		const terminal = port && (i === dockPad || j === dockPad) ? { first: i === dockPad, strand: port.strand } : undefined;
		const cable = fiber(
			a,
			all,
			jackets[k],
			runs[k],
			play.flights.duplex.has(key),
			trunk === undefined ? undefined : { path: runs[trunk], first: routed.pairs[trunk][0] === i },
			terminal,
		);
		if (terminal) publicLines.set(key, cable);
		if (mounts.has(key)) {
			const lead = cable.switchable();
			links.set(key, (ctx, absent) => { if (!absent) lead(ctx, false); });
			focusable.set(key, (ctx, absent) => { if (!absent) lead(ctx, false, true); });
			focusedWires[i].add(key);
			focusedWires[j].add(key);
			aprons[j].push(ctx => { if (!severed(key)) cable.frontPlug(ctx, true); });
			continue;
		}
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
			const draw = cable.switchable();
			links.set(key, draw);
			focusable.set(key, (ctx, cut) => draw(ctx, cut, true));
		} else {
			fixed.set(key, ctx => cable.install(ctx));
			focusable.set(key, ctx => cable.install(ctx, undefined, 'fiber', 'ready'));
		}
		focusedWires[i].add(key);
		focusedWires[j].add(key);
		if (trunk !== undefined) {
			focusedWires[i].add(ids[trunk]);
			focusedWires[j].add(ids[trunk]);
		}
		const [from, to] = routed.pairs[k];
		fixedServiceReceiver(from, routes[k], key, false);
		fixedServiceReceiver(to, routes[k], key, true);
		if (from >= coords.length) switchPlugs[from - coords.length].push(() => cable.frontPlug(c, false));
		else if (decks.has(i) || tasks.has(i) || stations[i].bucket || stations[i].gate || standaloneGpu(i))
			aprons[i].push(frontJack(cable, key, false));
		if (to >= coords.length) switchPlugs[to - coords.length].push(() => cable.frontPlug(c, true));
		else if (decks.has(j) || tasks.has(j) || stations[j].bucket || stations[j].gate || standaloneGpu(j))
			aprons[j].push(frontJack(cable, key, true));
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
	let traffic = play.flights;
	const failedLinks = new Set<number>();
	const severed = (key: number) => failedLinks.has(key);
	if (cuts) cuts.push(...cutSites(branches, coords, switches));
	const moduleBank = !!receipt.installedPrograms;
	const split = stations.some((s) => s.broker?.lines.length === 2);
	const sources = stations.map((_, i) => (split ? receipt.fitted?.[i]?.sources : undefined));
	const plugs = play.pinsByPad.map((sockets, i) => {
		// The cache release chamber, encoder drawer and sorter gate
		// already occupy the front service wall.
		if (
			programs.has(i) || shift.card.pads[i].equipment === 'nodejs' || play.bays[i] || play.addresses?.counters.has(i) ||
			racks[i] || panels[i] || receipt.fitted?.[i]?.controller || faces[i] === 'nginx' || faces[i] === gpuArt || faces[i] === wanArt ||
			// The service hatches replace the generic strip of fitted parts.
			(postgres[i] && receipt.fitted?.[i]?.diskLanes) ||
			stations[i].kind === 'cache' ||
			receipt.fitted?.[i]?.offline ||
			stations[i].encoder ||
			stations[i].bucket ||
			stations[i].log || readers[i] || stations[i].reader?.drawers ||
			stations[i].mysql ||
			stations[i].schedule ||
			tasks.has(i) ||
			receipt.fitted?.[i]?.slotSources ||
			sources[i]?.length ||
			brokers[i]?.rows[0].raised
		)
			return [];
		const modules: { piece: number }[] = [];
		for (const socket of sockets) {
			const { toggles: keys, jack } = shift.card.sockets[socket];
			const pin = play.pins[socket];
			// A fiber already has a physical jack. It doesn't rent a module bay.
			if (jack !== undefined || shift.card.sockets[socket].local) continue;
			if (keys) {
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
		const rail = broker?.door ?? atOffset(foundations[i], 1.5, 0, 0);
		const sill = camera.pixel(rail);
		// A center jack occupies the same sill. Slide a two-bay bank to
		// the far end, so even an extended drawer clears the fiber.
		const corner =
			moduleBank &&
			count === 2 &&
			wires.some(([from, to], k) => {
				const tip = i === from ? routes[k][0] : i === to ? routes[k].at(-1) : undefined;
				return tip && Math.round(tip.x) === sill.x && Math.round(tip.y) === sill.y;
			});
		const drawers = modules.map((module, id) => {
			const row = Math.floor(id / count);
			const along = (id % count) - (corner ? 2 : (count - 1) / 2);
			return {
				...module, id, pivot: machinePivot,
				at: atOffset(rail, 0, along / 2, row * 13),
				footprint: { width: 0.5, depth: 0.5, height: 13 },
			};
		});
		return camera.sprites(drawers).map(({ part, anchor }) => ({ sheet: parts[part.piece], anchor }));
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
	const seats = stations.map(({ kind }, i) => {
		if (kind === 'client') return [0, groundOffset - 15];
		if (racks[i]) return [rackIntake.edge, groundOffset + rackIntake.y];
		if (play.addresses?.counters.has(i)) return [sealIntake.edge, groundOffset + sealIntake.y];
		if (play.bays[i]) return [-92, groundOffset - 21];
	});
	function contactX(i: number) {
		return vaults[i]?.receiver.x ?? coords[i].x + (seats[i]?.[0] ?? 0);
	}
	function contactY(i: number) {
		const seat = seats[i];
		return vaults[i]?.receiver.y ?? coords[i].y + (seat ? seat[1] - groundOffset : -17);
	}
	// Draw within the owning machine's depth pass. A foreground station
	// can hide the sparks just as it hides the receiver or the fiber.
	function contacts(i: number, still: boolean) {
		for (const hit of traffic.impacts) {
			if (hit.cable !== undefined || hit.pad !== i) continue;
			paintPacketBurst(c, contactX(i), contactY(i), hit.age, still);
		}
	}
	return (now: number, reduced: boolean, marks?: readonly (Highlight | undefined)[], cutting = -1, seat = -1, recordKey?: number, projection?: PodPreview, tracingAddress = false,
		aim?: WorkSide, lifted?: { slot: number; x: number; y: number }, yardAim?: YardAim, ringFocus?: RingFocus, cableOwner = -1) => {
		cartons?.clear();
		c.clearRect(0, 0, b.w, b.h);
		c.drawImage(ground, 0, 0);
		ring?.(c, now, ringFocus);
		failedLinks.clear();
		const disk = receipt.disks?.at(now);
		const attached = disk?.volume ? disk.pad : undefined;
		for (const [key, host] of mounts) if (attached !== host) failedLinks.add(key);
		for (const key of links.keys()) if (play.flights.disconnected(key, now)) failedLinks.add(key);
		for (const [key, draw] of links) {
			const behind = depth.clip(c, key, severed);
			draw(c, severed(key));
			if (behind) c.restore();
		}
		const selectedWires = focusedWires[cableOwner];
		if (selectedWires) for (const key of selectedWires) {
			const behind = depth.clip(c, key, severed);
			focusable.get(key)?.(c, severed(key));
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
		const focus = tracingAddress ? play.addresses : undefined;
		traffic = focus?.flight ?? play.jobRoute?.flight ?? play.flights;
		const pace = focus?.scale ?? play.pace;
		const screen = pace.screenAt(now);
		const belt = conveyorPhase(screen, reduced);
		const t = reduced ? 0 : screen;
		const fleetFrame = receipt.scale?.at(now);
		lamps.fill(0);
		transmitting.fill(0);
		const pose = modemPose(screen, reduced || now === 0);
		port?.drop(c, 0, 0, pose);
		for (const line of publicLines.values()) line.setPose(pose);
		contactsByEnd.clear();
		const passing = traffic.visible, extra = play.reads?.flight?.visible;
		const count = passing.length + (extra?.length ?? 0);
		for (let n = 0; n < count; n++) {
			const f = n < passing.length ? passing[n] : extra![n - passing.length];
			if (play.flights.disconnected(f.cable, now)) continue;
			if (f.mark.from !== undefined && now >= f.start && now < (f.stopped ?? f.end)) transmitting[f.mark.from] = 1;
			const trunk = routed.trunk.get(f.cable);
			const line = lines.get(f.cable);
			const release = flightRelease(f.mark, stations);
			if (f.elapsed >= messageHopMs && f.stopped === undefined) {
				const owner = trunk !== undefined && routed.pairs[trunk][0] === f.mark.pad;
				const pin = owner ? 2 * ids[trunk] : 2 * f.cable + Number(!f.reverse);
				contactsByEnd.set(pin, f);
			}
			if (trunk !== undefined && now >= f.start && now < (f.stopped ?? f.end)) {
				const index = trunk - wires.length;
				if (switches[index].fabric) {
					const distance = line?.panelDistance(fiberElapsed(f.elapsed, release), f.reverse) ?? Infinity;
					lamps[index] = Math.max(lamps[index], fabricPose(distance, reduced));
				} else lamps[index] = reduced ? 1 : 1 + Math.min(2, Math.floor(f.elapsed * 3 / messageHopMs));
			}
			const behind = depth.clip(c, f.cable, severed);
			const behindTrunk = trunk !== undefined && depth.clip(c, ids[trunk], severed);
			paintFlight(c, line, f, play.flights.duplex.has(f.cable), !!focus || !!play.jobRoute, false, release);
			if (behindTrunk) c.restore();
			if (behind) c.restore();
		}
		// A socket sits in the service aisle, clear of the full-size
		// housings. The cover masks the connection between the two leads.
		for (let n = 0; n < switches.length; n++) {
			const s = switches[n];
			switchBody(c, all[s.fabric ? fabricSheet : switchSheet], s, lamps[n]);
			for (const plug of switchPlugs[n]) plug();
			if (removing) registration(c, s.x, s.y - groundOffset, s.fabric ? 52 : 28, 'remove');
		}
		if (ghosts) for (const s of ghosts) {
			switchBody(c, all[s.fabric ? fabricSheet : switchSheet], s, 0, true);
			registration(c, s.x, s.y - groundOffset, s.fabric ? 52 : 28, 'available');
		}
		for (const hit of traffic.impacts) {
			if (hit.cable === undefined) continue;
			const tip = hit.progress !== undefined ? impactTip(hit) : lines.get(hit.cable)?.impact(hit.reverse);
			if (tip) {
				const behind = depth.clip(c, hit.cable, severed);
				paintPacketBurst(c, tip.x, tip.y, hit.age, reduced);
				if (behind) c.restore();
			}
		}
		for (const i of order) {
			if (i === openPad) {
				if (!roofApron) for (const draw of aprons[i]) draw(c);
				continue;
			}
			const { x, y } = coords[i],
				s = stations[i],
				m = s.worker ? onPress(s.worker, play.jobFocus, play.jobMark) : s.work?.mark;
			const active = !!m,
				failed = !!s.reject || !!s.loss || !!s.alarm;
			const ratio =
				s.worker?.ratio ??
				(s.kind === 'cache'
					? s.cacheProgress
					: s.work && m
						? Math.min(0.999, Math.max(0, (now - m.at) / (s.work.until - m.at)))
						: 0);
			const inlet = presses[i] && s.waiting.length ? partLoad(play.payloads.get(s.waiting[0])) : undefined;
			const fitted = programs.get(i);
			const file = files.get(i);
			const mark = sample === i ? 'available' : marks?.[i];
			if (i === bay && receipt.disks) {
				paintVolume(c, all[diskArt], x, y, receipt.disks, now, reduced);
				for (const draw of aprons[i]) draw(c);
				continue;
			}
			if (yard && fleetFrame && i === 2) {
				yard.draw(c, all[hostArt.api], fleetFrame, now, reduced, yardAim);
				for (const draw of aprons[i]) draw(c);
				continue;
			}
			if (mark && i !== seat) registration(c, feet[i].x, feet[i].y, (foundations[i].tiles + (foundations[i].depth ?? foundations[i].tiles)) * halfTile.x + 6, mark);
			if (fitted && !unplugged(i) && drawRoof(c, x, y - groundOffset, now, reduced, fitted, undefined,
				receipt.fitted?.[i]?.offline ? -1 : belt)) {
				if (file) drawStationFile(c, all[sqliteMountArt], file, s, reduced);
				for (const draw of aprons[i]) draw(c);
				contacts(i, reduced);
				continue;
			}
			const inUse = receipt.fitted?.[i];
			const counter = play.addresses?.counters.get(i);
			const gauge = gauges[i];
			const schedule = play.fleet?.active.schedules[i] ?? s.schedule;
			const previewRack = projection?.hosts[i];
			const rackPhase = (previewRack?.reservation ?? s.reservation)?.phase;
			const outage = rackPhase ? rackPhase === 'offline' || rackPhase === 'unavailable' : !!s.loss;
			const phase = active ? (reduced ? 2 : Math.floor(ratio * 6)) : 0;
			if (!unplugged(i)) {
				if (outage && shift.card.pads[i].equipment !== 'nodejs' && !play.bays[i] && inUse?.installedSlots === undefined) c.globalAlpha = 0.4;
				const skin = faces[i];
				const relay = wan[i];
				const bay = play.bays[i];
				if (fleetFrame && i === 1) {
					const working = !!fleetFrame.warming;
					film('kube-service', x, y - 14, machineColumn(t, working), working, !!fleetFrame.waiting);
				} else if (controllers[i]) {
					// The controller issues placements. It never consumes the queue's cargo.
					const issuing = !!(projection?.templates[i] ?? s.pods)?.starting;
					const motor = (gauge ?? displays[i])?.motor;
					film('kube-service', motor?.x ?? x, motor ? motor.y + motorMargin : y - 14, machineColumn(t, issuing), issuing, false);
				} else if (bay && shift.card.pads[i].equipment === 'nodejs' &&
					drawRoof(c, x, y - groundOffset, now, reduced, standardProgram(receipt, i), undefined, outage || inUse?.offline ? -1 : belt)) {
					if (bay.installed) paintLocalTool(c, all[localArt], x, y, bay.machine, s, outage || !!inUse?.offline, reduced);
				} else if (bay) {
					localDecks[i]!(bay.installed ? bay.machine : undefined, reduced,
						active && !m.localWorkKind ? ratio : -1, play.jobFocus?.log.key);
					if (i === seat) registration(c, roofs[i].x, roofs[i].y, roofs[i].radius, bay.installed ? 'remove' : 'available');
				} else if (s.log) logFloor(c, all, x, y, s.log, now, screen, play.pace, reduced);
				else if (s.kind === 'cron')
					drawTimer(c, all[taskArt], x, y, schedule, now, reduced, !!transmitting[i]);
				else if (s.kind !== 'client' && tasks.has(i) && !instruments.has(i))
					taskFloor(c, all[taskArt], all[localArt], x, y, modelHeads[i] ? 'blender' : 'ffmpeg',
						inUse?.tier ?? 1, s.worker, reduced, active ? ratio : -1, s.encoder, screen, play.pace, m,
						s.last?.product === 'rendered' ? partSheet : undefined, all[gridCargo]);
				else if (standaloneGpu(i))
					gpuFloor(c, all[gpuArt], x, y, inUse?.tier ?? 0, s.worker, now, screen, reduced,
						inUse?.installedSlots, busySlot(play.streams?.tracked, i, now), pace);
				else if (skin === 'nginx')
					gateFloor(c, all[gateArt], all[fittingArt], x, y, s.gate, now, reduced);
				else if (counter) {
					const fitting = projection?.counters.get(i);
					if (fitting) drawSeal(c, all[sealArt], x, y, -1, fitting.installed, false, false, false, fitting.ready);
					else {
						drawSeal(c, all[sealArt], x, y, counter.stroke(now, reduced, tracingAddress), counter.installed,
							counter.waiting, counter.refused, counter.selected(tracingAddress), counter.ready);
						if (counter.waiting) sealQueue(c, x + sealIntake.x, y + sealIntake.y, s.waiting);
					}
				}
				else if (relay)
					wanFloor(c, all[wanArt], x, y, relay, traffic, now, pace, reduced);
				else if (s.mysql) mysqlFloor(c, all[mysqlArt], x, y, s.mysql, reduced);
				else if (s.bucket) bucketFloor(c, all[bucketArt], x, y, s.bucket, reduced, all[gridCargo]);
				else if (s.encoder) encoderFloor(c, all[encoderArt], x, y, s.encoder, screen, play.pace, reduced,
					all[gridCargo], play.dispatch?.buildId);
				else if (shift.card.pads[i].equipment === 'pod-press')
					drawPodPress(c, all[podPressArt], x, y, pressHour(play, i, now), play.fleet?.pressTime(now) ?? screen, reduced);
				else if (schedule)
					scheduleFloor(c, all[hostBankArt], all[receiptArt], x, y, schedule, reduced, now >= receipt.duration, film);
				else if (skin === 'otel' && recorder && play.reads) {
					// The scope monitors host-local writes. Its chart stops
					// on a missed reply even if the serving Pod stays busy.
					const installed = !!s.pods?.desired || hasRecorder();
					const stopped = !!s.pods?.desired && !s.pods.ready;
					drawCollector(c, all[taskArt], all[skin], x, y, installed, play.reads.missingPrint,
						stopped ? 0 : recorder.pose(now, reduced));
				}
				else if (s.search) paintSearch(c, all, x, y, s.search, now, reduced);
				else if (skin === 'otel' && active)
					// One lens sweep per observed lookup or log entry, including when rewound.
					film(skin, x, y, phase, true, failed);
				else if (racks[i]) {
					film('node-server', x, y, machineColumn(t, active), active, outage || !!s.reject || !!s.alarm);
					const addresses = play.addresses;
					const sign = addresses?.entrances.get(i);
					if (addresses && sign) {
						c.globalAlpha = 1;
						const closed = addresses.closure(i, play.flights, now, reduced, tracingAddress);
						drawEntrance(c, all[entranceArt], x, y, sign, closed, !outage && rackPhase !== 'starting',
							!!focus?.lit(i, now));
					}
					if (!outage) {
						if (previewRack && projection) {
							previewRack.paint(c, all[podArt], x, y, projection.at, true);
							previewRack.demand?.(c, projection.at);
						} else {
							const stop = focus?.contact(i, now);
							racks[i]!(c, all[podArt], x, y, now, reduced, s.waiting,
								play.assembly?.slot(i, now) ?? play.reads?.slot(i, now) ?? (stop?.refused ? undefined : stop?.slot),
								play.reads?.pinned?.pad === i ? play.reads.stroke : undefined,
								stop?.refused ? stop.slot : play.reads?.refused(i, now));
							shortages[i]?.(c, now);
						}
					}
					c.globalAlpha = 1;
					if (taps[i]) paintPowerTap(c, taps[i]!, outage);
				}
				else if (shift.card.pads[i].equipment === 'nodejs') {
					if (!drawRoof(c, x, y - groundOffset, now, reduced, standardProgram(receipt, i), undefined, outage || inUse?.offline ? -1 : belt))
						paintService(c, { atlas: all[moduleArt], shutters: all[intakeShutterArt] }, x, y, active ? ratio : -1,
						outage || !!inUse?.offline, failed, m, all[receiptArt], all[gridCargo], s.worker, reduced, inUse?.tier, belt, s.waiting.length);
					if (s.kind === 'app') storage[i](s.intake, now, reduced);
					const bank = play.jobs?.provider(i, now);
					if (bank) drawProvider(c, all[providerArt], x, y, bank.active, bank.quota, bank.retry);
				}
				else if (skin) film(skin, x, y, machineColumn(t, active), active, failed);
				else
					switch (s.kind) {
						case 'client': {
							// The public link ends at the adapter. Only measured light
							// crosses the beam. The neighbouring instruments own their output.
							const stream = play.streams?.client === i ? play.streams : undefined;
							if (stream) drawStreamSign(c, all[signArt], x, y, stream, now);
							if (play.jobOnDock?.log.client === i)
								drawCallSign(c, all[signArt], x, y, play.jobOnDock, now, play.jobRoute?.scale ?? play.pace, reduced);
							if (play.addresses?.log.client === i)
								drawAddressClock(c, all[clockArt], x, y, play.addresses, now >= receipt.duration ? -Infinity : now);
							if (i === port?.pad) {
								projector?.paint(c, art, play, now, reduced);
								port.paint(c, screen, reduced || now === 0, Infinity, Infinity);
								dockPipe(c, all[gridCargo], port.bed, play.liftReply);
							}
							if (stream) drawPrinter(c, all[teletypeArt], x, y, stream.current, now, play.pace, reduced);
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
							else processor(c, all[processorArt], x, y, inUse?.tier ?? 1, t, active ? ratio : undefined,
								failed, reduced, m, all[receiptArt], all[gridCargo]);
							storage[i](s.intake, now, reduced);
							break;
						}
						case 'queue':
							paintBroker(c, art, brokers[i]!, play, i, now, reduced, cartons?.pad === i ? cartons.mount : undefined);
							break;
						case 'store':
						case 'replica': {
							if (ingredients[i].length || (cargo === 'models' && i === 3)) {
								// Mount the master parts rack on the braced section of the store.
								c.drawImage(all['pallet-frames'], 0, 127, 160, 64, x - 80, y - 69, 160, 64);
								frame(c, 1, x, y - 16);
								if (cargo === 'models')
									modelDeck(
										c,
										all[returnArt],
										all[modelArt],
										x,
										y - 58,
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
							if (s.reader) {
								drawTableReader(c, all[vaultArt], all[readerArt], all[gridCargo], x, y, s.reader, s.waiting, reduced, failed);
								break;
							}
							const pair = play.pair;
							const peer = pair && (i === pair.writer ? stations[pair.replica] : i === pair.replica ? stations[pair.writer] : undefined);
							const body = peer && outage ? unlitVault() : c;
							const mount = body === c ? vaults[i]! : localVault;
							vault(
								body,
								all[vaultArt],
								mount.pivot.x,
								mount.pivot.y,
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
								true,
								s.batchPhase,
								all[gridCargo],
							);
							drawQueueRegister(body, all[vaultArt], mount.pivot.x, mount.pivot.y, queueShutter(s.waiting, pace, screen, reduced));
							if (s.hasOutbox) dispatchCopy(body, all[vaultArt], mount, s.outgoing, screen, play.pace, reduced);
							if (s.drives.length > 1 && postgres[i]) drawDrives(body, all[vaultArt], mount, s.drives, now, reduced);
							if (body !== c) shadeVault(c, body, vaults[i]!);
							diskTrays[i]?.(c, all[driveArt], reduced);
							readers[i]?.(now, reduced);
							// A refused command can light the alarm while the old row is still readable.
							if (peer && pair) vaultRegister(c, all[registerArt], vaults[i]!, pair, s, peer);
							else if (recordKey !== undefined && !s.reject && !s.loss && (postgres[i] || s.diskBank))
								editionPlate(c, vaults[i]!, s, recordKey);
							break;
						}
						case 'cache':
							if (play.addresses?.log.server === i) {
								drawDns(c, all[dnsArt], x, y, play.addresses.resolver(now, reduced, tracingAddress));
								break;
							}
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
								s.pockets,
							);
							drawQueueRegister(c, all[vaultArt], x, y, queueShutter(s.waiting, pace, screen, reduced));
							break;
						case 'worker': {
							if (presses[i]) celeryFloor(c, all[dispatch], presses[i], m, celeryProgress(s, now, play.pace), reduced,
								all[jobArt], jobLoad(play.jobs, m, play.payloads), play.jobFocus?.owns(m), inlet);
							else machine('celery', x, y - 16, active, t, failed);
							const bank = play.jobs?.provider(i, now);
							if (bank) drawProvider(c, all[providerArt], x, y, bank.active, bank.quota, bank.retry);
							break;
						}
					}
				for (const h of handoffs) {
					drawGauge(c, all[gaugeArt], h, i, aim, h.bay.slot === lifted?.slot);
					if (h.bay.host === i && aim === 'local' && i !== seat)
						registration(c, roofs[i].x, roofs[i].y, roofs[i].radius, 'available');
				}
				const tracked = play.jobFocus;
				const bank = tracked?.log.bank;
				if (tracked && bank?.pad === i) {
					const state = tracked.at(now);
					if (state) {
						const pace = play.jobRoute?.scale ?? play.pace;
						stamp(c, all[checkArt], x, y, checkBase(bank.durable));
						for (const pin of checkPins) stamp(c, all[checkArt], x, y,
							checkPinFrame(bank.durable, tracked, state.stamps, pin, now, pace, reduced));
					}
				}
				c.globalAlpha = 1;
			}
			if (gauge && gauge.axis !== 'units')
				paintStamps(c, gauge, projection?.pins ?? play.pins, projection?.templates[i] ?? s.pods ?? inUse?.controller?.[0]);
			displays[i]?.paint(c, projection?.templates[i] ?? s.pods ?? inUse?.controller?.[0]);
			const seats = panels[i];
			if (seats) paintPodPanel(c, all[podSwitchArt], seats, play, i);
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
				const pose = s.loss ? 0 : phase;
				stamp(c, all[bank], p.anchor.x, p.anchor.y, p.sheet[pose]);
			}
			c.globalAlpha = 1;
			if (file) drawStationFile(c, all[sqliteMountArt], file, s, reduced);
			paintServiceChannels(c, serviceChannels[i], now, reduced);
			for (const draw of aprons[i]) draw(c);
			if (i === dockPad && publicLines.size) {
				for (let n = 0; n < count; n++) {
					const f = n < passing.length ? passing[n] : extra![n - passing.length];
					const line = publicLines.get(f.cable);
					if (line && !play.flights.disconnected(f.cable, now))
						paintFlight(c, line, f, play.flights.duplex.has(f.cable),
							!!focus || !!play.jobRoute, true, flightRelease(f.mark, stations));
				}
			}
			if (!projection?.counters.size) contacts(i, reduced);
		}
		// A held gauge has left its rails. Its handle follows the pointer
		// above the platform until it is fitted or the move is cancelled.
		if (lifted) c.drawImage(all[gaugeArt], 192, 0, 48, 52, lifted.x - 24, lifted.y - 21, 48, 52);
		if (sample !== undefined || projection?.counters.size) return;
		labels.reset();
		for (const { impact, count } of traffic.losses) {
			const { pad, screen: start, cable } = impact;
			if (cable !== undefined) {
				const tip = impactTip(impact);
				if (tip) labels.draw(tip.x, tip.y, count, screen - start, reduced);
			} else if (layout?.[pad] !== null) {
				// Keep the counter beside the receiving stack. Raising it
				// over the rack points at the next building instead.
				const wait = stations[pad].reservation?.waiting;
				const blocked = wait && wait.free > 0 && wait.units > wait.free;
				const beside = (racks[pad] || play.addresses?.counters.has(pad)) && !blocked;
				// Leave the crane, clock and any previous result visible.
				const above = stations[pad].kind === 'client' ? 6 * halfTile.y : beside ? rackIntake.labelRise : 0;
				const side = racks[pad] && blocked ? rackIntake.labelShoulder : 0;
				labels.draw(contactX(pad) + side, contactY(pad) - above, count, screen - start, reduced, beside ? 'left' : 'center');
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
			art.all[gridCargo],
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
			play.production?.renditionAt(now, saved || !!pending, input && !pending),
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
