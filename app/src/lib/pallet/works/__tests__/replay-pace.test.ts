import { expect, it } from 'vitest';
import { PaceClock } from '../../../game/pace';
import { sorterPose } from '../../../factory/lunar-transit';
import { messageHopMs } from '../../../game/traffic';
import { campaign } from '../course';
import { Playback } from '../playback';
import { arrival, departure, ReplayPace } from '../replay-pace';
import type { Mark } from '../types';
import { builds } from './course-fixture';

function playback(key: string) {
	return new Playback(
		campaign.find((s) => s.key === 'kits/' + key)!,
		builds[key],
	);
}
function hop(at: number, pad = 1): Mark {
	return { at, from: 0, pad, op: 'read', key: 1, text: 'copy' };
}
const day = 86_400_000;

it('keeps the entire opening request legible at one steady rate', () => {
	const p = playback('first-server/1');
	const { pace } = p;
	expect(pace.length).toBe(18240);
	expect(pace.screenAt(4)).toBe(320);
	expect(pace.screenAt(9) - pace.screenAt(4)).toBe(400);
	expect(pace.screenAt(45) - pace.screenAt(13)).toBe(2560);
	expect(pace.screenAt(53)).toBe(4240);
	expect(pace.screenAt(75) - pace.screenAt(53)).toBe(1760);
	expect(pace.compressed(150)).toBe(false);
});

it('follows the first short reservation through both chambers on the existing playback clock', () => {
	const run = playback('sharding/1');
	const { pace, receipt } = run;
	expect(pace.screenAt(9) - pace.screenAt(4)).toBeCloseTo(1200);
	expect(pace.screenAt(8) - pace.screenAt(6.5)).toBeCloseTo(360);
	expect(pace.screenAt(13) - pace.screenAt(9)).toBeCloseTo(320);
	expect(pace.screenAt(22.5) - pace.screenAt(20)).toBeCloseTo(320);
	expect(pace.screenAt(25) - pace.screenAt(22.5)).toBeCloseTo(320);
	expect(pace.compressed(9)).toBe(false);
	expect(pace.simulatedAt(pace.screenAt(7.25))).toBeCloseTo(7.25);
	const blocked = new ReplayPace({
		duration: receipt.duration,
		marks: receipt.marks.map((m) => (m.routeVia ? { ...m, routeVia: 'filter' } : m)),
	});
	expect(blocked.screenAt(9)).toBe(pace.screenAt(9));
	expect(pace.length).toBeLessThanOrEqual(24000.00001);
});

it('keeps the second serial request and its two return hops visible without stretching the whole stream', () => {
	const { pace, receipt } = playback('knowledge-assistant/2');
	const chain = receipt.marks.filter((m) => m.localWork?.length === 2);
	const reply = receipt.marks.find((m) => m.op === 'reply' && m.request === chain[1].request)!;
	const { localWork } = chain[1];
	const span = (a: number, b: number) => pace.screenAt(b) - pace.screenAt(a);
	expect(span(departure(chain[1]), arrival(chain[1]))).toBeCloseTo(320);
	for (const { start, end } of localWork!) expect(span(start, end)).toBeCloseTo(320);
	expect([departure(reply), arrival(reply)]).toEqual([581, 585]);
	expect(span(577, 581)).toBeCloseTo(320);
	expect(span(581, 585)).toBeCloseTo(320);
	expect(span(chain[2].at, chain[2].until!)).toBeLessThan(320);
	expect(pace.length).toBeLessThanOrEqual(24000.00001);
});

it('shows a short I/O reservation and reader pack within their recorded bounds', () => {
	const upload = playback('upload-intake/3').pace;
	expect(upload.screenAt(6.5) - upload.screenAt(4)).toBeCloseTo(320);
	const { pace, receipt } = playback('celebrity/1');
	const pack = receipt.marks.find((m) => m.readerWork)?.readerWork?.find((w) => w.phase === 'pack')!;
	expect(pack.end - pack.start).toBe(0.5);
	expect(pace.screenAt(pack.end) - pace.screenAt(pack.start)).toBeCloseTo(240);
	expect(pace.simulatedAt(pace.screenAt(pack.end))).toBe(pack.end);
});

it('shows the opening wave as one overlapping batch, independent of fan-out or copy labels', () => {
	const marks = [hop(0), hop(204), hop(804), hop(808, 2)];
	const one = new ReplayPace({ duration: 6000, marks });
	const many = new ReplayPace({
		duration: 6000,
		marks: marks.flatMap((m) => Array.from({ length: 16 }, (_, key) => ({ ...m, key, text: '?' }))),
	});
	for (const at of [0, 200, 204, 612, 800, 804, 808, 6000]) expect(one.screenAt(at)).toBe(many.screenAt(at));
	expect(one.screenAt(204) - one.screenAt(200)).toBeCloseTo(320);
	expect(one.screenAt(808) - one.screenAt(800)).toBeCloseTo(640);
	expect(one.compressed(600)).toBe(true);
	expect(one.compressed(803)).toBe(false);
	expect(departure(hop(0))).toBe(0);
	expect(departure({ ...hop(17), departed: 16 })).toBe(16);
	expect(departure(hop(17))).toBe(13);
	// Handoff motion on the broker follows the very same clock.
	expect(sorterPose(one.simulatedAt(one.screenAt(204) + 155), 204, 0, false, one)).toBe(5);
});

it('lets one slip clear the inlet at each sparse visit without stretching a simultaneous wave', () => {
	const first = playback('celebrity/1');
	for (const at of [804, 2604, 4404]) {
		const start = first.pace.screenAt(at);
		expect(first.pace.screenAt(at + 0.5) - start).toBeCloseTo(320);
		expect(first.pace.simulatedAt(start + 160)).toBeCloseTo(at + 0.25);
		expect(first.moduleTrace!.at(at + 0.25).sockets[6].inlet?.count).toBe(1);
		expect(first.moduleTrace!.at(at + 0.5).sockets[6].inlet).toBeUndefined();
	}
	expect(first.receipt.marks.filter(m => m.slip).map(m => m.at)).toEqual([838.5, 2638.5, 4438.5]);
	const wave = playback('celebrity/2').pace;
	expect(wave.screenAt(808) - wave.screenAt(804)).toBeCloseTo(320);
});

it('groups a staggered queue and limits close looks on a long stream of individual requests', () => {
	const read = (at: number, start = at): Mark => ({
		...hop(at),
		readerWork: [{ phase: 'prep', source: 'filter', arrive: at, start, end: start + 0.5 }],
	});
	const pace = new ReplayPace({
		duration: 6000,
		marks: [read(100), read(100.25, 100.5), read(200), read(300), read(400), read(500)],
	});
	expect(pace.screenAt(101) - pace.screenAt(100)).toBeCloseTo(320);
	expect(pace.simulatedAt(pace.screenAt(100) + 80)).toBeCloseTo(100.25);
	for (const at of [200, 300]) expect(pace.screenAt(at + 0.5) - pace.screenAt(at)).toBeCloseTo(320);
	for (const at of [400, 500]) expect(pace.screenAt(at + 0.5) - pace.screenAt(at)).toBeLessThanOrEqual(40);
	expect(pace.length).toBeLessThanOrEqual(24000.00001);
});

it('resumes inside a route and crosses rate changes without losing any part of the frame', () => {
	const { pace } = playback('celebrity/2');
	const clock = new PaceClock();
	clock.reset(195);
	const start = pace.screenAt(195);
	for (const speed of [0.25, 1, 2, 4]) {
		clock.reset(195);
		for (let i = 0; i < 48; i++) clock.advance(25, pace, speed, true);
		expect(clock.playhead).toBeCloseTo(pace.simulatedAt(start + 1200 * speed), 8);
	}
	clock.reset(195);
	clock.advance(60_000, pace, 1, true);
	expect(pace.screenAt(clock.playhead) - start).toBeCloseTo(100);
	clock.reset(804);
	clock.advance(0, pace, 1, true);
	expect(clock.playhead).toBe(804);
});

it('charges no time for an empty recording and preserves 250 ms per calendar day', () => {
	const empty = new ReplayPace({ duration: 0, marks: [] });
	expect(empty.length).toBe(0);
	const { pace } = playback('cloud-migration/1');
	expect(pace.screenAt(day)).toBe(250);
	expect(pace.simulatedAt(250)).toBe(day);
	expect(pace.length).toBe(365 * 250);
	expect(pace.compressed(35 * day)).toBe(false);
});

it('round-trips every board and preserves its verdict, even on rewind and fast-forward', () => {
	let crossings = 0;
	let pickups = 0;
	for (const board of campaign) {
		for (const pins of [board.card.start, builds[board.key.slice(5)]]) {
			const run = new Playback(board, pins);
			const { pace, receipt } = run;
			const { duration, marks } = receipt;
			const times = [0, ...marks.map((m) => m.at), duration];
			let prev = 0;
			for (const t of times) {
				const screen = pace.screenAt(t);
				if (screen < prev || Math.abs(pace.simulatedAt(screen) - t) > 0.00001)
					throw new Error(board.key + ' at ' + t + ' ms');
				prev = screen;
			}
			if (duration < day) {
				expect(pace.length, board.key).toBeLessThanOrEqual(24000.00001);
				const hops = marks.filter((m) => m.from !== undefined && m.from !== m.pad);
				const first = hops.find((m) => arrival(m) - departure(m) >= messageHopMs);
				if (first) {
					const visible = pace.screenAt(arrival(first)) - pace.screenAt(departure(first));
					expect(visible, board.key).toBeGreaterThanOrEqual(250);
					crossings++;
				} else {
					// Prefer a pickup during play. Some boards only dispatch at
					// zero, where the parked preview precedes an explicit step.
					const instant = hops.filter((m) => m.departed === arrival(m));
					const pickup = instant.find((m) => arrival(m) > 0) ?? instant[0];
					if (pickup) {
						const time = arrival(pickup);
						expect(departure(pickup), board.key).toBe(time);
						run.seek(Math.max(0, time - 0.01));
						expect(
							run.flights.visible.some((f) => f.mark === pickup),
							board.key,
						).toBe(false);
						run.seek(time, marks.indexOf(pickup));
						const glow = run.flights.visible.find((f) => f.mark === pickup);
						expect(glow?.strength, board.key).toBe(1);
						pickups++;
					}
				}
			} else expect(pace.length).toBeCloseTo((duration / day) * 250);
			run.seek(duration);
			run.seek(0);
			const clock = new PaceClock();
			for (let frame = 0; frame <= Math.ceil(pace.length / 400) && clock.playhead < duration; frame++) {
				clock.advance(100, pace, 4, true);
				clock.hold(duration);
				run.seek(clock.playhead);
			}
			expect(clock.playhead, board.key).toBe(duration);
			expect(run.passed, board.key).toBe(pins !== board.card.start);
			expect(run.receipt).toBe(receipt);
		}
	}
	expect(crossings).toBeGreaterThan(0);
	expect(pickups).toBeGreaterThan(0);
	expect(crossings + pickups).toBeGreaterThanOrEqual(200);
}, 30000);

it('lets a player follow the first reuse on each side of an edit and the refill between them', () => {
	const { pace } = playback('viral-link/2');
	for (const start of [850, 854, 858, 862, 1804, 1808, 1816, 1820, 1850, 1854, 1858, 1862]) {
		expect(pace.screenAt(start + 4) - pace.screenAt(start)).toBeGreaterThanOrEqual(250);
	}
	expect(pace.length).toBeLessThanOrEqual(24000.00001);
});
