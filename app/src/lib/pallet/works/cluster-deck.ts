import { deckTileSheet, stampDeckTile } from '../../factory/deck-sprites';
import { machineColumn } from '../../factory/machine-cycle';
import { cableSheet } from '../../factory/ethernet-jack';
import { projectionRoom, projectionSize } from './screening-booth';
import { fiber } from '../fiber';
import { flightRelease, paintFlight } from './flight-light';
import { cartonContacts } from './carton-contacts';
import { cableKey } from './cable-key';
import { drawFiber } from '../fiber-material';
import { fixedStamps, motorMargin, paintStamps, podGauge, type PodPreview } from './pod-gauge';
import { podArt } from './pod-rack';
import { podSwitchArt, policyLever, type PodLever } from './pod-switches';
import { paintPodPanel, podPanel } from './pod-panel';
import { paintBroker, registerBroker } from './broker-floor';
import { assemblyRail } from '../queue-carton';
import { gridCargo } from './grid-cargo';
import type { YardArt } from '../scene';
import { openRack, rimLight } from './cluster-racks';
import { paintPowerTap, powerTap } from './power-tap';
import { atOffset, WorkshopCamera, type Foundation } from '$lib/render/workshop-camera';
import type { Playback } from './playback';
import type { Socket } from './types';

const clusterSize = { w: 368, h: 304 };
type Pen = CanvasRenderingContext2D;

/** Port parts survive the profile wrapper. Captions and order may change. */
export function part(socket: Socket, pin: number): Record<string, unknown> {
	if (!('parts' in socket) || !Array.isArray(socket.parts)) return {};
	const option: unknown = socket.parts[pin];
	return option && typeof option === 'object' ? { ...option } : {};
}

export function clusterDeck(play: Playback, compact = false) {
	const { pads, sockets } = play.shift.card;
	const { fitted } = play.receipt;
	const racks = pads.flatMap((_, i) => fitted?.[i]?.host ? [i] : []);
	const single = racks.length === 1;
	const job = sockets.find(s => s.podControl === 'parallel');
	const client = play.assembly?.kits.find(v => v.product === 'rendered')?.queued.from;
	const bounds = job && client !== undefined ? projectionSize(compact) : clusterSize;
	const camera = new WorkshopCamera(bounds);
	const room = job && client !== undefined ? projectionRoom(camera, compact) : undefined;
	const renderPad = sockets.find(s => s.podControl === 'hardware')?.pad;
	const openLine = single && sockets.some(s => s.podGauge?.axis === 'units');
	const origin = room?.motor ?? { x: single ? 100 : job ? 216 : 184, y: 106 };
	const peer = single ? fitted?.findIndex(f => f.fixedPods) ?? -1 : -1;
	const shoulder = { x: 280, y: 109 };
	const bases: Foundation[] = pads.map((_, pad) => {
		const i = racks.indexOf(pad);
		const center = room && pad === client ? room.screen
			: room && i >= 0 ? pad === renderPad ? room.worker : room.apps
			: pad === peer ? { x: shoulder.x + 24, y: shoulder.y + 3 }
			: i < 0 ? origin : single ? { x: 230, y: openLine ? 207 : 201 }
			: { x: job ? 96 + i * 180 : 88 + i * 192, y: job ? 204 : 200 };
		return { ...camera.onPlane(center, 0), tiles: 4, pad };
	});
	const gauges = bases.map(base => podGauge(camera, base, sockets));
	const request = gauges.find(g => g && g.axis !== 'units');
	const size = gauges.find(g => g?.axis === 'units');
	const template = request ? sockets[request.index].pad : job!.pad;
	const fixed = peer < 0 ? undefined : fixedStamps(camera, bases[peer], fitted?.[peer].fixedPods);
	const panelSeats = podPanel(camera, bases[template], sockets);
	// On a controller with a base count, pair the policy switches with
	// its stamp row. Leave three-position selectors on the workbench.
	const levers: { x: number; y: number; index: number; key: PodLever; left: boolean }[] = [];
	if (request?.axis === 'minimum' && !panelSeats && !fixed) {
		for (const key of ['spread', 'autoscale'] as const) {
			const index = sockets.findIndex(s => s.pad === template && s.options.length === 2 &&
				key in part(s, 0) && key in part(s, 1));
			if (index < 0) continue;
			const left = key === 'spread';
			const point = camera.pixel(atOffset(bases[template], left ? -3 : 1, left ? 1 : -3, 0));
			levers.push({ ...point, index, key, left });
		}
	}
	const motor = request?.motor ?? { x: origin.x + 24, y: origin.y + 10 - motorMargin };
	const brokerPad = play.stations.findIndex(s => s.broker);
	const broker = play.stations[brokerPad];
	const feeds = (pad: number) => play.wires.some(([from, to]) =>
		(from === brokerPad && to === pad) || (to === brokerPad && from === pad));
	// Open the same RabbitMQ rail as the service floor. On a sizing deck
	// the right shoulder is free for it, across from the Pod controller.
	const inlet = room?.inlet ?? (openLine ? { x: 280, y: 108 } : { x: 84, y: 113 });
	const rail = (panelSeats || (openLine && !fixed)) && broker?.broker && racks.some(feeds)
		? registerBroker(camera, camera.onPlane(inlet, 0), broker.broker) : undefined;
	const cartons = rail && play.assembly ? cartonContacts(brokerPad, broker.line.places.length) : undefined;
	const hosts = racks.map(pad => {
		const base = bases[pad];
		const center = camera.pixel(base);
		const host = fitted![pad].host!;
		const rack = openRack(host, center, play.stations[pad], !!job, play.pace);
		// Move the levers from the service lid to its exposed front lip.
		const seats = podPanel(camera, base, sockets)?.map(seat => ({
			...seat,
			...(room ? camera.pixel(room.handle(seat.control === 'hardware'))
				: { x: center.x + (seat.control === 'hardware' ? -48 : -12),
					y: center.y + (seat.control === 'hardware' ? 21 : 42) }),
		}));
		const breaker = powerTap(camera, base, host, sockets);
		const tap = breaker && { ...breaker, x: breaker.x + 10, y: breaker.y + 20 };
		const sizing = size && sockets[size.index].pad === pad ? {
			...size,
			choices: size.choices.map((stop, i) => {
				const first = rack.slots[size.stops[i - 1] ?? 0], last = rack.slots[stop.count - 1];
				const width = Math.abs(last.x - first.x) + rack.radius * 2;
				const height = Math.round(width * 7 / 12);
				const u = 100 * rack.radius / width, v = 100 - u;
				return { ...stop, x: (first.x + last.x - width) / 2, y: (first.y + last.y - height) / 2,
					width, height, clip: `polygon(${u}% 0, 100% ${v}%, ${v}% 100%, 0 ${u}%)` };
			}),
		} : undefined;
		return { pad, host, center, rack, tap, seats, sizing, name: pads[pad].name };
	});

	function panel(art: YardArt) {
		const lines = new Map<number, ReturnType<typeof fiber>>();
		const leads: ((c: Pen, ghost?: PodPreview) => void)[] = [];
		const panel = document.createElement('canvas');
		panel.width = bounds.w;
		panel.height = bounds.h;
		const c = panel.getContext('2d')!;
		c.imageSmoothingEnabled = false;
		const port = room?.floor(c, art);
		if (room && client !== undefined) {
			for (const [a, b] of play.wires) {
				if (a !== client && b !== client) continue;
				const other = a === client ? b : a;
				const end = hosts.find(h => h.pad === other);
				if (!end && other !== brokerPad) continue;
				const path = room.feed(other === brokerPad ? inlet : end!.center, other === renderPad);
				if (client > other) path.reverse();
				const key = cableKey(client, other);
				const lead = fiber(c, art.all, '#91c7ea', { mounts: path, pts: path }, play.flights.duplex.has(key));
				lead.install();
				lines.set(key, lead);
			}
		}
		for (const { center, pad } of hosts) {
			if (rail && feeds(pad)) {
				const from = rail.rows[0].rail;
				// Approach the rack from its rear socket, leaving the near edge
				// open for the two handles. Bend only on the half-tile grid.
				const end = { x: center.x - 12, y: center.y - 7 };
				const rise = Math.round((end.y - from.y) * 12 / 7);
				const across = end.x - from.x;
				const turn = (rise - across) / 2;
				const path = room ? room.supply(center) : turn >= 12
					? [from, { x: from.x - turn + 12, y: from.y + Math.round(turn * 7 / 12) - 7 },
						{ x: end.x + 12, y: end.y - 7 }, end]
					: [from, { x: end.x + turn, y: end.y - Math.round(turn * 7 / 12) }, end];
				if (brokerPad > pad) path.reverse();
				const key = cableKey(brokerPad, pad);
				const lead = fiber(c, art.all, '#91c7ea', { mounts: path, pts: path }, play.flights.duplex.has(key));
				lead.install();
				lines.set(key, lead);
			}
			if (rail && !play.wires.some(([from, to]) => cableKey(from, to) === cableKey(template, pad))) continue;
			// A control line only. Customer cargo never visits the scheduler.
			const bend = center.x <= origin.x ? -1 : 1;
			const d = Math.round((center.y - origin.y) * 12 / 7);
			const run = Math.round((d + Math.abs(center.x - origin.x)) / 2);
			const path = [origin, { x: origin.x + bend * run, y: origin.y + Math.round(run * 7 / 12) }, center];
			if (!play.reads || rail) drawFiber(c, art.all[cableSheet], path, '#5ce3bb');
			else {
				// Keep the cable mounted during an outage. The jacket loses
				// light with the host and warms up again while it boots.
				const wire = document.createElement('canvas');
				wire.width = panel.width;
				wire.height = panel.height;
				const ctx = wire.getContext('2d')!;
				let last: string | undefined;
				const station = play.stations[pad];
				const initial = fitted?.[pad].host?.placements[0];
				leads.push((pen, ghost) => {
					const phase = (ghost?.hosts[pad]?.reservation ?? station.reservation ?? initial)?.phase;
					const tint = phase === 'ready' ? '#5ce3bb' : phase === 'starting' ? '#ffb571' : '#4b5970';
					if (last !== tint) {
						ctx.clearRect(0, 0, wire.width, wire.height);
						drawFiber(ctx, art.all[cableSheet], path, tint);
						last = tint;
					}
					pen.drawImage(wire, 0, 0);
				});
			}
		}
		for (const lever of levers) {
			// Two tiles each way. Only expose walls on the outer edges.
			for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) {
				const edge = Number(!lever.left && u === 1) + Number(lever.left && v === 1) * 2;
				stampDeckTile(c, art.all[deckTileSheet], u + (lever.left ? -2 : 2), v + (lever.left ? 2 : -2), edge,
					lever.x + (u - v) * 24, lever.y + (u + v - 2) * 14);
			}
			const state = part(sockets[lever.index], play.pins[lever.index]);
			policyLever(c, art.all[podSwitchArt], lever.x, lever.y, lever.key,
				lever.key === 'spread' ? state.spread !== 'pack' : !!state.autoscale);
		}
		if (!room) for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) {
			stampDeckTile(c, art.all[deckTileSheet], u, v, Number(u === 3) + Number(v === 3) * 2,
				origin.x + (u - v) * 24, origin.y + (u + v - 4) * 14);
		}
		if (fixed) {
			drawFiber(c, art.all[cableSheet], [shoulder, { x: shoulder.x - 72, y: shoulder.y + 42 },
				{ x: shoulder.x, y: shoulder.y + 84 }], '#9bcaeb');
			for (let u = 0; u < 4; u++) for (let v = 0; v < 2; v++) {
				stampDeckTile(c, art.all[deckTileSheet], u, v, Number(u === 3) + Number(v === 1) * 2,
					shoulder.x + (u - v - 1) * 24, shoulder.y + (u + v - 3) * 14);
			}
		}
		return { panel, lines, leads, port };
	}

	function renderer(c: Pen, art: YardArt) {
		const motorArt = art.all['kube-service'];
		const background = panel(art);
		const sorter = rail && { ...rail, cargo: assemblyRail(play.assembly, art.all[gridCargo]) };
		return (time: number, reduced: boolean, ghost?: PodPreview, hover?: { pad: number; slot: number }) => {
			c.clearRect(0, 0, c.canvas.width, c.canvas.height);
			c.imageSmoothingEnabled = false;
			for (const lead of background.leads) lead(c, ghost);
			c.drawImage(background.panel, 0, 0);
			if (rail) for (const f of play.flights.visible) {
				const lead = background.lines.get(f.cable);
				if (lead && !play.flights.disconnected(f.cable, time))
					paintFlight(c, lead, f, play.flights.duplex.has(f.cable), false, false,
						flightRelease(f.mark, play.stations));
			}
			cartons?.clear();
			if (background.port) room?.project(c, art, play, time, reduced, background.port);
			if (sorter) paintBroker(c, art, sorter, play, brokerPad, time, reduced, cartons?.mount);
			const pods = ghost?.templates[template] ?? play.stations[template].pods ?? fitted?.[template].controller?.[0];
			const issuing = !!pods?.starting;
			const w = motorArt.width / 6, h = motorArt.height / 3;
			const frame = reduced ? 0 : machineColumn(play.pace.screenAt(time), issuing);
			c.drawImage(motorArt, frame * w, issuing ? h : 0, w, h,
				motor.x - w / 2, motor.y + motorMargin - h, w, h);
			if (request) {
				paintStamps(c, request, ghost?.pins ?? play.pins, pods);
				if (hover?.pad === template && !ghost) {
					const cell = request.cells[hover.slot];
					if (cell) rimLight(c, cell.x, cell.y, request.axis === 'minimum' ? 23 : 17);
				}
			}
			if (panelSeats) paintPodPanel(c, art.all[podSwitchArt], panelSeats, play, template);
			if (fixed) fixed.paint(c, ghost?.templates[peer] ?? play.stations[peer].pods ?? fitted?.[peer].controller?.[0]);
			for (const { pad, host, rack, tap, seats } of hosts) {
				const state = ghost?.hosts[pad]?.reservation ?? play.stations[pad].reservation ?? host.placements[0];
				if (!state) continue;
				const slot = play.assembly?.slot(pad, time) ?? play.reads?.slot(pad, time);
				rack.paint(c, art.all[podArt], art.all[gridCargo], state, time, reduced, !!ghost, time >= play.receipt.duration, slot,
					play.reads?.refused(pad, time), hover?.pad === pad ? hover.slot : undefined);
				if (tap) paintPowerTap(c, tap, state.phase === 'offline' || state.phase === 'unavailable');
				if (seats) paintPodPanel(c, art.all[podSwitchArt], seats, play, pad);
			}
		};
	}
	return { bounds, room, request, template, peer, panelSeats, levers, broker, rail, size, bases, camera, hosts, renderer, cartons };
}
