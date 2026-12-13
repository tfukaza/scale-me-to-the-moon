import { describe, expect, it } from 'vitest';
import { Traffic } from '../../game/traffic';
import { dotsPerMachine, TrafficPlayback, type DotStyle, type PlaybackFrame } from '../traffic-playback';

const routes = [{ id: 'app>db', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }], length: 100, down: false }];
const nodes = [{ id: 'app', x: 0, y: 0 }, { id: 'db', x: 100, y: 0 }];
function paint(traffic: Traffic, playhead: number, previous = playhead, still = false) {
	const streaks: number[] = [], dots: { x: number; style: DotStyle }[] = [], more: number[] = [];
	const frame: PlaybackFrame = { routes, nodes, traffic, playhead, previous, scale: 1, still };
	new TrafficPlayback().paint(frame, {
		streak: (_points, count) => streaks.push(count),
		dot: (x, _y, style) => dots.push({ x, style }),
		more: (_x, _y, count) => more.push(count),
	});
	return { streaks, dots, more };
}
const read = (id: number) => ({ id, kind: 'read' as const });

describe('TrafficPlayback', () => {
	it('draws a crossing leg as a streak and the machine stay as a dot', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 10);
		t.stay(read(1), 'db', 10, 10, 50);
		expect(paint(t, 5).streaks.length).toBe(1);
		expect(paint(t, 5).dots).toHaveLength(0);
		expect(paint(t, 20).dots).toEqual([{ x: 100, style: 'request' }]);
		expect(paint(t, 60).dots).toHaveLength(0);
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

	it('merges legs crossed between frames into one streak per cable, and none in reduced motion', () => {
		const t = new Traffic();
		for (let i = 0; i < 5; i++) t.leg(read(i), 'app', 'db', 100 + i, 104 + i);
		expect(paint(t, 1000, 0).streaks.length).toBe(1);
		expect(paint(t, 102, 102, true).streaks.length).toBe(0);
	});

	it('finds busy machines near the playhead', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 4);
		const busy = TrafficPlayback.busy(t, 2, 100, new Set());
		expect([...busy].sort()).toEqual(['app', 'db']);
		expect(TrafficPlayback.busy(t, 500, 100, new Set()).size).toBe(0);
	});
});
