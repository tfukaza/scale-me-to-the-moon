import { expect, it } from 'vitest';
import { bearing, YardMotion, packed, screen, tile } from '../infrastructure-art';
import { InfrastructureRun } from '../../game/infrastructure/runtime';
import { host, workload, type Infrastructure, deck, inside } from '../../game/infrastructure/plan';
it('every rectangular allocation covers its tiles exactly once and hit tests on the same grid', () => {
	for (let width = 1; width <= deck.width; width++)
		for (let height = 1; height <= deck.height; height++) {
			const r = { x: deck.width - width, y: deck.height - height, width, height };
			const visited = new Set<string>();
			for (let i = 0; i < width * height; i++) {
				const point = packed(r, i);
				expect(inside(r, point)).toBe(true);
				expect(tile(screen(point.x + 0.5, point.y + 0.5))).toEqual(point);
				visited.add(point.x + '/' + point.y);
			}
			expect(visited.size).toBe(width * height);
		}
});

it('aims around the full compass in world space using the height of the tower', () => {
	const base = screen(4, 4);
	for (const [x, y, yaw] of [
		[4, 9, 0],
		[9, 4, 90],
		[4, 0, 180],
		[0, 4, -90],
	]) {
		const p = screen(x, y);
		const aim = bearing(base, { x: p.x, y: p.y - 36 });
		expect(aim.yaw).toBeCloseTo(yaw);
		expect(aim.elevation).toBeGreaterThan(15);
		expect(aim.elevation).toBeLessThan(45);
	}
});
function yard(): Infrastructure {
	return {
		hosts: [host('H1', 'West', { x: 7, y: 2, width: 4, height: 3 })],
		regions: [{ id: 'West', control: { x: 2, y: 2 }, managed: 0, weight: 100 }],
		workloads: [workload('web', 'West', 'nodejs')],
		links: [],
		routing: 'weighted',
		ttl: 1,
	};
}
it('loads existing buildings complete and settles only the changed parts during edits', () => {
	const motion = new YardMotion();
	const draw = (plan: Infrastructure, ms: number, still = false) => {
		const frame = new InfrastructureRun(plan, { duration: 10 }).snapshot();
		motion.update(plan, plan.regions[0], frame, still, ms, 0);
		return frame.nodes[0].pods[0].id;
	};
	const a = yard();
	const id = draw(a, 0);
	expect(motion.frame(id)).toBe(-1);
	const b = structuredClone(a);
	b.workloads[0].sidecar = true;
	draw(b, 500);
	expect(motion.frame(id)).toBe(-1);
	expect(motion.frame(id, true)).toBe(0);
	draw(b, 900);
	expect(motion.frame(id, true)).toBe(9);
	draw(a, 1200);
	expect(motion.exits).toHaveLength(1);
	draw(b, 1300, true);
	expect(motion.exits).toHaveLength(0);
	expect(motion.frame(id, true)).toBe(-1);
});
it('restarts only one workload and retires a deleted instance by its stable ID', () => {
	const plan = yard();
	const motion = new YardMotion();
	const run = new InfrastructureRun(plan, {
		duration: 12,
		faults: [
			{ at: 2, until: 3, kind: 'crash', target: 'web' },
			{ at: 6, until: 7, kind: 'delete', target: 'web' },
		],
	});
	function draw(at: number) {
		run.advanceTo(at);
		const frame = run.snapshot();
		motion.update(plan, plan.regions[0], frame, false, at, at);
		return frame.nodes[0].pods[0].id;
	}
	const id = draw(0);
	expect(draw(2001)).toBe(id);
	expect(motion.frame(id)).toBe(12);
	expect(motion.platformFrame(id, 12)).toBe(-1);
	draw(2300);
	expect(motion.frame(id)).toBeGreaterThan(0);
	expect(motion.exits).toHaveLength(0);
	const next = draw(6001);
	expect(next).not.toBe(id);
	expect(motion.frame(next)).toBe(0);
	expect(motion.platformFrame(next, 0)).toBe(0);
	expect(motion.exits[0].platform).toBe(true);
	expect(motion.exits).toHaveLength(1);
});

it('lays a new slab once and leaves it in place on receiver edits', () => {
	const motion = new YardMotion();
	function draw(plan: Infrastructure, time: number) {
		const frame = new InfrastructureRun(plan, { duration: 10 }).snapshot();
		motion.update(plan, plan.regions[0], frame, false, time, 0);
		return motion.slabProgress('H1');
	}
	const plan = yard();
	draw({ ...plan, hosts: [] }, 0);
	expect(draw(plan, 10)).toBe(0);
	expect(draw(plan, 150)).toBeCloseTo(0.5);
	expect(draw(plan, 310)).toBe(1);
	const change = structuredClone(plan);
	change.hosts[0].joined = !change.hosts[0].joined;
	expect(draw(change, 320)).toBe(1);
});

it('plays the full lift and ordinary work cycles on a host even for a short burst', () => {
	for (const image of ['nodejs', 'ffmpeg', 'postgresql', 'otel'] as const) {
		const plan = yard();
		plan.workloads[0].image = image;
		const motion = new YardMotion();
		const frame = new InfrastructureRun(plan, { duration: 10 }).snapshot();
		const pod = frame.nodes[0].pods[0];
		const lift = image === 'nodejs';
		for (let i = 0; i < (lift ? 24 : 18); i++) {
			const t = (i * 1000) / 30;
			motion.update(plan, plan.regions[0], frame, false, t, t);
			expect(motion.pose({ ...pod, busy: i === 0 }, false)).toBe(lift ? 18 + i : 6 + Math.floor(i / 3));
		}
		expect(motion.pose({ ...pod, busy: true }, true)).toBe(9);
	}
});
