import { expect, it, vi } from 'vitest';
import type { Mark } from '../../game/packet-mark';
import { atOffset, placedAt, WorkshopCamera } from '../works/workshop-camera';
import { drawDrives } from '../vault';
import { registerVault, type VaultMounts } from '../vault-mounts';
import atlas from '../vault.json';

it('moves the front row, waiting stack and outgoing copy with the same warehouse', () => {
	for (const unit of [1 / 1.25, 1, 2 / 1.5]) {
		const camera = new WorkshopCamera({ w: 977, h: 615 }, unit);
		const floor = camera.feet({ x: 601, y: 327 });
		const base = placedAt(floor, { x: -3, y: 1 });
		const mounts = registerVault(camera, base);
		expect(mounts.pivot).toEqual({ x: 565, y: 334 });
		expect(mounts.receiver).toEqual({ x: 530, y: 317 });
		expect(mounts.apron).toEqual({ x: 498, y: 344 });
		expect(mounts.dispatch).toEqual({ x: 612, y: 315 });
		expect(mounts.shelves).toEqual([{ x: 555, y: 303 }, { x: 555, y: 324 }]);
		for (const [i, drawer] of mounts.drawers.entries()) {
			const tier = camera.anchor(atOffset(base, 0, 0, i * 21));
			expect({ x: drawer.x, y: drawer.y }).toEqual(tier);
		}
	}
});

it('keeps the occlusion mask on the same moving drawer after a move and rewind', () => {
	const camera = new WorkshopCamera({ w: 960, h: 640 }, 0.8);
	const base = camera.feet({ x: 624, y: 300 });
	const first = registerVault(camera, base);
	const moved = registerVault(camera, placedAt(base, { x: -2, y: -4 }));
	const job: Mark = { at: 10, until: 42, pad: 2, from: 1, diskLane: 3, op: 'read', key: 0, version: 2, text: '' };
	function pose(mounts: VaultMounts, at: number) {
		const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
		const rect = vi.fn<CanvasRenderingContext2D['rect']>();
		const pen: Pick<CanvasRenderingContext2D, 'drawImage' | 'rect' | 'save' | 'beginPath' | 'restore' | 'clip'> = { drawImage, rect, save: vi.fn(), beginPath: vi.fn(), restore: vi.fn(), clip: vi.fn() };
		drawDrives(pen as CanvasRenderingContext2D, {} as HTMLImageElement, mounts,
			[undefined, undefined, undefined, job], at, false);
		const [, , , , , x, y] = drawImage.mock.calls.at(-1)!;
		return {
			box: [x, y],
			mask: rect.mock.calls,
		};
	}
	for (const at of [27, 29, 31, 34, 38, 40, 41, 42, 34]) {
		const before = pose(first, at), after = pose(moved, at);
		expect(after.box).toEqual([before.box[0] - 24, before.box[1] - 28]);
		expect(after.mask).toEqual(before.mask.map(([x, y, w, h]) => [x - 24, y - 28, w, h]));
		if (at === 34) expect(before.mask.length).toBe(atlas.magazine.pockets[4].runs.length / 3);
		if (at === 42) expect(before.mask).toHaveLength(0);
	}
});
