import { stamp } from '../cargo';
import { decks, flags } from './check-bank.json';
import { base, tens, units, lamps, relay } from './call-sign.json';
import { crewStatus, type JobStep, type JobTrack } from './job-trace';
import type { ReplayScale } from '../../game/pace';

export const signArt = '/machines/call-sign.png';
export const signFrame = base;
export const checkArt = '/machines/check-bank.png';
export const checkPins = [0, 1, 2] as const;
export const checkBase = (durable: boolean) => decks[Number(durable)];
export const checkFlag = (durable: boolean, pin: number, lit: boolean, lift: number) => {
	const poses = flags[Number(durable)][pin][Number(lit)];
	return poses[Math.round((poses.length - 1) * lift)];
};

export function checkLift(lit: boolean, changed: number | undefined, now: number, pace: ReplayScale, reduced: boolean) {
	if (changed === undefined || reduced) return Number(lit);
	const progress = Math.max(0, Math.min(1, (pace.screenAt(now) - pace.screenAt(changed)) / (lit ? 165 : 120)));
	return lit ? 1 - (1 - progress) ** 2 : 1 - progress ** 2;
}

export function checkPinFrame(durable: boolean, track: JobTrack, bits: number, pin: number, now: number, pace: ReplayScale, reduced: boolean) {
	const lit = !!(bits & (1 << pin));
	return checkFlag(durable, pin, lit, checkLift(lit, track.stampChangedAt(pin, now), now, pace, reduced));
}

/** The crew keeps the last answer while the relay follows its next GET. */
export function drawCallSign(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, track: JobTrack,
	now: number, pace: ReplayScale, reduced: boolean,
) {
	const step = track.at(now);
	const state = crewStatus(step);
	const failed = state === '404' || state === 'Failed';
	const lamp = failed ? 3 : state === 'Completed' ? 2 : state === 'ID' ? 0 : 1;
	instrument(c, art, x, y, step?.issued === undefined ? undefined : track.log.key, lamp);
	if (step?.issued === undefined) return;
	drawSignRelay(c, art, x, y, relayPull(step, now, pace, reduced));
}

export function closingRelay(elapsed: number) {
	const travel = Math.min(1, Math.max(0, elapsed) / 120);
	return 1 - (1 - travel) ** 2;
}

export function relayPull(step: JobStep, now: number, pace: ReplayScale, reduced: boolean) {
	const sent = step.pending;
	if (reduced) return Number(sent !== undefined);
	const screen = pace.screenAt(now);
	if (sent !== undefined) return closingRelay(screen - pace.screenAt(sent));
	const reply = step.reply;
	if (reply?.request?.operation !== 'Read') return 0;
	const returned = pace.screenAt(reply.at);
	const lift = closingRelay(returned - pace.screenAt(reply.request.at));
	return lift * releasingRelay(screen - returned);
}

/** The relay drops back 135 ms after the answer returns. */
export function releasingRelay(elapsed: number) {
	const release = Math.min(1, Math.max(0, elapsed) / 135);
	return 1 - release ** 2;
}

export function drawSignRelay(c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, pull: number) {
	const frame = Math.ceil(relay.length * pull);
	if (frame) stamp(c, art, x, y, relay[frame - 1]);
}

export function instrument(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, id: number | undefined, lamp: number,
) {
	stamp(c, art, x, y, base);
	if (id === undefined) return;
	if (id >= 0 && id < 100 && Number.isInteger(id)) {
		stamp(c, art, x, y, tens[Math.floor(id / 10)]);
		stamp(c, art, x, y, units[id % 10]);
	}
	stamp(c, art, x, y, lamps[lamp]);
}
