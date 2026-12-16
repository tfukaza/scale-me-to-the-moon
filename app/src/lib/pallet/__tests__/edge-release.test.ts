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

function pose(stroke: number, removed?: EdgeRelease, still = false, job?: Tray) {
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
	drawEdge(pen, body, 0, 0, [survivor], job, 0, still, 0, !job, false, vi.fn(), false, stroke, removed);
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

it('uses the screen stroke for hits but never copies a different key with identical artwork', () => {
	const job: Tray = {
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
	const [x, y] = model.records[6];
	expect(pose(0.5, undefined, false, job).boxes).toEqual([
		[5, ...left],
		[5, x, y - 16 + 7],
	]);
	job.order.key += 3;
	expect(pose(0.5, undefined, false, job).boxes).toEqual([[5, ...left]]);
});
