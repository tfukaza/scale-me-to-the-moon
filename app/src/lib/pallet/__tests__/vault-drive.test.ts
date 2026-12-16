import { vaultMounts } from '../vault-mounts';
import { expect, it, vi } from 'vitest';
import { drawDrives, vault, waitingDock } from '../vault';
import type { Mark } from '../../game/packet-mark';
import atlas from '../vault.json';
import type { Tray } from '../yard';

const stock = [{ key: 1, version: 1 }];
function drawing() {
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const rect = vi.fn<CanvasRenderingContext2D['rect']>();
	const save = vi.fn(), restore = vi.fn();
	const pen = { drawImage, rect, save, restore, clip: vi.fn(), beginPath: vi.fn() };
	const ctx: Pick<CanvasRenderingContext2D, keyof typeof pen> = pen;
	return { ctx: ctx as CanvasRenderingContext2D, drawImage, rect, save, restore };
}

function pose(
	action: 'idle' | 'read' | 'write' | 'copy' | 'miss',
	now = 50,
	{ still = false, replica = false, postgres = true, magazine = false, queued = false, pen = drawing() } = {},
) {
	const job: Tray = {
		order: { ...stock[0], at: 0, limit: 100, write: action === 'write' },
		id: 1,
		stage: 'service',
		start: 0,
		end: 100,
		side: 0,
		actual: 1,
		reason: '',
		turn: 0,
		queued: 0,
		fetched: false,
		dispatched: 0,
		landing: 0,
	};
	vault(
		pen.ctx,
		{} as HTMLImageElement,
		0,
		16,
		replica,
		action === 'miss' ? [] : stock,
		job,
		now,
		still,
		-1,
		false,
		false,
		() => {},
		action === 'copy',
		!postgres ? undefined : action === 'miss' ? 'read' : action,
		magazine,
		queued,
	);
	expect(pen.restore.mock.calls.length).toBe(pen.save.mock.calls.length);
	return pen.drawImage.mock.calls.map(([, ...coords]) => coords.slice(0, 6));
}

it('drives opposite ears from the observed lift, then rewinds to the same frame', () => {
	for (const action of ['write', 'read'] as const) {
		const offset = action === 'write' ? 0 : 6;
		for (const [t, step] of [[0, 0], [12.5, 0], [25, 6], [50, 18], [75, 30], [87.5, 36], [100, 36], [25, 6]]) {
			const [, lift, drive] = pose(action, t);
			expect(lift).toEqual(atlas.positions[action === 'write' ? step : 36 - step].lift);
			const reach = Math.round(12 * Math.min(t, 100 - t) / 100);
			expect(drive).toEqual(atlas.drive[reach ? offset + reach : 0]);
		}
		expect(pose(action, 3, { still: true })[2]).toEqual(atlas.drive[offset + 6]);
	}
});

it('seats a read under the rim with a permanent original and retracts the write tray empty', () => {
	const pen = drawing();
	const ascending = pose('read', 6.25, { pen });
	const descending = pose('read', 93.75);
	const tray = (write: boolean, drop: number) => [write ? 176 : 44, 260, 44, 36, -57, -27 + drop];
	const box = [44, 224, 44, 36, -57, -35 + 18];
	expect(pen.rect.mock.calls).toEqual(atlas.receiver.edge.map((y, x) => [x - 57, -36, 1, y + 37]));
	expect(ascending.slice(4, -1)).toEqual([tray(false, 15)]);
	expect(descending.slice(4, -1)).toEqual([tray(false, 18), box]);
	expect(ascending[3]).toEqual(descending[3]);
	expect(pose('read', 100).slice(3)).toEqual(pose('read', 0).slice(3));
	expect(pose('miss', 93.75).slice(3, -1)).toEqual([tray(false, 15)]);
	expect(pose('write', 6.25).slice(3, -1)).toEqual([tray(true, 18), box]);
	expect(pose('write', 93.75).slice(3, -1)).toEqual([tray(true, 15), ascending[3]]);
});

it('runs the same raised carton behind the lintel on the way in and out', () => {
	const [u, v] = atlas.positions[12].record;
	const { x: left, edge } = atlas.lintel;
	for (const action of ['write', 'read', 'copy'] as const) {
		const pen = drawing();
		pose(action, action === 'read' ? 62.5 : 37.5, { pen });
		expect(pen.rect.mock.calls).toHaveLength(44);
		for (const [i, [x, y, width, height]] of pen.rect.mock.calls.entries()) {
			expect(x).toBe(u - 22 + i);
			expect(y).toBe(edge[x - left]);
			expect(width).toBe(1);
			expect(y + height).toBe(v + 8);
		}
	}
});

it('keeps the replica jaw and the same write carrier through copies, without fitting a primary', () => {
	const settings = { replica: true };
	const open = atlas.attachments[1];
	const closed = atlas.attachments[5];
	expect(pose('idle', 0, settings)).toContainEqual(open);
	expect(pose('copy', 0, settings)).toContainEqual(open);
	const applied = pose('copy', 50, settings);
	expect(applied).toContainEqual(closed);
	expect(applied.some(([x, y]) => x === 176 && y === 260)).toBe(true);
	expect(pose('copy', 100, settings)).toContainEqual(open);
	expect(pose('read', 50, settings)).toContainEqual(open);
	expect(pose('idle', 0)).not.toContainEqual(open);
});

it('starts a waiting pickup at the exact apron position and clears the shutter before lifting', () => {
	const options = { magazine: true, queued: true };
	const admitted = pose('read', 0, options);
	expect(admitted.slice(4, -1)).toEqual([atlas.shutter[0], atlas.attachments[11]]);
	const [x, y] = admitted.at(-1)!.slice(4);
	expect([x + 22, y + 34 - 16]).toEqual([waitingDock.x, waitingDock.y]);
	expect(pose('read', 6.25, options).at(-1)!.slice(4)).toEqual([x + 16, y - 9]);
	expect(pose('read', 12.5, options)).toEqual(pose('read', 12.5));
	expect(pose('read', 100, options)).toContainEqual(atlas.shutter[0]);
	expect(pose('read', 100)).not.toContainEqual(atlas.shutter[0]);
});

it('seats the waiting tray before the side press comes out, but never repeats a direct or pooled arrival', () => {
	const { ctx, drawImage } = drawing();
	const job: Mark = { at: 60, until: 92, pad: 2, diskLane: 1, op: 'read', key: 3, version: 1, text: '' };
	const side = (at: number, mark = job) => {
		drawImage.mockClear();
		drawDrives(ctx, {} as HTMLImageElement, vaultMounts({ x: 0, y: 0 }), [undefined, mark], at, false);
		return drawImage.mock.calls.map((call) => call.slice(1, 7));
	};
	expect(side(60).at(-1)).toEqual([0, 260, 44, 36, waitingDock.x - 22, waitingDock.y - 34]);
	expect(side(62).at(-1)).toEqual([0, 260, 44, 36, waitingDock.x - 22, waitingDock.y - 34 + 15]);
	const revised = { ...job, op: 'write' as const, version: 2 };
	expect(side(60, revised).at(-1)).toEqual([132, 224, 44, 36, waitingDock.x - 22, waitingDock.y - 35]);
	expect(side(62, revised).at(-1)).toEqual([132, 224, 44, 36, waitingDock.x - 22, waitingDock.y - 35 + 19]);
	expect(side(64)).toHaveLength(2);
	expect(side(60, { ...job, from: 1 })).toHaveLength(2);
});

it('seats the same registered box in the side drawer under its occluding housing', () => {
	const { ctx, drawImage, rect, restore } = drawing();
	const job: Mark = { at: 0, until: 32, pad: 2, diskLane: 1, from: 1, op: 'read', key: 2, version: 2, text: '' };
	drawDrives(ctx, {} as HTMLImageElement, vaultMounts({ x: 0, y: 16 }), [undefined, job], 24, false);
	const { center, runs } = atlas.magazine.pockets[4];
	expect(rect.mock.calls.flatMap(([x, y, w]) => [x, y, w])).toEqual(runs);
	expect(drawImage.mock.calls.at(-1)!.slice(1)).toEqual([220, 224, 44, 36, center[0] - 22, center[1] - 28, 44, 36]);
	expect(restore).toHaveBeenCalledOnce();
});

it('keeps each occupied drive lit through closed-door pickup and exchange, including on rewind', () => {
	const { ctx, drawImage } = drawing();
	const read: Mark = { at: 28, until: 60, pad: 2, diskLane: 1, op: 'read', key: 1, text: '' };
	const write: Mark = { ...read, diskLane: 2, op: 'write', version: 2 };
	const { parked, positions } = atlas.magazine;
	const art = {} as HTMLImageElement;
	const windows = (at: number, still = false) => {
		drawImage.mockClear();
		drawDrives(ctx, art, vaultMounts({ x: 0, y: 16 }), [undefined, read, write, undefined], at, still);
		return drawImage.mock.calls
			.filter(([image]) => image === art)
			.filter((_, i) => i % 2)
			.map((call) => call.slice(1, 5));
	};
	const idle = parked.slice(0, 4);
	const lit = (step: number) => [positions[0][step].slice(0, 4), positions[1][step].slice(0, 4), idle];
	expect(windows(27.9)).toEqual([idle, idle, idle]);
	for (const time of [28, 31.9, 44, 59.9]) expect(windows(time)).toEqual(lit(0));
	expect(windows(60)).toEqual([idle, idle, idle]);
	expect(windows(44)).toEqual(lit(0));
	expect(windows(44, true)).toEqual(lit(5));
	expect(windows(60, true)).toEqual([idle, idle, idle]);
});

it('parks on a miss, accepts applied and promoted writes, and leaves generic vaults intact', () => {
	expect(pose('idle')[2]).toEqual(atlas.drive[0]);
	expect(pose('miss')[2]).toEqual(atlas.drive[0]);
	for (const action of ['copy', 'write'] as const)
		expect(pose(action, 50, { replica: true })[2]).toEqual(atlas.drive[6]);
	const generic = pose('write', 50, { replica: true, postgres: false });
	expect(generic.slice(0, 3)).toEqual([atlas.housing, atlas.positions[0].lift, atlas.attachments[0]]);
});
