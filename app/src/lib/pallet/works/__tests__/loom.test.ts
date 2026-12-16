import { expect, it } from 'vitest';
import { segmentCrosses } from '../../../factory/cable-router';
import { raisedCable } from '../../../factory/floor-cable';
import type { Point } from '../../../game/polyline';
import { cableSamples } from '../../fiber';
import { waitingDock } from '../../vault';
import { fiberPitchLimit } from '../cable-key';
import { loom } from '../loom';
import { geometry } from '../floor';
import { relayLab } from '../eclipse-relay';
import { Playback } from '../playback';
import { buildingTiles, groundOffset } from '../workshop-deck';

function halfTiles(w: number, h: number, { x, y }: Point) {
	const across = (x - Math.round(w / 2)) / 24;
	const down = (y - Math.round(h / 2)) / 14;
	return { x: down + across, y: down - across };
}

// Count runs along each half-tile edge in each direction. A crossing shares no edge.
function aisleLoads(paths: Point[][]) {
	const steps = new Map<string, number[]>();
	for (const path of paths) {
		for (let i = 1; i < path.length; i++) {
			const a = path[i - 1], b = path[i];
			const reverse = a.x > b.x;
			const left = reverse ? b : a, right = reverse ? a : b;
			const dy = left.y < right.y ? 7 : -7;
			for (let x = left.x, y = left.y; x < right.x; x += 12, y += dy) {
				const key = [x, y, dy].join();
				const count = steps.get(key) ?? [0, 0];
				count[Number(reverse)]++;
				steps.set(key, count);
			}
		}
	}
	return [...steps.values()];
}

it('bundles 168 fibers while keeping distinct jacks on the full floor regardless of pickup order', () => {
	const shift = relayLab[0];
	const { pads, site, sockets } = shift.card;
	// Wire every possible local and borrowed pickup, including idle inputs.
	const { wires } = new Playback(shift, sockets.map(() => 1));
	const { b, positions } = geometry(1360, 810, 1.25, pads.length, false, true, false, undefined, false, [], false, 0, site);
	const tasks = new Set<number>();
	const seats = positions.map((p, i) => {
		const { x, y } = halfTiles(b.w, b.h, { x: p.x, y: p.y - groundOffset });
		const r = buildingTiles(pads[i]);
		if (r === 2) tasks.add(i);
		return { x, y, r, left: x - r, right: x + r, top: y - r, bottom: y + r };
	});
	expect(wires).toHaveLength(168);
	const paths = loom(b.w, b.h, positions, wires, undefined, undefined, tasks);
	expect(loom(b.w, b.h, positions, [...wires].reverse(), undefined, undefined, tasks).reverse()).toEqual(paths);
	const jacks = new Set<string>();
	for (const [index, path] of paths.entries()) {
		const route = path.map((p) => halfTiles(b.w, b.h, p));
		for (const [end, pad] of wires[index].entries()) {
			const p = end ? route.at(-1)! : route[0];
			const { x, y, r } = seats[pad];
			expect(Math.max(Math.abs(p.x - x), Math.abs(p.y - y))).toBe(r);
			jacks.add([p.x, p.y].join());
		}
		for (let k = 1; k < route.length; k++) {
			const a = route[k - 1], z = route[k];
			expect(seats.some((s) => segmentCrosses(a, z, s))).toBe(false);
		}
	}
	expect(jacks.size).toBe(2 * wires.length);
	const loads = aisleLoads(paths).map(([a, b]) => a + b);
	expect(Math.max(...loads)).toBeLessThanOrEqual(fiberPitchLimit);
	// At least a fifth of the half-tile runs reuse a strand's corridor.
	expect(loads.length).toBeLessThan(loads.reduce((sum, load) => sum + load, 0) * 0.8);
});

it('sends a seventh strand around a full aisle even when the other six run both ways', () => {
	const pad = (u: number, v: number) => ({ x: 800 + 12 * (u - v), y: 656 + 7 * (u + v) });
	const offsets = [-18, -6, 6, 18];
	const coords = [-28, 28].flatMap((u) => offsets.map((v) => pad(u, v)));
	const pairs: [number, number][] = [];
	for (let i = 0; i < 4; i++) for (let j = 4; j < 8; j++)
		pairs.push((i + j) % 2 ? [i, j] : [j, i]);
	const paths = loom(1600, 1280, coords, pairs);
	const loads = aisleLoads(paths);
	expect(loads.every(([a, b]) => a + b <= fiberPitchLimit)).toBe(true);
	expect(loads.some(([a, b]) => a && b && a + b === fiberPitchLimit)).toBe(true);
});

it('registers the fiber on the wall of a host, a worker platform and each task base', () => {
	const { b, positions } = geometry(1440, 880, 1.25, 3, false, true);
	expect(buildingTiles({ kind: 'app', name: 'Node.js B' })).toBe(4);
	expect(buildingTiles({ kind: 'worker', name: 'Celery' })).toBe(4);
	expect(buildingTiles({ kind: 'worker', name: 'FFmpeg + S3' })).toBe(3);
	for (const name of ['Blender', 'FFmpeg A']) {
		expect(buildingTiles({ kind: 'worker', name })).toBe(2);
	}
	const pairs: [number, number][] = [[0, 1], [1, 2]];
	const paths = loom(b.w, b.h, positions, pairs, new Set([0, 1]), undefined, new Set([2]));
	for (const [n, path] of paths.entries()) {
		for (const [end, i] of pairs[n].entries()) {
			const jack = halfTiles(b.w, b.h, end ? path.at(-1)! : path[0]);
			const p = positions[i];
			const center = halfTiles(b.w, b.h, { x: p.x, y: p.y - groundOffset });
			expect(Math.max(Math.abs(jack.x - center.x), Math.abs(jack.y - center.y))).toBe(i === 2 ? 2 : 4);
		}
	}
});

for (const [w, h, dpr] of [
	[320, 658, 2],
	[360, 740, 2.75],
	[390, 844, 2.625],
	[390, 844, 3],
	[640, 480, 1],
	[1280, 910, 1.25],
	[1440, 1024, 2],
])
	it('keeps fiber on the deck at ' + w + ' DPR ' + dpr, () => {
		for (let count = 2; count <= 6; count++) {
			const { b, positions } = geometry(w * 0.96, h, dpr, count);
			const all: [number, number][] = [];
			for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) all.push([i, j]);
			for (const route of loom(b.w, b.h, positions, all)) {
				expect(
					route.every((p) => p.x >= 8 && p.x <= b.w - 8 && p.y >= 8 && p.y < b.h - 8),
					JSON.stringify(route),
				).toBe(true);
				for (const p of route) {
					const { x, y } = halfTiles(b.w, b.h, p);
					expect(Number.isInteger(x) && Number.isInteger(y), JSON.stringify(route)).toBe(true);
				}
				for (let i = 1; i < route.length; i++)
					expect(Math.abs(route[i].y - route[i - 1].y)).toBeCloseTo(
						(14 / 24) * Math.abs(route[i].x - route[i - 1].x),
						4,
					);
			}
		}
	});

it('gives five fibers distinct half-tile jacks on one wall', () => {
	const pad = (u: number, v: number) => ({ x: 480 + 12 * (u - v), y: 366 + 7 * (u + v) });
	const peers = [-16, -8, 0, 8, 16].map((v) => pad(16, v));
	const routes = loom(960, 700, [pad(-16, 0), ...peers], peers.map((_, i) => [0, i + 1]));
	expect(routes.map((path) => halfTiles(960, 700, path[0]))).toEqual(
		[-2, -1, 0, 1, 2].map((y) => ({ x: -13, y })),
	);
});

it('uses an adjacent wall for excess branches instead of doubling up a jack', () => {
	const pad = (u: number, v: number) => ({ x: 600 + 12 * (u - v), y: 416 + 7 * (u + v) });
	const peers = [-24, -16, -8, 0, 8, 16, 24].map((v) => pad(16, v));
	const pairs: [number, number][] = peers.map((_, i) => [0, i + 1]);
	const coords = [pad(-16, 0), ...peers];
	const paths = loom(1200, 800, coords, pairs);
	const jacks = paths.map((path) => halfTiles(1200, 800, path[0]));
	expect(jacks.filter((p) => p.x === -13)).toHaveLength(5);
	expect(new Set(jacks.map((p) => [p.x, p.y].join())).size).toBe(peers.length);
	expect(loom(1200, 800, coords, [...pairs].reverse()).reverse()).toEqual(paths);
});

it.each([
	[840, 600, 1.25], [1280, 720, 1], [1360, 810, 1.25], [1420, 880, 2],
])('leaves the waiting trays and the PostgreSQL jack visible at %i × %i DPR %f', (w, h, dpr) => {
	const { b, positions } = geometry(w, h, dpr, 3, false, true);
	const pg = positions[2];
	const [, route] = loom(b.w, b.h, positions, [[0, 1], [1, 2]], undefined, [false, false, true]);
	expect(route.at(-1)).toEqual({ x: pg.x - 24, y: pg.y + 12 });
	const run = cableSamples(raisedCable(route).pts);
	const under = run.filter((p) => Math.abs(p.x - pg.x - waitingDock.x) <= 22);
	expect(under.length).toBeGreaterThan(0);
	expect(Math.min(...under.map((p) => p.y - pg.y))).toBeGreaterThan(waitingDock.y + 6);
});

it('leaves each wall normally when two pads touch at a corner', () => {
	const pads = [{ x: 88, y: 220 }, { x: 232, y: 220 }];
	const [forward] = loom(320, 408, pads, [[0, 1]]);
	const [reverse] = loom(320, 408, pads, [[1, 0]]);
	expect(forward).toEqual([{ x: 124, y: 225 }, { x: 160, y: 246 }, { x: 196, y: 225 }]);
	expect(reverse).toEqual([...forward].reverse());
});

it('leaves separate GPU runs direct and bundles a diagonal return', () => {
	const { b, positions } = geometry(1250, 900, 1.25, 6, false, true);
	const farm = loom(b.w, b.h, positions, [[0, 1], [1, 2], [0, 2]]);
	expect(aisleLoads([farm[1], farm[2]]).every(([a, b]) => a + b === 1)).toBe(true);
	const serving = loom(b.w, b.h, positions, [[0, 1], [1, 2], [2, 3], [0, 3]]);
	const shared = aisleLoads([serving[1], serving[3]]).filter(([a, b]) => a + b === 2);
	expect(shared.length).toBeGreaterThan(1);
});

it.each([
	[390, 844, 2.625],
	[390, 680, 2.625],
	[390, 844, 3],
	[390, 680, 3],
	[360, 740, 2.75],
	[1360, 810, 1.25],
])('keeps fibers clear of the database controls at %i × %i DPR %f', (width, height, dpr) => {
	const { b, positions, unit } = geometry(width, height, dpr, 5, false, true, false, undefined, false, [], true);
	const db = positions[2];
	const left = Math.round(db.x * unit) - Math.max(111, 145 * unit) / 2;
	const right = 2 * Math.round(db.x * unit) - left;
	const top = Math.round((db.y + 37) * unit);
	const hosts = new Set([1, 3, 4]);
	// Sample the raised, sagging optical core for one host, either
	// standby, then all six links on the crowded three-host layout.
	for (const peers of [[], [3], [4], [3, 4]]) {
		const pairs: [number, number][] = [];
		for (const i of peers) pairs.push([0, i], [2, i]);
		pairs.push([0, 1], [1, 2]);
		for (const path of loom(b.w, b.h, positions, pairs, hosts)) {
			const covered = cableSamples(raisedCable(path).pts).some(({ x, y }) =>
				x * unit >= left && x * unit <= right && y * unit >= top && y * unit <= top + 64,
			);
			expect(covered, JSON.stringify(path)).toBe(false);
		}
	}
});

it.each([
	[320, 650, 1],
	[390, 844, 2.625],
	[1360, 810, 1.25],
])('routes through narrow aisles between all three platforms at %i × %i DPR %f', (width, height, dpr) => {
	const { b, positions } = geometry(width, height, dpr, 5, false, true, false, undefined, false, [], true);
	const hosts = new Set([1, 3, 4]);
	const wires: [number, number][] = [[0, 3], [0, 4], [2, 3], [2, 4], [0, 1], [1, 2]];
	const seats = positions.map((p, i) => {
		const { x, y } = halfTiles(b.w, b.h, { x: p.x, y: p.y - 16 });
		const r = hosts.has(i) ? 4 : 3;
		return { x, y, r, left: x - r, right: x + r, top: y - r, bottom: y + r };
	});
	for (const [index, path] of loom(b.w, b.h, positions, wires, hosts).entries()) {
		const route = path.map((p) => halfTiles(b.w, b.h, p));
		for (const { x, y } of route) expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
		for (const [end, pad] of wires[index].entries()) {
			const jack = end ? route.at(-1)! : route[0];
			const next = end ? route.at(-2)! : route[1];
			const { x, y, r } = seats[pad];
			expect(Math.max(Math.abs(jack.x - x), Math.abs(jack.y - y))).toBe(r);
			expect(Math.max(Math.abs(next.x - x), Math.abs(next.y - y))).toBeGreaterThan(r);
		}
		for (let k = 1; k < route.length; k++)
			expect(seats.some((s) => segmentCrosses(route[k - 1], route[k], s))).toBe(false);
	}
});
