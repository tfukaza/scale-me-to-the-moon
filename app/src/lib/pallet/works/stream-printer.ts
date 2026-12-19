import { stamp } from '../cargo';
import type { ReplayScale } from '../../game/pace';
import type { StreamTicket, StreamTrace } from './stream-trace';
import { instrument } from './call-sign';
import { done, idle, paper } from './stream-printer.json';

export const teletypeArt = '/machines/stream-printer.png';

export function printerFrame(received: number, total: number, returnStroke?: number) {
	if (returnStroke !== undefined) return done[Math.round((done.length - 1) * returnStroke)];
	if (!received) return idle;
	const index = Math.floor((received - 1) * paper.length / Math.max(1, total - 1));
	return paper[Math.min(paper.length - 1, index)];
}

/** A partial strip stays in the guide until a measured delivery releases it. */
export function printerAt(ticket: StreamTicket | undefined, now: number, pace: ReplayScale, reduced: boolean) {
	const received = ticket?.stream?.receivedAt(now) ?? 0;
	const arrived = ticket?.delivery?.at;
	if (arrived === undefined || now < arrived) return printerFrame(received, ticket?.count ?? 0);
	const elapsed = pace.screenAt(now) - pace.screenAt(arrived);
	return printerFrame(received, ticket?.count ?? 0, reduced ? 1 : printerReturn(elapsed));
}

/** The feed rollers wait 45 ms, then draw the sheet down over 300 ms. */
export function printerReturn(elapsed: number) {
	const progress = Math.min(1, Math.max(0, (elapsed - 45) / 300));
	return progress * progress * (3 - 2 * progress);
}

/** The paper is a partial answer. Only the last token releases the parts. */
export function drawStreamSign(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, stream: StreamTrace, now: number,
) {
	const t = stream.current;
	const active = t && now >= t.request.at;
	const refused = active && !t.stream && t.queue && now >= t.queue.at;
	const lamp = refused ? 3 : stream.reply ? 2 : stream.received ? 1 : 0;
	instrument(c, art, x, y, active ? t.key : undefined, lamp);
}

export function drawPrinter(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, ticket: StreamTicket | undefined,
	now: number, pace: ReplayScale, reduced: boolean,
) {
	stamp(c, art, x, y, printerAt(ticket, now, pace, reduced));
}
