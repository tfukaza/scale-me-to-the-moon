import { deckTileSheet, stampShadow, deckShadowSheet } from '../../factory/deck-sprites';
import { cablePulse } from '../../factory/cable-pulse';
import { cableCurve, cableJackFacing, cableSheet, jackOrigin, jackSprite } from '../../factory/ethernet-jack';
import { socketRise } from '../../factory/floor-cable';
import { aperture } from '../cargo';
import { cableSamples } from '../fiber';
import { drawFiber, fiberColors } from '../fiber-material';
import type { YardArt } from '../scene';
import { filmMasterLight, fullMaster, gridCargo, gridLoad, renditionFrame } from './grid-cargo';
import { modem, modemArt, modemPose } from './modem';
import type { Playback } from './playback';
import { paintDeck } from './workshop-deck';
import { atOffset, groundOffset, type Foundation, type WorkshopCamera, type WorldPoint } from '$lib/render/workshop-camera';
import booth from './screening-booth.json';

export const boothArt = '/machines/screening-booth.png';
const { width, height, pivot, columns, loadFrames, filmFrames, seat } = booth;
export const boothFrames = Array.from({ length: 1 + loadFrames + filmFrames }, (_, i) =>
	[i % columns * width, Math.floor(i / columns) * height, width, height, -pivot[0], -pivot[1]] as const);
const loadFrameMs = 40;
const filmFrameMs = 40;
/** Screen ms from the first lift pose to the last film frame. */
export const boothStroke = loadFrames * loadFrameMs + filmFrames * filmFrameMs;
export const projectionSize = (compact: boolean) => compact
	? { w: 408, h: 496, playable: 408 }
	: { w: 576, h: 364, playable: 576 };
type Pen = CanvasRenderingContext2D;

export function boothPose(elapsed: number | undefined, still: boolean) {
	if (elapsed === undefined || elapsed < 0) return 0;
	if (still) return loadFrames + filmFrames;
	const loading = Math.floor(elapsed / loadFrameMs);
	if (loading < loadFrames) return loading + 1;
	return loadFrames + Math.min(filmFrames, 1 + Math.floor((elapsed - loadFrames * loadFrameMs) / filmFrameMs));
}

export function paintBooth(c: Pen, sheet: HTMLImageElement, cargo: HTMLImageElement,
	x: number, y: number, pose: number, frame = fullMaster) {
	const [sx, sy, w, h, dx, dy] = boothFrames[pose];
	c.drawImage(sheet, sx, sy, w, h, x + dx, y + dy, w, h);
	if (pose < 2 || pose >= loadFrames) return;
	// The actual master rises through the cassette well, then seats
	// behind the same lip before the first picture illuminates.
	const phase = (pose - 1) / (loadFrames - 1);
	const ramp = Math.min(1, phase / 0.44, (1 - phase) / 0.38);
	const drop = Math.round(28 * (1 - ramp * ramp * (3 - 2 * ramp)));
	const u = x + seat[0], v = y + seat[1];
	aperture(c, u, v, 12);
	gridLoad(c, cargo, frame, u, v + drop);
	c.restore();
}

/** One walkable apron under the screen, sorter, controller and both
 * racks. Project each tile from the bearing of the customer terminal. */
export function projectionRoom(camera: WorkshopCamera, compact: boolean) {
	// Odd foundations sit between grid lines, four-tile hosts on their
	// intersections. Leave the west approach free for the entire boom.
	const seat = (u: number, v: number) => camera.pixel({ u, v, z: 0 });
	const screen = compact ? seat(-4.5, -3.5) : seat(-2.5, 1.5);
	const terminal = camera.onPlane(screen, 0);
	const monitor = projectionTerminal(camera, terminal);
	const inlet = compact ? seat(-1.5, -6.5) : seat(-0.5, -2.5);
	const motor = compact ? seat(-1, 3) : seat(2, -6);
	const worker = compact ? seat(3, -1) : seat(1, 4);
	const apps = compact ? seat(4, 8) : seat(6, -1);
	const contacts = [screen, inlet, motor, worker, apps];
	const bases = contacts.map((center, pad) => {
		const tiles = pad < 2 ? 3 : 4;
		return { ...camera.onPlane(center, 0), pad, tiles, depth: tiles };
	});
	bases.push(monitor.footing);
	// Both equipment switches have a one-tile foot on the front apron.
	const rack = camera.onPlane(worker, 0);
	function handle(hardware: boolean) {
		return { u: rack.u + (hardware ? 0.5 : 2.5), v: rack.v + (hardware ? 2.5 : 0.5), z: 0 };
	}
	for (const left of [true, false]) bases.push({ ...handle(left), pad: bases.length, tiles: 1, depth: 1 });
	// The screen feed can turn outside the nearest host. Put steel
	// beneath the bend and use the same elbow for the live cable.
	function feed(target: typeof screen, side = false) {
		const to = camera.onPlane(target, 0);
		if (compact && to.v > rack.v) return [screen, seat(0, terminal.v), seat(0, 0), seat(to.u, 0), target];
		const elbow = side ? { ...terminal, v: to.v } : { ...terminal, u: to.u };
		return [screen, camera.pixel(elbow), target];
	}
	// Route the return along the inside of the apron. An outside bend
	// between the top and bottom racks would go past the west wall.
	function supply(target: typeof screen) {
		const { u, v } = camera.onPlane(target, 0);
		const source = camera.onPlane(inlet, 0);
		const lane = compact ? -2 : source.v + 1.5;
		return [inlet, seat(source.u, lane), seat(u - 0.5, lane), seat(u - 0.5, v), target];
	}
	function floor(c: Pen, { all }: YardArt) {
		const port = modem(all[modemArt], camera, terminal);
		paintDeck(c, all[deckTileSheet], projectionSize(compact), { camera, bases }, [feed(worker, true), feed(inlet), feed(apps), supply(worker), supply(apps)], { ...port, pad: 0 });
		for (const p of contacts) stampShadow(c, all[deckShadowSheet], p.x, p.y);
		monitor.feed(c, all);
		return port;
	}
	function project(c: Pen, art: YardArt, play: Playback, time: number, reduced: boolean, port: ReturnType<typeof modem>) {
		port.drop(c, 0, 0, modemPose(play.pace.screenAt(time), reduced || time === 0));
		port.paint(c, play.pace.screenAt(time), reduced || time === 0, Infinity, Infinity);
		monitor.paint(c, art, play, time, reduced);
	}
	return { compact, playable: projectionSize(compact).playable, screen, inlet, motor, worker, apps, feed, supply, handle, floor, project };
}

export function boothMount(camera: WorkshopCamera, terminal: WorldPoint) {
	// Two whole tiles behind the adapter keep both cabinet feet on steel
	// and the cassette well clear of the red cover.
	const footing = { ...atOffset(terminal, 0, -2, 0), pad: -2, tiles: 2, depth: 2 } satisfies Foundation;
	return { footing, anchor: camera.anchor(atOffset(footing, 0, 0, 16)) };
}

/** Mount the same receiving terminal on the live service's fiber pad. */
export function projectionTerminal(camera: WorkshopCamera, terminal: WorldPoint) {
	const { footing, anchor } = boothMount(camera, terminal);
	const conduit = [
		camera.pixel(atOffset(terminal, 0, -0.75, socketRise)),
		camera.pixel(atOffset(footing, 0, 0.5, socketRise)),
	];
	const end = conduit[1];
	const facing = cableJackFacing(conduit, true);
	const jack = jackSprite(facing, false);
	const glass = cableSamples(cableCurve(conduit));
	function feed(c: Pen, all: YardArt['all']) {
		drawFiber(c, all[cableSheet], conduit, fiberColors[1]);
		c.drawImage(all[jack], end.x - jackOrigin.x, end.y - jackOrigin.y);
	}
	function paint(c: Pen, { all }: YardArt, play: Playback, time: number, reduced: boolean) {
		const film = play.assembly?.latestFilm;
		const elapsed = film && play.pace.screenAt(time) - play.pace.screenAt(film.outcome.at);
		const still = reduced || time >= play.receipt.duration;
		const pose = boothPose(elapsed, still);
		// This short internal lead lights at the confirmed delivery. Hold the
		// receiving end as the cassette opens, without staging another hop.
		if (!still && elapsed !== undefined && elapsed >= 0 && elapsed < 4 * loadFrameMs) {
			const alpha = 1 - elapsed / (4 * loadFrameMs);
			cablePulse(c, glass, glass.length - 1, false, filmMasterLight, 'single', alpha);
		}
		// Existing full-length orders specify their kit rather than a
		// preview rendition. They use the same finished three-reel master.
		paintBooth(c, all[boothArt], all[gridCargo], anchor.x, anchor.y - groundOffset, pose,
			renditionFrame(film?.request, true));
	}
	return { footing, feed, paint };
}
