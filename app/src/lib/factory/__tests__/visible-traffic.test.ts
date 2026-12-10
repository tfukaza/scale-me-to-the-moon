import { describe, expect, it } from 'vitest';
import type { FloorFrame, FloorRoute } from '../floor-renderer';
import { visitPackets } from '../traffic-animation';
import { packetDiameter, VisibleTraffic } from '../visible-traffic';

function route(id: string, y = 0): FloorRoute {
	return {
		id,
		pts: [
			{ x: 0, y },
			{ x: 100, y },
		],
		length: 100,
		down: false,
		mismatch: '',
	};
}

describe('visible floor traffic', () => {
	it('advances requests and replies in opposite lanes and follows each bend', () => {
		const path = [
			{ x: 0, y: 0 },
			{ x: 0, y: 0 },
			{ x: 60, y: 0 },
			{ x: 60, y: 40 },
		];
		const at = (phase: number, reply = false) => {
			const markers: number[][] = [];
			visitPackets(path, 100, 1, phase, reply, 1, (...p) => markers.push(p));
			expect(markers).toHaveLength(1);
			return markers[0];
		};
		expect(at(0.2)).toEqual([20, -3.6]);
		expect(at(0.3)).toEqual([30, -3.6]);
		expect(at(0.2, true)).toEqual([30, 3.6]);
		expect(at(0.3, true)).toEqual([20, 3.6]);
		expect(at(0.8)).toEqual([63.6, 20]);
	});
	it('keeps public ingress and distant bays represented in a crowded overview', () => {
		const routes = Array.from({ length: 120 }, (_, i) => route('bay' + i, i * 10));
		routes.push(route('fiber>gateway', 1400));
		const f: FloorFrame = {
			frame: { left: 0, top: -100, width: 3900, height: 2200 },
			scale: 0.1,
			nodes: [],
			routes,
			flow: new Map(routes.map((r) => [r.id, 100])),
			replyFlow: new Map([['fiber>gateway', 10]]),
			ingressId: 'fiber',
			speed: 1,
			paused: false,
		};
		const traffic = new VisibleTraffic();
		traffic.update(f);
		const ys: number[] = [],
			replies: number[] = [];
		traffic.paint(
			0.2,
			0.1,
			(_, y) => ys.push(y),
			(_, y) => replies.push(y),
		);
		expect(ys.length + replies.length).toBeLessThanOrEqual(36);
		expect(ys.some((y) => y > 950 && y < 1200)).toBe(true);
		expect(ys.at(-1)).toBeCloseTo(1364);
		expect(replies).toEqual([1436]);
	});
	it('grows dots on screen at each zoom level while keeping them visible in the overview', () => {
		const screenDiameter = (zoom: number) => packetDiameter(zoom) * zoom;
		expect(screenDiameter(0.067)).toBeGreaterThanOrEqual(2);
		expect(screenDiameter(0.25)).toBeGreaterThan(screenDiameter(0.067));
		expect(screenDiameter(0.5)).toBeGreaterThan(screenDiameter(0.25));
		expect(screenDiameter(1)).toBeGreaterThan(screenDiameter(0.5));
	});
	it('suppresses cut, empty and offscreen cables and keeps reduced-motion directions legible', () => {
		const cut = { ...route('cut'), down: true },
			outside = route('outside', 600);
		const f: FloorFrame = {
			frame: { left: 0, top: -20, width: 120, height: 60 },
			nodes: [],
			routes: [route('idle'), cut, outside, route('reply')],
			flow: new Map([
				['cut', 20],
				['outside', 10],
			]),
			replyFlow: new Map([['reply', 1]]),
			speed: 1,
			paused: true,
		};
		const t = new VisibleTraffic();
		t.update(f);
		const markers: number[][] = [];
		const frozen = () =>
			t.paint(
				0,
				1,
				() => {
					throw Error('No requests');
				},
				(...p) => markers.push(p),
			);
		frozen();
		frozen();
		expect(markers).toHaveLength(2);
		expect(markers[0]).toEqual(markers[1]);
		expect(markers[0][1]).toBeCloseTo(3.6);
	});
});
