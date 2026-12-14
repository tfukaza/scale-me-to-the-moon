import { QueueLine } from '../../game/resources/broker';
import { describe, expect, it } from 'vitest';
import { Traffic, withMounted } from '../../game/traffic';
import { dotsPerCable, dotsPerMachine, glowAlpha, minCrossMs, TrafficPlayback, type DotStyle, type PlaybackFrame } from '../traffic-playback';

const routes = [{ id: 'app>db', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }], length: 100, down: false }];
const nodes = [{ id: 'app', x: 0, y: 0 }, { id: 'db', x: 100, y: 0 }];
/** Paints one frame. Pass the same `playback` and a `realNow` to play frames in sequence at a known speed. */
function paint(traffic: Traffic, playhead: number, previous = playhead, still = false, playback = new TrafficPlayback(), realNow = 0) {
	const streaks: number[] = [], dots: { x: number; style: DotStyle }[] = [], more: number[] = [];
	const frame: PlaybackFrame = { routes, nodes, traffic, playhead, previous, scale: 1, still, realNow };
	playback.paint(frame, {
		streak: (_points, _count, style) => streaks.push(style.alpha),
		dot: (x, _y, style) => dots.push({ x, style }),
		more: (_x, _y, count) => more.push(count),
	});
	return { streaks, dots, more };
}
/** A playback that has watched simulated time run at `rate` simulated ms per real ms up to `playhead`. */
function playing(traffic: Traffic, playhead: number, rate = 1) {
	const playback = new TrafficPlayback();
	paint(traffic, playhead - 100 * rate, undefined, false, playback, playhead / rate - 100);
	return playback;
}
const read = (id: number) => ({ id, kind: 'read' as const });

describe('TrafficPlayback', () => {
	it('shows accepted batches on the installed inlet without adding synthetic legs or using disconnected wires', () => {
		const traffic = new Traffic(), line = new QueueLine();
		line.intake = { from: 'app', cable: 'app>db' };
		line.recordAdmission(0);
		line.recordAdmission(0);
		const frame = { nodes: [nodes[0], { ...nodes[1], line }], routes, traffic, playhead: 90, previous: 0, scale: 1 };
		const playback = new TrafficPlayback();
		const flashes: number[] = [];
		const painter = {
			flash: (path: readonly { x: number }[], count: number) => flashes.push(path[count - 1].x),
			dot() {}, more() {}, streak() {},
		};
		playback.paint(frame, painter);
		playback.paint({ ...frame, still: true }, painter);
		playback.paint({ ...frame, routes: [{ ...routes[0], down: true }] }, painter);
		expect(flashes).toEqual([50, 10]);
		expect(traffic.legs).toHaveLength(0);
	});

	it('draws optical flashes around bends and suppresses only the single crate carried by a lift', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 100);
		t.stay(read(2), 'app', 0, 0, 90);
		t.stay(read(3), 'app', 0, 0, 90);
		t.stay(read(4), 'app', 0, 90, 120);
		const path = [{ x: 0, y: 0 }, { x: 45, y: 0 }, { x: 45, y: 55 }];
		const dots: DotStyle[] = [];
		const flashes: { x: number; y: number }[][] = [];
		new TrafficPlayback().paint({
			nodes: [{ ...nodes[0], sprite: { lift: 'nodejs' } }, nodes[1]],
			routes: [{ ...routes[0], pts: path }], traffic: t, playhead: 50, previous: 50, scale: 1,
		}, {
			flash: (points, count) => flashes.push(points.slice(0, count)),
			dot: (_x, _y, style) => dots.push(style), more() {}, streak() {},
		});
		expect(flashes).toEqual([[{ x: 34, y: 0 }, { x: 45, y: 0 }, { x: 45, y: 5 }]]);
		expect(dots).toEqual(['request', 'waiting']);
	});

	it('draws a crossing leg as a dot travelling along the cable, then as a dot at the machine', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 10);
		t.stay(read(1), 'db', 10, 10, 50);
		expect(paint(t, 5)).toMatchObject({ dots: [{ x: 50, style: 'request' }], streaks: [expect.any(Number)] });
		expect(paint(t, 20).dots).toEqual([{ x: 100, style: 'request' }]);
		expect(paint(t, 60).dots).toHaveLength(0);
	});

	it('runs a reply back from the far end of its cable', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 10, true);
		expect(paint(t, 2.5).dots).toEqual([{ x: 75, style: 'reply' }]);
	});

	it('lets a modeled link draw both directions over the same path without the standard dots or streak', () => {
		const traffic = new Traffic();
		traffic.leg(read(1), 'app', 'db', 0, 4);
		traffic.leg(read(2), 'app', 'db', 0, 4, true);
		traffic.stay(read(3), 'db', 0, 0, 200);
		const pulses: [string, number, DotStyle][] = [];
		const playback = new TrafficPlayback();
		const unexpected = () => { throw new Error('Unexpected standard traffic marker'); };
		playback.paint({ routes, nodes, traffic, playhead: 50, previous: 0, scale: 1, still: false,
			integrated: true, pulseDuration: 200 }, {
			pulse: (route, t, style) => pulses.push([route.id, t, style]),
			dot: unexpected, more: unexpected, streak: unexpected,
		});
		expect(pulses).toEqual([['app>db', 0.25, 'request'], ['app>db', 0.75, 'reply']]);
		expect(playback.occupancy('db')?.serving).toBe(1);
	});

	it('stretches a crossing too quick to see and lands the packet on its machine afterwards', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 1000, 1004);
		t.stay(read(1), 'db', 1004, 1004, 5000);
		// Simulated time plays at one ms per real ms, so the 4 ms hop is drawn over `minCrossMs`.
		const playback = playing(t, 1000);
		const half = 1000 + minCrossMs / 2;
		expect(paint(t, half, undefined, false, playback, half).dots).toEqual([{ x: 50, style: 'request' }]);
		const landed = 1000 + minCrossMs + 1;
		expect(paint(t, landed, undefined, false, playback, landed).dots).toEqual([{ x: 100, style: 'request' }]);
	});

	it('shows queued packets dimmed behind the one in service, capped with a count', () => {
		const t = new Traffic();
		for (let i = 0; i < 12; i++) t.stay(read(i), 'db', 0, i * 10, i * 10 + 10);
		const { dots, more } = paint(t, 5);
		expect(dots.filter(d => d.style === 'request')).toHaveLength(1);
		expect(dots.filter(d => d.style === 'waiting')).toHaveLength(dotsPerMachine - 1);
		expect(more).toEqual([12 - dotsPerMachine]);
	});

	it('draws a waiting packet at the machine whose pool it waits on', () => {
		const t = new Traffic();
		t.stay(read(1), 'app', 0, 30, 40, { waitsAt: 'db' });
		expect(paint(t, 10).dots).toEqual([{ x: 100, style: 'waiting' }]);
	});

	it('flashes rejections and blinks a packet that came and went between frames', () => {
		const t = new Traffic();
		t.stay(read(1), 'db', 10, 10, 10, { rejected: true });
		expect(paint(t, 12, 0).dots).toEqual([{ x: 100, style: 'rejected' }]);
		const quick = new Traffic();
		quick.stay(read(2), 'db', 3, 3, 6);
		expect(paint(quick, 10, 0).dots).toEqual([{ x: 100, style: 'request' }]);
	});

	it('lights a busy cable with one dim glow instead of drawing every packet', () => {
		const t = new Traffic();
		for (let i = 0; i < 60; i++) t.leg(read(i), 'app', 'db', 900 + i, 904 + i);
		const busy = paint(t, 1000, undefined, false, playing(t, 1000), 1000);
		expect(busy.streaks).toEqual([glowAlpha]);
		expect(busy.dots).toHaveLength(0);
		expect(paint(t, 1000, undefined, true, playing(t, 1000), 1000).streaks).toHaveLength(0);
	});

	it('thins the dots on a fairly busy cable and lights even a single short crossing', () => {
		const t = new Traffic();
		for (let i = 0; i < 4 * dotsPerCable; i++) t.leg(read(i), 'app', 'db', 0, 1000);
		const dots = paint(t, 500).dots.length;
		expect(dots).toBeGreaterThan(0);
		expect(dots).toBeLessThan(2 * dotsPerCable);
		const quiet = new Traffic();
		quiet.leg(read(1), 'app', 'db', 990, 994);
		expect(paint(quiet, 1000, undefined, false, playing(quiet, 1000), 1000).streaks[0]).toBeGreaterThan(0.2);
		expect(paint(quiet, 1300, undefined, false, playing(quiet, 1300), 1300).streaks[0]).toBeLessThan(0.2);
		expect(paint(quiet, 1400, undefined, false, playing(quiet, 1400), 1400).streaks).toHaveLength(0);
	});

	it('finds busy machines near the playhead', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 4);
		const busy = TrafficPlayback.busy(t, 2, 100, new Set());
		expect([...busy].sort()).toEqual(['app', 'db']);
		expect(TrafficPlayback.busy(t, 500, 100, new Set()).size).toBe(0);
	});

	it('plays the floors mounted on the floor together with its own packets', () => {
		const host = new Traffic(), bay = new Traffic();
		host.stay(read(1), 'app', 0, 0, 50);
		bay.leg(read(2), 'app', 'db', 0, 400);
		bay.stay(read(3), 'db', 0, 0, 50);
		bay.stay(read(4), 'db', 0, Infinity, Infinity);
		const view = withMounted(host, [bay]);
		const streaks: number[] = [], dots: { x: number; style: DotStyle }[] = [];
		new TrafficPlayback().paint({ routes, nodes, traffic: view, playhead: 20, previous: 20, scale: 1, realNow: 0 }, {
			streak: (_points, _count, style) => streaks.push(style.alpha),
			dot: (x, _y, style) => dots.push({ x, style }),
			more: () => {},
		});
		// One dot travelling on the cable, one served at each machine and one waiting at the database.
		expect(dots.filter(dot => dot.style === 'request')).toHaveLength(3);
		expect(dots.filter(dot => dot.style === 'waiting')).toHaveLength(1);
		expect(dots.some(dot => dot.x > 0 && dot.x < 100)).toBe(true);
		expect([...TrafficPlayback.busy(view, 20, 0, new Set())].sort()).toEqual(['app', 'db']);
	});
});
