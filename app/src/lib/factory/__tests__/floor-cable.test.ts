import { describe, expect, it } from 'vitest';
import { polylineLength } from '../../game/polyline';
import { Traffic } from '../../game/traffic';
import { cablePaths, clampPlacement, project } from '../isometric';
import { gridMachine, footprintOccupied } from '../topology';
import { raisedCable } from '../floor-cable';
import { TrafficPlayback } from '../traffic-playback';

const deck = { x: 72, y: -270.5, width: 896, height: 896, base: 896 };
const legacy = { id: 'a', kind: 'balance' as const, label: 'NGINX', level: 1, x: 296, y: 210 };

describe('floor registration', () => {
	it('shares local tile centers with placement and leaves save positions unchanged', () => {
		const a = gridMachine(legacy, deck);
		expect(a).toMatchObject(clampPlacement(legacy, deck));
		expect((a.x - deck.x) % 32).toBe(16);
		expect((a.y - deck.y) % 32).toBe(16);
		expect(legacy).toMatchObject({ x: 296, y: 210 });
		expect(gridMachine(a, deck)).toBe(a);
		const board = { nodes: [legacy], links: [], platforms: [deck], authorPrimary: true, replicaShare: 0 };
		expect(footprintOccupied(board, { x: a.x - 96, y: a.y })).toBe(false);
		expect(footprintOccupied(board, { x: a.x - 64, y: a.y })).toBe(true);
	});

	it('registers both plugs on the mid-wall and sends the flash through the drooping core', () => {
		const a = gridMachine(legacy, deck);
		const b = { ...a, x: a.x + 224, id: 'b' };
		const pts = cablePaths(
			[['a', 'b']],
			new Map([
				['a', a],
				['b', b],
			]),
			deck,
		).get('a>b')!;
		const fiber = raisedCable(pts);
		expect(raisedCable(pts)).toBe(fiber);
		const left = project(a),
			right = project(b);
		expect(fiber.mounts[0]).toEqual({ x: Math.round(left.x) + 36, y: Math.round(left.y) + 21 - 8 });
		expect(fiber.mounts.at(-1)).toEqual({ x: Math.round(right.x) - 36, y: Math.round(right.y) - 21 - 8 });
		expect(fiber.pts[0]).toEqual(fiber.mounts[0]);
		expect(fiber.pts.at(-1)).toEqual(fiber.mounts.at(-1));
		expect(fiber.pts.length).toBeGreaterThan(2);
		const traffic = new Traffic();
		traffic.leg({ id: 1, kind: 'read' }, 'a', 'b', 0, 1000);
		const flash: number[] = [];
		new TrafficPlayback().paint(
			{
				nodes: [],
				traffic,
				playhead: 500,
				previous: 490,
				scale: 1,
				routes: [{ id: 'a>b', pts, length: polylineLength(pts), down: false }],
			},
			{
				mounted: true,
				streak() {},
				more() {},
				dot() {},
				flash(points, count) {
					for (let i = 0; i < count; i++)
						flash.push(points[i].y - fiber.mounts[0].y - ((points[i].x - fiber.mounts[0].x) * 14) / 24);
				},
			},
		);
		expect(Math.max(...flash)).toBeGreaterThan(1);
	});
});
