import { expect, it } from 'vitest';
import { atOffset, placedAt, WorkshopCamera, type Foundation } from '../workshop-camera';
import { localSeat } from '../local-machine';
import { tierRise } from '../platform';

const board = { w: 960, h: 560 };
const host: Foundation = { u: 0, v: 0, z: 0, pad: 0, tiles: 4 };
const worker: Foundation = { u: 3, v: -3, z: 0, pad: 1, tiles: 2 };

it('keeps saved half steps, sprite pivots and stacked plates in separate spaces', () => {
	const view = new WorkshopCamera(board, 0.8);
	const feet = placedAt(host, { x: -1, y: 1 });
	expect(feet).toEqual({ u: 0, v: 0.5, z: 0 });
	expect(view.project(feet)).toEqual({ x: 468, y: 287 });
	expect(view.anchor(feet)).toEqual({ x: 468, y: 303 });
	expect(view.feet(view.anchor(feet))).toEqual(feet);
	const top = localSeat(view, feet, 3);
	expect(top).toMatchObject({ x: 468, y: 111, radius: 46, rise: 27 });
	expect(top.top).toBeCloseTo(88.8);
	expect(placedAt(feet, { x: 1, y: -1 })).toEqual({ u: 0, v: 0, z: 0 });
});

it('intersects the chosen plane after moving, zooming and resizing the field', () => {
	const rect = { left: 25.125, top: -61.5 };
	for (const size of [board, { w: 1011, h: 637 }]) {
		for (const unit of [1, 1 / 1.25, 2 / 1.5, 3 / 2.625, 2]) {
			const camera = new WorkshopCamera(size, unit);
			for (const z of [0, tierRise, 2 * tierRise]) {
				const world = atOffset(host, -1.5, 0.5, z);
				const plate = camera.plate(world, 46);
				const pointer = { clientX: rect.left + plate.left, clientY: rect.top + plate.top };
				const picked = camera.pick(pointer, rect, z);
				expect(picked.u).toBeCloseTo(world.u);
				expect(picked.v).toBeCloseTo(world.v);
				expect(picked.z).toBe(world.z);
				if (z) expect(camera.pick(pointer, rect, 0).u).not.toBeCloseTo(world.u);
			}
		}
	}
});

it('orders by continuous world depth before rounding and indexes by stable pad', () => {
	const camera = new WorkshopCamera(board);
	const nearer = { ...worker, v: -2.5 };
	const farther = { ...worker, v: -3.01 };
	expect(camera.anchor(farther)).toEqual(camera.anchor(worker));
	for (const part of [worker, nearer, farther]) {
		const forward = camera.register([host, part]);
		const reverse = camera.register([part, host]);
		expect(reverse.positions).toEqual(forward.positions);
		expect(reverse.bases).toEqual([host, part]);
		expect(reverse.order).toEqual(forward.order);
		expect(forward.order).toEqual(part === farther ? [1, 0] : [0, 1]);
	}
	expect(() => camera.register([host, host])).toThrow(RangeError);
});
