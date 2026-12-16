import { expect, it, vi } from 'vitest';
import { prepareCargo } from '../cargo';
import { drawEdge, edgeChamber, edgeLanding, edgePocket, type EdgeRelease } from '../edge';
import model from '../edge.json';
import type { Tray } from '../yard';

const stale = { key: 61, version: 1 };
const survivor = { key: 62, version: 2 };
const first = { slot: 0, item: stale };
const left = edgePocket(0, 0, 0);
const right = edgePocket(0, 0, 1);

function pose(stroke: number, removed?: EdgeRelease, still = false, job?: Tray, fill = false) {
	const cargo = {} as HTMLImageElement;
	const body = {} as HTMLImageElement;
	prepareCargo(cargo);
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const clip = vi.fn();
	const pen = {
		drawImage,
		clip,
		save: vi.fn(),
		beginPath: vi.fn(),
		rect: vi.fn(),
		restore: vi.fn(),
	} as unknown as CanvasRenderingContext2D;
	drawEdge(pen, body, 0, 0, fill ? [] : [survivor], job, 0, still, 0, !job, false, vi.fn(), fill, stroke, removed);
	const calls = drawImage.mock.calls.filter(([image]) => image === cargo);
	const boxes = calls
		.filter(([, , row]) => row === 224)
		.map(([, sx, , , , x, y]) => [sx / 44, x + 22, y + 35]);
	return { boxes, clip, trays: calls.filter(([, , row]) => row === 260) };
}

it('releases the stale original via the registered pickup, pivot and jaws with no client tray', () => {
	const [x, y] = model.path[10];
	expect(pose(0, first).boxes).toEqual([
		[5, ...right],
		[1, ...left],
	]);
	expect(pose(0.36, first).boxes).toEqual([
		[5, ...right],
		[1, ...edgeLanding(0, 0)],
	]);
	expect(pose(0.57, first).boxes[1]).toEqual([1, x, y - 16 + 7]);
	expect(pose(0.57, first).trays).toHaveLength(0);
	const chamber = edgeChamber(0, 0);
	expect(pose(0.78, first).boxes).toEqual([
		[5, ...left],
		[1, ...chamber],
	]);
	const sinking = pose(0.89, first);
	expect(sinking.clip).toHaveBeenCalledOnce();
	expect(sinking.boxes[1]).toEqual([1, chamber[0], chamber[1] + 14]);
	expect(pose(1, first).boxes).toEqual([[5, ...left]]);
});

it('leaves earlier pockets fixed and never invents a release in static or missing snapshots', () => {
	expect(pose(0, { slot: 1, item: stale }).boxes).toEqual([
		[5, ...left],
		[1, ...right],
	]);
	expect(pose(0.4, first, true).boxes).toEqual([[5, ...left]]);
	expect(pose(0.4).boxes).toEqual([[5, ...left]]);
});

function request(): Tray {
	return {
		order: { ...survivor, at: 0, limit: 100 },
		id: 1,
		stage: 'service',
		start: 0,
		end: 100,
		side: 0,
		actual: 2,
		reason: '',
		turn: 0,
		queued: 0,
		fetched: false,
		dispatched: 0,
		landing: 0,
	};
}

it('uses the screen stroke for hits but never copies a different key with identical artwork', () => {
	const job = request();
	const [x, y] = model.records[6];
	expect(pose(0.5, undefined, false, job).boxes).toEqual([
		[5, ...left],
		[5, x, y - 16 + 7],
	]);
	job.order.key += 3;
	expect(pose(0.5, undefined, false, job).boxes).toEqual([[5, ...left]]);
});

it('raises a loaded carrier to fill the shelf and returns a clone through the same lip', () => {
	const job = request();
	const read = (progress: number) => pose(progress, undefined, false, job);
	const fill = (progress: number) => pose(progress, undefined, false, job, true);
	const original = [5, ...left];
	for (const endpoint of [0, 1]) {
		expect(read(endpoint).boxes).toEqual([original]);
		expect(read(endpoint).trays).toHaveLength(0);
		expect(fill(endpoint).trays).toHaveLength(0);
	}
	expect(fill(0).boxes).toEqual([]);
	expect(fill(1).boxes).toEqual([original]);
	for (const t of [0.05, 0.125, 0.2, 0.25]) {
		const arriving = fill(t);
		const departing = read(1 - t);
		expect(departing.boxes).toEqual([original, ...arriving.boxes]);
		expect(arriving.trays).toEqual(departing.trays);
		expect(arriving.trays).toHaveLength(1);
		expect(arriving.boxes).toHaveLength(1);
		expect(arriving.boxes[0][2]).toBe(arriving.trays[0][6] + 34 - 7);
		if (t < 0.25) {
			expect(arriving.clip).toHaveBeenCalledOnce();
			expect(departing.clip).toHaveBeenCalledOnce();
		}
	}
	expect(read(0.125).boxes).toEqual([original]);
	expect(fill(0.875).boxes).toEqual([original]);
	expect(read(0.75).boxes[1]).toEqual([5, ...edgeLanding(0, 0)]);
	expect(pose(0, undefined, true, job).boxes).toEqual(read(0.5).boxes);
});
