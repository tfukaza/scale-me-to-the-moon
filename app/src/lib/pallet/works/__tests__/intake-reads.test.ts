import { expect, it, vi } from 'vitest';
import { PacketLine, stockRoute } from '../../../game/resources/packet-line';
import { intake } from '../../status-art';
import { intake as rack } from '../../status.json';
import { StationView } from '../playback';

it('keeps a lookup empty on both sides of the app slot and connection handoff', () => {
	const requests = [
		{ at: 0, key: 0 },
		{ at: 0, key: 2 },
		{ at: 0, key: 2, put: 2 },
		{ at: 0, key: 1 },
	];
	const run = new PacketLine({ requests }, { ...stockRoute, api: 1, pool: 1 }, 7143).finish();
	const app = new StationView('app', 1, 20, run.marks);
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage'> = { drawImage };
	const sheet = {} as HTMLImageElement;
	const paint = intake(pen as CanvasRenderingContext2D, sheet, sheet, 0, 16, 'pallet');
	function frame(now: number) {
		app.seek(now);
		drawImage.mockClear();
		paint(app.intake, now, false);
		return drawImage.mock.calls.slice(1, -2).map((call) => call.slice(1, 5));
	}
	// The collator paints back to front. Two simultaneous requests use
	// the same address, but only the write brings a sealed carton.
	const violet = rack.pallet[2].slice(0, 4);
	const write = [220, 224, 44, 36]; // Violet revision 2, including its raised tab.
	const orders = [rack.pallet[1].slice(0, 4), write, violet];
	expect(frame(5)).toEqual(orders);
	expect(frame(9)).toEqual(orders.slice(0, 2));
	expect(frame(30)).toEqual(orders);
	expect(app.waiting.every((m) => m.queue?.pool)).toBe(true);
	expect(frame(45)).toEqual(orders.slice(0, 2));
	expect(frame(109)).toEqual([]);
	expect(frame(5)).toEqual(orders);
});

it('ejects the same compact pallet or revised carton when the intake is full', () => {
	const paintFrame = (put?: number) => {
		const requests = [{ at: 0, key: 0 }, { at: 0, key: 2, put }];
		const run = new PacketLine({ requests }, { ...stockRoute, api: 1, buffer: 0 }, 7143).finish();
		const app = new StationView('app', 1, 20, run.marks);
		const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
		const sheet = {} as HTMLImageElement;
		const paint = intake({ drawImage } as unknown as CanvasRenderingContext2D, sheet, sheet, 0, 16, 'pallet');
		return (at: number) => {
			app.seek(at);
			drawImage.mockClear();
			paint(app.intake, at, false);
			// The bed, rail and gate stay in position as the rejected load falls clear.
			expect(drawImage.mock.calls[0].slice(1, 5)).toEqual(rack.bed[0].slice(0, 4));
			expect(drawImage.mock.calls[1].slice(1, 5)).toEqual(rack.lip[0].slice(0, 4));
			return drawImage.mock.calls.slice(3).map(([, ...coords]) => coords);
		};
	};
	for (const put of [undefined, 2]) {
		const frame = paintFrame(put);
		const first = frame(4);
		const later = frame(24);
		expect(first).toHaveLength(1);
		expect(first[0].slice(0, 4)).toEqual(put ? [220, 224, 44, 36] : rack.pallet[2].slice(0, 4));
		expect(later[0].slice(0, 4)).toEqual(first[0].slice(0, 4));
		expect(later[0][5]).toBeGreaterThan(first[0][5]);
		expect(frame(36)).toEqual([]);
		expect(frame(4)).toEqual(first);
	}
});
