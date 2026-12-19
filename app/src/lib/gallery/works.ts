import { crateStrip, deskCarrier } from '../factory/desk-platform';
import { foundationSheet } from '../factory/floor-exhaust';
import { ethernetArt } from '../factory/ethernet-jack';
import { fiber } from '../pallet/fiber';
import { messageHopMs } from '../game/traffic';
import { processorArt } from '../pallet/works/processor';
import type { Entry, Group } from './types';
import { fittingArt, platformArt } from '../pallet/works/platform-art';
import { localArt, paintLocal } from '../pallet/works/local-machine';
import { paintService, serviceCell, moduleArt } from '../pallet/works/service-grid';
import { intakeShutterArt } from '../pallet/works/grid-floor';
import { roofAssets, roofRenderer, roofRise } from '../factory/open-roof';
import { lookupGrid, roofWidth } from '../game/resources/node-program';
import { paintServiceChannels, serviceChannel } from '../pallet/works/service-channel';
import { FlightTrace } from '../pallet/works/flight-trace';
import processor from '../pallet/works/processor.json';
import { driveFrame, forkPose, paintPostgres, vaultArt, vaultCell } from '../pallet/vault';
import vault from '../pallet/vault.json';
import { readerArt } from '../pallet/works/table-reader';
import table from '../pallet/table-reader.json';
import { drawEdge, edgeArt } from '../pallet/edge';
import type { Order, Tray } from '../pallet/yard';
import { CachePockets } from '../pallet/works/cache-pockets';
import { mysqlArt, mysqlFloor } from '../pallet/works/mysql';
import { MySQLTrace } from '../pallet/works/mysql-trace';
import { bucketArt, bucketFloor } from '../pallet/works/bucket';
import { diskArt } from '../pallet/works/disk-floor';
import { driveArt } from '../pallet/works/owner-floor';
import { stampReaderArt, drawStampReader } from '../pallet/works/stamp-reader';
import { dnsArt, dnsFrame } from '../pallet/works/dns-machine';
import { sealArt, sealFrame } from '../pallet/works/seal-press';
import { entranceArt, drawEntrance } from '../pallet/works/entrance';
import { gateArt, gateFloor } from '../pallet/works/gate-floor';
import { GateTrace } from '../pallet/works/gate-trace';
import { WanCircuit, wanArt, wanFloor } from '../pallet/works/wan-floor';
import { hangDrop, modemArt, modemPose, modemViews } from '../pallet/works/modem';
import { clockArt } from '../pallet/works/address-clock';
import clock from '../pallet/works/address-clock.json';
import { signArt, instrument, drawSignRelay, checkArt, checkBase, checkFlag, checkLift, checkPins, closingRelay, releasingRelay } from '../pallet/works/call-sign';
import sign from '../pallet/works/call-sign.json';
import { drawProvider, providerArt } from '../pallet/works/provider-gauge';
import { gaugeArt } from '../pallet/works/worker-handoff';
import { dispatchArt, dispatchHead, fixedTrack, registerBroker } from '../pallet/works/broker-floor';
import { BrokerTrace } from '../pallet/works/broker-trace';
import { atOffset, WorkshopCamera } from '../pallet/works/workshop-camera';
import { QueueLine, type Delivery } from '../game/resources/broker';
import { queueCarton } from '../pallet/queue-carton';
import { animationFrameMs, elapsedFrames } from '../ui/animation-frames';
import { at, backlog, batchMs, cacheMs, cycle, detailPace, hopMs, identityPace, recoveryMs, returnMs, shutterFrames, span, storageMs, stroke, windowPace, workMs } from './timing';
import { closureStroke, resolverStroke } from '../pallet/works/address-trace';
import { paintRail, sorterCell } from '../factory/floor-conveyor';
import { strokes } from '../factory/lunar-atlas.json';
import { foundationPlate } from '../pallet/scene';
import { taskArt, instrumentPlate, pressPlate, taskFloor, timerCase, timerHands, timerFlag, timerCard } from '../pallet/works/task-machine';
import { fixedStamps, motorMargin } from '../pallet/works/pod-gauge';
import { drawCollector, PaperRoll, paperTurn } from '../pallet/works/telemetry';
import { craneCycle } from '../factory/lunar-crane';
import bench from '../pallet/works/task-machine.json';
import tools from '../pallet/works/local-machine.json';
import { encoderArt } from '../pallet/works/encoder-floor';
import { EncoderTrace } from '../pallet/works/encoder';
import { WorkerTrace } from '../pallet/works/worker-trace';
import encoder from '../pallet/works/encoder.json';
import { gpuArt, gpuFloor } from '../pallet/works/gpu-floor';
import { kitCargoArt, prepareKitCargo } from '../pallet/kit-cargo';
import { cargoArt, prepareCargo, stamp } from '../pallet/cargo';
import { gridCargo } from '../pallet/works/grid-cargo';
import { paintExportPod, paintFilmPod, paintTicket, podArt, processorPose, rackLayout, rotorPose, ticketDepth } from '../pallet/works/pod-rack';
import { idleHold, machineColumn, workFrames } from '../factory/machine-cycle';
import pod from '../pallet/works/pod-rack.json';
import { podPressArt } from '../pallet/works/pod-press';
import press from '../pallet/works/pod-press.json';
import { hostBankArt, drawHostBank } from '../pallet/works/host-bank';
import { boothArt, boothFrames, boothPose, boothStroke, paintBooth } from '../pallet/works/screening-booth';
import { podSwitchArt } from '../pallet/works/pod-switches';
import { drawReceiver, receiverArt } from '../pallet/works/roof-receiver';
import { fabricBody, fabricBranches, fabricPose, fabricSheet, switchSheet } from '../pallet/works/fiber-switches';
import { printerFrame, printerReturn, teletypeArt } from '../pallet/works/stream-printer';
import { logArt, logFloor } from '../pallet/works/log-floor';
import { LogTrace } from '../pallet/works/log-trace';
import map from '../pallet/works/owner-map.json';
import { drawSqliteMount, sqliteMountArt } from '../pallet/sqlite-mount';
import sqlite from '../pallet/sqlite-mount.json';
import { registerArt, registerFrame } from '../pallet/works/vault-register';
import register from '../pallet/works/vault-register.json';
import switchbank from '../pallet/works/switchbank.json';
import { assemble, assemblerArt } from '../pallet/works/assembler';
import { modelArt } from '../pallet/works/model-art';
import { searchArt, paintSearch } from '../pallet/works/search-reader';
import { SearchTrace } from '../pallet/works/search-trace';
import { inspectOrder, piece, requestSlip } from '../game/resources/order';
import type { Mark } from '../pallet/works/types';
import { partArt, returnArt } from '../pallet/works/returns';
import returns from '../pallet/works/returns.json';
import { caseArt } from '../pallet/works/case';
import drawer from '../pallet/works/case.json';
import { machineSprite } from '../factory/machine-sprites';

const campaign = (id: string, label: string, goal = 1) => ({ label, href: `/campaign?chapter=${id}&goal=${goal}` });
const tutorial = (lesson: string) => ({ label: 'Tutorial', href: '/tutorial?lesson=' + lesson });
const kit = campaign('kit-service', 'Learn the Basics');
const depot = campaign('blueprint-depot', 'The blueprint depot');
const museum = campaign('museum-tickets', 'The museum’s launch tickets');
const launch = campaign('launch-control', 'Launch control');
const assembly = campaign('assembly-shift', 'Assembly shift');
const archive = campaign('launch-archive', 'Launch archive');
const relay = campaign('mission-relay', 'Mission relay');
const control = campaign('control-room', 'Control room');
const fleet = campaign('fleet-contract', 'Fleet contract');
const screening = campaign('launch-screenings', 'Launch screenings');
const review = campaign('review-room', 'The review room');
const replays = campaign('launch-replays', 'Launch replays');
const recovery = campaign('recovery-line', 'Recovery line');
const fifth = campaign('fifth-disk', 'The fifth disk');
const flight = campaign('flight-computer', 'Flight computer');

type Label = Pick<Entry, 'id' | 'name' | 'group' | 'description' | 'source' | 'play' | 'family'>;
function label(id: string, name: string, group: Group, description: string, file: string, play?: Entry['play']): Label {
	const source = 'app/src/lib/pallet/' + (file.startsWith('../') ? file.slice(3) : 'works/' + file) + '.ts';
	return { id: 'works-' + id, name, group, description, source, play, family: 'Service floor' };
}

type Cell = readonly number[];
type Layer = readonly [Cell, number?, number?, string?];
// Keep one pivot across the whole stroke, including trimmed overlays.
// Assemble the registered layers once, never in the viewer's animation loop.
function layers(meta: Label, sheet: string, frames: number, pose: (i: number) => Layer[]): Entry {
	const poses = Array.from({ length: frames }, (_, i) => pose(i));
	const art = new Set([sheet]);
	let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
	for (const frame of poses) {
		for (const [[, , w, h, dx, dy], x = 0, y = 0, url = sheet] of frame) {
			art.add(url);
			l = Math.min(l, x + dx);
			t = Math.min(t, y + dy);
			r = Math.max(r, x + dx + w);
			b = Math.max(b, y + dy + h);
		}
	}
	return {
		...meta, frames, art: [...art], width: r - l, height: b - t,
		draw(c, images, frame) {
			for (const [[sx, sy, w, h, dx, dy], x = 0, y = 0, url = sheet] of poses[frame])
				c.drawImage(images[url], sx, sy, w, h, x + dx - l, y + dy - t, w, h);
		},
	};
}

function strip(meta: Label, sheet: string, frames: number, cell: (i: number) => Cell) {
	return layers(meta, sheet, frames, i => [[cell(i)]]);
}

const machine = (i: number) => [i % 6 * 160, Math.floor(i / 6) * 160, 160, 160, -80, -110];

const sampleTank = { op: 'work', at: 0, pad: 0, text: 'Tank', key: 0, version: 1, kitPart: 4 } as const;
function platform(): Entry {
	const windowIndex = 4 + localMachines.length;
	const stackIndex = windowIndex + 2;
	const stackedGrid = lookupGrid('writer');
	const stackedHeight = serviceCell.height + roofRise(3);
	const stackPainters = new WeakMap<HTMLImageElement, ReturnType<typeof roofRenderer>>();
	const camera = new WorkshopCamera({ w: serviceCell.width, h: serviceCell.height });
	const base = { ...camera.feet(serviceCell), pad: 0, tiles: 4 };
	const receiver = camera.pixel(atOffset(base, 0, -2, 0));
	const stage: Mark = { ...sampleTank, at: 1, until: 1001 };
	const send: Mark = { op: 'wait', at: 1001 + messageHopMs, departed: 1001, pad: 1, from: 0, key: stage.key, text: 'Queued' };
	const scale = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const channels = [serviceChannel(camera, base, receiver, 'top', [stage], new FlightTrace([send], scale), () => true)];
	return {
		...label('platform', 'Node.js platform', 'Compute', 'A broad light gray rail marks the edge of every deck. Moving chevrons show which way the belts carry a parcel. The amber window lights while a parcel is on that deck.', 'service-grid', museum),
		art: [...roofAssets, localArt, kitCargoArt, crateStrip, receiverArt],
		width: serviceCell.width, height: stackedHeight, frames: span(workMs),
		variants: ['Node.js · processing lane', 'Service processor · worker', 'Workshop desk server', 'Offline',
			...localMachines.map(([, name]) => 'Local ' + name), 'Load window', 'Reply channel', 'Two stacked floors', 'Three stacked floors'],
		configurations: [undefined,
			{ id: 'works-processor', play: tutorial('kits/dispatch/1'), source: 'app/src/lib/pallet/works/service-grid.ts' },
			{ id: 'desk-nodejs', play: { href: '/workshops/new-grad/catalog', label: 'Catalog launch' }, source: 'app/src/lib/factory/desk-platform.ts' },
			undefined, ...localMachines.map(([kind, , play]) => ({ id: 'works-local-' + kind, play, source: 'app/src/lib/pallet/works/local-machine.ts' })),
			undefined, undefined, { id: 'works-stacked-platform', play: {
				href: '/workshops/launch-grid?size=100&hybrid=1&roof-study=batch', label: 'Everything app · Batch study',
			}, source: 'app/src/lib/factory/open-roof.ts' }],
		draw(c, images, i, variant = 0) {
			const fittings = { atlas: images[moduleArt], shutters: images[intakeShutterArt] };
			if (variant >= stackIndex) {
				const storeys = 2 + variant - stackIndex;
				const atlas = images[moduleArt];
				let paint = stackPainters.get(atlas);
				if (!paint) stackPainters.set(atlas, paint = roofRenderer(url => images[url]));
				paint(c, serviceCell.x, serviceCell.y + roofRise(storeys), at(i), i === 0,
					{ grid: stackedGrid, width: roofWidth, traces: [], storeys });
				return;
			}
			const t = stroke(i, workMs);
			if (variant === windowIndex || variant === windowIndex + 1) {
				prepareKitCargo(images[kitCargoArt]);
				paintService(c, fittings, serviceCell.x, serviceCell.y, t, false, false, stage);
				if (variant === windowIndex + 1) {
					paintServiceChannels(c, channels, 1 + 1000 * t, false);
					drawReceiver(c, images[receiverArt], receiver, 'top');
				}
				return;
			}
			if (variant >= 4) return paintLocal(c, images[localArt], serviceCell.x, serviceCell.y,
				localMachines[variant - 4][0], t);
			if (variant === 1) prepareKitCargo(images[kitCargoArt]);
			const load = variant === 1 ? sampleTank : variant === 2 ? deskCarrier(images[crateStrip], 1) : undefined;
			paintService(c, fittings, serviceCell.x, serviceCell.y, t, variant === 3, false, load);
		},
	};
}

const localMachines = [
	['sqlite', 'SQLite', kit], ['celery', 'Celery', control], ['ffmpeg', 'FFmpeg', archive], ['blender', 'Blender', tutorial('kits/render-farm/2/extra')],
] as const;

function database(meta: Label, replica = false): Entry {
	const frames = span(storageMs);
	const shutters = backlog(frames);
	return {
		...meta, art: [vaultArt], width: vaultCell.width, height: vaultCell.height, frames,
		draw(c, images, i) {
			paintPostgres(c, images[vaultArt], vaultCell.x, vaultCell.y, replica, !!i, true, Math.max(0, stroke(i, storageMs)), false, false, undefined, shutters[i]);
		},
	};
}

const shelfFins = { key: 0, version: 1, kitPart: 1, code: '/1/v1' };
const shelfNozzle = { key: 1, version: 2, kitPart: 2, code: '/2/v2' };
const fullShelf = [shelfFins, shelfNozzle];
const openShelf = [shelfFins];
function cacheTicket(item: Pick<Order, 'key' | 'version' | 'write' | 'kitPart'>): Tray {
	return {
		order: { ...item, at: 0, limit: 4 }, id: 0, side: 0, stage: 'service',
		start: 0, end: 1, actual: 0, reason: '', turn: 0, queued: 0,
		fetched: false, dispatched: 0, landing: 0,
	};
}
const cacheTickets = [undefined, cacheTicket(shelfFins), cacheTicket({ key: 2, version: 0 }),
	cacheTicket(shelfNozzle), cacheTicket({ ...shelfNozzle, write: true })];
const cachePass = new CachePockets({
	at: 0, pad: 0, op: 'work', text: 'Save needs the origin', key: shelfNozzle.key, shelf: fullShelf,
	cacheChange: { capacity: 2, address: shelfNozzle.code, action: 'pass' },
});

function cache(redis: boolean): Entry {
	return {
		...label(redis ? 'redis' : 'edge', redis ? 'Redis' : 'Edge cache', 'Storage',
			'The roller lift presents a ticket to the claw. A hit lowers a copy onto it. A miss opens the bypass with an empty tray.', '../edge',
			redis ? control : campaign('museum-tickets', 'The museum’s launch tickets', 4)),
		art: [edgeArt, cargoArt, kitCargoArt], width: 160, height: 176, frames: span(cacheMs), still: 0,
		variants: ['Idle', 'Hit · cached fins', 'Miss · empty ticket', 'Fill · new nozzle', 'Save · bypass'],
		draw(c, images, i, variant = 0) {
			prepareCargo(images[cargoArt]);
			prepareKitCargo(images[kitCargoArt]);
			const p = Math.max(0, stroke(i, cacheMs));
			const visiting = i > 0 && p < 1;
			const copying = variant === 3 && visiting;
			const job = visiting ? cacheTickets[variant] : undefined;
			const records = variant === 3 && p < 1 ? openShelf : fullShelf;
			drawEdge(c, images[edgeArt], 80, 138, records, job, p, false, 0, false, false, () => {},
				copying, p, undefined, copying ? 1 : undefined, redis ? 'redis' : 'edge', variant === 4 ? cachePass : undefined);
		},
	};
}

function bucketStudy(): Entry {
	const film = { media: 'film' } as const;
	const preview: Mark = { key: 1, pad: 4, at: 0, op: 'write', text: 'Preview', product: 'encoded',
		request: { ...requestSlip(0, 'Create', 'Package', 'Preview', [piece(0, 1)]), rendition: film } };
	const master: Mark = { key: 2, pad: 4, at: 0, op: 'write', text: 'HD export', product: 'encoded',
		request: { ...requestSlip(0, 'Create', 'Package', 'HD export', [piece(0, 2), piece(4, 2)]), rendition: film } };
	return {
		...label('s3', 'S3 object store', 'Storage', 'Two chain guides lift archived exports behind independent spring jaws. Each drive shoe travels with its own hoist.',
			'bucket', campaign('launch-replays', 'Launch replays', 4)),
		art: [bucketArt, gridCargo, cargoArt], width: 152, height: 152, frames: span(storageMs),
		variants: ['Receive an export', 'Replace a display copy'],
		draw(c, images, frame, variant = 0) {
			prepareCargo(images[cargoArt]);
			const p = Math.max(0, stroke(frame, storageMs));
			const incoming = frame ? master : variant ? preview : undefined;
			bucketFloor(c, images[bucketArt], 76, 121, {
				showing: [incoming, variant ? master : undefined],
				leaving: [frame && variant ? preview : undefined, undefined],
				stored: [incoming, variant ? master : undefined],
				progress: [frame ? p : 1, 1],
			}, false, images[gridCargo]);
		},
	};
}

function mysqlStudy(): Entry {
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const visit = (at: number, until: number, key: number, stock: NonNullable<Mark['stock']>): Mark =>
		({ at, until, key, stock, pad: 2, op: 'work', text: stock.action });
	const near = visit(70, 420, 1, { row: 'A1', buyer: 'Ada', ticket: 'H1', action: 'hold', accepted: true, expiry: 1200, sold: false });
	const far = visit(220, 610, 2, { row: 'B7', buyer: 'Cy', ticket: 'H2', action: 'hold', accepted: true, expiry: 960, sold: false });
	const miss = visit(515, 670, 3, { row: 'A1', buyer: 'Bo', ticket: 'H1', action: 'hold', accepted: false, expiry: 1200, sold: false });
	const pickup = visit(690, 900, 3, { row: 'A1', buyer: 'Ada', ticket: 'H1', action: 'pickup', accepted: true, expiry: 1200, sold: true });
	const overwrite = visit(515, 670, 3, { row: 'A1', buyer: 'Bo', ticket: 'H3', action: 'hold', accepted: true, expiry: 1500, sold: false });
	const windows = [[near, far, miss], [near, far, pickup], [near, far, overwrite]].map(marks => new MySQLTrace(2, marks, pace));
	return {
		...label('mysql', 'MySQL', 'Storage', 'Each row has a roller lift for the held carton. A competing ticket uses the side guide, while expiry or pickup lowers the held carton.',
			'mysql', campaign('seats', 'The last nozzle')),
		art: [mysqlArt, cargoArt], width: 152, height: 148, frames: cycle(1500) + 1, still: cycle(600),
		variants: ['Refused claim', 'Pickup and expiry', 'Overwritten hold'],
		draw(c, images, i, variant = 0) {
			prepareCargo(images[cargoArt]);
			const trace = windows[variant];
			trace.seek(at(i));
			mysqlFloor(c, images[mysqlArt], 76, 117, trace, false);
		},
	};
}

const shutterSteps = backlog(shutterFrames);
const storeSteps = backlog(span(storageMs));
const diskPhase = (i: number) => Math.min(7, Math.floor(8 * Math.max(0, stroke(i, storageMs))));

const storage: Entry[] = [
	strip(label('queue-shutter', 'Intake shutters', 'Storage',
		'One amber window opens per waiting request, up to three. PostgreSQL and Node.js use the same shutters at their receiving ports.',
		'../vault', campaign('catalog', 'Twelve different kits')), vaultArt, shutterFrames, i => vault.register[shutterSteps[i]]),
	database(label('pg', 'PostgreSQL', 'Storage', 'The elephant marks the durable row store. Watch the pickup reach its shelf.', '../vault', kit)),
	database(label('replica', 'PostgreSQL replica', 'Storage', 'A second row store with a side coupling for copied writes.', '../vault',
		campaign('two-launch-sites', 'Two launch sites')), true),
	layers(label('indexed', 'Table reader', 'Storage', 'An index comb and dispatch belt above the PostgreSQL vault.', 'table-reader', depot),
		vaultArt, span(storageMs), i => {
			const p = Math.max(0, stroke(i, storageMs));
			const scans = table.scans[1], feed = table.feed;
			return [
				[vault.postgres], [vault.positions[0].lift], [driveFrame(!!i, false, p, false)], [vault.attachments[11]],
				[table.base, 0, 0, readerArt], [table.comb, 0, 0, readerArt], [scans[Math.floor(p * scans.length) % scans.length], 0, 0, readerArt],
				[table.casing, 0, 0, readerArt], [feed[Math.min(feed.length - 1, Math.floor(p * feed.length))], 0, 0, readerArt],
			];
		}),
	layers(label('store', 'Record vault', 'Storage', 'A shelf and moving fork shared by record stores.', '../vault', campaign('history-store', 'Ninety flights', 2)),
		vaultArt, storeSteps.length, i => [[vault.housing], [forkPose(0, true, Math.max(0, stroke(i, storageMs)), false, true).lift], [vault.attachments[11]], [vault.register[storeSteps[i]]]]),
	mysqlStudy(),
	bucketStudy(),
	cache(false), cache(true),
	strip(label('volume', 'Persistent volume', 'Storage', 'A disk in a separate cradle can outlive a Pod.', 'disk-floor', recovery),
		diskArt, span(storageMs), i => [i ? (2 + diskPhase(i)) * 104 : 0, 112, 104, 112, -52, -80]),
	strip(label('writer', 'PostgreSQL writer Pod', 'Storage', 'A database writer carrying a local disk.', 'disk-floor', recovery),
		diskArt, span(storageMs), i => [i ? (2 + diskPhase(i)) * 104 : 0, 336, 104, 112, -52, -80]),
];


const cinema = campaign('launch-archive', 'Launch archive', 4);
const disks = campaign('fifth-disk', 'The fifth disk', 2);
const dispatch = tutorial('kits/dispatch/1');

const telemetryScope = machineSprite('app', 1, 'otel').motionUrl;
// One impression from rest, on the floor's own paper roll: off, resting, one turn, interrupted.
const paper = new PaperRoll();
paper.add(0);
const paperFrames = 2 + elapsedFrames(paperTurn) + 1;
const jackStudy = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof fiber>>();
// The interlock closes over the floor's stroke, rests one frame, then opens.
const closing = span(closureStroke) - 1;
const network: Entry[] = [
	{
		...label('jack', 'Fiber jack', 'Network', 'An arriving signal lights the glass collar. The dark rubber and nickel mounting flange stay fixed.', '../fiber', tutorial('kits/dispatch/1')),
		art: ethernetArt, width: 100, height: 84, frames: span(hopMs) + 6,
		variants: ['Tank to worker', 'Return receipt', 'Idle'],
		draw(c, images, i, variant = 0) {
			let cable = jackStudy.get(c);
			if (!cable) {
				cable = fiber(c, images, '#9bcaeb', [{ x: 14, y: 73 }, { x: 86, y: 31 }]);
				jackStudy.set(c, cable);
			}
			cable.install(c);
			if (!i || variant === 2) return;
			const elapsed = detailPace.simulatedAt(at(i - 1));
			const back = variant === 1;
			const tint = back ? '#a5edff' : '#56ffe6';
			cable.pulse(c, elapsed, back, tint);
			cable.frontPlug(c, !back, tint, elapsed);
		},
	},
	{
		...label('telemetry', 'OTel chart recorder', 'Infrastructure', 'The paper advances on confirmed logs. A missed entry drops the red shutter while the host still serves replies.', 'telemetry', campaign('launch-screenings', 'Launch screenings', 5)),
		art: [taskArt, telemetryScope], width: 112, height: 132, frames: paperFrames,
		draw(c, images, i) {
			const interrupted = i === paperFrames - 1;
			drawCollector(c, images[taskArt], images[telemetryScope], 56, 110, i > 0, interrupted, interrupted ? 0 : paper.pose(at(i - 2), false));
		},
	},
	layers(label('cron', 'Cron timer', 'Infrastructure', 'The reader pulls a punched order through the rollers at each release. A parked timer rests at six.', 'task-machine', tutorial('cron-jobs/1')),
		taskArt, timerHands.length, i => {
			const age = i ? (i - 1) * animationFrameMs : Infinity;
			const card = timerCard((i - 1) / (timerHands.length - 1), age);
			const parts: Layer[] = [[instrumentPlate], [timerCase], [timerHands[i]], [card]];
			if (age < 275) parts.push([timerFlag]);
			return parts;
		}),
	strip(label('instrument-plate', 'Instrument plinth', 'Infrastructure', 'A 2×2 service base for the operator terminal, Cron timers and telemetry collector. Its vents and cable sockets fit below the instrument.', 'task-machine', fleet),
		taskArt, 1, () => instrumentPlate),
	{
		...label('fiber', 'Fiber crane', 'Network', 'The public fiber runs over the crane and along its steel beam to the adapter. Requests rise on one strand and replies descend on the other.', 'modem', kit),
		art: [modemArt], width: 336, height: 308, frames: cycle(craneCycle),
		variants: ['Original view', 'Quarter turn', 'Half turn', 'Three-quarter turn'],
		draw(c, images, i, variant = 0) {
			const view = modemViews[variant];
			const pose = modemPose(at(i), false);
			const drop = view.drops[pose];
			hangDrop(c, images[modemArt], drop, drop[4] + 168, drop[5] + 146);
			const [sx, sy, sw, sh, dx, dy] = view.frames[pose];
			c.drawImage(images[modemArt], sx, sy, sw, sh, dx + 168, dy + 146, sw, sh);
		},
	},
	{
		...label('receiver', 'Roof receiver', 'Network',
			'A fiber can seat on a spare edge of a fixed service deck or on the open programmable roof.', 'roof-receiver', depot),
		art: [receiverArt], width: 40, height: 40,
		variants: ['Right wall', 'Near wall', 'Left wall', 'Rear wall'],
		draw(c, images, _frame, variant = 0) {
			c.drawImage(images[receiverArt], 40 * variant, 0, 40, 40, 0, 0, 40, 40);
		},
	},
	strip(label('switch', 'Fiber switch', 'Network', 'One uplink for up to five individual fibers.', 'fiber-switches',
		{ href: '/workshops/eclipse-relay', label: 'Eclipse relay' }),
		switchSheet, span(hopMs), i => [(i ? 1 + Math.min(2, Math.floor(3 * stroke(i, hopMs))) : 0) * 64, 0, 64, 64, -32, -42]),
	{
		...label('fabric', 'Fabric panel', 'Network', 'A shared trunk serves up to ' + fabricBranches + ' regular fiber leads. The shutters open as a signal crosses the panel.', 'fiber-switches', campaign('sky-prints', 'Sky prints', 5)),
		art: [fabricSheet], width: 112, height: 88, frames: span(hopMs), still: 0,
		variants: ['Idle', 'Signal crossing'],
		draw(c, images, i, variant = 0) {
			fabricBody(c, images[fabricSheet], 56, 52, variant && i ? fabricPose(Math.abs(2 * stroke(i, hopMs) - 1)) : 0);
		},
	},
	{
		...label('dns', 'DNS', 'Network', 'A fresh lookup moves the dish and pointer to the selected address contact. The red trip lamp marks a lookup with no answer.', 'dns-machine', relay),
		art: [dnsArt], width: 140, height: 160, frames: span(resolverStroke),
		variants: ['Left contact', 'Right contact', 'No answer'],
		draw(c, images, i, variant = 0) {
			const p = stroke(i, resolverStroke);
			const frame = dnsFrame({ pulse: i && p < 1 ? Math.max(0.01, p) : 0, bearing: variant === 0 ? -1 : variant === 1 ? 1 : 0, blocked: variant === 2 });
			c.drawImage(images[dnsArt], frame[0], frame[1], frame[2], frame[3], 0, 0, 140, 160);
		},
	},
	layers(label('clock', 'Address clock', 'Network', 'A crew keeps using its answer while the cached address is valid.', 'address-clock', relay),
		clockArt, 25, i => [[clock.base], [clock.faces[clock.keys.indexOf('E')]], [clock.hands[i]]]),
	{
		...label('entrance', 'Public gateway', 'Network', 'An interlock closes the public entrance. The private path has its own link.', 'entrance', relay),
		art: [entranceArt], width: 80, height: 96, frames: 2 * closing,
		draw(c, images, i) {
			const travel = (f: number) => Math.min(1, at(f) / closureStroke);
			drawEntrance(c, images[entranceArt], -8, 129, 'E', i < closing ? Math.max(0.01, travel(i)) : 1 - travel(i - closing), true, false);
		},
	},
	wanStudy(),
	gateStudy(),
	searchStudy(),
];

function wanStudy(): Entry {
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const reads = new FlightTrace([
		{ op: 'read', key: 1, from: 1, pad: 0, departed: 0, at: 200, text: 'Serialize' },
		{ op: 'read', key: 1, from: 0, pad: 2, departed: 200, at: 680, text: 'Crossing' },
		{ op: 'reply', key: 2, from: 2, pad: 0, departed: 160, at: 320, text: 'Serialize reply' },
		{ op: 'reply', key: 2, from: 0, pad: 1, departed: 320, at: 780, text: 'Return' },
	], pace);
	const cut = new FlightTrace([{ op: 'work', key: 0, pad: 0, cutFrom: 1, at: 200, until: 560, text: 'Isolation' }], pace);
	const studies = [new WanCircuit(0, true, reads), new WanCircuit(0, true, cut), new WanCircuit(0, false, cut)];
	return {
		...label('wan', 'WAN relay', 'Network', 'Separate contact banks load each direction. The isolators spring apart when the private circuit is cut.',
			'wan-floor', campaign('mission-relay', 'Mission relay', 4)),
		art: [wanArt], width: 160, height: 152, frames: 30,
		variants: ['Duplex crossing', 'Cut and restore', 'Unplugged'],
		draw(c, images, i, variant = 0) {
			const t = (i - 1) * animationFrameMs;
			const traffic = variant ? cut : reads;
			traffic.seek(t);
			wanFloor(c, images[wanArt], 80, 121, studies[variant], traffic, t, pace, false);
		},
	};
}

function searchStudy(): Entry {
	const studies = [1, 4, 1].map((count, mode) => {
		const marks: Mark[] = [];
		for (let i = 0; i < count; i++) {
			const row = count === 1 ? 2 : i;
			const version = mode === 2 ? 2 : 1;
			const item = piece(row, row, version, 'secondary');
			const at = i * 4, until = at + 32;
			const key = i + 1, stockKey = row;
			marks.push(
				{ key, stockKey, at, until, version, op: 'read', from: 0, pad: 1, text: 'Lookup' },
				{ key, stockKey, at: until + messageHopMs, departed: until, from: 1, pad: 0, op: 'reply',
					version, text: 'Result', order: inspectOrder([item], [item]).order },
			);
		}
		return new SearchTrace(1, marks.sort((a, b) => a.at - b.at));
	});
	return {
		...label('search', 'Elasticsearch reader', 'Storage', 'A slip descends and the indexed part rises. Each result lights its own contact on the way back to Node.js.',
			'search-reader', tutorial('kits/knowledge-assistant/2')),
		art: [searchArt, partArt, cargoArt, fittingArt, gridCargo], width: 160, height: 144, frames: span(detailPace.screenAt(48)),
		variants: ['Nozzle', 'Four lookups', 'Revised nozzle'],
		draw(c, images, i, variant = 0) {
			prepareCargo(images[cargoArt]);
			const now = detailPace.simulatedAt(at(i - 1));
			const trace = studies[variant];
			trace.seek(now);
			paintSearch(c, images, 80, 116, trace, now, false);
		},
	};
}

function gateStudy(): Entry {
	const slip = { at: 0, pad: 1, from: 0, key: 3, text: 'Address', op: 'work' } as const;
	const studies = [
		new GateTrace(1, [{ ...slip, gate: 'forward' }]),
		new GateTrace(1, [{ ...slip, gate: 'return', op: 'reply', from: 2 }]),
		new GateTrace(1, [{ ...slip, gate: 'refuse' }]),
		new GateTrace(1, [{ ...slip, gate: 'split' }]),
		new GateTrace(1, [
			{ ...slip, gate: 'forward', op: 'copy', deliveryId: 1, kitPart: 4 },
			{ ...slip, gate: 'forward', op: 'copy', deliveryId: 2, kitPart: 2 },
		]),
	];
	return {
		...label('gate', 'NGINX router', 'Network', 'Each belt has a nickel slide that points toward its active exit. The center pawl rises when the valve refuses a slip.', 'gate-floor', tutorial('kits/dispatch/1')),
		art: [gateArt, fittingArt, cargoArt, kitCargoArt], width: 160, height: 152, frames: span(hopMs),
		variants: ['Forward', 'Return', 'Refuse', 'Split', 'Two workers'],
		draw(c, images, i, variant = 0) {
			prepareCargo(images[cargoArt]);
			prepareKitCargo(images[kitCargoArt]);
			const time = detailPace.simulatedAt(at(i - 1));
			const gate = studies[variant];
			gate.seek(time);
			gateFloor(c, images[gateArt], images[fittingArt], 80, 121, gate, time, false);
		},
	};
}

// Two fixed snapshots let the gallery scrub the real rail in either
// direction. The arm, gate strokes and cartons use the floor's painters.
function brokerStudy(): Entry {
	const railArt = '/lunar/rabbit-rim.png';
	const stock: Delivery[] = Array.from({ length: 6 }, (_, i) => ({
		id: i, key: i, kind: 'waiting', eligible: 0, attempts: 0, state: 'waiting',
	}));
	const pickup = 36 * animationFrameMs;
	const camera = new WorkshopCamera({ w: 160, h: 256 });
	const base = { u: 0, v: 0, z: 0 };
	function sample(out: boolean) {
		const line = new QueueLine();
		line.parallelPickup = true;
		for (const _ of stock) line.recordAdmission(0);
		line.sample(0, Infinity, stock);
		if (out) {
			for (const job of stock.slice(0, 3)) line.recordDispatch(job.id, pickup);
			line.sample(pickup, Infinity, stock.slice(3));
		}
		const { head, rows } = registerBroker(camera, base, { lines: [line] });
		return { head, rail: rows[0].rail, line };
	}
	const before = sample(false), after = sample(true);
	const movingPickup = 640;
	const moving = new BrokerTrace(0, [
		{ op: 'wait', pad: 0, key: 1, deliveryId: 1, at: 0, text: 'Queued' },
		{ op: 'work', pad: 1, from: 0, key: 1, deliveryId: 1, departed: movingPickup, at: movingPickup + 4, text: 'Assigned' },
	]);
	const regular = registerBroker(camera, base, moving);
	const movingPace = windowPace([[movingPickup, movingPickup + 4, hopMs]]);
	let bed: ReturnType<typeof paintRail> | undefined;
	return {
		...label('broker', 'RabbitMQ', 'Workers', 'Cartons round the corner on rollers. The side shutter opens as a carton tips into the outlet well. A parallel pickup lowers each carton through its own gate.', 'broker-floor', dispatch),
		variants: ['Parallel gates', 'Moving pickup'],
		configurations: [undefined, { id: 'moving-pickup', play: campaign('flight-computer', 'Flight computer', 3), source: 'tools/art/lunar/clockwork.js' }],
		art: [dispatchArt, railArt, cargoArt, foundationSheet], width: 160, height: 180, frames: 66,
		draw(c, images, i, variant = 0) {
			prepareCargo(images[cargoArt]);
			bed ??= paintRail(images[railArt], 2, queueCarton);
			if (variant) {
				// The wait plays at 1×; the 4 ms hop to the worker at the floor's detail rate.
				const now = Math.min(movingPickup + 4, movingPace.simulatedAt(at(i - 1)));
				moving.seek(now);
				const { pivot, rail, line } = regular.rows[0];
				stamp(c, images[foundationSheet], pivot.x, pivot.y, fixedTrack);
				const cell = sorterCell(line, now, false, 1, moving.releaseAt[0]);
				stamp(c, images[dispatchArt], regular.head.x, regular.head.y, dispatchHead(cell).frame);
				bed.unload(c, line, rail.x, rail.y, now, false, 1, undefined, queueCarton, moving.releaseAt[0], moving.pickupStarts[0]);
				return;
			}
			const now = (i - 1) * animationFrameMs;
			const { head, rail, line } = now < pickup ? before : after;
			bed.railing(c, rail.x, rail.y, false);
			stamp(c, images[dispatchArt], head.x, head.y, dispatchHead(sorterCell(line, now, false)).frame);
			bed.unload(c, line, rail.x, rail.y, now, false);
		},
	};
}

function filmWorker(): Entry {
	// The film job gets the floor's worker stroke, its upload the 4 ms hop at the detail rate.
	const scale = windowPace([[0, 1000, workMs], [1000, 1004, hopMs]]);
	const frames = span(scale.length(1004));
	const time = (i: number) => i ? scale.simulatedAt(at(i - 1)) : -1;
	const tracks = [[piece(0, 1)], [piece(0, 2), piece(4, 2)], [piece(0, 2), piece(4, 2)]].map((parts, i) => {
		const request = { ...requestSlip(0, 'Create', 'Package', i ? 'HD export' : 'Preview', parts),
			rendition: { media: 'film' } as const };
		const work: Mark = { key: 1, from: 0, pad: 1, at: 0, until: 1000, op: 'work', text: 'Expose film', inFlight: request };
		const result: Mark = { key: 1, pad: 1, at: 1000, op: 'reply', text: 'Encoded', stage: 'Encoded',
			product: 'encoded', request, slip: inspectOrder(parts, parts).slip };
		const blocked: Mark = { key: 1, pad: 1, at: 1000, op: 'drop', text: 'Output blocked', stage: 'Blocked', request };
		const upload: Mark = { key: 1, from: 1, pad: 2, departed: 1000, at: 1004, op: 'write',
			text: 'Archive upload', product: 'encoded', request };
		return new EncoderTrace({ slots: 1, archive: false }, 1,
			i === 2 ? [work, result, blocked] : [work, result], 1005, i === 2 ? [] : [upload]);
	});
	return {
		...label('ffmpeg', 'FFmpeg film worker', 'Workers',
			'Roller lifts feed film through the optical head and lower a completed reel into the outlet.', 'task-machine', replays),
		art: [taskArt, localArt, gridCargo], width: 108, height: 132, frames,
		variants: ['Preview reel', 'HD reel stack', 'Blocked outlet'],
		draw(c, images, i, variant = 0) {
			const trace = tracks[variant];
			trace.seek(time(i));
			taskFloor(c, images[taskArt], images[localArt], 54, 102, 'ffmpeg', 1,
				undefined, false, -1, trace, time(i), scale, undefined, undefined, images[gridCargo]);
		},
	};
}

function modelWorker(): Entry {
	// An 850 ms scan gets the floor's worker stroke. The next model's 4 ms arrival plays at the detail rate.
	const rate = workMs / 850;
	const scale = windowPace([[0, 1076, 1076 * rate], [1076, 1080, hopMs], [1080, 1390, 310 * rate]]);
	const frames = span(scale.length(1390));
	const time = (i: number) => i ? scale.simulatedAt(at(i - 1)) : -1;
	const tracks = [1, 2].map(slots => {
		const marks: Mark[] = [];
		const jobs = slots === 1 ? [[0, 0, 850]] : [[0, 0, 850], [1, 152, 952], [0, 1080, 1900]];
		for (const [i, [slot, at, until]] of jobs.entries()) {
			const parts = i ? [piece(0, 2), piece(4, 2)] : [piece(0, 1)];
			const request = { ...requestSlip(at, 'Create', 'Package', i ? 'Full model' : 'Preview', parts),
				rendition: { media: 'model' } as const };
			marks.push(
				{ key: i + 1, pad: 0, from: 1, departed: Math.max(0, at - 4), at, until, op: 'work',
					workerSlot: slot, text: 'Scan model', inFlight: request },
				{ key: i + 1, pad: 0, at: until, op: 'reply', request, text: 'Finished print',
					slip: inspectOrder(parts, parts).slip },
			);
		}
		return new WorkerTrace(0, marks.sort((a, b) => a.at - b.at), scale);
	});
	return {
		...label('blender', 'Blender renderer', 'Workers',
			'Models rise through their own loading wells before the roller beds grip them for the optical scan.', 'task-machine', review),
		art: [taskArt, localArt, gridCargo], width: 108, height: 152, frames,
		variants: ['Preview bed', 'Two occupied beds'],
		draw(c, images, i, variant = 0) {
			const worker = tracks[variant];
			worker.seek(time(i));
			taskFloor(c, images[taskArt], images[localArt], 54, 122, 'blender', variant + 1,
				worker, false, -1, undefined, time(i), scale, undefined, undefined, images[gridCargo]);
		},
	};
}

function gpuWorker(): Entry {
	// A 900 ms inference gets the floor's worker stroke.
	const pace = windowPace([[0, 1270, 1270 * workMs / 900]]);
	const frames = span(pace.length(1270));
	const booking: Mark = { key: 1, pad: 0, at: 0, until: 900, decodeAt: 300, op: 'work',
		workerSlot: 0, text: 'Inference' };
	const single = new WorkerTrace(0, [booking], pace);
	const bank = new WorkerTrace(0, [
		booking, { ...booking, key: 2, at: 64, decodeAt: 280, until: 1140, workerSlot: 1 },
		{ ...booking, key: 3, version: 2, at: 220, decodeAt: 510, until: 1300, workerSlot: 2 },
	], pace);
	return {
		...label('gpu', 'GPU worker', 'Workers',
			'The queue and return have separate fiber collars below the coolant loop. Each tray closes its jaws for prefill and opens them after decode.', 'gpu-floor', flight),
		art: [gpuArt, cargoArt], width: 128, height: 132, frames,
		variants: ['One socket', 'Three live sockets and a lockout'],
		draw(c, images, frame, variant = 0) {
			prepareCargo(images[cargoArt]);
			const trace = variant ? bank : single;
			const t = frame ? pace.simulatedAt(at(frame - 1)) : -1;
			trace.seek(t);
			gpuFloor(c, images[gpuArt], 64, 92, variant ? 3 : 1, trace, t, frame ? at(frame - 1) : -1, false,
				variant ? 4 : 1, undefined, pace);
		},
	};
}

// The encoder's shoe takes 12 steps over the floor's worker stroke.
const encoderPhase = (i: number) => i ? Math.min(11, Math.floor(12 * stroke(i, workMs))) : 0;

const workerArt: Entry[] = [
	brokerStudy(),
	layers(label('celery', 'Celery worker', 'Workers', 'The standalone worker drives a press on a standard foundation.', 'task-machine', control),
		dispatchArt, span(workMs), i => [[foundationPlate, 0, 0, '/machines/foundation.png'],
			[machine(36 + (i ? Math.min(23, Math.floor(24 * stroke(i, workMs))) : 0)), 0, -32]]),
	strip(label('editions', 'Editions', 'Workers', 'The publication service stamps copies on a twin-bar press.', 'seal-press',
		campaign('mission-relay', 'Mission relay', 3)), sealArt, span(workMs), i => sealFrame(stroke(i, workMs), true, false, false, false)),
	filmWorker(),
	modelWorker(),
	layers(label('encoder', 'FFmpeg with S3', 'Workers', 'An encoder hands its finished model directly to the archive below.', 'encoder-floor', archive),
		encoderArt, span(workMs), i => [[encoder.body[2]], [encoder.locker[0]], [encoder.out[0]], [encoder.cap[0]], [encoder.drawer[0]],
			[encoder.shoe[encoderPhase(i)]], [encoder.transport[i ? encoderPhase(i) + 1 : 0]], [encoder.lip[0]],
			[encoder.ports[i ? 8 : 0]], [encoder.ports[1]], [encoder.ports[2]], [encoder.ports[3]]]),
	gpuWorker(),
	{
		...label('projector', 'Screening booth', 'Workers', 'The cassette lift seats a finished reel before the launch film begins.', 'screening-booth', screening),
		art: [boothArt, gridCargo], width: boothFrames[0][2], height: boothFrames[0][3], frames: span(boothStroke),
		draw(c, images, i) {
			const pose = boothPose(i ? at(i - 1) : undefined, false);
			paintBooth(c, images[boothArt], images[gridCargo], -boothFrames[0][4], -boothFrames[0][5], pose);
		},
	},
];

const motionSheet = (name: 'node-server') => machineSprite('app', 1, name).motionUrl;
const slots = rackLayout(4);
const blades = [
	['boot', 'Pod startup lamp', 'A newly occupied slot raises its amber lamp. The worker replaces it when ready.', campaign('launch-screenings', 'Launch screenings', 3)],
	['bootSupport', 'Reserved slot', 'An extension beside the startup lamp reserves space for a larger Pod.', launch],
	['web', 'Node.js Pod', 'Rollers raise a ticket for the moving scanner on each busy slot.', launch],
	['upgrade', 'Node.js update', 'A new application image for a rolling release.', launch],
	['head', 'Assembler Pod', 'A press occupies the lead slot of an assembly worker.', assembly],
	['support', 'Pod support', 'An extra slot reserved by a larger Pod.', assembly],
	['agent', 'OTel agent', 'A shared printer winds two spools. The amber beacon rises through its front hub during a restart.', campaign('launch-screenings', 'Launch screenings', 5)],
	['sidecar', 'OTel sidecar', 'A collector sharing a reservation with its application.', screening],
	['die', 'Editions Pod', 'A publication die competing for space with the public readers.', campaign('mission-relay', 'Mission relay', 3)],
] as const;
const bank = (owned: boolean): Entry => ({
	...label(owned ? 'hardware' : 'rentals', owned ? 'Owned hosts' : 'Rented hosts', 'Infrastructure',
		'Each live contact represents capacity available to the fleet.', 'host-bank', fleet),
	art: [hostBankArt], width: 96, height: 146, frames: 11,
	draw(c, images, i) {
		drawHostBank(c, images[hostBankArt], 48, 154, 3, 0, 0, i ? at(i - 1) : -1, owned, false);
	},
});

function controllerStudy(): Entry {
	const motor = machineSprite('app', 1, 'kube-service').motionUrl;
	const camera = new WorkshopCamera({ w: 216, h: 240 });
	const base = { u: 0, v: 0, z: 0, pad: 0, tiles: 4 };
	const anchor = camera.anchor(base);
	const row = fixedStamps(camera, base, { units: 1, base: 1, maximum: 4 })!;
	const idle = 6 * idleHold;
	return {
		...label('controller', 'Pod controller', 'Compute', 'The rear motor requests Pods. The dies on the front row show requests, pending placements and ready copies.', 'pod-gauge', launch),
		// Pending for one idle turn of the motor, one working turn while issuing, then ready.
		art: [platformArt, motor], width: 216, height: 192, frames: idle + workFrames + idle,
		draw(c, images, i) {
			const issuing = i >= idle && i < idle + workFrames;
			stamp(c, images[platformArt], anchor.x, anchor.y, pressPlate);
			c.drawImage(images[motor], machineColumn(at(i), issuing) * 136, issuing ? 132 : 0, 136, 132,
				row.motor.x - 68, row.motor.y + motorMargin - 132, 136, 132);
			row.paint(c, { at: 0, desired: 2, ready: i >= idle + workFrames ? 2 : 1, starting: Number(issuing), pending: Number(i < idle), reason: '' });
		},
	};
}

const racks: Entry[] = [
	controllerStudy(),
	layers(label('rack', 'Kubernetes host', 'Compute', 'A host with four physical slots. Two readers and a sidecar share the rack.', 'pod-rack', launch),
		// The motor works on its 3-frame hold, the reader roller turns every 200 ms and the
		// sidecar prints on its 2-frame hold. 144 frames is one seamless loop of all three.
		podArt, 144, i => {
			const parts: Layer[] = [[[machineColumn(at(i), true) * 136, 132, 136, 132, -68, -132], 0, 16, motionSheet('node-server')], [pod.base[1], 0, -38]];
			for (const { dx, dy, elevation } of slots.mounts)
				if (elevation) parts.push([pod.riser[0], dx, dy + elevation - 38]);
			const cells = [pod.web[rotorPose(at(i), true)], pod.sidecar[1 + Math.floor(i / 2) % 8], pod.empty[0], pod.web[0]];
			for (const slot of slots.order) {
				const { dx, dy } = slots.mounts[slot];
				parts.push([cells[slot], dx, dy - 38]);
			}
			return parts;
		}),
	...blades.map(([id, name, text, play]): Entry => {
		const meta = label('pod-' + (id === 'bootSupport' ? 'boot-support' : id), name, 'Compute', text, 'pod-rack', play);
		// The startup lamp steps once per floor frame. Printers take one turn of the paper roll.
		const turn = elapsedFrames(paperTurn);
		if (id === 'agent') return strip(meta, podArt, pod.agentBoot.length + turn, i =>
			i < pod.agentBoot.length ? pod.agentBoot[i] : pod.agent[paper.pose(at(i - pod.agentBoot.length), false)]);
		if (id === 'sidecar') return strip(meta, podArt, 1 + turn, i => pod.sidecar[i ? paper.pose(at(i - 1), false) : 0]);
		if (id === 'head' || id === 'support' || id === 'die')
			return strip(meta, podArt, span(workMs), i => pod[id][i ? processorPose(stroke(i, workMs), false) : 0]);
		if (id !== 'web' && id !== 'upgrade') return strip(meta, podArt, pod[id].length, i => pod[id][i]);
		return {
			...meta, art: [podArt, gridCargo], width: 54, height: 68, frames: span(workMs),
			draw(c, images, i) {
				const t = stroke(i, workMs);
				stamp(c, images[podArt], 27, 68, pod[id][i ? rotorPose(at(i - 1), true) : 0]);
				if (i) paintTicket(c, images[podArt], images[gridCargo], 27, 28, t, ticketDepth(t), false);
			},
		};
	}),
	{
		...label('pod-video', 'Export Pod', 'Compute', 'The rear coil feeds strap while two guided jaws close on the raised carton.', 'pod-rack', screening),
		art: [podArt, cargoArt], width: 56, height: 74, frames: span(workMs),
		draw(c, images, i) {
			prepareCargo(images[cargoArt]);
			paintExportPod(c, images[podArt], 28, 74, i ? { key: 1 } : undefined, stroke(i, workMs), false, false);
		},
	},
	{
		...label('film-pod', 'FFmpeg film Pod', 'Compute', 'A pressure gate rides two rails above the film lift. The spools wind while the Pod renders.', 'pod-rack', screening),
		art: [podArt, gridCargo], width: 56, height: 80, frames: span(workMs),
		draw(c, images, i) {
			paintFilmPod(c, images[podArt], images[gridCargo], 28, 80, true, i ? { key: 1, product: 'rendered' } : undefined, stroke(i, workMs), false, false);
		},
	},
	layers(label('press', 'Fleet Pod press', 'Compute', 'The paired heads work while a separate interlock signals placement.', 'pod-press', fleet),
		podPressArt, 13, i => [[press.base], [press.motion[i]], [press.signals.ready]]),
	bank(true), bank(false),
];

function logStudy(): Entry {
	const scale = { screenAt: (at: number) => at * 80, length: 1600 };
	const studies = ['pickup', 'skip', 'expire'].map(action => {
		const marks: Mark[] = [];
		for (let row = 0; row < 2; row++) {
			const version = row + 1, item = piece(2, 1, version);
			const log = { entry: version, slot: row, retained: version };
			marks.push({
				key: 1, version, pad: 1, at: 4 * row, op: 'write', text: 'Append',
				order: inspectOrder([item], [item]).order, log: { ...log, action: 'append' },
			});
			if (row === 0 && action !== 'expire') continue;
			if (action === 'pickup')
				marks.push({ key: 1, version, at: 12 + messageHopMs, departed: 12, from: 1, pad: 2,
					op: 'work', text: 'Copy', log: { ...log, action: 'pickup' } });
			else if (action === 'skip')
				marks.push({ key: 1, at: 12, pad: 2, op: 'work', text: 'Skip', log: { ...log, action: 'skip' } });
			else marks.push({ key: 1, at: 12, pad: 1, op: 'work', text: 'Expire', log: { ...log, action: 'expire' } });
		}
		return new LogTrace(marks, 1);
	});
	return {
		...label('log', 'Kafka log', 'Storage', 'A reader scans the paper and sends a copy. The red knife retracts expired paper. Amber arrows mark a skipped receipt still in the file.',
			'log-floor', tutorial('kits/indexes/1')),
		art: [logArt, fittingArt, partArt, gridCargo, cargoArt], width: 160, height: 144, frames: 49,
		variants: ['Copy nozzle v2', 'Skip edit', 'Expire both'],
		draw(c, images, frame, variant = 0) {
			prepareCargo(images[cargoArt]);
			const time = frame * animationFrameMs;
			const trace = studies[variant];
			trace.seek(time / 80);
			logFloor(c, images, 80, 113, trace, time / 80, time, scale, false);
		},
	};
}

// A read stroke, then a write stroke, each over the floor's storage stroke in four phases.
const driveStroke = span(storageMs) - 1;
function drivePose(i: number) {
	if (!i) return 0;
	const write = i > driveStroke;
	const phase = Math.min(3, Math.floor(4 * stroke(i - (write ? driveStroke : 0), storageMs)));
	return (write ? 5 : 1) + phase;
}
// One batch reaches the counter: the press makes its six steps, then holds the tally.
const stampFrames = span(batchMs) + cycle(300);
// The relay closes as the GET leaves, holds for both hops and drops back on the answer.
const relayClose = cycle(120) + 1, relayHold = cycle(2 * hopMs), relayRelease = cycle(135) + 1;
// Two RAM flags rise, a crash at frame 13 drops them, and PostgreSQL keeps its flags.
const flagRise = [at(4), at(8), at(14)], crash = at(13);
const printerReturnFrames = cycle(345) + 1;

const extras: Entry[] = [
	logStudy(),
	strip(label('drive', 'Shard disk', 'Storage', 'A disk head reads and writes its own range of addresses.', 'owner-floor', fifth),
		driveArt, 1 + 2 * driveStroke, i => [drivePose(i) * 36, 0, 36, 48, -18, -36]),
	{ ...layers(label('marker', 'Ownership marker', 'Storage', 'Marks the start of a range assigned to a disk.', 'ownership-floor', disks),
		'/machines/owner-map.png', 3, i => [[map.collar[i]], [map.marker[i]]]), labels: ['Cut', 'Active', 'Range start'] },
	{
		...label('stamp', 'Receipt counter', 'Storage', 'The paper feed and punch record batches of completed work.', 'stamp-reader', cinema),
		art: [stampReaderArt], width: 88, height: 72, frames: stampFrames,
		draw(c, images, i) {
			const p = stroke(i, batchMs);
			drawStampReader(c, images[stampReaderArt], 44, 48, p < 1 ? 2 : 3, !i ? 1 : p < 1 ? 2 + Math.min(5, Math.floor(p * 6)) : 8);
		},
	},
	{
		...label('reader', 'Reader impeller', 'Compute', 'The rotor turns while the optical bridge reads a raised address.', 'pod-rack', launch),
		art: [podArt, gridCargo], width: 68, height: 68, frames: span(workMs),
		draw(c, images, i) {
			const t = stroke(i, workMs);
			stamp(c, images[podArt], 34, 68, pod.reader[1]);
			stamp(c, images[podArt], 34, 68, pod.impeller[i ? rotorPose(at(i - 1)) : 0]);
			if (i) paintTicket(c, images[podArt], images[gridCargo], 46, 28, t, ticketDepth(t), false);
		},
	},
	layers(label('assembly', 'Assembly press', 'Compute', 'The open rack exposes the platen and the moving crosshead.', 'cluster-racks', assembly),
		podArt, span(workMs), i => [[pod.assemblyBed[1]], [pod.crosshead[i ? processorPose(stroke(i, workMs), false, 1) : 0]]]),
	{
		...label('sign', 'Tracking number', 'Infrastructure', 'The relay lifts on a status check. The upper display keeps the last received answer while the next check is in flight.', 'call-sign', campaign('control-room', 'A working tracking ID', 2)),
		art: [signArt], width: sign.base[2], height: sign.base[3], frames: relayClose + relayHold + relayRelease,
		variants: ['ID issued', 'Work in progress', 'Completed', 'Failed lookup'],
		draw(c, images, i, variant = 0) {
			const x = -sign.base[4], y = 16 - sign.base[5];
			instrument(c, images[signArt], x, y, 7, variant);
			const pull = i < relayClose ? closingRelay(at(i)) : i < relayClose + relayHold ? 1 : releasingRelay(at(i - relayClose - relayHold));
			drawSignRelay(c, images[signArt], x, y, pull);
		},
	},
	{
		...label('checkpoint', 'Checkpoint bank', 'Infrastructure', 'Each recorded check raises one flag. A worker crash drops the RAM flags. PostgreSQL keeps its recorded checks.', 'call-sign', campaign('control-room', 'A review interrupted', 4)),
		art: [checkArt], width: 76, height: 52, frames: 20, still: 12,
		variants: ['Worker RAM', 'PostgreSQL'],
		draw(c, images, i, variant = 0) {
			const durable = variant === 1;
			const x = durable ? -7 : 91;
			const art = images[checkArt];
			stamp(c, art, x, 27, checkBase(durable));
			const now = at(i);
			for (const pin of checkPins) {
				const rise = flagRise[pin];
				const lost = !durable && now >= crash;
				const lit = now >= rise && !lost;
				const changed = lost ? (rise < crash ? crash : undefined) : now >= rise ? rise : undefined;
				stamp(c, art, x, 27, checkFlag(durable, pin, lit, checkLift(lit, changed, now, identityPace, false)));
			}
		},
	},
	{ ...strip(label('collet', 'Worker collet', 'Infrastructure', 'The fixture moves a check between a local process and a worker.', 'worker-handoff', control),
		gaugeArt, 2, i => [(i ? 3 : 1) * 48, 0, 48, 52, -24, -34]), labels: ['Seated', 'Aimed at this side'] },
	{
		...label('quota', 'Provider quota', 'Infrastructure', 'Raised pistons count occupied provider slots. The striped flag winds back until a retry can start.', 'provider-gauge', campaign('control-room', 'The provider limit', 3)),
		art: [providerArt], width: 56, height: 48, frames: span(recoveryMs), still: 0,
		variants: ['One socket', 'Two sockets', 'Three sockets', 'Waiting at capacity', 'Waiting after release'],
		draw(c, images, i, variant = 0) {
			const limit = Math.min(3, variant + 1);
			// The retry flag winds back over the floor's crash hold; sockets fill and empty over it.
			const p = Math.max(0, stroke(i, recoveryMs));
			const used = variant === 3 ? 3 : variant === 4 ? 0 : Math.floor(limit * (1 - Math.abs(2 * p - 1)));
			const retry = variant >= 3 && p < 1 ? 1 - p : undefined;
			drawProvider(c, images[providerArt], -24, 60, used, limit, retry);
		},
	},
	strip(label('teletype', 'Token printer', 'Infrastructure', 'The strip grows as tokens arrive. When the crew receives the completed answer, the feed rollers draw the same sheet down and leave its heading visible.', 'stream-printer', flight),
		teletypeArt, 17 + printerReturnFrames, i => i <= 16 ? printerFrame(i, 17) : printerFrame(17, 17, printerReturn(at(i - 17)))),
	...['GPU hardware', 'Host purchase', 'Pod toleration', 'Pod spreading', 'Autoscaling'].map((name, row) =>
		({ ...strip(label('policy-' + row, name, 'Infrastructure', 'A mechanical policy lever on the cluster deck.', 'pod-switches',
			row < 3 ? screening : launch), podSwitchArt, 2,
			i => [(i + (row === 4 ? 2 : 0)) * 48, 44 * Math.min(3, row), 48, 44, -24, -27]), labels: ['Off', 'On'] })),
];

const fixtures: Entry[] = [
	{
		...label('assembly-ram', 'Rocket assembly ram', 'Compute', 'Brings a cone and an engine together on the catalog bench.',
			'assembler', { href: '/campaign?chapter=product-catalog&goal=1&extra=1', label: 'Six rockets' }),
		art: [assemblerArt, modelArt], width: 90, height: 120, frames: span(workMs),
		draw(c, images, i) {
			assemble(c, images[assemblerArt], images[modelArt], 45, 131, 0, stroke(i, workMs), undefined, 'rocket');
		},
	},
	strip(label('sorter', 'Film queue pickup', 'Workers', 'RabbitMQ dispatches a camera job to a connected encoder.', 'broker-floor',
		{ href: '/workshops/eclipse-relay', label: 'Eclipse relay' }), '/machines/sorter.png', strokes,
		i => machine(i ? i - 1 : strokes - 1)),
	layers(label('receipt-rack', 'Receipt rack', 'Infrastructure', 'Indicators show which store supplied each item.', 'returns',
		tutorial('kits/celebrity/2')), returnArt, span(returnMs), i => {
			const pose: Layer[] = [[returns.frames[0][0]]];
			if (i) for (let n = 0; n < 3; n++) {
				const [x, y] = returns.sockets[n];
				pose.push([returns.frames[1 + n][Math.min(5, Math.floor(6 * stroke(i, returnMs)))], x, y]);
			}
			return pose;
		}),
	{ ...layers(label('inspection', 'Inspection case', 'Infrastructure', 'A drawer exposes the individual bays of an inspected order.', 'case', kit),
		caseArt, 4, i => {
			const pose: Layer[] = [[drawer.case]];
			for (let n = 0; n < i; n++) pose.push([drawer.primary, drawer.sockets[n][0]]);
			return pose;
		}), labels: ['Empty', 'One bay', 'Two bays', 'Three bays'] },
	{
		...label('sqlite', 'SQLite drawer', 'Storage', 'The rollers raise the stored part under the pen. During a write they lower it into the drawer and bring up the incoming part.', '../sqlite-mount', kit),
		art: [sqliteMountArt, kitCargoArt], width: 72, height: 76, frames: span(storageMs),
		variants: ['Read', 'Replace the row', 'Empty read'],
		draw(c, images, i, variant = 0) {
			prepareKitCargo(images[kitCargoArt]);
			const row = variant === 2 ? undefined : { key: 0, version: 1, kitPart: 1 };
			const incoming = variant === 1 ? { key: 0, version: 2, kitPart: 2 } : undefined;
			const progress = stroke(i, storageMs);
			drawSqliteMount(c, images[sqliteMountArt], 36, 53, row, progress, incoming);
		},
	},
	{ ...layers(label('lease', 'Writer lease', 'Storage', 'The key indicates which database may write. Red warns of overlapping leases.',
		'vault-register', campaign('two-launch-sites', 'Two launch sites')), registerArt, 3,
		i => [[vault.postgres, 0, 0, vaultArt], [vault.positions[0].lift, 0, 0, vaultArt], [driveFrame(false, false, 0, false), 0, 0, vaultArt],
			[vault.attachments[11], 0, 0, vaultArt], [registerFrame], [register.switch[i]]]), labels: ['No lease', 'Writing', 'Overlapping leases'] },
	{
		...label('switchbank', 'Switch bank', 'Modules', 'A physical selector for a fitted setting on the service floor.', 'floor', depot),
		art: ['/machines/pallet-switchbank.png'], variants: ['I', 'II', 'III', 'IV', 'V', 'VI'], width: 21, height: 23, frames: span(workMs),
		draw(c, images, i, variant = 0) {
			const [x, y, w, h] = switchbank[variant][i ? Math.min(5, Math.floor(6 * stroke(i, workMs))) : 0];
			c.drawImage(images['/machines/pallet-switchbank.png'], x, y, w, h, 0, 0, w, h);
		},
	},

];

export const works: Entry[] = [
	platform(),
	{
		...label('service-press', 'Service press', 'Compute', 'An unmarked press processes a single order. A red lamp indicates a refusal.', 'processor', fifth),
		art:[processorArt], width: 88, height: 100, frames: span(workMs),
		variants:['Service', 'Pressure release', 'Refusal'],
		draw(c, images, i, v=0) {
			const housing = processor;
			function stamp([u,v,w,h,x,y]: number[]) {
				c.drawImage(images[processorArt], u,v,w,h,44+x,80+y,w,h);
			}
			stamp(processor.racks[0]);
			if(v===1) stamp(housing.breathe);
			else if(v===2) stamp(housing.jam);
			else if(!i) stamp(housing.idle);
			else {
				const pose = Math.min(housing.work.length - 1, Math.floor(housing.work.length * stroke(i, workMs)));
				stamp(housing.work[pose]);
				stamp(processor.die[pose]);
			}
		},
	},

	...storage, ...network, ...workerArt, ...racks, ...extras, ...fixtures,
];
