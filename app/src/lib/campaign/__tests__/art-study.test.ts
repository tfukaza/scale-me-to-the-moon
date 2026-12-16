import { describe, it, expect } from 'vitest';
import { artStudy, type StudySettings } from '../art-study';

import { servicePose, sorterPose } from '../../factory/lunar-art';
import { TrafficPlayback } from '../../factory/traffic-playback';
import { crates, fiberRun, gates, usesRim } from '../../factory/lunar-transit';
import { inlet, outlet, strokes, track, names, nodeOffsets, rim, rise } from '../../factory/lunar-atlas.json';
import { stackTiers } from '../../factory/stack-art';
import { paths as hoist } from '../../factory/lunar-crane.json';
import { project } from '../../factory/isometric';

const base: StudySettings = {
	dispatch: true,
	discipline: 'fifo',
	mixed: false,
	capacity: 16,
	workers: 2,
	tier: 2,
	embedded: false,
};

describe('factory art study', () => {
	it.each([true, false])('keeps the Earth drop off the deck and the boom in view, dispatch %s', (dispatch) => {
		const { frame, board } = artStudy({ ...base, dispatch });
		const edge = project({ x: 0, y: frame.deck!.height });
		const entry = board.nodes.find((n) => n.id === 'clients')!;
		expect(entry.x).toBe(48);
		const p = project(entry);
		for (const path of hoist) {
			for (let i = 0; i < path.length; i += 2) {
				const x = p.x + path[i],
					y = p.y - rise + path[i + 1];
				expect(x).toBeGreaterThan(frame.frame.left + 4);
				expect(y).toBeGreaterThan(frame.frame.top + 4);
			}
			// The second jacket hangs about 19 art pixels inboard.
			expect(p.x + path[path.length - 2] + 24).toBeLessThan(edge.x);
		}
	});
	it('uses a full tile-aligned pad for each machine including the modem', () => {
		const { board, frame } = artStudy(base);
		for (const n of board.nodes) {
			expect([n.x % 32, n.y % 32]).toEqual([16, 16]);
			for (const other of board.nodes)
				if (other !== n)
					expect(Math.max(Math.abs(n.x - other.x), Math.abs(n.y - other.y))).toBeGreaterThanOrEqual(96);
		}
		expect(frame.routes).toHaveLength(3);
		// The socket is centered on the outer wall of the 3×3 foundation.
		expect(frame.routes[0].pts[0].x - frame.nodes[0].x).toBe(36);
		expect(frame.routes[0].pts[0].y - frame.nodes[0].y).toBe(21);
	});
	it.each([false, true])('takes the dispatched identity off the rail, priority %s', (priority) => {
		const study = artStudy({ ...base, discipline: priority ? 'strict' : 'fifo' });
		study.advance(500);
		const first = study.jobs!.readLine('host')!;
		expect(first).toMatchObject({ depth: 6, admissions: 8, departureCount: 0 });
		expect(first.places[0]).toMatchObject({ id: 2, from: -1, movedAt: 0 });
		study.advance(1100);
		const line = study.jobs!.readLine('host')!;
		expect(line.depth).toBe(6);
		if (priority) {
			// Urgent jobs passed straight through. No queued crate should disappear or restart.
			expect(line.departureCount).toBe(0);
			expect(line.places[0].movedAt).toBe(0);
		} else {
			expect(line.departureCount).toBe(2);
			expect(line.departures[0]).toMatchObject({ id: 2, from: 0, movedAt: 1000 });
			expect(line.departures[1]).toMatchObject({ id: 3, from: 1, movedAt: 1000 });
			expect(line.places[0]).toMatchObject({ from: 2, movedAt: 1000 });
		}
		expect(line.places[0].id).toBe(priority ? 2 : 4);
		expect(line.places[5].kind).toBe(priority ? 'routine' : 'urgent');
		study.advance(11000);
		expect(study.jobs!.readLine('host')!.depth).toBe(0);
	});
	it('lifts, advances and tips the crates without changing the logical depth', () => {
		const study = artStudy(base);
		function pose(ms: number, still = false) {
			study.advance(ms);
			const line = study.jobs!.readLine('host')!;
			const stamps: { x: number; y: number; phase: number; sink: number }[] = [];
			crates(
				stamps,
				(out, _name, x, y, phase = 0, sink = 0) => out.push({ x, y, phase, sink }),
				line,
				0,
				0,
				ms,
				still,
			);
			expect(line.depth).toBe(6);
			return stamps;
		}
		expect(pose(100)).toHaveLength(0);
		expect(pose(100, true)).toHaveLength(6);
		const entering = pose(220);
		expect(entering).toHaveLength(1);
		expect(entering[0].x).toBe(inlet[0]);
		expect(entering[0].sink).toBeGreaterThan(0);
		const settled = pose(980);
		expect(settled).toHaveLength(6);
		expect([settled[0].x, settled[0].y]).toEqual(track[7]);
		const tipping = pose(1270).filter((s) => s.phase > 0);
		expect(tipping).toHaveLength(2);
		expect([tipping[0].x, tipping[0].y]).toEqual(outlet);
		expect(tipping[0].sink).toBeGreaterThan(0);
		expect(tipping[1].sink).toBe(0);
		expect(pose(1500)).toHaveLength(6);
	});
	it('opens the two occupied priority gates, drops in place, then closes the gaps', () => {
		const study = artStudy({ ...base, discipline: 'strict', mixed: true });
		const line = study.jobs!.readLine('host')!;
		function pose(ms: number, still = false) {
			study.advance(ms);
			const boxes: { kind: string; x: number; y: number }[] = [];
			const open: number[] = [];
			gates(
				open,
				(out, _side, x, _y, phase) => {
					if (phase) out.push(x);
				},
				line,
				0,
				0,
				ms,
				still,
			);
			crates(
				boxes,
				(out, kind, x, y, _phase, sink = 0) => out.push({ kind, x, y: y + sink }),
				line,
				0,
				0,
				ms,
				still,
			);
			return { boxes, open };
		}
		const start = pose(980);
		const selected = start.boxes.filter((b) => b.kind === 'urgent');
		const others = start.boxes.filter((b) => b.kind === 'waiting');
		expect(selected.map((b) => b.x)).toEqual([track[6][0], track[3][0]]);
		const lifted = pose(1160);
		expect(line.departures.slice(0, 2).map((d) => [d.id, d.from])).toEqual([
			[3, 1],
			[6, 4],
		]);
		expect(lifted.open).toEqual(selected.map((b) => b.x));
		expect(rim.gate.lift[4]).toBeLessThan(0);
		expect(lifted.boxes.filter((b) => b.kind === 'urgent')).toEqual(
			selected.map((b) => ({ ...b, y: b.y + rim.gate.lift[4] })),
		);
		expect(lifted.boxes.filter((b) => b.kind === 'waiting')).toEqual(others);
		const falling = pose(1300);
		for (const b of selected) expect(falling.boxes.find((other) => other.x === b.x)?.y).toBeGreaterThan(b.y);
		expect(pose(1350).boxes).toEqual(others);
		expect(pose(1400).open).toEqual([]);
		const rest = pose(1980);
		expect(rest.boxes).toHaveLength(6);
		expect(rest.boxes.find((b) => b.kind === 'urgent')?.x).toBe(track[3][0]);
		expect(line.places.slice(0, line.depth).map((b) => b.id)).toEqual([2, 4, 5, 7, 8, 9]);
		expect(rest).toEqual(pose(1980, true));
	});
	it('matches the recorded handoffs across both arrival patterns, all queue sizes, policies and worker counts', () => {
		const covered = new Set<number>();
		for (const discipline of ['fifo', 'strict', 'weighted'] as const)
			for (const mixed of [true, false])
				for (const capacity of [4, 8, 16])
					for (const workers of [1, 2]) {
						const study = artStudy({ ...base, discipline, mixed, capacity, workers });
						const line = study.jobs!.readLine('host')!;
						expect(usesRim(line)).toBe(discipline !== 'fifo');
						const occupied = (ms: number) => {
							const xs: number[] = [];
							crates(xs, (out, _kind, x) => out.push(Math.round(x)), line, 0, 0, ms, false);
							return xs;
						};
						let previous: number[] = [];
						for (let ms = 160; ms < study.end; ms += 1000) {
							study.advance(ms);
							if (!usesRim(line)) continue;
							// A worker pickup must preserve the projection and depth
							// order of all visible crates until the selected ones fall.
							expect(occupied(ms)).toEqual(previous);
							const active = (still: boolean) => {
								const xs: number[] = [];
								gates(
									xs,
									(out, _side, x, _y, phase) => {
										if (phase) out.push(x);
									},
									line,
									0,
									0,
									ms,
									still,
								);
								return xs.sort((a, b) => a - b);
							};
							const expected: number[] = [];
							for (const job of line.departures.slice(0, line.departureCount)) {
								if (ms - job.movedAt > 160) continue;
								covered.add(job.from);
								expected.push(track[track.length - 1 - job.from][0]);
							}
							expect(active(false)).toEqual(expected.sort((a, b) => a - b));
							expect(active(true)).toEqual([]);
							study.advance(ms + 830);
							previous = occupied(ms + 830);
						}
						expect(line.depth).toBe(0);
					}
		expect(covered.size).toBe(track.length);
	});
	it('matches each physical cable to its baked optical path', () => {
		const { frame } = artStudy(base);
		expect(frame.routes.map((route) => fiberRun(route).art.name)).toEqual([
			'fiberStraight',
			'fiberNorth',
			'fiberSouth',
		]);
		for (const route of frame.routes) {
			const { art, x, y } = fiberRun(route);
			expect([x, y, ...art.path].every(Number.isInteger)).toBe(true);
			expect(art.path.length % 2).toBe(0);
			for (let i = 2; i < art.path.length; i++)
				expect(Math.abs(art.path[i] - art.path[i - 2])).toBeLessThanOrEqual(1);
		}
	});
	it('keeps the crate centers on the foundation outside the 2×2 machine', () => {
		expect(track).toHaveLength(8);
		for (const [x, y] of track) {
			// Undo the projected roller height, then recover floor tile coordinates.
			const radius = ((y + 7) / 14 + Math.abs(x) / 24) / 2;
			expect(radius).toBeGreaterThan(1.15);
			expect(radius).toBeLessThan(1.35);
		}
	});
	it('stops the press between handoffs and opens only the exit when draining', () => {
		const study = artStudy(base);
		study.advance(5150);
		const line = study.jobs!.readLine('host')!;
		expect(line.lastAdmission).toBe(5000);
		expect(line.lastDispatch).toBe(5000);
		for (let i = 0; i < strokes; i++)
			expect(sorterPose(5000 + (i * 1000) / 30, line.lastAdmission, line.lastDispatch, false)).toBe(i + 1);
		expect(sorterPose(5400, line.lastAdmission, line.lastDispatch, false)).toBe(0);
		expect(sorterPose(5150, line.lastAdmission, line.lastDispatch, true)).toBe(0);
		expect(sorterPose(5750, line.lastAdmission, line.lastDispatch, false)).toBe(0);
		study.advance(6100);
		expect(line.lastAdmission).toBe(5000);
		expect(line.lastDispatch).toBe(6000);
	});
	it('separates refusal from overflow', () => {
		const study = artStudy({ ...base, capacity: 4 });
		study.advance(100);
		expect(study.jobs!.recentRefusal('host')).toBe(true);
		const busy = artStudy({ ...base, workers: 1 });
		busy.advance(5100);
		expect(busy.jobs!.readLine('host')!.depth).toBe(12);
	});
	it('runs one worker stroke after the light arrives, and clears the old service on the next handoff', () => {
		const study = artStudy(base);
		const playback = new TrafficPlayback();
		function worker(ms: number, still = false) {
			study.advance(ms);
			playback.paint(
				{
					...study.frame,
					playhead: ms,
					previous: ms,
					pulseDuration: 355,
					scale: 1,
					integrated: true,
					still,
				},
				{ dot() {}, streak() {}, more() {}, pulse() {} },
			);
			return playback.occupancy('worker1')?.service;
		}
		expect(worker(250)).toBeUndefined();
		const first = worker(355);
		expect(servicePose(355, first, false)).toBe(1);
		expect(servicePose(440, worker(440), false)).toBe(4);
		expect(servicePose(655, worker(655), false)).toBe(strokes);
		expect(servicePose(955, worker(955), false)).toBe(23);
		expect(servicePose(960, worker(960, true), true)).toBe(strokes);
		expect(servicePose(999, worker(999), false)).toBe(strokes * 2);
		expect(worker(1100)).toBeUndefined();
		const second = worker(1355);
		expect(second?.id).not.toBe(first?.id);
		expect(servicePose(1355, second, false)).toBe(1);
	});
	it('has a registered roof and rack for every playable server tier', () => {
		expect(nodeOffsets).toHaveLength(stackTiers('nodejs'));
		expect(nodeOffsets[0]).toBe(0);
		for (const [i, offset] of nodeOffsets.entries()) {
			if (i) expect(offset).toBeLessThan(nodeOffsets[i - 1]);
			expect(Number.isInteger(offset)).toBe(true);
			expect(names).toContain(i ? 'nodejs' + (i + 1) : 'nodejs');
		}
	});
	it.each([1, 2, 3, 4])('plays write and read cycles on tier %i with either storage layout', (tier) => {
		for (const embedded of [false, true]) {
			const study = artStudy({ ...base, dispatch: false, tier, embedded });
			study.advance(study.end);
			const stays = study.frame.traffic!.stays;
			expect(stays.map((s) => s.kind)).toEqual(embedded ? ['edit', 'read'] : ['edit', 'edit', 'read', 'read']);
			for (const stay of stays) {
				expect(servicePose(stay.start, stay, false)).toBe(1);
				expect(servicePose(stay.end - 0.001, stay, false)).toBe(strokes);
				expect(servicePose(stay.end, stay, false)).toBe(0);
				if (stay.node === 'host') {
					for (let i = 0; i < strokes * 2; i++) {
						const time = stay.start + ((stay.end - stay.start) * (i + 0.5)) / (strokes * 2);
						expect(servicePose(time, stay, false, true)).toBe(i + 1);
					}
					expect(servicePose(stay.start, stay, true, true)).toBe(strokes);
					expect(servicePose(stay.end, stay, false, true)).toBe(0);
				}
			}
		}
	});
	it.each([false, true])('completes write and readback, embedded %s', (embedded) => {
		const study = artStudy({ ...base, dispatch: false, embedded });
		study.advance(180);
		expect(study.model.metrics()['Matching records read back']).toBe(1);
		expect(study.frame.traffic!.legs.length).toBe(embedded ? 4 : 8);
	});
});
