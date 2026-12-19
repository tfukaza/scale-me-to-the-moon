import { clampPlacement, footprintOf, project, rimEdge, socketRadius } from '../../../factory/isometric';
import { gridMachine, footprintRadius, occupiedAt, tileSize, type Machine } from '../../../factory/topology';
import { buildingTiles } from '../workshop-deck';
import { expect, it } from 'vitest';
import { inspectOrder, piece, requestSlip } from '../../../game/resources/order';
import { DockTrace } from '../dock-trace';
import { runGrid, waitingIntake, type Grid, type Trace } from '../../../game/resources/module-grid';
import { geometry } from '../floor';
import { planDeck } from '../deck-plan';
import { roofClearance, sitePlan } from '../construction';
import { FlightTrace } from '../flight-trace';
import { AddressTrace } from '../address-trace';
import { dnsFrame } from '../dns-machine';
import { WanCircuit } from '../wan-floor';
import type { AddressLookup } from '../../../game/infrastructure/regions';
import { serviceChannel } from '../service-channel';
import { socketRise } from '../../../factory/floor-cable';
import { serviceDeckRise } from '../../../factory/deck-grid';
import { inspectionSpace } from '../../../factory/pixel-camera';
import { reverseTurn, turnBounds, turnOpenRoof, turnPoint, turnProjection, turnRims } from '../../../factory/board-orbit';
import { sorterCell } from '../../../factory/floor-conveyor';
import { sorterOpen, strokes } from '../../../factory/lunar-atlas.json';
import { GateTrace, gateRelease, releasedFiber } from '../gate-trace';
import { BrokerTrace, brokerRelease } from '../broker-trace';
import { StationView } from '../playback';
import { ReplayPace } from '../replay-pace';
import type { Mark } from '../types';
import { loom } from '../loom';
import { roofMount } from '../../../factory/open-roof';
import { defaultRoof, lookupGrid, resizeProgram } from '../../../game/resources/node-program';
import { conveyorPhase, gridCastings, kitFrame } from '../grid-floor';
import { serviceCoversJack, serviceInlet, serviceRow } from '../service-grid';
import { claimStaging, coupled, departureStaging, followStaging, gridDrives, gridMotion, intakeInlet, liftDepth, mergeTrays, packRack, packTrays, trainMotion, type Drive, type GridMotion } from '../grid-motion';
import type { ProgramTrace } from '../roof-program';
import { atOffset, placedAt, WorkshopCamera } from '../workshop-camera';
import { beam, illuminate } from '../../../shipyard/cable-run';
import { RailLoads } from '../../../factory/lunar-transit';
import { QueueLine, type Delivery } from '../../../game/resources/broker';
import { WorkerTrace } from '../worker-trace';
import { modelBedSink, modelIntakeShare, modelScanPhase } from '../task-machine';
import { gpuClearing } from '../gpu-floor';
import { fiber } from '../../fiber';
import { fabricPose } from '../fiber-switches';
import { messageHopMs } from '../../../game/traffic';
import { sqliteFooting } from '../../sqlite-mount';
import { drawEdge } from '../../edge';
import edgeAtlas from '../../edge.json';
import { prepareCargo } from '../../cargo';
import { forkPose } from '../../vault';
import type { Tray } from '../../yard';
import { drawProvider } from '../provider-gauge';
import { checkFlag, checkPinFrame, relayPull } from '../call-sign';
import { JobLog, JobTrack } from '../job-trace';
import { InferenceStream } from '../../../campaign/ai-workload';
import { printerAt, printerFrame } from '../stream-printer';
import { mysqlFloor } from '../mysql';
import mysqlAtlas from '../mysql.json';
import { MySQLTrace } from '../mysql-trace';
import { buildingCableRuns, fabricFloor } from '../../../factory/fabric-floor';
import { deckBounds, machineGrid, type Board } from '../../../factory/topology';
import { TrafficPlayback, type TrafficPainter } from '../../../factory/traffic-playback';
import type { TrafficLeg } from '../../../game/traffic';
import { LinkMotion, seatedJack } from '../../../factory/link-motion';
import { cableUnderpasses } from '../../../factory/cable-underpass';

const board = { w: 960, h: 560 };
const base = { u: 0, v: 0, z: 0, pad: 0, tiles: 4 };
const view = new WorkshopCamera(board);

it('moves the empty PostgreSQL fork between the receiver and the shelf within the reserved stroke', () => {
	const home = forkPose(-1, false, 0, false, true);
	for (const slot of [0, 1]) {
		const shelf = forkPose(slot, true, 0.875, false, true);
		const half = forkPose(slot, false, 0.0625, false, true);
		expect(forkPose(slot, false, 0, false, true).record).toEqual(home.record);
		expect(half.record).not.toEqual(home.record);
		expect(half.record).not.toEqual(shelf.record);
		expect(forkPose(slot, false, 0.125, false, true)).toEqual(shelf);
		expect(forkPose(slot, true, 0.9375, false, true)).toEqual(half);
		expect(forkPose(slot, true, 1, false, true).record).toEqual(home.record);
		expect(forkPose(slot, true, 1, false, true, true)).toEqual(shelf);
	}
});

it('fits a sleeve to the crossed pad wall and leaves terminating and grazing cables alone', () => {
	const center = project({ x: 96, y: 128 });
	const pad = { ...center, id: 'machine', halfWidth: 48, halfDepth: 64 };
	const path = [{ x: 0, y: 128 }, { x: 160, y: 128 }].map(project);
	const graze = [{ x: 0, y: 115 }, { x: 48, y: 115 }, { x: 48, y: 142 }, { x: 0, y: 142 }].map(project);
	expect(cableUnderpasses([pad], [
		{ from: 'a', to: 'machine', pts: path }, { from: 'a', to: 'b', pts: graze },
	]).size).toBe(0);
	const [right, left] = [144, 48].map(x => project({ x, y: 128 }));
	expect(cableUnderpasses([pad], [{ from: 'a', to: 'b', fabric: true, pts: path }]).get(pad.id))
		.toEqual({
			front: [{ x: Math.round(right.x), y: Math.round(right.y) - socketRise, face: 'right', size: 1 }],
			rear: [{ x: Math.round(left.x), y: Math.round(left.y) - socketRise, face: 'left', size: 1 }],
		});
	const pair = [128, 136].map(y => ({ from: 'a', to: 'b',
		pts: [{ x: 0, y }, { x: 160, y }].map(project) }));
	const grouped = cableUnderpasses([pad], pair).get(pad.id)!;
	expect(grouped.front.map(sleeve => sleeve.size)).toEqual([1]);
	expect(grouped.rear.map(sleeve => sleeve.size)).toEqual([1]);
});

it('joins only usable roof outlets and caps the unused return on a shared Call lift', () => {
	const grid: Grid = [
		{ kind: 'read', direction: 3, found: 0, miss: 0 }, null, null,
		{ kind: 'in', direction: 3 }, { kind: 'turn', direction: 1 }, null,
		{ kind: 'turn', direction: 1 }, { kind: 'turn', direction: 3 }, null,
	];
	const { outlets, cells } = gridCastings(grid, 3);
	expect(outlets).toEqual([
		{ index: 1, side: 1, connected: true },
		{ index: 3, side: 3, connected: true },
		{ index: 4, side: 1, connected: false },
		{ index: 6, side: 1, connected: false },
		{ index: 7, side: 3, connected: false },
	]);
	expect(cells[2].port).toBe('park');
	expect(cells[2].layers).toHaveLength(0);
});

it('advances the connected tread between pallets on the shared animation clock', () => {
	const chain: Grid = [
		{ kind: 'in', direction: 0 }, { kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 },
		{ kind: 'turn', direction: 0 }, null, null,
	];
	const { cells, belts } = gridCastings(chain, 3);
	const through = cells[1].controls.get('belt0')!;
	expect(through).toBe(cells[1].controls.get('belt2'));
	expect(belts.has(through)).toBe(true);
	expect(belts.has(cells[3].controls.get('belt0')!)).toBe(false);
	expect([0, 33.33, 100, 200, 300, 400].map(at => conveyorPhase(at, false))).toEqual([-1, 0, 1, 2, 3, 0]);
	expect(conveyorPhase(200, true)).toBe(-1);
});

it('shares a thick trunk only between panels while keeping each logical service circuit', () => {
	const plane = { x: 0, y: 0, width: 1280, height: 1024 };
	const floor: Board = {
		authorPrimary: true, replicaShare: 0, platforms: [plane], fabricWAN: [],
		nodes: [
			...Array.from({ length: 6 }, (_, i) => ({ id: 'app-' + i, label: 'App', x: 256, y: 128 + 128 * i, kind: 'app' as const, level: 1 })),
			{ id: 'db-a', label: 'Store', x: 912, y: 368, kind: 'primary', level: 1 },
			{ id: 'db-b', label: 'Store', x: 912, y: 560, kind: 'primary', level: 1 },
		],
		links: Array.from({ length: 6 }, (_, i) => [[`app-${i}`, 'db-a'], [`app-${i}`, 'db-b']] as Board['links']).flat(),
	};
	const links = structuredClone(floor.links);
	const nodes = new Map(machineGrid(floor).map(node => [node.id, node]));
	const plan = fabricFloor(floor, nodes, deckBounds(floor));
	expect(floor.links).toEqual(links);
	expect(plan.paths.size).toBe(12);
	const trunks = plan.physical.filter(path => path.fabric);
	const panels = new Set(plan.panels.map(panel => panel.id));
	expect(trunks).toHaveLength(1);
	expect(trunks[0].members).toHaveLength(12);
	expect(trunks[0].id.split('>').every(id => panels.has(id))).toBe(true);
	const flight = plan.flights.get('app-0>db-a')!;
	expect(flight.panelPasses.map(panel => panel.id)).toEqual(trunks[0].id.split('>'));
	for (const panel of flight.panelPasses) expect(flight.pts).toContainEqual(expect.objectContaining({ x: panel.x, y: panel.y }));
	expect(flight.panelPasses[0].fraction).toBeLessThan(flight.panelPasses[1].fraction);
	expect(plan.physical.filter(path => !path.fabric)).toHaveLength(8);
	const focus = buildingCableRuns('app-0', plan.paths.keys(), plan.physical);
	expect(focus.size).toBe(4); // Local lead, trunk, and the two store leads.
	expect(focus.has(trunks[0].id)).toBe(true);
	expect([...focus].some(id => id.includes('app-1'))).toBe(false);
	expect([...buildingCableRuns('db-a', ['app-0>db-a', 'db-a>app-1', 'app-0>db-ab'])])
		.toEqual(['app-0>db-a', 'db-a>app-1']);
});

it('draws one WAN crossing and uses its local receiving tails for remote service traffic', () => {
	const sites = [{ x: 0, y: 0, width: 512, height: 512 }, { x: 800, y: 0, width: 512, height: 512 }];
	const floor: Board = {
		authorPrimary: true, replicaShare: 0, platforms: sites, fabricWAN: ['wan'],
		nodes: [
			{ id: 'app', label: 'App', x: 128, y: 256, kind: 'app', level: 1 },
			{ id: 'uplink-a', label: 'WAN', x: 432, y: 208, kind: 'router', level: 1 },
			{ id: 'uplink-b', label: 'WAN', x: 880, y: 208, kind: 'router', level: 1 },
			{ id: 'db', label: 'Store', x: 1168, y: 272, kind: 'primary', level: 1 },
		],
		links: [['uplink-a', 'uplink-b', 'wan'], ['app', 'db', 'service']],
	};
	const nodes = new Map(machineGrid(floor).map(node => [node.id, node]));
	const plan = fabricFloor(floor, nodes, deckBounds(floor));
	const paths = new Map(plan.physical.map(path => [path.id, path]));
	expect(paths.size).toBe(3);
	expect(paths.get('uplink-a>uplink-b')?.members).toEqual(['uplink-a>uplink-b', 'app>db']);
	expect([...buildingCableRuns('uplink-a', plan.paths.keys(), plan.physical)].sort())
		.toEqual(['app>uplink-a', 'uplink-a>uplink-b']);
	const tails = plan.tails.get('app>db')!;
	expect(tails.outbound.pts).toEqual(paths.get('uplink-b>db')?.pts);
	expect(tails.returning.pts).toEqual(paths.get('app>uplink-a')?.pts);
});

it('keeps measured fiber light in flight and registers arrivals once at the receiving socket', () => {
	const id = 'app>db';
	const outgoing = { pts: [{ x: 100, y: 0 }, { x: 140, y: 0 }], length: 40,
		panelPasses: [{ x: 114, y: 0, id: 'east', fraction: .35 }] };
	const returning = { pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }], length: 40,
		panelPasses: [{ x: 12, y: 0, id: 'west', fraction: .3 }] };
	const cable = { ...outgoing, id, down: false, tails: { outbound: outgoing, returning } };
	const read: TrafficLeg = { id: 1, kind: 'read', key: 1, cable: id, from: 'app', to: 'db',
		t0: 10, t1: 14, reply: false, lost: false };
	const lost = { ...read, id: 2, t0: 20, t1: 24, lost: true };
	const reply = { ...read, id: 3, kind: 'background' as const, t0: 32, t1: 36, reply: true };
	const short = { ...read, id: 4, t0: 42, t1: 44 };
	const playback = new TrafficPlayback();
	const flash = [] as [string, boolean, number][];
	const arrivals = [] as [string, boolean, number][];
	const panels: string[] = [];
	const painter: TrafficPainter = {
		arrived(path, style, reverse) {
			arrivals.push([style, reverse, path.pts[reverse ? 0 : path.pts.length - 1].x]);
		},
		passed(panel) { panels.push(panel.id); },
		flash(points, count, style, reverse) { flash.push([style, reverse, points[reverse ? 0 : count - 1].x]); },
		streak() { throw new Error('Measured routes should have no activity wash'); },
		dot() {}, more() {},
	};
	const traffic = { legs: [read, lost, reply, short], stays: [], now: 500 };
	const paint = (playhead: number, previous: number) =>
		playback.paint({ routes: [cable], nodes: [], traffic, playhead, previous, scale: 1, realNow: playhead, pulseDuration: 0 }, painter);
	paint(12, 0);
	expect(arrivals).toEqual([]);
	expect(panels).toEqual(['east']);
	paint(26, 12);
	paint(34, 26);
	paint(40, 34);
	paint(41, 40);
	paint(46, 41);
	paint(500, 0);
	expect(flash).toEqual([['address', false, 120], ['background', true, 20]]);
	expect(arrivals).toEqual([['address', false, 140], ['background', true, 0], ['address', false, 140]]);
	expect(panels).toEqual(['east', 'west', 'east']);
});

it('seats front jacks with their owning wall as a cable is built, moved, and removed', () => {
	const motion = new LinkMotion();
	const cable = { id: 'server>panel', pts: [{ x: 0, y: 0 }, { x: 240, y: 140 }], length: 380, down: false, mismatch: '' };
	const routes = [cable];
	motion.update([], 0, 0, false, true);
	motion.update(routes, 10, 10, false, true);
	const send = motion.frontJacks.get('server')![0];
	const receive = motion.rearJacks[0];
	expect(send.point).toEqual({ x: 0, y: -socketRise });
	expect(receive.owner).toBe('panel');
	expect(seatedJack(send)).toBe(false);
	motion.update(routes, 115, 115, false, true);
	expect(seatedJack(send)).toBe(true);
	expect(seatedJack(receive)).toBe(false);
	motion.update(routes, 500, 500, false, true);
	expect(seatedJack(receive)).toBe(true);
	const moved = { ...cable, pts: [{ x: 240, y: 140 }, { x: 0, y: 0 }] };
	motion.update([moved], 510, 510, false, true);
	expect(motion.frontJacks.has('server')).toBe(false);
	const nearer = motion.frontJacks.get('panel')![0];
	expect(nearer.point).toEqual({ x: 0, y: -socketRise });
	expect(seatedJack(nearer)).toBe(true);
	// A packed lead can turn before it has cleared the wall. The installed
	// face still owns the jack, regardless of the bearing of that first span.
	motion.update([{ ...moved, walls: ['left', 'top'] }], 515, 515, false, true);
	expect(motion.frontJacks.size).toBe(0);
	expect(motion.rearJacks.map(jack => jack.facing)).toEqual(['left', 'top']);
	motion.update([], 520, 520, true, true);
	expect(motion.frontJacks.size).toBe(0);
	expect(motion.rearJacks).toHaveLength(0);
});

it('moves the MySQL lift with its carton while a refused side ticket leaves the hold seated', () => {
	const art = {} as HTMLImageElement;
	prepareCargo({ naturalWidth: 0 } as HTMLImageElement);
	const [liftX, liftY] = mysqlAtlas.lift[0];
	const claim: Mark = { at: 100, until: 400, key: 1, pad: 2, op: 'work', text: 'Claim',
		stock: { row: 'A1', ticket: 'H1', buyer: 'Ada', action: 'hold', accepted: true, expiry: 1100, sold: false } };
	const refusal: Mark = { ...claim, at: 430, until: 650, key: 2,
		stock: { ...claim.stock!, buyer: 'Bo', ticket: 'H2', accepted: false } };
	const accepted: Mark = { ...refusal, stock: { ...refusal.stock!, accepted: true, expiry: 1500 } };
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const trace = new MySQLTrace(2, [claim, refusal], pace);
	let lift = 0, carton = 0, finish = 0;
	const pen = {
		save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
		drawImage(image: CanvasImageSource, sx: number, sy: number, _w: number, _h: number, _x: number, y: number) {
			if (image === art && sx === liftX && sy === liftY) lift = y;
			if (image !== art && sy === 224) { carton = y; finish = sx; }
		},
	} as unknown as CanvasRenderingContext2D;
	const sample = (t: number, visits = trace) => {
		visits.seek(t);
		mysqlFloor(pen, art, 100, 120, visits, false);
		return { lift, carton, finish };
	};
	const entering = sample(240), seated = sample(400);
	expect(entering.lift).toBeGreaterThan(seated.lift);
	expect(entering.lift - seated.lift).toBe(entering.carton - seated.carton);
	expect(sample(650)).toEqual(seated);
	const leaving = sample(1250);
	expect(leaving.lift).toBeGreaterThan(seated.lift);
	expect(leaving.lift - seated.lift).toBe(leaving.carton - seated.carton);
	expect(sample(650)).toEqual(seated);

	const overwritten = new MySQLTrace(2, [claim, accepted], pace);
	const sinking = sample(750, overwritten), rising = sample(890, overwritten);
	expect(sinking.finish).toBe(seated.finish);
	expect(rising.finish).not.toBe(seated.finish);
	expect(sinking.lift).toBe(rising.lift);
	expect(sinking.carton).toBe(rising.carton);
	expect(sample(650, overwritten)).toEqual(seated);
});

it('holds an unfinished print and takes up completed paper only after delivery', () => {
	const stream = new InferenceStream(0, 10, 40, 1000);
	const now = stream.lastReceived;
	const request = requestSlip(0, 'Read', 'Receipt', 'report/1');
	const partial = { key: 1, client: 0, count: stream.count, label: 'Report', request, stream };
	const delivery: Mark = { at: now, pad: 0, key: 1, op: 'reply', text: 'Delivered' };
	const complete = { ...partial, delivery };
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const extended = printerFrame(39, 40);
	const start = printerFrame(40, 40, 0), parked = printerFrame(40, 40, 1);
	expect(printerAt(partial, now + 500, pace, false)).toBe(extended);
	expect(printerAt(complete, now - 0.1, pace, false)).toBe(extended);
	expect(printerAt(complete, now, pace, false)).toBe(start);
	expect(printerAt(complete, now + 195, pace, false)).toBe(printerFrame(40, 40, 0.5));
	expect(printerAt(complete, now + 345, pace, false)).toBe(parked);
	expect(printerAt(complete, now, pace, true)).toBe(parked);
});

it('releases the tracking relay from the height actually reached by a short poll', () => {
	const read = requestSlip(100, 'Read', 'Receipt', 'review/1');
	const log = new JobLog(1, read, 0);
	log.record({ kind: 'send', at: 100, pad: 0, observer: 0, text: 'Checking ID' });
	log.record({ kind: 'received', at: 120, pad: 0, observer: 0, text: 'Missing',
		mark: { at: 120, pad: 0, key: 1, op: 'drop', text: 'Missing', request: read } });
	const track = new JobTrack(log, 0);
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const lift = (t: number, reduced = false) => relayPull(track.at(t)!, t, pace, reduced);
	expect(lift(119.9999)).toBeCloseTo(lift(120), 5);
	expect(lift(120)).toBeLessThan(0.5);
	expect(lift(200)).toBeLessThan(lift(120));
	expect(lift(255)).toBe(0);
	expect(lift(115, true)).toBe(1);
	expect(lift(120, true)).toBe(0);
});

it('samples checkpoint flags independently from the last recorded change to each check', () => {
	const log = new JobLog(1, requestSlip(0, 'Read', 'Receipt', 'review/1'), 0);
	log.record({ kind: 'checkpoint', at: 200, pad: 1, text: 'First recorded check', stamps: 1 });
	log.record({ kind: 'checkpoint', at: 380, pad: 1, text: 'Second recorded check', stamps: 3 });
	log.record({ kind: 'stop', at: 560, pad: 1, text: 'Lost both checks', stamps: 0 });
	const track = new JobTrack(log, 0);
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const sample = (pin: number, now: number, reduced = false) =>
		checkPinFrame(false, track, track.at(now)?.stamps ?? 0, pin, now, pace, reduced);
	expect(sample(0, 380)).toBe(checkFlag(false, 0, true, 1));
	expect(sample(1, 380)).toBe(checkFlag(false, 1, true, 0));
	for (const pin of [0, 1]) {
		expect(sample(pin, 560)).toBe(checkFlag(false, pin, false, 1));
		expect(sample(pin, 560, true)).toBe(checkFlag(false, pin, false, 0));
		expect(sample(pin, 680)).toBe(checkFlag(false, pin, false, 0));
		expect(sample(pin, 559)).toBe(checkFlag(false, pin, true, 1));
	}
});

it('keeps the provider retry flag in place when the last occupied slot releases', () => {
	const art = {} as HTMLImageElement;
	const frames: { x: number; y: number }[] = [];
	const pen = {
		drawImage(_image: CanvasImageSource, x: number, y: number) { frames.push({ x, y }); },
	} as unknown as CanvasRenderingContext2D;
	const sample = (active: number, retry?: number) => {
		frames.length = 0;
		drawProvider(pen, art, 80, 80, active, 3, retry);
		return frames.slice();
	};
	const full = sample(3, 0.5), released = sample(0, 0.5);
	expect(full[0]).not.toEqual(released[0]);
	expect(full[1]).toEqual(released[1]);
	expect(sample(0, 0.25)[1].x).toBeLessThan(released[1].x);
	expect(sample(0)).toEqual([released[0]]);
});

it('moves the cache lift and the visible tray target together through a reversible stroke', () => {
	const art = {} as HTMLImageElement;
	prepareCargo({ naturalWidth: 0 } as HTMLImageElement);
	const [sx, sy] = edgeAtlas.lift[0];
	let bed: number | undefined;
	let target: number | undefined;
	const pen = {
		save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
		drawImage(image: CanvasImageSource, ...args: number[]) {
			if (image === art && args[0] === sx && args[1] === sy) bed = args[5];
		},
	} as unknown as CanvasRenderingContext2D;
	const ticket: Tray = { order: { key: 2, version: 0, at: 0, limit: 3 }, id: 0,
		side: 0, stage: 'service', start: 0, end: 1, actual: 0, reason: '', turn: 0,
		queued: 0, fetched: false, dispatched: 0, landing: 0 };
	function sample(progress: number) {
		bed = target = undefined;
		drawEdge(pen, art, 150, 150, [], ticket, progress, false, 0, false, false,
			(_ticket, _x, y) => { target = y; });
		return { bed, target };
	}
	const low = sample(0.02);
	const rising = sample(0.18);
	const seated = sample(0.5);
	expect(low.target).toBeUndefined();
	expect(rising.target!).toBeGreaterThan(seated.target!);
	expect(rising.bed! - seated.bed!).toBe(rising.target! - seated.target!);
	expect(sample(0.82)).toEqual(rising);
	expect(sample(0.18)).toEqual(rising);
});

it('keeps the SQLite drawer flush to the roof and on the deck lattice at odd and even sizes', () => {
	for (const [tiles, depth] of [[3, 4], [4, 3], [5, 5], [4, 4]]) {
		const roof = { ...view.foundation({ x: 480, y: 280 }, tiles, depth), pad: 1, tiles, depth };
		const drawer = sqliteFooting(roof);
		expect(drawer.u - 0.5).toBe(roof.u + tiles / 2);
		expect(Number.isInteger(drawer.u - 0.5)).toBe(true);
		expect(Number.isInteger(drawer.v - 0.5)).toBe(true);
		expect(drawer.v + 0.5).toBeLessThanOrEqual(roof.v + depth / 2);
		expect(drawer.v - 0.5).toBeGreaterThanOrEqual(roof.v - depth / 2);
	}
});

it('opens a Fabric panel at the join in both directions of an asymmetric measured hop', () => {
	const trunk = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
	const branch = [{ x: 130, y: 0 }, { x: 400, y: 0 }];
	const line = fiber({} as CanvasRenderingContext2D, {}, '', { pts: branch, mounts: branch }, false,
		{ path: { pts: trunk, mounts: trunk }, first: true });
	const pose = (fraction: number, reverse = false, reduced = false) =>
		fabricPose(line.panelDistance(messageHopMs * fraction, reverse), reduced);
	expect(pose(0)).toBe(0);
	expect(pose(0.23)).toBe(1);
	expect(pose(0.23, false, true)).toBe(3);
	expect(pose(115 / 400)).toBe(3);
	expect(pose(115 / 400, true)).toBe(0);
	expect(pose(284 / 400, true)).toBe(3);
	expect(pose(1, true)).toBe(0);
});

it('keeps the WAN contacts isolated through overlapping cuts and clears the path for measured traffic', () => {
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const cut = { op: 'work', pad: 4, cutFrom: 1, key: 0, at: 10, until: 300, text: 'Link cut' } as const;
	const traffic = new FlightTrace([cut, { ...cut, cutFrom: 2, at: 280, until: 500 },
		{ ...cut, pad: 5, at: 0, until: 1000 },
		{ op: 'read', key: 1, from: 4, pad: 2, departed: 540, at: 580, text: 'First restored crossing' }], pace);
	const circuit = new WanCircuit(4, true, traffic);
	circuit.seek(9, pace, false);
	expect(circuit).toMatchObject({ mode: 'ready', gap: 0 });
	circuit.seek(55, pace, false);
	const opening = circuit.gap;
	expect(circuit.mode).toBe('fault');
	expect(opening).toBeGreaterThan(0);
	circuit.seek(301, pace, false);
	const fullyOpen = circuit.gap;
	expect(circuit.mode).toBe('fault');
	expect(fullyOpen).toBeGreaterThan(opening);
	circuit.seek(500, pace, false);
	expect(circuit).toMatchObject({ mode: 'ready', gap: fullyOpen });
	circuit.seek(520, pace, false);
	expect(circuit.gap).toBe(fullyOpen / 2);
	circuit.seek(540, pace, false);
	expect(circuit).toMatchObject({ mode: 'ready', gap: 0 });
	circuit.seek(581, pace, false);
	expect(circuit.gap).toBe(0);
	circuit.seek(55, pace, true);
	expect(circuit).toMatchObject({ mode: 'fault', gap: fullyOpen });
});

it('holds the resolver at the contact for the fresh lookup driving its stroke', () => {
	const scale = { screenAt: (at: number) => at, simulatedAt: (at: number) => at };
	const west: AddressLookup = { service: 'parts', cohort: 1, at: 10, address: 'West', cached: false,
		issued: 10, expires: 490, admitted: true };
	const noAnswer = { ...west, at: 20, cohort: 2, address: undefined, admitted: false };
	const cached = { ...west, at: 30, cached: true, admitted: false };
	const east = { ...west, at: 500, address: 'East', issued: 500, expires: 980 };
	const trace = new AddressTrace({ client: 0, server: 3, lookups: [west, noAnswer, cached, east],
		sites: new Map([['East', 2], ['West', 1]]), outcomes: new Map() }, scale, new FlightTrace([], scale));

	const left = dnsFrame(trace.resolver(230, true));
	expect(trace.resolver(230, false)).toEqual({ pulse: 0.5, bearing: -1, blocked: false });
	expect(dnsFrame(trace.resolver(285, false))).toBe(left);
	expect(trace.resolver(230, false, true)).toMatchObject({ pulse: 0, blocked: false });
	expect(trace.resolver(450, true)).toEqual({ pulse: 0, bearing: 0, blocked: true });
	const right = dnsFrame(trace.resolver(501, true));
	expect(trace.resolver(501, true)).toEqual({ pulse: 0.5, bearing: 1, blocked: false });
	expect(right).not.toEqual(left);
	expect(dnsFrame(trace.resolver(230, true))).toBe(left);
});

it('hands a gate load to its recorded fiber within the same crossing', () => {
	const decision: Mark = { at: 8, pad: 1, from: 0, key: 3, text: 'Route', op: 'work', gate: 'forward' };
	const outgoing: Mark = { at: 12, departed: 8, pad: 2, from: 1, key: 3, text: 'Forward', op: 'work' };
	const gate = new GateTrace(1, [decision, outgoing]);
	const release = decision.at + (outgoing.at - decision.at) * gateRelease;

	expect(gate.hasLead(outgoing)).toBe(true);
	gate.seek(release - 0.01);
	expect(gate.visible[0]?.mark).toBe(decision);
	gate.seek(release);
	expect(gate.visible[0]).toBeUndefined();
	expect(gate.indicators).toEqual([2, 0]);
	gate.seek(outgoing.at);
	expect(gate.indicators).toEqual([0, 0]);
	expect(releasedFiber(gateRelease)).toBe(0);
	expect(releasedFiber(1)).toBe(1);

	const cutAt = 9;
	const cut = { ...outgoing, cutAt };
	const interrupted = new GateTrace(1, [decision, cut]);
	interrupted.seek(cutAt);
	expect(interrupted.visible[0]).toBeUndefined();
	expect(interrupted.indicators).toEqual([0, 0]);
	expect(releasedFiber((cutAt - decision.at) / (outgoing.at - decision.at))).toBeLessThan(0);
	interrupted.seek(cutAt - 0.01);
	expect(interrupted.visible[0]?.end).toBe(release);
	const severedFlight = new GateTrace(1, [decision, { ...outgoing, cutAt: 10.5 }]);
	severedFlight.seek(10.2);
	expect(severedFlight.visible[0]).toBeUndefined();
	expect(severedFlight.indicators).toEqual([2, 0]);
	severedFlight.seek(10.5);
	expect(severedFlight.indicators).toEqual([0, 0]);
	const reply = { ...decision, gate: 'return', op: 'reply', from: 2 } as const;
	const back = new GateTrace(1, [reply, { ...outgoing, op: 'reply', pad: 0 }]);
	back.seek(release);
	expect(back.visible[0]).toBeUndefined();
	expect(back.indicators).toEqual([3, 0]);
});

it('orders moving cargo and its contacts by the current rail position through a turn and a lift', () => {
	const line = new QueueLine();
	line.parallelPickup = true;
	const jobs: Delivery[] = Array.from({ length: 6 }, (_, id) => ({
		id, key: id, state: 'waiting', kind: 'waiting', attempts: 0, eligible: 0,
	}));
	line.sample(0, Infinity, jobs);
	const loads = new RailLoads();
	function sample(now: number) {
		const feet: { id: number; x: number; y: number }[] = [];
		const hits: typeof feet = [];
		loads.draw(feet, (out, _kind, x, y, _phase, sink, job) => {
			out.push({ id: job.id, x, y });
			return Math.round(2 * sink);
		}, line, 0, 0, now, false, 1, (id, x, y) => hits.push({ id, x, y }));
		return { feet, hits };
	}
	const lift = sample(225);
	expect(lift.hits).toEqual([{ ...lift.feet[0], y: lift.feet[0].y + 8 }]);
	const entering = sample(360);
	expect(entering.feet.at(-1)?.id).toBe(0);
	for (const t of [360, 480, 600, 760, 1000]) {
		const { feet } = sample(t);
		expect(feet).toEqual([...feet].sort((a, b) => a.y - b.y));
	}
	const settled = sample(1000);
	expect(settled.feet).toHaveLength(6);
	expect(settled.hits).toEqual(settled.feet);
	expect(sample(360)).toEqual(entering);
});

it('continues a rolling carrier into its measured fiber and keeps hidden pickups inside the broker', () => {
	const queued: Mark = { at: 0, pad: 1, key: 3, deliveryId: 3, text: 'Queued', op: 'wait' };
	const sent: Mark = { at: 644, departed: 640, pad: 2, from: 1, key: 3, deliveryId: 3, text: 'Assigned', op: 'work' };
	const hidden = { ...sent, at: 654, departed: 650, key: 4, deliveryId: 4 };
	const direct = { ...sent, at: 664, departed: 660, key: 5, deliveryId: 5 };
	const broker = new BrokerTrace(1, [queued, sent, hidden, direct,
		{ ...queued, at: 620, key: 4, deliveryId: 4 }, { ...queued, at: 660, key: 5, deliveryId: 5 }]);
	const loads = new RailLoads();
	function sample(time: number, reduced = false) {
		broker.seek(time);
		const visible: { id: number; x: number; y: number }[] = [];
		loads.draw(visible, (poses, _kind, x, y, _phase, _sink, job) => { poses.push({ id: job.id, x, y }); },
			broker.lines[0], 0, 0, time, reduced, 1, undefined, broker.releaseAt[0], broker.pickupStarts[0]);
		return visible;
	}
	const handoff = 640 + (sent.at - 640) * brokerRelease;
	const before = sample(639.999), pickup = sample(640), airborne = sample(640.5);
	expect(before[0]?.id).toBe(3);
	expect(pickup).toEqual(before);
	expect(airborne[0]?.id).toBe(3);
	expect(airborne[0]?.y).toBeLessThan(pickup[0].y);
	expect(broker.hasLead(sent)).toBe(true);
	expect(sorterCell(broker, 640, false, 1, broker.releaseAt[0])).toBe(strokes);
	expect(sorterCell(broker, handoff, false, 1, broker.releaseAt[0])).toBe(strokes + sorterOpen - 1);
	expect(sorterCell(broker, handoff, true, 1, broker.releaseAt[0])).toBe(-1);
	expect(releasedFiber((handoff - 640) / 4, brokerRelease)).toBeCloseTo(0);
	expect(sample(handoff)).toEqual([]);
	const parked = sample(639.999, true).find(load => load.id === 3);
	expect(sample(640.5, true).find(load => load.id === 3)).toEqual(parked);
	expect(sample(handoff, true).some(load => load.id === 3)).toBe(false);
	expect(sample(650.5)).toEqual([]);
	expect(broker.hasLead(hidden)).toBe(false);
	expect(sample(660.5)).toEqual([]);
	expect(broker.hasLead(direct)).toBe(false);
	expect(sample(640.5)).toEqual(airborne);
});

it('exchanges a parked load only for an accepted pickup in its own bed', () => {
	const parts = [piece(0, 1)];
	const request = { ...requestSlip(0, 'Create', 'Package', 'Cone', parts), rendition: { media: 'model' } as const };
	const work: Mark = { key: 1, pad: 1, at: 0, until: 10, op: 'work', workerSlot: 0, text: '', inFlight: request };
	const neighbor: Mark = { ...work, at: 1, until: 50, workerSlot: 1, inFlight: { ...request } };
	const proof: Mark = { key: 1, pad: 1, at: 10, op: 'reply', request, text: '', slip: inspectOrder(parts, parts).slip };
	const refused: Mark = { ...work, at: 11, until: 12, stage: 'Blocked' };
	const next: Mark = { ...work, from: 2, departed: 14, at: 18, until: 42 };
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const worker = new WorkerTrace(1, [work, neighbor, proof, refused, next], pace);
	const sink = (slot: number) => modelBedSink(worker, slot, modelIntakeShare(worker.slots[slot], pace), false, pace);

	worker.seek(13);
	expect(worker.finished[0]).toBe(proof);
	expect(sink(0)).toBe(0);
	worker.seek(17);
	expect(sink(0)).toBeGreaterThan(0);
	expect(sink(1)).toBe(0);
	worker.seek(18);
	expect(worker.finished[0]).toBeUndefined();
	expect(worker.slots[0]).toBe(next);
	expect(modelScanPhase(worker, 0, modelIntakeShare(next, pace), false)).toBe(0);
	worker.seek(30);
	expect(sink(0)).toBe(0);
	worker.seek(13);
	expect(worker.finished[0]).toBe(proof);
	expect(sink(0)).toBe(0);
});

it('clears a finished stream socket before reuse and keeps a cutoff booking seated', () => {
	const first: Mark = { key: 1, pad: 1, at: 10, decodeAt: 30, until: 80, op: 'work', text: '', workerSlot: 0 };
	const next: Mark = { ...first, key: 2, at: 84, decodeAt: 87, until: 95, serviceEnd: 140 };
	const neighbor: Mark = { ...first, key: 3, until: 110, workerSlot: 1 };
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const worker = new WorkerTrace(1, [first, neighbor, next], pace);
	function clearAt(now: number, slot: number) {
		worker.seek(now);
		return gpuClearing(worker, worker.socketRelease(slot), now, pace);
	}
	expect(clearAt(79.9, 0)).toBe(-1);
	expect(clearAt(80, 0)).toBe(0);
	expect(clearAt(82, 0)).toBe(0.5);
	expect(clearAt(82, 1)).toBe(-1);
	expect(clearAt(84, 0)).toBe(-1);
	expect(clearAt(95, 0)).toBe(-1);
	expect(worker.slots[0]?.key).toBe(next.key);
	expect(clearAt(82, 0)).toBe(0.5);
});

it('keeps even and odd desk footprints on the same grid from preview through reload and cabling', () => {
	const deck = { x: 0, y: -110.5, width: 512, height: 512, base: 512 };
	const radius = footprintRadius('app', 'nodejs');
	const adjacent = footprintRadius('primary', 'postgresql');
	const target = clampPlacement({ x: 28, y: deck.y + 26 }, deck, radius);
	const server: Machine = { ...target, id: 'app', kind: 'app', label: '', art: 'nodejs', level: 1 };
	expect(buildingTiles({ kind: 'worker', name: '', equipment: 'nodejs' }) * tileSize).toBe(2 * radius);
	expect(target).toEqual({ x: radius, y: deck.y + radius });
	expect(gridMachine(server, deck)).toEqual(server);
	expect(socketRadius(server)).toBe(radius);
	const db = clampPlacement({ x: radius * 2 + adjacent, y: deck.y + adjacent }, deck, adjacent);
	expect(occupiedAt([server], db, undefined, adjacent)).toBe(false);
	expect(occupiedAt([server], { ...db, x: db.x - tileSize }, undefined, adjacent)).toBe(true);
});

it('seats mixed footprints on whole tiles and supports each cable bend across the aisle', () => {
	const bases = [[205, 170, 3, 3], [530, 339, 6, 4], [791, 155, 2, 2]].map(([x, y, tiles, depth], pad) => ({
		...view.foundation({ x, y }, tiles, depth), tiles, depth, pad,
	}));
	const bend = { u: -5, v: -6, z: 0 };
	const rows = planDeck(view, bases, [[view.pixel(bases[0]), view.pixel(bend), view.pixel(bases[2])]], board.w);
	for (const { u, v, tiles, depth } of bases) {
		expect(Number.isInteger(u - tiles / 2) && Number.isInteger(v - depth / 2)).toBe(true);
		for (let i = u - tiles / 2; i < u + tiles / 2; i++)
			for (let j = v - depth / 2; j < v + depth / 2; j++) expect(rows.get(i)?.has(j)).toBe(true);
	}
	expect(rows.get(bend.u)?.has(bend.v - 1)).toBe(true);
	expect(rows.get(bend.u)?.has(bend.v)).toBe(true);
});

it('keeps a gap between unconnected bays and adds steel only along the new cable', () => {
	const left = { ...base, v: -4, tiles: 2, depth: 2 };
	const right = { ...left, v: 4, pad: 1 };
	const rows = planDeck(view, [left, right], [], board.w);
	expect([...rows.get(0)!].sort((a, b) => a - b)).toEqual([-5, -4, 3, 4]);
	const wired = planDeck(view, [left, right], [[view.pixel(left), view.pixel(right)]], board.w);
	expect([...wired.get(0)!].sort((a, b) => a - b)).toEqual([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4]);
	expect(wired.get(1)).toBeUndefined();
});

it('ends spare deck tiles inside the camera while keeping the complete equipment footprint', () => {
	const narrow = new WorkshopCamera({ w: 480, h: 520 });
	const base = { pad: 0, u: 3, v: -3, z: 0, tiles: 2 };
	const rows = planDeck(narrow, [base], [], 480);
	for (const [u, tiles] of rows) {
		for (const v of tiles) {
			const { x } = narrow.pixel({ u, v, z: 0 });
			expect(x - 24).toBeGreaterThan(0);
			expect(x + 24).toBeLessThan(480);
		}
	}
	for (const u of [2, 3]) {
		expect(rows.get(u)?.has(-4)).toBe(true);
		expect(rows.get(u)?.has(-3)).toBe(true);
	}
});

it('projects simultaneous dispatches and out-of-order returns through the exact replay cursor', () => {
	const calls = Array.from({ length: 20 }, (_, key): Mark => ({
		at: 0, pad: 0, key, op: 'read', text: '', request: requestSlip(0, 'Read', 'Package', 'Nozzle'),
	}));
	const replies = calls.slice().reverse().map((call, i): Mark => ({
		...call, op: 'reply', from: 1, at: 10 + Math.floor(i / 2),
	}));
	const dock = new DockTrace([...calls, ...replies], 0);
	dock.seek(0, 6);
	expect(dock.pending).toHaveLength(7);
	dock.seek(0);
	expect(dock.pending).toHaveLength(calls.length);
	dock.seek(10, calls.length);
	expect(dock.pending.map(entry => entry.request)).toEqual(calls.slice(0, -1).map(call => call.request));
	expect(dock.pending.at(-1)?.request).toBe(calls.at(-2)?.request);
	dock.seek(20);
	expect(dock.pending).toHaveLength(0);
	dock.seek(10);
	expect(dock.pending).toHaveLength(18);
});

it('keeps a cut optical pulse on the same glass as an uninterrupted trip, including after rewind', () => {
	const path = [0, 1, 2, 3, 4];
	const feet = path.map(u => view.pixel({ u, v: 0, z: 0 }));
	const ports = new Uint8Array(path.length);
	const flight = { from: '0', to: '4', start: 10, end: 14, reply: false, id: 1 };
	const cut = { ...flight, lost: true, end: 12, due: 14 };
	const pulse = beam();
	illuminate(pulse, feet, ports, path, flight, 11, 0);
	const first = structuredClone(pulse.pixels);
	expect(first[pulse.front].x).toBe(feet[1].x);
	illuminate(pulse, feet, ports, path, cut, cut.end, 0);
	expect(pulse.pixels[pulse.front].x).toBe(feet[2].x);
	illuminate(pulse, feet, ports, path, cut, 11, 0);
	expect(pulse.pixels).toEqual(first);
});

it('keeps simultaneous Fabric pulses distinct and brings each core back to the centre of its branch', () => {
	const feet = [{ u: 0, v: 0 }, { u: 1, v: 0 }, { u: 2, v: 0 }, { u: 1, v: 1 }]
		.map(at => view.pixel({ ...at, z: 0 }));
	const ports = new Uint8Array(feet.length);
	const flight = { start: 10, end: 14 };
	const pulse = beam();
	const layer = (at: number, strand: number) => {
		illuminate(pulse, feet, ports, strand > 0 ? [0, 1, 2] : [0, 1, 3], flight, at, strand);
		return { ...pulse.pixels[pulse.front] };
	};
	expect(layer(11.5, 1).y - layer(11.5, -1).y).toBe(4);
	expect(layer(11.8, 1).y - layer(11.8, -1).y).toBe(2);
	expect(layer(12, 1).y).toBe(layer(12, -1).y);
	expect(layer(12, 1)).toMatchObject({ core: 'trunk' });
	const cords = new Map([[0, Array.from({ length: 28 }, (_, x) => ({ x, y: 0 }))]]);
	illuminate(pulse, feet, ports, [0, 1, 2], flight, 10.25, 1, 0, cords);
	expect(pulse.pixels[pulse.front]).toMatchObject({ y: -1, core: 'split' });
	illuminate(pulse, feet, ports, [0, 1, 3], flight, 10.25, -1, 0, cords);
	expect(pulse.pixels[pulse.front]).toMatchObject({ y: 1, core: 'split' });
	illuminate(pulse, feet, ports, [0, 1, 2], flight, 10.25, 0, 0, cords);
	expect(pulse.pixels[pulse.front]).toMatchObject({ y: 0, core: undefined });
});

it('keeps a command alarm, an ejected parcel and a broken wire independent during replay', () => {
	const parcel: Mark = { at: 10, pad: 1, op: 'drop', key: 4, text: '', from: 0 };
	const alarm: Mark = { ...parcel, at: 11, notice: 'command' };
	const wire: Mark = { ...parcel, at: 12, loss: { kind: 'link', at: 12, from: 0, to: 1 } };
	const marks = [parcel, alarm, wire];
	const pace = new ReplayPace({ duration: 50, marks });
	const station = new StationView('store', 1, 10, marks, pace);
	const traffic = new FlightTrace(marks, pace);
	station.seek(12);
	traffic.seek(12);
	expect(station.reject).toBe(parcel);
	expect(station.alarm).toBe(alarm);
	expect(traffic.legs.some(leg => leg.mark === alarm)).toBe(false);
	expect(traffic.losses).toHaveLength(1);
	station.seek(20);
	expect(station.reject).toBeUndefined();
	expect(station.alarm).toBe(alarm);
	station.seek(10);
	expect(station.reject).toBe(parcel);
	expect(station.alarm).toBeUndefined();
});

it('keeps a saved move, raised mount and inverse ray on the same deck', () => {
	const moved = placedAt(base, { x: -1, y: 1 });
	expect(view.anchor(moved)).toEqual({ x: 468, y: 303 });
	expect(view.feet(view.anchor(moved))).toEqual(moved);
	const roof = atOffset(moved, 0, 0, 176);
	expect(view.pixel(roof)).toEqual({ x: 468, y: 111 });
	expect(view.onPlane(view.project(roof), roof.z)).toEqual(roof);
});

it('snaps a fractional pivot only after composing its parent and local offsets', () => {
	const parent = atOffset(base, 0.01, 0, 0);
	const at = atOffset(parent, 0.01, 0, 0);
	const [sprite] = view.sprites([{ id: 7, at, pivot: { x: 0.2, y: -0.4 }, footprint: { width: 1, depth: 1 } }]);
	expect(sprite.foot.x).toBe(480);
	expect(sprite.anchor.x).toBe(481);
});

it('keeps cropped hit targets aligned at fractional display densities and after a resize', () => {
	const bounds = { left: 37.5, top: -81.25 };
	const at = atOffset(base, 0.5, 1, 32);
	for (const [width, height, dpr] of [[1360, 810, 1.25], [1011, 637, 1.5], [390, 844, 2.625], [430, 915, 2.625]]) {
		const { b, unit } = geometry(width, height, dpr, 3);
		const camera = new WorkshopCamera(b, unit);
		expect(unit * dpr).toBeCloseTo(Math.round(unit * dpr));
		expect(unit * dpr).toBeGreaterThanOrEqual(1);
		expect(b.w * unit).toBeLessThanOrEqual(width);
		expect(b.w * unit).toBeCloseTo(Math.round(b.w * unit));
		const { left, top } = camera.plate(at, 46);
		const point = camera.pick({ clientX: left + bounds.left, clientY: top + bounds.top }, bounds, at.z);
		expect(point.u).toBeCloseTo(at.u);
		expect(point.v).toBeCloseTo(at.v);
		const crop = camera.frameOffset(camera.anchor(at), [0, 0, 160, 160, -80, -110], 41, 17);
		expect((41 + crop.x) * dpr).toBeCloseTo((left - 80 * camera.unit) * dpr);
		expect((17 + crop.y) * dpr).toBeCloseTo((top - 110 * camera.unit) * dpr);
	}
});

it('terminates fiber on each wall of a rectangular host in the same world as its sockets', () => {
	const home = { ...base, u: -2 };
	const peers = [
		{ ...base, u: -8, pad: 1, tiles: 3 },
		{ ...base, v: -8, pad: 2, tiles: 3 },
	];
	const geometryAtSize = geometry(960, 700, 1, 3);
	const floor = { ...geometryAtSize, b: { ...geometryAtSize.b, ...board },
		positions: [home, ...peers].map(p => view.anchor(p)), tiles: [4, 3, 3] };
	const size = { width: 8, height: 4 };
	const fixed = sitePlan(floor, []);
	const scene = sitePlan(floor, [], size, [0]);
	const host = scene.bases[0];
	expect(roofClearance(fixed, [0], size)).toEqual('');
	expect(atOffset(host, -4, -2, 0)).toEqual(atOffset(fixed.bases[0], -2, -2, 0));
	for (const open of [undefined, host]) {
		const [left, top] = loom(board.w, board.h, scene.positions, [[0, 1], [2, 0]], new Set([0]),
			undefined, undefined, view, [], open, { footprints: scene.bases });
		expect(left[0]).toEqual(view.pixel(atOffset(host, -4, 0, 0)));
		expect(top.at(-1)).toEqual(view.pixel(atOffset(host, 0, -2, 0)));
	}
});

it('keeps both fixed worker contacts when an ordinary lead uses the same wall', () => {
	const scene = view.register([base, { ...base, pad: 1, u: -8, v: -2 },
		{ ...base, pad: 2, u: -8, v: 2 }, { ...base, pad: 3, u: -10, v: 1 }]);
	const other = { side: 'left', offset: tileSize } as const;
	for (const [queue, returned] of [[serviceInlet, other], [other, serviceInlet]]) {
		const fixedJacks = new Map([[0, [{ peer: 1, port: queue }, { peer: 2, port: returned }]]]);
		const [feed, reply, peer] = loom(board.w, board.h, scene.positions, [[1, 0], [0, 2], [0, 3]], new Set([0]),
			undefined, undefined, view, [], undefined, { fixedJacks });
		const intake = view.pixel(atOffset(base, -2, queue.offset / tileSize, 0));
		expect(feed.at(-1)).toEqual(intake);
		expect(feed.at(-2)!.x).toBeLessThan(intake.x);
		expect(reply[0]).toEqual(view.pixel(atOffset(base, -2, returned.offset / tileSize, 0)));
		expect(peer[0]).not.toEqual(intake);
		expect(peer[0]).not.toEqual(reply[0]);
	}
});

it('leaves a service receiver seat only where the edge has no casting', () => {
	// A lone service row sits toward the front. At the seam a jack
	// already touches that row even though its other cell is vacant.
	expect(serviceCoversJack('left', 0)).toBe(true);
	expect(serviceCoversJack('right', 0.5)).toBe(true);
	expect(serviceCoversJack('left', -0.5)).toBe(false);
	expect(serviceCoversJack('top', 0)).toBe(false);
	const worker = new WorkerTrace(0, []);
	expect(serviceCoversJack('top', 0, worker, 4)).toBe(true);
	expect(serviceCoversJack('bottom', 0, worker, 3)).toBe(true);
});

it('lights a service channel from the recorded Reply stroke until its fiber departure', () => {
	const marks: Mark[] = [
		{ op: 'work', pad: 0, key: 1, at: 104, until: 144, text: 'Process' },
		{ op: 'wait', pad: 1, from: 0, key: 1, at: 148, departed: 144, text: 'Enqueue' },
		{ op: 'wait', pad: 1, from: 0, key: 2, at: 152, departed: 148, text: 'Unrelated dispatch' },
		{ op: 'reply', pad: 0, from: 1, key: 1, at: 156, departed: 152, text: 'Receipt' },
	];
	const pace = { screenAt: (t: number) => t, simulatedAt: (t: number) => t };
	const traffic = new FlightTrace(marks, pace);
	const anchor = view.pixel(atOffset(base, 0, -2, 0));
	const channel = serviceChannel(view, base, anchor, 'top', marks, traffic, () => true);
	expect(channel.path[0]).toMatchObject(view.pixel(atOffset(base, 1.5, serviceRow, socketRise + serviceDeckRise)));
	expect(channel.path.at(-1)).toMatchObject(view.pixel(atOffset(base, 0, -2, socketRise)));
	expect(channel.dispatches.map(({ start, end }) => [start, end])).toEqual([[139, 144]]);
	expect(traffic.legs.map(({ start, end }) => [start, end])).toEqual([[144, 148], [148, 152], [152, 156]]);
});

it('seats two receiving fibers on separate visible contacts of an archive wall', () => {
	const camera = new WorkshopCamera({ w: 640, h: 420 });
	const bases = [180, 340, 520].map((x, pad) => ({
		...camera.foundation({ x, y: 160 }, 3), pad, tiles: 3,
	}));
	const scene = camera.register(bases);
	const routes = loom(640, 420, scene.positions, [[0, 2], [1, 2]], undefined, undefined, undefined,
		camera, [], undefined, { footprints: scene.bases, frontIntakes: new Set([2]) });
	const ends = routes.map(route => camera.onPlane(route.at(-1)!, 0));
	const archive = bases[2];
	for (const end of ends) expect(end.v).toBeCloseTo(archive.v + 1.5);
	expect(ends[0].u - ends[1].u).toBeCloseTo(2);
});

it('resolves the frontmost part of a long rail by overlap even when its center is farther away', () => {
	const rail = { id: 2, at: base, footprint: { width: 8, depth: 1, height: 40 } };
	const lip = { id: 1, at: atOffset(base, -2, 1.25, 0), footprint: { width: 1, depth: 1, height: 18 } };
	const cap = { id: 0, at: atOffset(lip.at, -0.1, -0.1, 18), footprint: lip.footprint };
	for (const parts of [[cap, lip, rail], [rail, lip, cap]]) {
		expect(view.sprites(parts).map(({ part }) => part.id)).toEqual([2, 1, 0]);
	}
});

it('orders overlapping pads before rounding and resolves exact ties by stable identity', () => {
	const other = { ...base, pad: 1 };
	for (const v of [-0.001, 0, 0.001]) {
		const neighbor = { ...other, v };
		const scene = view.register([neighbor, base]);
		expect(scene.positions[0]).toEqual(scene.positions[1]);
		expect(scene.order.at(-1)).toBe(v < 0 ? 0 : 1);
		expect(view.register([base, neighbor]).order).toEqual(scene.order);
	}
});

it('keeps the projected seats fixed when a resize moves the footprint center', () => {
	const grid = lookupGrid('primary');
	const before = roofMount(grid, 4)!;
	const crop = resizeProgram(grid, defaultRoof, { width: 3, height: 5 });
	if (typeof crop === 'number') throw new Error('The direct route fits');
	const after = roofMount(crop, 3)!;
	const from = { x: 128, y: 128 };
	const to = { x: from.x - tileSize / 2, y: from.y + tileSize / 2 };
	const anchor = (mount: typeof before, position: typeof from, index: number) => {
		const base = project(position), cell = mount.layout.centers[index];
		return { x: base.x + cell.x - mount.center.x, y: base.y + cell.y - mount.center.y };
	};
	expect(anchor(before, from, 0)).toEqual({
		x: project(from).x, y: project(from).y - 3 * before.layout.stride.y - serviceDeckRise,
	});
	expect(anchor(before, from, 5)).toEqual(anchor(after, to, 4));
	const node = { id: 'app', kind: 'app' as const, ...to, span: { width: 3 * tileSize, height: 5 * tileSize } };
	const box = footprintOf(node);
	const [top, bottom] = rimEdge(node.span.width / 2, 'right', node.span.height / 2);
	const base = project(node);
	expect(project({ x: box.right, y: box.top })).toEqual({ x: base.x + top.x, y: base.y + top.y });
	expect(project({ x: box.right, y: box.bottom })).toEqual({ x: base.x + bottom.x, y: base.y + bottom.y });
});

it('fits a roof above a bottom inspector and beside a side inspector', () => {
	const portrait = { left: 0, top: 140, width: 380, height: 550 };
	expect(inspectionSpace(portrait, { x: 35, y: 410 }, 278, 260)).toEqual({ ...portrait, height: 270 });
	const landscape = { left: 0, top: 65, width: 840, height: 235 };
	expect(inspectionSpace(landscape, { x: 530, y: 35 }, 278, 260)).toEqual({ ...landscape, width: 530 });
	expect(inspectionSpace(landscape, { x: 530, y: 320 }, 278, 260)).toEqual(landscape);
});

it('turns the deck, physical cable contacts and animated roof together', () => {
	const deck = { x: 32, y: 64, width: 128, height: 96 };
	expect(turnBounds(deck, 1)).toEqual({ x: -160, y: 32, width: 96, height: 128 });
	const mount = { x: 160, y: 96 };
	expect(turnProjection(project(mount), 1)).toEqual(project(turnPoint(mount, 1)));
	const rims = { app: { side: 'right', offset: 10 }, db: { side: 'top', offset: -8 } } as const;
	expect(turnRims(rims, 1)).toEqual({ app: { side: 'bottom', offset: -10 }, db: { side: 'right', offset: -8 } });
	expect(turnRims(turnRims(rims, 1), reverseTurn(1))).toEqual(rims);

	const grid: Grid = [{ kind: 'in', direction: 0 }, { kind: 'turn', direction: 1 }, null,
		null, { kind: 'reply', direction: 1 }, null];
	const traces: Trace[] = [{ id: 1, key: 'a', at: 4, end: 18,
		steps: [{ index: 0, port: 1, arrive: 4, start: 4, end: 18, out: 0 }] }];
	let selected = -1;
	const roof = turnOpenRoof({ host: 'app', grid, width: 3, traces, selected: 1, choose: index => { selected = index; } }, 1)!;
	expect(roof.width).toBe(2);
	expect(roof.grid[3]).toMatchObject({ kind: 'turn', direction: 2 });
	expect(roof.traces[0].steps[0]).toEqual({ index: 1, port: 3, arrive: 4, start: 4, end: 18, out: 1 });
	expect(roof.selected).toBe(3);
	roof.choose(3);
	expect(selected).toBe(1);
	expect(traces[0].steps[0]).toMatchObject({ index: 0, port: 1, out: 0 });
});

it('passes a half-tile pallet across the common edge of two adjacent tiles in every direction', () => {
	const stride = { x: 24, y: 14 };
	for (const [out, u, v] of [[0, 1, 0], [1, 0, 1], [2, -1, 0], [3, 0, -1]] as const) {
		const trace: Trace = { id: 1, key: 'a', at: 0, end: 24, steps: [
			{ index: 0, arrive: 4, start: 4, end: 12, out },
			{ index: 1, arrive: 12, start: 12, end: 20 },
		] };
		const centers = [view.pixel(base), view.pixel(atOffset(base, u, v, 0))];
		const seam = atOffset(base, u / 2, v / 2, 0);
		const left = view.pixel(atOffset(seam, -0.25, 0.25, 0));
		const top = view.pixel(atOffset(seam, -0.25, -0.25, 0));
		for (const t of [11.999, 12, 12.001]) {
			const p = gridMotion(trace, t, stride)!;
			const center = centers[p.index];
			expect(center.x + Math.round(p.x) - 12).toBe(left.x);
			expect(center.y + Math.round(p.y) - p.lift - 7).toBe(top.y);
		}
	}
});

it('starts both committed Splitter loads at the divider and reaches a booked inlet continuously', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [null, null, null, { kind: 'in', direction: 0 }, { kind: 'splitter', direction: 0 },
		{ kind: 'turn', direction: 0 }, null, { kind: 'turn', direction: 1 }, null];
	const divider = { index: 4, arrive: 7, start: 7, end: 15 };
	const parent: Trace = { id: 1, key: 'request', at: 0, end: 15, steps: [
		{ index: 3, arrive: 0, start: 0, end: 7, out: 0 }, divider,
	] };
	const branch = (out: 0 | 1, start: number): Trace => ({ id: out + 2, key: parent.key, at: divider.start, end: start + 12,
		steps: [{ ...divider, out }, { index: out === 0 ? 5 : 7, arrive: divider.end, start, end: start + 8 }] });
	expect(gridMotion(parent, divider.end - 0.001, stride, grid)).toMatchObject({ index: 4, x: 0, y: 0 });
	for (const [out, x] of [[0, -24], [1, 24]] as const) {
		const child = branch(out, 15);
		expect(gridMotion(child, 15, stride, grid)).toMatchObject({ x, y: -14, lift: 0 });
		expect(gridMotion(child, 17, stride, grid)).toMatchObject({ x: x / 2, y: -7 });
		expect(gridMotion(child, 19, stride, grid)).toMatchObject({ x: 0, y: 0 });
	}

	const waiting = branch(0, 20);
	const approachingSeam = gridMotion(waiting, 15.75, stride, grid)!;
	expect(approachingSeam.progress).toBeLessThan(0.5);
	expect(approachingSeam.staging).toMatchObject({ direction: 0, arrive: 15, start: 20 });
	for (const at of [17, 19.999, 20])
		expect(gridMotion(waiting, at, stride, grid)).toMatchObject({ x: -12, y: -7 });
	expect(gridMotion(waiting, 22, stride, grid)).toMatchObject({ x: -6, y: -3.5 });
	const brieflyWaiting = branch(0, 15.01);
	expect(gridMotion(brieflyWaiting, 15.01, stride, grid)!.x).toBeLessThan(-23.9);
	expect(gridMotion(brieflyWaiting, 17, stride, grid)).toMatchObject({ x: -12, y: -7 });

	const fitted = grid.with(7, { kind: 'merge', direction: 2 });
	const parked: ProgramTrace = { ...branch(1, 15), end: 15, parkedAtMerge: true,
		steps: [{ ...divider, out: 1 }, { index: 7, arrive: 15, start: 15, end: 15, merge: { lane: 0, received: 1, total: 2 } }] };
	expect(gridMotion(parked, 15, stride, fitted)).toMatchObject({ index: 7, x: 24, y: -14 });
	expect(gridMotion(parked, 19, stride, fitted)).toMatchObject({ index: 7, x: -6, y: 3.5 });
});

it('keeps the two live Pack inputs and the committed output on their physical path', () => {
	const stride = { x: 24, y: 14 };
	const first: ProgramTrace = { id: 1, key: 'x', initial: 'cone', at: 0, end: 10, parkedAtPack: true, steps: [
		{ index: 3, arrive: 0, start: 0, end: 10, out: 0 },
		{ index: 4, arrive: 10, start: 10, end: 10 },
	] };
	const last: Trace = { id: 2, key: 'x', initial: 'nozzle', at: 0, end: 12, steps: [
		{ index: 1, arrive: 0, start: 0, end: 12, out: 1 },
		{ index: 4, arrive: 12, start: 12, end: 12 },
	] };
	const merged: ProgramTrace = { id: 3, key: 'x', at: 12, end: 20, packInputs: [first, last],
		steps: [{ index: 4, arrive: 12, start: 12, end: 20 }] };
	expect(gridMotion(first, 11, stride)).toMatchObject({ index: 4, x: -12, y: -7, lift: 0, value: 'cone' });
	const collected: GridMotion[] = [];
	packTrays(merged, 12, stride, collected);
	expect(collected).toMatchObject([{ index: 4, x: -12, y: -7, lift: 0, value: 'cone' }]);
	expect(gridMotion(merged, 12, stride)).toMatchObject({ index: 4, x: 12, y: -7, lift: 0, value: 'nozzle' });
	expect(gridMotion(merged, 19.99, stride)).toMatchObject({ index: 4, x: 0, y: 0, lift: 0, value: 'nozzle' });
	const committed: ProgramTrace = { ...merged, end: 27, steps: [
		{ ...merged.steps[0], packed: 'rocket', out: 0 },
		{ index: 5, arrive: 20, start: 20, end: 27 },
	] };
	expect(gridMotion(committed, 20, stride)).toMatchObject({ index: 5, x: -24, y: -14, lift: 0, value: 'rocket' });
	expect(gridMotion(committed, 21, stride)!.x).toBeGreaterThan(-24);
	expect(gridMotion(committed, 24, stride)).toMatchObject({ index: 5, x: 0, y: 0, lift: 0, value: 'rocket' });
});

it('parks the Merge lanes separately and walks the joined payload into Pack through the measured approach', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [null, { kind: 'turn', direction: 1 }, null, { kind: 'turn', direction: 0 },
		{ kind: 'merge', direction: 0 }, { kind: 'pack', direction: 1 }, null, null, null];
	const first: ProgramTrace = { id: 1, key: 'x', initial: 'cone', at: 0, end: 10, parkedAtMerge: true, steps: [
		{ index: 3, arrive: 0, start: 0, end: 10, out: 0 },
		{ index: 4, arrive: 10, start: 10, end: 10, merge: { lane: 0, received: 1, total: 2 } },
	] };
	const last: ProgramTrace = { id: 2, key: 'x', initial: 'nozzle', at: 0, end: 12, mergeLane: 1, steps: [
		{ index: 1, arrive: 0, start: 0, end: 12, out: 1 },
	] };
	const joined: ProgramTrace = { id: 3, key: 'x', at: 12, end: 24, mergeInputs: [first, { ...last, steps: [
		...last.steps, { index: 4, arrive: 12, start: 12, end: 12, merge: { lane: 1, received: 2, total: 2 } },
	] }], steps: [
		{ index: 4, arrive: 12, start: 12, end: 12, out: 0, merge: { received: 2, total: 2 } },
		{ index: 5, arrive: 12, start: 16, end: 24 },
	] };
	const across = gridMotion(last, 11.999, stride, grid, 3)!;
	expect(across.index).toBe(4);
	expect(across.x).toBeCloseTo(-6);
	expect(across.y).toBeCloseTo(3.5);
	expect(gridMotion(first, 15, stride, grid)).toMatchObject({ index: 4, x: 6, y: -3.5, value: 'cone' });
	const tailAt = (trace: ProgramTrace, now: number, fitted = grid) => {
		const loads: GridMotion[] = [];
		mergeTrays(trace, now, stride, fitted, gridMotion(trace, now, stride, fitted), loads);
		return loads[0];
	};
	expect(tailAt(joined, 15)).toMatchObject({ index: 5, x: -18, y: -17.5, value: 'cone' });
	expect(gridMotion(joined, 15, stride, grid)).toMatchObject({ index: 5, x: -30, y: -10.5, value: 'nozzle' });
	const approaching = gridMotion(joined, 18.5, stride, grid)!;
	const following = tailAt(joined, 18.5);
	expect(approaching.x - following.x).toBeCloseTo(12);
	expect(approaching.y - following.y).toBeCloseTo(7);
	expect(tailAt(joined, 20)).toMatchObject({ index: 5, value: 'cone' });
	expect(tailAt(joined, 20).x).toBeGreaterThan(-12);
	expect(tailAt(joined, 22)).toBeUndefined();
	expect(gridMotion(joined, 22, stride, grid)).toMatchObject({ index: 5, x: 0, y: 0, value: 'nozzle' });

	const bend: Grid = [...grid.slice(0, 5), { kind: 'turn', direction: 1 }, null, null, { kind: 'pack', direction: 2 }];
	const routed: ProgramTrace = { ...joined, end: 25, steps: [joined.steps[0],
		{ index: 5, arrive: 12, start: 12, end: 16, out: 1 },
		{ index: 8, arrive: 16, start: 17, end: 25 },
	] };
	expect(tailAt(routed, 15.5, bend)).toMatchObject({ index: 5, value: 'cone' });
	expect(tailAt(routed, 15.5, bend).x).toBeLessThan(0);
	const onBend = tailAt(routed, 16, bend);
	expect(onBend).toMatchObject({ index: 5, value: 'cone' });
	expect(Math.hypot(onBend.x, onBend.y)).toBe(0);
	expect(gridMotion(routed, 16.5, stride, bend)).toMatchObject({ index: 8, x: 12, y: -7, value: 'nozzle' });
	expect(gridMotion(routed, 18, stride, bend)).toMatchObject({ index: 8, x: 6, y: -3.5, value: 'nozzle' });
	expect(tailAt(routed, 18, bend)).toMatchObject({ index: 5, x: -6, y: 3.5, value: 'cone' });
	expect(gridMotion(routed, 19, stride, bend)).toMatchObject({ index: 8, x: 0, y: 0, value: 'nozzle' });
	expect(tailAt(routed, 19, bend)).toMatchObject({ index: 8, x: 12, y: -7, value: 'cone' });
});

it('lowers a partial Pack carrier once seated and raises the filed sheet before the next booking', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'pack', direction: 0 }];
	const partial: Trace = { id: 1, key: 'plan', initial: 'plan', at: 0, end: 13, steps: [
		{ index: 0, arrive: 0, start: 0, end: 10, out: 0 },
		{ index: 1, arrive: 10, start: 10, end: 13, pack: { received: 1, total: 2, strokes: 0, products: [] } },
	] };
	const next: Trace = { id: 2, key: 'next', at: 13, end: 22,
		steps: [{ index: 1, arrive: 13, start: 14, end: 22 }] };
	const { sample: rack, filings } = packRack(1, [partial, next], grid);
	expect(filings).toEqual([{ start: 11, end: 14 }]);
	expect(gridMotion(partial, 10.5, stride, grid)?.filing).toBeUndefined();
	expect(gridMotion(partial, 11, stride, grid)).toMatchObject({ x: 0, y: 0, lift: 0, filing: 0 });
	expect(gridMotion(partial, 12, stride, grid)).toMatchObject({ x: 0, y: 0, lift: -liftDepth / 2, filing: 0.5 });
	expect(rack(12.99)).toEqual({ sheets: 0, drop: 0 });
	expect(gridMotion(partial, 13, stride, grid)).toBeUndefined();
	expect(rack(13)).toEqual({ sheets: 1, drop: 1 });
	expect(rack(13.5)).toEqual({ sheets: 1, drop: 0.5 });
	expect(rack(14)).toEqual({ sheets: 1, drop: 0 });
	expect(packRack(1, [partial, { ...next, steps: [{ ...next.steps[0], start: 13 }] }], grid).sample(13))
		.toEqual({ sheets: 1, drop: 0 });
});

it('keeps the carrier on the Pack die until the completed product can move', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'pack', direction: 0 }, { kind: 'reply', direction: 0 }];
	const press = { index: 0, arrive: 12, start: 12, end: 20 };
	const live: Trace = { id: 1, key: 'kit', initial: 'nozzle', at: 12, end: 20, steps: [press] };
	const booked: Trace = { ...live, end: 35, steps: [
		{ ...press, packed: 'page', out: 0 },
		{ index: 1, arrive: 20, start: 28, end: 35 },
	] };
	expect(gridMotion(live, 19.99, stride, grid)).toMatchObject({ index: 0, x: 0, y: 0 });
	expect(gridMotion(booked, 19.99, stride, grid)).toMatchObject({ index: 0, x: 0, y: 0 });
	expect(gridMotion(booked, 20, stride, grid)).toMatchObject({ index: 1, x: -24, y: -14, value: 'page' });
	expect(gridMotion(booked, 25, stride, grid)).toMatchObject({ index: 1, x: -12, y: -7 });
	expect(gridMotion(booked, 28, stride, grid)).toMatchObject({ index: 1, x: -12, y: -7 });
	expect(gridMotion(booked, 29, stride, grid)!.x).toBeGreaterThan(-12);
});

it('lowers a live tray on the reserved Send and Reply strokes before dispatch is recorded', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'in', direction: 0 }, { kind: 'read', direction: 0 }, { kind: 'reply', direction: 0 }];
	const send: Trace = { id: 1, key: 'x', at: 0, end: 18, steps: [
		{ index: 0, arrive: 0, start: 0, end: 8, out: 0 },
		{ index: 1, arrive: 8, start: 8, end: 18 },
	] };
	const earlier = gridDrives(send, 14, stride, grid);
	const later = gridDrives(send, 17, stride, grid);
	expect(earlier.pallet).toMatchObject({ index: 1, well: 'send' });
	expect(later.pallet!.lift).toBeLessThan(earlier.pallet!.lift);
	expect(later.drives.at(-1)).toMatchObject({ index: 1, part: 'send' });

	const reply: Trace = { ...send, steps: [send.steps[0], { ...send.steps[1], index: 2 }] };
	const exit = gridDrives(reply, 17, stride, grid);
	expect(exit.pallet).toMatchObject({ index: 2, well: 'out' });
	expect(exit.pallet!.lift).toBeLessThan(0);
	expect(exit.drives.at(-1)).toMatchObject({ index: 2, part: 'tool' });
	expect(gridMotion(reply, 18, stride, grid)).toBeUndefined();
});

it('clears the Reply well by departure whether delivery is known or still running', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 }];
	const live: Trace = { id: 1, key: 'pipe', initial: 'Purple', at: 0, end: 18, steps: [
		{ index: 0, arrive: 0, start: 0, end: 11, out: 0 },
		{ index: 1, arrive: 11, start: 11, end: 18 },
	] };
	const recorded = { ...live, end: 22 };
	for (const trace of [live, recorded]) {
		const before = gridDrives(trace, 17.5, stride, grid);
		expect(before.pallet).toMatchObject({ index: 1, well: 'out' });
		expect(before.pallet!.lift).toBeLessThan(-30);
		expect(gridDrives(trace, 18, stride, grid).pallet).toBeUndefined();
	}
	expect(gridDrives(recorded, 20, stride, grid).drives).toEqual([{ index: 1, part: 'tool', pose: 3 }]);
	expect(gridDrives(recorded, 21.5, stride, grid).drives).toEqual([{ index: 1, part: 'tool', pose: 1 }]);
	expect(gridDrives(recorded, 22, stride, grid).drives).toEqual([]);
});

it('holds booked roof work at one inlet contact and releases it from that same seam', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'query', direction: 0 }, { kind: 'in', direction: 3 }];
	const ticket = (id: number, arrive: number, start: number): Trace => ({ id, key: String(id), initial: 'cone', at: 0,
		end: start + 8, steps: [
			{ index: 0, arrive: 0, start: 0, end: arrive, out: 0 },
			{ index: 1, arrive, start, end: start + 8 },
		] });
	const active = ticket(1, 6, 6), first = ticket(2, 8, 14), second = ticket(3, 9, 22);
	const waiting = gridMotion(first, 10, stride, grid)!;
	expect(gridMotion(active, 10, stride, grid)).toMatchObject({ index: 1, x: 0, y: 0 });
	expect(waiting).toMatchObject({ index: 1, x: -12, y: -7, staging: { direction: 0, arrive: 8, start: 14 } });
	const approaching = gridMotion(first, 8 - 0.0001, stride, grid)!;
	expect(approaching.index).toBe(0);
	expect(approaching.x).toBeCloseTo(waiting.x + stride.x);
	expect(approaching.y).toBeCloseTo(waiting.y + stride.y);
	expect(gridMotion(first, 14, stride, grid)).toMatchObject({ index: 1, x: -12, y: -7 });
	expect(gridMotion(first, 15, stride, grid)!.x).toBeGreaterThan(-12);
	expect(gridDrives(first, 10, stride, grid).drives).toEqual([]);

	const staging = new Map<number, GridMotion>();
	const other = gridMotion(second, 10, stride, grid)!;
	for (const firstInPaint of [waiting, other]) {
		claimStaging(staging, firstInPaint, 3, 3);
		claimStaging(staging, firstInPaint === waiting ? other : waiting, 3, 3);
		expect([...staging.values()]).toEqual([waiting]);
		staging.clear();
	}
	const a = gridMotion(first, 15, stride, grid)!;
	claimStaging(staging, gridMotion(second, 15, stride, grid)!, 3, 3);
	claimStaging(staging, a, 3, 3);
	expect([...staging.values()]).toEqual([a]);

	const intake: Trace = { id: 4, key: 'k', at: 8, end: 21, steps: [
		{ index: 2, arrive: 8, start: 14, end: 21 },
	] };
	expect(waitingIntake(grid, intake, 7.9)).toBeUndefined();
	expect(waitingIntake(grid, intake, 8)).toBe(2);
	expect(waitingIntake(grid, intake, 13.9)).toBe(2);
	expect(waitingIntake(grid, intake, 14)).toBeUndefined();
	expect(waitingIntake(grid, first, 10)).toBeUndefined();
	expect(gridMotion(intake, 8, stride, grid)).toMatchObject({ index: 2, x: -12, y: 7, lift: -liftDepth });
	expect(gridMotion(intake, 9, stride, grid)!.lift).toBeGreaterThan(-liftDepth);
	expect(gridMotion(intake, 9, stride, grid)!.lift).toBeLessThan(0);
	expect(gridDrives(intake, 9, stride, grid).drives).toEqual([]);
	expect(gridMotion(intake, 12, stride, grid)).toMatchObject({ index: 2, x: -12, y: 7, lift: 0 });
	expect(gridMotion(intake, 15, stride, grid)!.x).toBeGreaterThan(-12);
	expect(gridMotion(intake, 18, stride, grid)).toMatchObject({ index: 2, x: 0, y: 0, lift: 0 });
	// An Intake parallel to the edge picks the same exterior side when
	// the whole board rotates. The static berth uses this same direction.
	expect(intakeInlet(0, 2, 3, 9)).toBe(1);
	expect(intakeInlet(2, 3, 3, 9)).toBe(2);
	expect(intakeInlet(8, 0, 3, 9)).toBe(3);
	expect(intakeInlet(6, 1, 3, 9)).toBe(0);
});

it('keeps a trailing tray on its upstream belt through arrival and promotion', () => {
	const stride = { x: 24, y: 14 };
	const centers = [{ x: 0, y: 0 }, stride];
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'query', direction: 0 }];
	const head: Trace = { id: 1, key: 'first', at: 0, end: 26, steps: [
		{ index: 0, arrive: 0, start: 0, end: 8, out: 0 },
		{ index: 1, arrive: 8, start: 18, end: 26 },
	] };
	const departing: Trace = { id: 2, key: 'second', at: 4, end: 10, steps: [
		{ index: 0, arrive: 4, start: 4, end: 10, out: 0 },
	] };
	const booked: Trace = { ...departing, end: 34, steps: [...departing.steps, { index: 1, arrive: 10, start: 26, end: 34 }] };
	const sample = (trace: Trace, at: number, occupied: readonly GridMotion[] = []) => {
		const leader = gridMotion(head, at, stride, grid)!;
		const follower = gridMotion(trace, at, stride, grid)!;
		if (!follower.staging) expect(departureStaging(follower, trace, grid, 2)).toBe(true);
		const holding = new Map<number, GridMotion>(), trailing = new Map<number, GridMotion>();
		claimStaging(holding, follower, 2, 2, trailing);
		claimStaging(holding, leader, 2, 2, trailing);
		expect(holding.get(0)).toBe(leader);
		expect(trailing.get(0)).toBe(follower);
		if (followStaging(leader, follower, centers, stride, occupied))
			return centers[follower.index].x + follower.x;
	};
	expect(sample(departing, 9.99)).toBe(0);
	expect(sample(booked, 10)).toBe(0);
	expect(sample(booked, 19)).toBeGreaterThan(0);
	expect(sample(booked, 20.666)).toBeCloseTo(12);
	const promoted = gridMotion(booked, 21, stride, grid)!;
	expect(centers[promoted.index].x + promoted.x).toBe(12);
	expect(sample(booked, 10, [{ index: 0, x: 0, y: 0, lift: 0 }])).toBeUndefined();
	expect(sample(booked, 10, [{ index: 0, x: 12 - 1e-13, y: 7, lift: 0 }])).toBe(0);
});

it('queues on the actual Call return tile through the receiving booking', () => {
	const stride = { x: 24, y: 14 };
	const width = 4;
	const grid: Grid = [null, { kind: 'read', source: 'writer', direction: 3 }, null, null,
		null, null, { kind: 'turn', direction: 1 }, null];
	const centers = grid.map((_, i) => ({ x: (i % width - Math.floor(i / width)) * stride.x,
		y: (i % width + Math.floor(i / width)) * stride.y }));
	const returned = (id: number, end: number): Trace => ({ id, key: 'page', at: 0, end, steps: [
		{ index: 1, port: 2, out: 1, arrive: 0, start: 0, end,
			call: { id, source: 'writer', depart: 4, arrive: 7, start: 7, end: 9, returned: end - 5,
				liftAt: end - 5, resume: end - 5, value: 'page', found: true } },
	] });
	const book = (trace: Trace, start: number): Trace => ({ ...trace, end: start + 4, steps: [
		...trace.steps, { index: 6, arrive: trace.end, start, end: start + 4 },
	] });
	const leader = book(returned(1, 15), 22);
	const live = returned(2, 20), booked = book(live, 27);
	const follow = (trace: Trace, at: number) => {
		const head = gridMotion(leader, at, stride, grid, width)!;
		const tail = gridMotion(trace, at, stride, grid, width)!;
		if (!tail.staging) expect(departureStaging(tail, trace, grid, width)).toBe(true);
		expect(head.staging?.approach).toBe(2);
		expect(tail.staging?.approach).toBe(2);
		expect(followStaging(head, tail, centers, stride, [head])).toBe(true);
		return { x: centers[tail.index].x + tail.x, y: centers[tail.index].y + tail.y };
	};
	expect(follow(live, 19.999)).toEqual(centers[2]);
	expect(follow(booked, 20)).toEqual(centers[2]);
	const before = follow(booked, 23.999);
	const promoted = gridMotion(booked, 24, stride, grid, width)!;
	expect(before.x).toBeCloseTo(centers[6].x + promoted.x);
	expect(before.y).toBeCloseTo(centers[6].y + promoted.y);
});

it('projects recorded train cars through their own contacts and couples only neighboring cars of one train', () => {
	const stride = { x: 24, y: 14 };
	const width = 4;
	const grid: Grid = [null, { kind: 'read', source: 'writer', direction: 3 }, null, null,
		null, { kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 }, null];
	const trace: Trace = {
		id: 1, key: 'page', at: 0, end: 28,
		steps: [{
			index: 1, arrive: 0, start: 0, end: 18,
			unanswered: { source: 'writer', depart: 2, arrive: 5, train: {
				id: -1, port: 2, direction: 1, at: 7, total: 2,
				cars: [
					{ row: 0, packet: -2, value: '21', cargo: 'plan', depart: 7, arrived: 10, roofAt: 10, raisedAt: 12, beltEnd: 16 },
					{ row: 1, packet: -3, value: '17', cargo: 'engine', depart: 9, arrived: 12, roofAt: 12, raisedAt: 14, beltEnd: 18 },
				],
			} },
		}],
		replyTrain: { id: -4, port: 6, direction: 0, at: 24, total: 2, cars: [
			{ row: 0, packet: -5, value: '21', cargo: 'plan', roofAt: 20, depart: 24 },
			{ row: 1, packet: -6, value: '17', cargo: 'engine', roofAt: 22, depart: 26 },
		] },
	};
	function cars(now: number) {
		const loads: GridMotion[] = [];
		trainMotion(trace, now, stride, grid, width, loads, []);
		return loads;
	}
	expect(cars(9.999)).toEqual([]);
	expect(cars(10)).toMatchObject([{ index: 2, lift: -liftDepth, value: 'plan' }]);
	const [first, second] = cars(14.5);
	expect(first).toMatchObject({ index: 6, from: 2, to: 6, value: 'plan' });
	expect(second).toMatchObject({ index: 2, from: 2, to: 6, value: 'engine' });
	expect(coupled(first, second)).toBe(true);
	const [lead, rear] = cars(22.75);
	expect(lead).toMatchObject({ index: 6, from: 5, value: 'plan' });
	expect(rear).toMatchObject({ index: 5, from: 5, value: 'engine' });
	expect(coupled(lead, rear)).toBe(true);
	expect(coupled(lead, { ...rear, stream: { id: -1, row: 1 } })).toBe(false);
	expect(cars(26)).toEqual([]);
});

it('keeps a booked Call return separate from Send and turns the filter only toward the selected exit', () => {
	const grid: Grid = [
		{ kind: 'read', direction: 3, source: 'cache', found: 2 }, null, null, null,
		{ kind: 'in', direction: 3 }, { kind: 'empty', direction: 0 },
		{ kind: 'filter', direction: 1, match: 'green' }, { kind: 'reply', direction: 0 },
		null, null, { kind: 'empty', direction: 0 }, null,
	];
	const { traces } = runGrid(grid, 4, [{ id: 'cache', unitMs: 2, rows: [{ key: 'a', value: 'green' }] }],
		[{ key: 'a', at: 0 }, { key: 'b', at: 17 }], 17);
	const stride = { x: 24, y: 14 };
	const first = traces[0].steps[1].call!;
	const second = traces[1].steps[1].call!;
	const overlap = (first.returned + second.depart) / 2;
	expect(overlap).toBeLessThan(first.resume);
	const drives: Drive[] = [];
	const [up, down] = traces.map(t => gridDrives(t, overlap, stride, grid, drives).pallet);
	expect(up).toBeUndefined();
	expect(down).toMatchObject({ index: 0, x: 0, y: 0, well: 'send' });
	expect(drives.map(d => d.part)).toEqual(['send']);
	expect(gridDrives(traces[0], first.resume, stride, grid).pallet)
		.toMatchObject({ index: 2, x: 0, y: 0, lift: -liftDepth, value: 'green' });
	// A loaded pallet carries its original payload until the send lift
	// disappears. Only an actual return can display a receipt.
	const save = { ...traces[0], initial: first.value };
	expect(gridMotion(save, first.depart - 0.01, stride)).toMatchObject({ value: first.value, receipt: false });
	expect(gridMotion(save, first.depart, stride)).toBeUndefined();
	expect(gridMotion(save, first.resume, stride)?.receipt).toBe(true);
	expect(gridMotion(traces[0], first.resume, stride)?.receipt).toBe(false);
	expect(traces[1].steps[1].port).toBe(1);
	for (const [match, lane] of [['green', '3'], ['blue', '0']] as const) {
		const fitted = grid.with(6, { kind: 'filter', direction: 1, match });
		const [trace] = runGrid(fitted, 4, [{ id: 'cache', unitMs: 2, rows: [{ key: 'a', value: 'green' }] }],
			[{ key: 'a', at: 0 }], 17).traces;
		const filter = trace.steps[2];
		const sample = gridDrives(trace, filter.end - 2, stride, grid);
		const inlet = lane === '3' ? 'belt2' : 'belt3';
		expect(sample.drives.map(d => d.part).sort()).toEqual([inlet, 'out' + lane, 'sort' + lane]);
		for (const offset of [-0.01, 0, 0.01]) {
			const { drives } = gridDrives(trace, filter.end + offset, stride, grid);
			const exit = drives.find(d => d.index === filter.index && d.part === 'out' + lane);
			expect(exit).toBeDefined();
			expect(drives).toContainEqual({ index: trace.steps[3].index, part: inlet, pose: exit!.pose });
		}
		expect(gridDrives(trace, trace.end, stride, grid).drives).toEqual([]);
	}
});

it('starts scalar and streamed cargo on the booked return lift with their carriage', () => {
	const grid: Grid = [null, { kind: 'read', direction: 3 }, null, null, null, { kind: 'reply', direction: 0 }];
	const stride = { x: 24, y: 14 };
	for (const streaming of [false, true]) {
		const resume = 40;
		const arrive = streaming ? 47.5 : 45;
		const call = { id: 1, source: 'table', depart: 8, arrive: 12, start: 12, end: 16,
			returned: 20, liftAt: 20, resume, value: 'rocket', cleared: streaming ? 47 : undefined };
		const trace: Trace = { id: call.id, key: 'k', at: 20, end: arrive + 7, steps: [
			{ index: 1, port: 2, returnOnly: true, arrive: 20, start: 20, end: arrive, out: 1, call,
				belt: streaming ? [{ start: 45, end: arrive }] : undefined },
			{ index: 5, arrive, start: arrive, end: arrive + 7 },
		] };
		const at = (now: number) => gridDrives(trace, now, stride, grid);
		expect(at(resume - 0.01)).toEqual({ pallet: undefined, drives: [] });
		expect(at(resume).pallet).toMatchObject({ index: 2, lift: -liftDepth, well: 'return' });
		const middle = at(streaming ? 42.5 : 41.25);
		expect(middle.pallet).toMatchObject({ index: 2, x: 0, y: 0, lift: -liftDepth / 2 });
		expect(middle.drives).toEqual([{ index: 2, part: 'return', pose: 1 }]);
	}
});

it('waits below the return table for the next row without replaying intake or the send stroke', () => {
	const grid: Grid = [{ kind: 'read', direction: 0, found: 0 }, { kind: 'reply', direction: 0 }];
	const call = { id: 4, source: 'storage', depart: 10, arrive: 14, start: 14, end: 22,
		returned: 27, liftAt: 31, resume: 31, value: 'row:7:2' };
	const child: Trace = { id: 6, key: 'k', at: 27, end: 47, steps: [
		{ index: 0, returnOnly: true, arrive: 27, start: 27, end: 36, out: 0, call },
		{ index: 1, arrive: 36, start: 36, end: 43 },
	] };
	const at = (now: number) => gridDrives(child, now, { x: 24, y: 14 }, grid);
	expect(at(30)).toEqual({ pallet: undefined, drives: [] });
	const rising = at(32.25);
	expect(rising.pallet).toMatchObject({ x: 0, y: 0, lift: -liftDepth / 2, well: 'return', value: call.value });
	expect(rising.drives.map(d => d.part)).toEqual(['return']);
	expect(kitFrame(at(37).pallet?.value)).toBe(9);
	expect(kitFrame('row:7:3')).toBe(10);
	expect(kitFrame('receipt')).toBe(6);
	expect(at(28).pallet).toBeUndefined();
	// A dropped package has no return lift reservation, even on a stopped replay.
	const lost: Trace = { ...child, stop: 'unwired', end: 27, steps: [{ ...child.steps[0], end: 27, call: undefined }] };
	expect(gridMotion(lost, 27, { x: 24, y: 14 })).toBeUndefined();
});

it('couples adjacent rows through a shared seam without joining nearby results from another Call', () => {
	const stride = { x: 24, y: 14 };
	function row(id: number, ordinal: number, start: number): Trace {
		const call = { id, row: ordinal, source: 'table', depart: 1, arrive: 5, start: 5, end: 9,
			returned: start - 1, liftAt: start - 1, resume: start - 1, value: 'identical' };
		return { id: id + ordinal, key: 'same address', at: call.returned, end: start + 8, steps: [
			{ index: 0, returnOnly: true, arrive: call.returned, start: call.resume, end: start + 6, out: 0, call,
				belt: [{ start, end: start + 3 }] },
			{ index: 1, arrive: start + 6, start: start + 6, end: start + 8 },
		] };
	}
	const lead = row(1, 0, 16), tail = row(1, 1, 19.5);
	const seam = gridMotion(lead, 20.5, stride)!;
	expect(seam).toMatchObject({ x: 12, y: 7 });
	expect(coupled(seam, gridMotion(tail, 20.5, stride)!)).toBe(true);
	expect(coupled(seam, gridMotion(row(2, 1, 19.5), 20.5, stride)!)).toBe(false);
	expect(coupled(seam, gridMotion(row(1, 2, 19.5), 20.5, stride)!)).toBe(false);
	const before = gridMotion(lead, 21.999, stride)!;
	const after = gridMotion(lead, 22, stride)!;
	expect(Math.round(before.x)).toEqual(stride.x + Math.round(after.x));
	expect(Math.round(before.y)).toEqual(stride.y + Math.round(after.y));
	expect(coupled(after, gridMotion(tail, 22, stride)!)).toBe(true);
	expect(gridMotion(lead, 20.5, stride)).toEqual(seam);
});
