import { describe, expect, it } from 'vitest';
import { titleDemo, titleIntro, titlePeriod, titleStep } from '../title-demo';
import { titleLayout } from '../title-floor';
import { titleBays } from '../title-yard';
import { project, unproject } from '../isometric';
import { machineRadius, tileSize } from '../topology';

const demo = titleDemo();
const visible = demo.traffic.legs.filter((leg) => leg.t0 >= 0 && leg.t0 < titlePeriod && !leg.reply);

describe('title demo', () => {
	it('scales the cluster up and drains the extra host before the loop restarts', () => {
		const counts = demo.pods.map((hosts) => hosts.flat().length);
		expect(counts[0]).toBe(3);
		expect(Math.max(...counts)).toBe(7);
		expect(demo.pods.at(-1)).toEqual(demo.pods[0]);
		const phases = demo.pods.flatMap((hosts) => hosts[2]?.map((p) => p.phase) ?? []);
		expect(new Set(phases)).toEqual(new Set(['starting', 'ready', 'draining']));
		const jobs = visible.filter((leg) => leg.cable === 'service>burst');
		expect(jobs.length).toBeGreaterThan(0);
		for (const leg of jobs) {
			const extra = demo.pods[Math.floor(leg.t0 / titleStep)][2];
			expect(extra.some((p) => p.workload === 'web' && p.phase === 'ready')).toBe(true);
		}
	});

	it('sends one queued job to one worker for each withdrawal', () => {
		const arrivals = visible.filter((leg) => leg.to === 'queue');
		expect(new Set(arrivals.map((leg) => leg.t1 % titlePeriod))).toEqual(
			new Set(demo.queues.filter((line) => line.admissions).map((line) => line.lastAdmission)),
		);
		const departures = visible.filter((leg) => leg.from === 'queue');
		expect(departures.map((leg) => leg.t0)).toEqual(
			demo.queues.filter((line) => line.departureCount).map((line) => line.lastDispatch),
		);
		expect(new Set(departures.map((leg) => leg.to))).toEqual(new Set(['worker0', 'worker1', 'worker2', 'cloud']));
		expect(Math.max(...demo.queues.map((line) => line.depth))).toBeGreaterThan(demo.queues[0].depth);
	});

	it.each([false, true])('frames the upper two thirds and keeps the broker clear (compact %s)', (compact) => {
		const { platforms, scenes, view } = titleLayout(demo, compact);
		const back = Math.min(...platforms.map((p) => project(p).y));
		const front = Math.max(...platforms.map((p) => project({ x: p.x + p.width, y: p.y + p.height }).y));
		expect(view.top).toBeLessThan(back);
		expect((view.top + view.height - back) / (front - back)).toBeCloseTo(2 / 3, 1);

		// The tall RabbitMQ sprite needs clearance in screen space as well as on the floor.
		const broker = scenes[0].find((n) => n.id === 'queue')!;
		for (const n of scenes[0]) {
			if (n === broker) continue;
			expect(Math.abs(n.x - broker.x) >= 120 || Math.abs(n.y - broker.y) >= 132, n.id).toBe(true);
		}
	});

	it.each([false, true])('keeps pads, cables and traffic on one connected deck (compact %s)', (compact) => {
		const layout = titleLayout(demo, compact);
		const sections = layout.platforms;
		for (let i = 1; i < sections.length; i++) {
			const a = sections[i - 1],
				b = sections[i];
			expect(a.x + a.width).toBe(b.x);
			expect(Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)).toBeGreaterThan(0);
		}
		const onDeck = (x: number, y: number) =>
			sections.some((s) => x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height);
		const points = layout.scenes[0].map((node) => {
			const bay = titleBays.find((b) => b.name === node.id);
			return {
				...unproject(node),
				id: node.id,
				rx: bay ? (bay.width * tileSize) / 2 : machineRadius,
				ry: bay ? (bay.height * tileSize) / 2 : machineRadius,
			};
		});
		expect(points.filter((p) => p.rx > machineRadius && p.ry > machineRadius)).toHaveLength(3);
		for (const p of points) {
			expect(p.x % tileSize).toBe(tileSize / 2);
			expect(p.y % tileSize).toBe(tileSize / 2);
			// A corner-only check can miss the steps at the edge of the deck.
			for (let x = -p.rx + tileSize / 2; x < p.rx; x += tileSize)
				for (let y = -p.ry + tileSize / 2; y < p.ry; y += tileSize)
					expect(onDeck(p.x + x, p.y + y), p.id).toBe(true);
			for (const q of points)
				if (q !== p)
					expect(
						Math.abs(p.x - q.x) >= p.rx + q.rx || Math.abs(p.y - q.y) >= p.ry + q.ry,
						p.id + ' overlaps ' + q.id,
					).toBe(true);
		}
		expect(new Set(layout.routes.map((r) => r.id))).toEqual(new Set(visible.map((l) => l.cable)));
		expect(new Set(visible.flatMap((l) => [l.from, l.to]))).toEqual(new Set(points.map((p) => p.id)));
		for (const route of layout.routes) {
			const path = route.pts.map(unproject);
			expect(
				path.every((p) => onDeck(p.x, p.y)),
				route.id,
			).toBe(true);
		}
	});
});

describe('one-time construction reel', () => {
	it('uses the same schedule in portrait and landscape, with cables joining finished endpoints', () => {
		const wide = titleLayout(demo, false);
		const compact = titleLayout(demo, true);
		const timing = (layout: typeof wide) => new Map(layout.scenes[0].map((n) => [n.id, n.introAt!]));
		const opening = timing(wide);
		expect(opening).toEqual(timing(compact));
		expect(opening.get('docker')).toBeLessThan(opening.get('service')!);
		expect(wide.liveRoutes(0, false)).toEqual([]);
		for (const node of wide.scenes[0]) {
			expect(Number.isFinite(node.introAt)).toBe(true);
			expect(node.introAt! + 800).toBeLessThanOrEqual(titleIntro);
			expect(node.park).toBe(['server', 'cloud', 'burst'].includes(node.id));
		}
		for (const { id } of wide.routes) {
			const at = Math.max(...id.split('>').map((n) => opening.get(n)!)) + 800;
			expect(wide.liveRoutes(at - 1, false).some((r) => r.id === id)).toBe(false);
			expect(wide.liveRoutes(at, true).some((r) => r.id === id)).toBe(true);
			expect(wide.liveRoutes(titleIntro, false).some((r) => r.id === id)).toBe(!id.includes('burst'));
		}
	});

	it('records the first three Pod births before traffic, with no reconstruction at the seam', () => {
		const birth = (step: number) => demo.yard[step].flatMap((h) => h.current.map((p) => p.birth));
		expect(birth(0)).toHaveLength(3);
		expect(birth(0).every((t) => t <= -500)).toBe(true);
		expect(birth(demo.yard.length - 1)).toEqual(birth(0));
		const records = demo.yard.flatMap((hosts, i) =>
			hosts.flatMap((h) => h.current.map((p) => ({ ...p, at: i * titleStep }))),
		);
		const ids = (type: 'birth' | 'death') =>
			records
				.filter((p) => p[type] === p.at)
				.map((p) => p.pod.id)
				.sort();
		expect(ids('birth')).toHaveLength(4);
		expect(ids('death')).toEqual(ids('birth'));
		expect(demo.yard.some((hosts) => hosts.some((h) => h.ack))).toBe(true);
	});
});

it.each([false, true])('terminates data leads exactly on the rectangular host curbs (compact %s)', compact => {
	const layout = titleLayout(demo, compact);
	for (const bay of titleBays) {
		const center = unproject(layout.scenes[0].find(n => n.id === bay.name)!);
		const sockets = new Set<string>();
		for (const r of layout.routes) {
			const [a,b] = r.id.split('>');
			if (a !== bay.name && b !== bay.name) continue;
			const start = a === bay.name;
			expect(start ? r.yardStart : r.yardEnd).toBe(true);
			const p = unproject(start ? r.pts[0] : r.pts.at(-1)!);
			const dx = Math.abs(p.x - center.x) - bay.width * tileSize / 2;
			const dy = Math.abs(p.y - center.y) - bay.height * tileSize / 2;
			expect(Math.max(dx, dy), r.id).toBeCloseTo(0);
			expect(Math.min(dx, dy), r.id).toBeLessThan(-10);
			const key = p.x + ',' + p.y;
			expect(sockets.has(key), r.id).toBe(false);
			sockets.add(key);
		}
		expect(sockets.size).toBeGreaterThan(1);
	}
});
