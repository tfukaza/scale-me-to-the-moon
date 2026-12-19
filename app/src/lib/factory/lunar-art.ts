import { drawDeskPlatform, serviceArt, crateStrip } from './desk-platform';
import { serviceSteps } from './desk-stroke';
import { deckTileSheet, deckShadowSheet, stampDeckTile, stampShadow } from './deck-sprites';
import {
	names,
	size,
	origin,
	attachment,
	rise,
	strokes,
	rim,
} from './lunar-atlas.json';
import { conveyorPainter } from './floor-conveyor';
import { cranePainter } from './lunar-crane';
import { messageHopMs, type TrafficStay } from '../game/traffic';
import { fiberRun, intakeLight, shine, sorterPose, usesRim, type Stamp } from './lunar-transit';
import type { PlaybackRoute } from './traffic-playback';
import { project } from './isometric';
import type { FloorArt } from './floor-renderer';
import type { JobNetwork } from '../campaign/job-network';
import type { PaceClock } from '../game/pace';

const dispatchCrossing = 355;
const frameAt = (progress: number, count = strokes) => Math.min(count, 1 + Math.floor(count * progress));

/** One cycle per service interval. Celery waits for the visible pulse to
 * land, then completes its stroke in the remaining time before the reply. */
export function servicePose(
	now: number,
	service: Readonly<TrafficStay> | undefined,
	still: boolean,
	carousel = false,
) {
	if (!service || now < service.start || now >= service.end) return 0;
	const job = service.kind === 'job';
	const count = job || carousel ? 2 * strokes : strokes;
	if (still) return count / 2;
	const start = service.start + (job ? dispatchCrossing - messageHopMs : 0);
	if (now < start) return 0;
	return frameAt((now - start) / (service.end - start), count);
}

export { sorterPose } from './lunar-transit';

export async function lunarArt(
	clock: PaceClock,
	jobs: JobNetwork | undefined,
	treatment: string,
	crane?: { pace: number; bottom: number },
): Promise<FloorArt> {
	const platform = new Map<string, HTMLImageElement>();
	const image = new Image();
	image.src = treatment === 'Dither' ? '/lunar/atlas.png' : '/lunar/comparison.png';
	const deckTiles = new Image();
	const shadows = new Image();
	if (treatment === 'Dither') {
		deckTiles.src = deckTileSheet;
		shadows.src = deckShadowSheet;
	}
	const conveyor = new Image();
	const host = jobs?.readLine('host');
	if (host) conveyor.src = '/lunar/rabbit-rim.png';
	const [, packets, drawCrane] = await Promise.all([
		image.decode(),
		jobs ? conveyorPainter(conveyor, treatment) : undefined,
		crane ? cranePainter(treatment, crane.bottom) : undefined,
		conveyor.src ? conveyor.decode() : undefined,
		deckTiles.src ? deckTiles.decode() : undefined,
		shadows.src ? shadows.decode() : undefined,
		...[...serviceArt, crateStrip].map(async url => {
			const sheet = new Image();
			sheet.src = url;
			await sheet.decode();
			platform.set(url, sheet);
		}),
	]);
	const rows = new Map(names.map((name, i) => [name, i * size]));
	const spans = new Map<PlaybackRoute, ReturnType<typeof fiberRun>>();
	let ingress: ReturnType<typeof fiberRun> | undefined;
	// Only the current paint pass uses these. The cable layer chooses the
	// relay direction before the machine layer covers its socket.
	let relay = 0,
		signal = -1,
		receive = false;
	const stamp: Stamp = (ctx, name, x, y, phase = 0) => {
		const column = treatment === 'Dither' ? phase : Number(treatment === 'Flat');
		ctx.drawImage(
			image,
			column * size,
			rows.get(name)!,
			size,
			size,
			Math.round(x) - origin[0],
			Math.round(y) - origin[1],
			size,
			size,
		);
	};
	return {
		pulseDuration: jobs ? dispatchCrossing : messageHopMs,
		mount(ctx, nodes, routes) {
			// Draw back to front. A run leaves its near socket and disappears
			// behind the next raised platform at the far socket.
			spans.clear();
			ingress = undefined;
			for (const n of nodes) {
				stamp(ctx, 'pad', n.x, n.y);
				if (shadows.src) stampShadow(ctx, shadows, n.x, n.y, true);
				for (const route of routes) {
					if (!route.id.startsWith(n.id + '>')) continue;
					const run = fiberRun(route);
					spans.set(route, run);
					if (n.kind === 'client') ingress = run;
					stamp(ctx, run.art.name, run.x, run.y);
				}
			}
		},
		pulse(ctx, route, progress, style) {
			const run = spans.get(route);
			if (!run) return;
			if (run === ingress) {
				receive = style === 'reply';
				signal = progress;
				relay = frameAt(receive ? 1 - progress : progress);
			}
			// Launch while the box is in its arc; the return pulse can begin immediately.
			const t = jobs && style === 'request' ? (progress - 0.32) / 0.68 : progress;
			shine(ctx, run, t, style);
		},
		admissions(ctx) {
			const line = jobs?.readLine('host');
			receive = false;
			signal = line ? (clock.playhead - line.lastAdmission) / 600 : -1;
			relay = line ? sorterPose(clock.playhead, line.lastAdmission, -Infinity, false) : 0;
			if (ingress && line) intakeLight(ctx, ingress, line, clock.playhead);
		},
		deck(ctx, deck) {
			for (let x = 16; x < deck.width; x += 32)
				for (let y = 16; y < deck.height; y += 32) {
					const p = project({ x, y });
					if (deckTiles.src) {
						const edge = Number(x + 16 === deck.width) + 2 * Number(y + 16 === deck.height);
						stampDeckTile(ctx, deckTiles, (x - 16) / 32, (y - 16) / 32, edge, p.x, p.y - 14);
					} else stamp(ctx, 'tile' + (x + 16 === deck.width ? 'E' : '') + (y + 16 === deck.height ? 'S' : ''), p.x, p.y);
				}
		},
		machine(ctx, n, playback, still) {
			const { x, sprite } = n;
			const y = n.y - rise;
			const line = sprite.art === 'rabbitmq' ? jobs?.readLine(n.id) : undefined;
			if (sprite.art === 'client') {
				if (drawCrane && crane)
					drawCrane(ctx, Math.round(x), Math.round(y), clock.playhead / crane.pace, still, signal, receive);
				else stamp(ctx, !still && receive ? 'receive' : 'client', x, y, still ? 0 : relay);
				return;
			}
			if (line) {
				const { lastAdmission, lastDispatch } = line;
				const phase = sorterPose(clock.playhead, lastAdmission, lastDispatch, still);
				const model =
					lastAdmission === lastDispatch ? 'rabbitmq' : lastAdmission > lastDispatch ? 'rabbitIn' : 'rabbitOut';
				const raised = usesRim(line);
				if (raised) packets!.railing(ctx, x, y, false);
				else stamp(ctx, 'rabbitRail', x, y);
				stamp(ctx, model, x, y + (raised ? rim.bodyY : 0), phase);
				packets!.unload(ctx, line, x, y, clock.playhead, still);
				if (jobs?.recentRefusal(n.id)) {
					ctx.fillStyle = '#ff7057';
					for (let i = -5; i <= 5; i++) {
						ctx.fillRect(x - 61 + i, y - 11 + i, 3, 3);
						ctx.fillRect(x - 61 + i, y - 11 - i, 3, 3);
					}
				}
				return;
			}
			const service = playback.occupancy(n.id)?.service;
			if (sprite.platform) {
				const t = service && service.end > service.start && clock.playhead >= service.start && clock.playhead < service.end
					? (clock.playhead - service.start) / (service.end - service.start) : -1;
				drawDeskPlatform(ctx, platform, x, n.y, t < 0 ? 0 : 1 + (service?.kind === 'read' ? 0 : serviceSteps + 1) + Math.round(serviceSteps * (still ? 0.5 : t)), !!n.pressure);
				if (n.modules?.length) stamp(ctx, service?.kind === 'read' ? 'sqliteRead' : 'sqlite',
					x + attachment[0], y + attachment[1], servicePose(clock.playhead, service, still));
				return;
			}
			const phase = servicePose(clock.playhead, service, still);
			if (sprite.art === 'celery') {
				if (phase > strokes) stamp(ctx, 'celeryReturn', x, y, phase - strokes);
				else stamp(ctx, 'celery', x, y, phase);
				return;
			}
			const read = service?.kind === 'read';
			const database = sprite.art === 'postgresql';
			const tier = Math.round(sprite.rise / (database ? 14 : 13));
			const row = database && read ? 'postgresRead' : sprite.art;
			stamp(ctx, tier ? row + (tier + 1) : row, x, y, phase);
			if (n.modules?.length)
				stamp(ctx, read ? 'sqliteRead' : 'sqlite', x + attachment[0], y + attachment[1], Math.ceil(phase / 2));
		},
	};
}
