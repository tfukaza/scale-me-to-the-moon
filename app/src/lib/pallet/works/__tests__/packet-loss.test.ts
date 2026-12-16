import { expect, it } from 'vitest';
import { campaign } from '../course';
import { FlightTrace } from '../flight-trace';
import { Playback } from '../playback';
import type { Mark } from '../types';

const run = (id: string, pins: number[]) =>
	new Playback(campaign.find((s) => s.key === 'kits/' + id)!, pins);
const pace = { screenAt: (at: number) => at * 80, simulatedAt: (t: number) => t / 80 };

it('keeps the preview quiet and never invents a return trip for an unsent pallet', () => {
	const play = run('first-server/1', [0, 0, 0, 0, 1]);
	play.seek(0);
	expect(play.flights.impacts).toEqual([]);
	play.seek(0, 1);
	expect(play.flights.impacts).toMatchObject([{ pad: 0, age: 0 }]);
	play.seek(1);
	expect(play.liftReply).toBeUndefined();
	expect(play.flights.visible).toEqual([]);
	play.seek(0);
	expect(play.flights.impacts).toEqual([]);
});

it('breaks at the correct outlet only when the operation tries to send to the missing DB', () => {
	const loose = run('first-server/1', [1, 0, 1, 1, 1]);
	const wired = run('first-server/1', [1, 1, 1, 1, 1]);
	expect(loose.passed).toBe(false);
	expect(wired.passed).toBe(true);
	for (const t of [0, 8.99, 9, 10, 14, 84, 149, 10, 10, 8]) {
		loose.seek(t);
		wired.seek(t);
		expect(wired.flights.impacts).toEqual([]);
		const at = t >= 84 ? t : 9;
		if (t < 9 || t === 14) expect(loose.flights.impacts).toEqual([]);
		else expect(loose.flights.impacts).toMatchObject([{ pad: 1, age: (t - at) * 80, output: t >= 84 ? 3 : 2 }]);
	}
	expect(loose.flights.legs.some((leg) => leg.cable === 12)).toBe(false);
	expect(wired.flights.legs.some((leg) => leg.cable === 12 && leg.end === 13)).toBe(true);
});

it('loses the copy at the split, not at the later timeout or when the writer deliberately declines', () => {
	const play = run('breaking-news/2', [1, 0, 0, 0]);
	const decline = run('breaking-news/2', [1, 1, 0, 0]);
	expect(decline.receipt.marks.some((m) => m.stage === 'Refused')).toBe(true);
	expect(decline.receipt.marks.some((m) => m.loss)).toBe(false);
	expect(play.receipt.marks.find((m) => m.loss)?.at).toBe(172);
	for (const at of [75, 149, 150, 172, 150]) {
		play.seek(at);
		expect(play.flights.impacts.length).toBe(Number(at === 150));
		if (at === 150) expect(play.flights.impacts[0]).toMatchObject({ cable: 23, reverse: false, age: 0 });
		expect(play.stations[2].reject).toBeUndefined();
	}
});

it('carries an ordinary request right up to a dead receiver and never lights a successful landing', () => {
	const play = run('breaking-news/3', [1, 0, 0, 0]);
	for (const at of [348, 408]) {
		play.seek(at - 0.1);
		expect(play.flights.visible.find((f) => f.end === at)?.hue).toBe('request');
		expect(play.flights.impacts).toEqual([]);
		play.seek(at);
		expect(play.flights.visible.some((f) => f.end === at)).toBe(false);
		expect(play.flights.impacts).toMatchObject([{ pad: 2, age: 0, cable: undefined }]);
	}
});

it('keeps both directions of a broken crossing, coalesces a wave and survives reverse seeking', () => {
	const lost: Mark = {
		pad: 2, at: 76, key: 3, op: 'drop', text: '',
		loss: { kind: 'link', at: 73, from: 3, to: 2, departed: 72, due: 76 },
	};
	const forward: Mark = { ...lost, loss: { ...lost.loss!, from: 2, to: 3 } };
	const trace = new FlightTrace([lost, { ...lost, key: 8 }, forward], pace);
	expect(trace.legs).toHaveLength(3);
	for (const at of [72, 73, 78, 73, 72]) {
		trace.seek(at);
		expect(trace.visible.map((f) => f.hue)).toEqual(at === 72 ? ['request', 'reply'] : []);
		expect(trace.impacts.map((hit) => hit.reverse)).toEqual(at === 73 ? [true, false] : []);
	}
});
