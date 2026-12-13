import { describe, expect, it } from 'vitest';
import { idlePace, jobTiming, PaceClock, trafficAhead, webTiming } from '../pace';
import { Traffic, withMounted } from '../traffic';

describe('PaceClock', () => {
	it('plays busy floors at pace × speed and remembers the previous frame', () => {
		const clock = new PaceClock();
		expect(clock.advance(16, 1 / 16, 1, true)).toBe(1);
		expect(clock.advance(16, 1 / 16, 4, true)).toBe(5);
		expect(clock.previous).toBe(1);
	});

	it('skips ahead while nothing is on the floor', () => {
		const clock = new PaceClock();
		clock.advance(10, 1 / 16, 1, false);
		expect(clock.playhead).toBe(10 * idlePace);
	});

	it('caps a long frame, such as a background tab', () => {
		const clock = new PaceClock();
		clock.advance(60_000, 1, 1, true);
		expect(clock.playhead).toBe(100);
	});

	it('holds at the model horizon and restarts where it is reset to', () => {
		const clock = new PaceClock();
		clock.advance(50, 1, 1, true);
		clock.hold(20);
		expect([clock.previous, clock.playhead]).toEqual([0, 20]);
		clock.reset(5);
		expect([clock.previous, clock.playhead]).toEqual([5, 5]);
	});

	it('plays web levels in real time at 64× and a simulated second per 250 ms at 256×', () => {
		expect(webTiming.pace * 64).toBe(1);
		expect(webTiming.pace * 256 * 250).toBe(1000);
		expect(webTiming.speeds).toEqual([1, 4, 16, 64, 256]);
		expect(jobTiming.pace).toBe(1);
	});

	it('knows whether traffic lies ahead of the playhead', () => {
		const t = new Traffic();
		expect(trafficAhead(t, 0)).toBe(false);
		t.leg({ id: 1, kind: 'read' }, 'a', 'b', 10, 14);
		expect(trafficAhead(t, 12)).toBe(true);
		expect(trafficAhead(t, 15)).toBe(false);
		t.stay({ id: 1, kind: 'read' }, 'b', 14, 14, 40);
		expect(trafficAhead(t, 30)).toBe(true);
	});

	it('counts the traffic of floors mounted on the floor', () => {
		const host = new Traffic(), bay = new Traffic();
		bay.leg({ id: 1, kind: 'read' }, 'a', 'b', 100, 104);
		expect(trafficAhead(withMounted(host, [bay]), 50)).toBe(true);
		expect(trafficAhead(withMounted(host, [bay]), 105)).toBe(false);
	});
});
