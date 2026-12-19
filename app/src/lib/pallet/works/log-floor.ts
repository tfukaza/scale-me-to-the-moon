import { aperture, packet, stamp } from '../cargo';
import { gridCargo } from './grid-cargo';
import { stampPiece } from './loose-part';
import { fittingArt, paintHoist } from './platform-art';
import { partArt } from './returns';
import { groundOffset } from '$lib/render/workshop-camera';
import type { LogTrace } from './log-trace';
import type { ReplayPace } from './replay-pace';
import frames from './log-paper.json';

export const logArt = '/machines/pallet-log.png';

function ease(t: number) {
	const p = Math.max(0, Math.min(1, t));
	return p * p * (3 - 2 * p);
}

// Reels carry the retained receipts. A pickup sweeps the reader over
// the original while a separate lift sends the copied part to the fiber.
export function logFloor(
	c: CanvasRenderingContext2D, images: Record<string, HTMLImageElement>, x: number, y: number,
	log: LogTrace, now: number, screen: number, pace: Pick<ReplayPace, 'screenAt' | 'length'>, reduced: boolean,
) {
	const sheet = images[logArt];
	const still = reduced || screen >= pace.length;
	const last = log.last;
	const elapsed = last ? screen - pace.screenAt(last.at) : Infinity;
	const turning = last && last.action !== 'skip' && elapsed < 560;
	const angle = turning && !still ? Math.round(16 * ease(elapsed / 560)) % 16 : 0;
	stamp(c, sheet, x, y, frames.base[0]);
	stamp(c, sheet, x, y, frames.drive[angle]);
	let latch = 0;
	for (const event of log.windows) {
		if (!event) continue;
		const mark = event.ticket.append;
		if (event.action === 'skip') {
			const since = screen - pace.screenAt(event.at);
			latch = still ? 15 : 9 + Math.min(6, Math.floor(Math.max(0, since) / 38));
		} else if (mark.op === 'wait' && mark.until !== undefined) {
			const age = screen - pace.screenAt(mark.at);
			if (now < mark.until) latch = Math.max(latch, still ? 7 : Math.min(7, 1 + Math.floor(age / 42)));
			else if (!still) latch = Math.max(latch, 6 - Math.floor((screen - pace.screenAt(mark.until)) / 38));
		}
	}
	stamp(c, sheet, x, y, frames.latch[latch]);
	for (let i = 0; i < log.windows.length; i++) {
		const event = log.windows[i];
		const file = frames.files[i], bed = frames.seats[i];
		const fx = x + file[0], fy = y + file[1];
		const u = x + bed[0], v = y + bed[1];
		const append = event?.ticket.append;
		const age = still || !event ? Infinity : screen - pace.screenAt(event.at);
		const expire = event?.action === 'expire';
		const copy = event?.action === 'pickup' && now < event.end;
		const progress = copy ? reduced ? 0.5 : (now - event.at) / (event.end - event.at) : 0;
		const part = event?.ticket.part;
		if (append) {
			const strip = (append.version ?? 1) >= 2 ? frames.revised : frames.original;
			// An initial receipt is already loaded when replay opens.
			const feed = expire ? 1 - ease((age - 150) / 315) :
				append.at === 0 || still || event.action !== 'append' ? 1 : ease((screen - pace.screenAt(append.at)) / 340);
			const height = Math.round(feed * strip.length);
			if (height) stamp(c, sheet, fx, fy, strip[height - 1]);
		}
		const stroke = expire && age < 400 ? 11 + Math.round(5 * ease(age / 260))
			: copy ? Math.round(10 * ease(Math.min(progress, 1 - progress) / 0.41)) : 0;
		stamp(c, sheet, fx, fy, frames.shoe[stroke]);

		const half = Math.min(progress, 1 - progress);
		const surface = v - groundOffset;
		paintHoist(c, images[fittingArt], u, surface, false, Math.round(6 * ease(half / 0.12)));
		if (half >= 0.12 && append) {
			const drop = Math.round((part ? 30 : 16) * (1 - ease((half - 0.12) / 0.21)));
			const jaw = Math.round(2 * ease((half - 0.27) / 0.1));
			if (drop) aperture(c, u, surface, 12);
			paintHoist(c, images[fittingArt], u, surface + drop, false, 7 + jaw);
			if (part) stampPiece(c, images[partArt], images[gridCargo], u, v + drop, part, 0);
			else packet(c, u, surface + drop + 5, append.stockKey ?? append.key, true);
			paintHoist(c, images[fittingArt], u, surface + drop, false, 10 + jaw);
			if (drop) c.restore();
		}
		const light = event?.action === 'skip' ? 4 : expire && age < 460 ? 3 :
			copy ? part ? 5 + part.part : 2 : event?.action === 'append' && age < 340 ? 1 : 0;
		stamp(c, sheet, u, v, frames.lens[light]);
	}
}
