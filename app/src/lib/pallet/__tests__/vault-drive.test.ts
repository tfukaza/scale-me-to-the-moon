import { expect, it, vi } from 'vitest';
import { vault } from '../vault';
import atlas from '../vault.json';
import type { Tray } from '../yard';

const stock = [{ key: 1, version: 1 }];
function pose(
	action: 'idle' | 'read' | 'write' | 'copy' | 'miss',
	now = 50,
	{ still = false, replica = false, postgres = true } = {},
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
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage'> = { drawImage };
	vault(
		pen as CanvasRenderingContext2D,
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
	);
	return drawImage.mock.calls.map((call) => call.slice(1, 7));
}

it('drives opposite ears from the observed lift, then rewinds to the same frame', () => {
	for (const action of ['write', 'read'] as const) {
		const offset = action === 'write' ? 0 : 6;
		for (const t of [0, 25, 50, 75, 100, 25]) {
			const [, lift, drive] = pose(action, t);
			const step = Math.round((36 * t) / 100);
			expect(lift).toEqual(atlas.positions[action === 'write' ? step : 36 - step].lift);
			expect(drive).toEqual(atlas.drive[t === 0 || t === 100 ? 0 : offset + (t === 50 ? 6 : 3)]);
		}
		expect(pose(action, 3, { still: true })[2]).toEqual(atlas.drive[offset + 6]);
	}
});

it('parks on a miss, accepts applied and promoted writes, and leaves generic vaults intact', () => {
	expect(pose('idle')[2]).toEqual(atlas.drive[0]);
	expect(pose('miss')[2]).toEqual(atlas.drive[0]);
	for (const action of ['copy', 'write'] as const)
		expect(pose(action, 50, { replica: true })[2]).toEqual(atlas.drive[6]);
	const generic = pose('write', 50, { replica: true, postgres: false });
	expect(generic.slice(0, 3)).toEqual([atlas.housing, atlas.positions[0].lift, atlas.attachments[0]]);
});
