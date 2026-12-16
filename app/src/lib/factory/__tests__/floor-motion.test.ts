import { describe, expect, it } from 'vitest';
import { FloorMotion } from '../floor-motion';
import { machineSprite } from '../machine-sprites';

const server = { id: 'server', kind: 'app' as const, x: 50, y: 60, sprite: machineSprite('app') };

describe('equipment transitions', () => {
	it('finishes a single lift after service ends, keeping the same phase through a pressure change', () => {
		const motion = new FloorMotion();
		const pose = () => motion.poses.get(server.id)!;
		motion.update([{ ...server, active: true }], 0, 0, false);
		expect(pose()).toMatchObject({ frame: 6, strokeFrame: 0 });
		motion.update([{ ...server, pressure: 'critical' }], 270, 270, false);
		expect(pose()).toMatchObject({ frame: 14, strokeFrame: 8 });
		motion.update([server], 334, 334, false);
		expect(pose()).toMatchObject({ frame: 8, strokeFrame: 10 });
		motion.update([server], 760, 334, false);
		expect(pose().strokeFrame).toBe(10);
		motion.update([server], 790, 790, false);
		expect(pose().strokeFrame).toBe(23);
		motion.update([server], 800, 800, false);
		expect(pose().frame).toBeLessThan(6);
	});

	it('shows each lift pose once per 30 fps cycle without dropping a pose at a fractional boundary', () => {
		const motion = new FloorMotion();
		const nodes = [{ ...server, active: true }];
		let t = 0;
		for (let i = 0; i < 240; i++, t += 1000 / 30) {
			motion.update(nodes, t, t, false);
			const pose = motion.poses.get(server.id)!;
			expect(pose.strokeFrame).toBe(i % 24);
			expect(pose.frame).toBe(6 + Math.floor((i % 24) / 4));
		}
	});

	it('assembles only new machines, including while the simulation clock is paused', () => {
		const motion = new FloorMotion();
		const nodes = [server, { ...server, id: 'new' }];
		motion.update([server], 0, 0, false);
		expect(motion.transitioning).toBe(false);
		motion.update(nodes, 50, 0, false);
		expect(motion.poses.get('new')?.life).toBe(0);
		expect(motion.poses.get(server.id)?.life).toBe(-1);
		motion.update(nodes, 270, 0, false);
		expect(motion.poses.get('new')?.life).toBe(3);
		let chips = 0;
		motion.paint(370, () => chips++);
		expect(chips).toBeGreaterThan(0);
		motion.update([], 900, 0, false);
		expect(motion.poses.size).toBe(0);
		expect(motion.transitioning).toBe(true);
		expect(motion.removed).toHaveLength(2);
		motion.update([], 1450, 0, false);
		expect(motion.transitioning).toBe(false);
	});

	it('asks for one more frame after the dust ends, so a paused floor wipes the last chips', () => {
		const motion = new FloorMotion();
		const nodes = [server, { ...server, id: 'new' }];
		motion.update([server], 0, 0, false);
		motion.update(nodes, 50, 0, false);
		motion.update(nodes, 400, 0, false);
		expect(motion.needsFrame(false, true)).toBe(true);
		// The burst is over. Nothing is left to animate, but the canvas still shows its last chips.
		motion.update(nodes, 860, 0, false);
		expect(motion.transitioning).toBe(false);
		expect(motion.needsFrame(false, true)).toBe(true);
		let chips = 0;
		motion.paint(800, () => chips++);
		expect(chips).toBe(0);
		motion.update(nodes, 876, 0, false);
		expect(motion.needsFrame(false, true)).toBe(false);
	});

	it('drops a new Pod sprite and settles only the sprites above a removed Pod', () => {
		const motion = new FloorMotion();
		const host = (...ids: number[]) => [
			{
				...server,
				cluster: {
					kind: 'host' as const,
					pods: ids.map((id) => ({
						id,
						workload: 'web' as const,
						revision: 1,
						phase: 'ready' as const,
						remaining: 0,
					})),
				},
			},
		];
		const y = (id: number) => motion.poses.get(server.id)!.pods!.get(id)!.y;
		motion.update(host(1, 2), 0, 0, false);
		motion.update(host(1, 2, 3), 10, 0, false);
		expect(y(3)).toBeLessThan(18);
		expect(motion.poses.get(server.id)?.pods?.get(3)?.life).toBe(0);
		motion.update(host(1, 2, 3), 400, 0, false);
		expect(y(3)).toBe(18);
		motion.update(host(1, 3), 420, 0, false);
		motion.update(host(1, 3), 540, 0, false);
		expect(y(3)).toBeGreaterThan(18);
		expect(y(3)).toBeLessThan(34);
		expect(y(1)).toBe(50);
		expect(motion.removed[0]).toMatchObject({ model: 'pod-web-ready', life: 15 });
		motion.update(host(1, 3), 541, 0, true);
		expect(y(3)).toBe(34);
	});

	it('reserves opening choreography for the title and keeps the assembled body on upgrades', () => {
		const motion = new FloorMotion();
		const node = { ...server, introAt: 200 };
		motion.update([node], 0, 0, false);
		expect(motion.poses.get(server.id)?.life).toBe(-2);
		motion.update([node], 400, 400, false);
		expect(motion.poses.get(server.id)?.life).toBe(3);
		motion.update([{ ...node, sprite: machineSprite('app', 2) }], 1100, 1100, false);
		expect(motion.poses.get(server.id)).toMatchObject({ life: -1, tierY: 13 });
	});
	it('holds automatic construction and collapse on pause', () => {
		const motion = new FloorMotion();
		motion.update([], 0, 0, false);
		motion.update([server], 100, 100, false, 100, false);
		motion.update([server], 1400, 180, false, 180, true);
		expect(motion.poses.get('server')?.life).toBe(1);
		motion.update([], 1500, 1000, false, 1000, false);
		motion.update([], 3000, 1000, false, 1000, true);
		expect(motion.removed[0].life).toBe(12);
		motion.update([], 3100, 1600, false, 1600, false);
		expect(motion.removed).toHaveLength(0);
	});
	it('shudders only during overload and holds a warning pose under reduced motion', () => {
		const motion = new FloorMotion();
		const nodes = [{ ...server, smoking: true }];
		const offsets = new Set<number>();
		for (let t = 0; t < 600; t += 50) {
			motion.update(nodes, t, t, false);
			offsets.add(motion.poses.get(server.id)!.dx);
		}
		expect(offsets).toEqual(new Set([-2, -1, 0, 1, 2]));
		motion.update(nodes, 700, 700, true);
		expect(motion.poses.get(server.id)).toMatchObject({ dx: 0, frame: 12 });
		motion.update([server], 750, 750, false);
		expect(motion.poses.get(server.id)?.dx).toBe(0);
	});

	it('animates the opening warning without advancing other sprites on a paused floor', () => {
		const motion = new FloorMotion();
		const nodes = [server, { ...server, id: 'intake', smoking: true }];
		motion.update(nodes, 0, 0, false, 0);
		const serverFrame = motion.poses.get(server.id)?.frame;
		const intakeFrame = motion.poses.get('intake')?.frame;
		expect(motion.needsFrame(false, true)).toBe(false);
		expect(motion.needsFrame(false, true, true)).toBe(true);

		motion.update(nodes, 100, 0, false, 100);
		expect(motion.poses.get('intake')?.frame).not.toBe(intakeFrame);
		expect(motion.poses.get(server.id)?.frame).toBe(serverFrame);

		expect(motion.needsFrame(true, true, true)).toBe(true);
		motion.update(nodes, 200, 0, true, 200);
		expect(motion.poses.get('intake')).toMatchObject({ dx: 0, frame: 12 });
		expect(motion.needsFrame(true, true, true)).toBe(false);
	});

	it('keeps placement and removal still under reduced motion', () => {
		const motion = new FloorMotion();
		motion.update([], 0, 0, true);
		motion.update([server], 10, 0, true);
		expect(motion.poses.get('server')).toMatchObject({ frame: 0, dy: 0 });
		motion.update([], 20, 0, true);
		expect(motion.transitioning).toBe(false);
	});
});

it('places the pedestal before the title chassis and leaves it intact through upgrades', () => {
	const motion = new FloorMotion();
	const nodes = [{ ...server, introAt: 500 }];
	const pose = () => motion.poses.get(server.id)!;
	motion.update(nodes, 0, 0, false);
	expect(pose().pad).toBe(-1);
	for (let i = 0; i < 8; i++) {
		const t = 244 + 32 * i;
		motion.update(nodes, t, t, false);
		expect(pose()).toMatchObject({ pad: i, life: -2 });
	}
	motion.update(nodes, 500, 500, false);
	expect(pose()).toMatchObject({ pad: 8, life: 0 });
	motion.update([{ ...server, sprite: machineSprite('app', 2) }], 1400, 1400, false);
	expect(pose()).toMatchObject({ pad: 8, life: -1 });
	motion.update([], 1500, 1400, false);
	expect(motion.removed[0].pad).toBe(8);
	motion.update([], 1900, 1400, false);
	expect(motion.removed[0].pad).toBeLessThan(8);
});
