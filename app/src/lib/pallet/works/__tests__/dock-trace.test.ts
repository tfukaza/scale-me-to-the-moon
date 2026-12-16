import { expect, it } from 'vitest';
import { requestSlip } from '../../../game/resources/order';
import { DockTrace } from '../dock-trace';
import { campaign } from '../course';
import { Playback } from '../playback';
import { builds } from './course-fixture';
import { rigFor, turntable } from '../modem';
import { groundOffset, WorkshopCamera } from '../workshop-camera';
import rigs from '../modem.json';
import { geometry } from '../floor';
import type { Mark } from '../types';

it('parks the input, then holds only a matching request ticket until the reply lands', () => {
	const run = new Playback(campaign[0], builds['first-server/1']);
	for (const [t, stamps] of [
		[0, []],
		[1, [0]],
		[49, [0]],
		[53, []],
		[75, [75]],
		[124, [75]],
		[128, []],
		[153, [140]],
		[193, []],
		[88, [75]],
		[0, []],
	] as const) {
		run.seek(t);
		expect(run.dock?.pending.map((s) => s.request.at)).toEqual(stamps);
	}
});

it('keeps overlapping calls with the same key separate and presents only the first three', () => {
	const call = (at: number, end: number): Mark => ({
		at: end,
		op: 'reply',
		pad: 0,
		key: 1,
		text: 'return',
		request: requestSlip(at, 'Read', 'Package', '1'),
	});
	const late = call(1, 50);
	const rack = new DockTrace([call(2, 8), call(4, 10), call(3, 25), late, late], 0);
	const visible = (time: number) => {
		rack.seek(time);
		return rack.pending.map((s) => s.request.at);
	};
	expect(visible(4)).toEqual([1, 2, 3]);
	const third = rack.pockets[2];
	expect(visible(8)).toEqual([1, 3, 4]);
	expect(rack.pockets[2]).toBe(third);
	expect(rack.pockets[1]).toMatchObject({ visibleAt: 8, request: { at: 4 } });
	expect(visible(25)).toEqual([1]);
	expect(rack.pockets[2]).toBeUndefined();
	expect(visible(50)).toEqual([]);
	expect(visible(9)).toEqual([1, 3, 4]);
	expect(rack.pockets[2]).toBe(third);
});

it('keeps the Kafka reader connected when the roll expires, without sending a phantom receipt', () => {
	const shift = campaign.find((s) => s.key === 'kits/indexes/2')!;
	const run = new Playback(shift, [1, 0, 0]);
	expect(run.wires).toContainEqual([1, 2]);
	expect(run.wires).toContainEqual([2, 3]);
	expect(run.flights.legs.filter((f) => f.mark.from === 1)).toHaveLength(0);
	run.seek(1997);
	expect(run.dock?.pending).toHaveLength(1);
	run.seek(2000);
	expect(run.dock?.pending).toHaveLength(0);
	run.seek(12999);
	expect(run.stations[1].log?.entries).toHaveLength(2);
	run.seek(13000);
	expect(run.stations[1].log?.entries).toHaveLength(0);
	run.seek(4010);
	expect(run.stations[1].log?.entries).toHaveLength(2);
});

it('mounts each turntable beyond the launch plinth and clears the bearing with both fibers', () => {
	for (const { bearing: [u, v], drop, paths } of rigs) {
		// The three-tile plinth ends at -1.5 tiles. Leave a full tile
		// beyond it for the turntable and another to clear the sheaves.
		expect(Number.isInteger(2 * u) && Number.isInteger(2 * v)).toBe(true);
		expect(u).toBeLessThanOrEqual(-2.5);
		expect(drop[4] + drop[2]).toBeLessThanOrEqual(-24);
		for (const pose of paths) for (const path of pose) {
			expect(path.at(-2)!).toBeGreaterThanOrEqual(drop[4]);
			expect(path.at(-2)!).toBeLessThan(drop[4] + drop[2]);
		}
	}
});

it('keeps the turntable, sheave and hanging pair registered when a dock moves or retracts', () => {
	const camera = new WorkshopCamera({ w: 1200, h: 660 }, 0.8);
	for (const [index, x] of [86, 94, 125, 189].entries()) {
		const parent = { x, y: 270 };
		const { rig, bearing } = turntable(camera, camera.feet(parent));
		expect(rig).toBe(rigs[index]);
		const [u, v] = rig.bearing;
		expect(bearing).toEqual({ x: parent.x + 24 * (u - v), y: parent.y + 14 * (u + v) });
		for (const [, , , h, dx, dy] of rig.frames) {
			expect(bearing.x + dx).toBeGreaterThan(0);
			expect(bearing.y + dy - groundOffset).toBeGreaterThan(0);
			expect(dy + h).toEqual(rig.drop[5]);
		}
	}
});

it('keeps all crane poses and both hanging fibers within the camera at native size', () => {
	const used = new Set<number>();
	for (const dpr of [1, 1.25, 1.5, 1.875, 2, 2.625, 3]) {
		for (const w of [312, 320, 390, 430, 578, 728, 740, 820, 930, 1080, 1280, 1360]) {
			for (const count of [2, 3, 4, 5, 6]) {
				for (const tools of count === 4
					? ([false, true, 'stamps'] as const)
					: count === 3 || count === 6
						? ([false, true] as const)
						: ([false] as const)) {
					const {
						positions: [anchor],
					} = geometry(w, 844, dpr, count, false, true, false, 560, tools);
					const rig = rigFor(anchor);
					expect(rig.reach).toBeLessThanOrEqual(anchor.x);
					expect(rig.clearance).toBeLessThanOrEqual(anchor.y);
					used.add(rig.reach);
				}
			}
		}
	}
	expect(used.size).toBe(4);
});
