import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { processor } from '../processor';
import { racks, work, read, receipt } from '../processor.json';

it('raises paper for the write acknowledgement and sealed cargo for a readback, including on rewind', () => {
	const run = new Playback(campaign.find((c) => c.key === 'kits/edge-cdn/2')!, [1, 0, 0]);
	const drawImage = vi.fn<(image: CanvasImageSource, ...rect: number[]) => void>();
	const target = { drawImage, globalAlpha: 1 } as unknown as CanvasRenderingContext2D;
	const paint = (at: number, reduced = false) => {
		run.seek(at);
		const { mark, until } = run.stations[1].work!;
		const ratio = (at - mark.at) / (until - mark.at);
		drawImage.mockClear();
		processor(target, {} as HTMLImageElement, 90, 150, 1, 0, ratio, false, reduced, mark);
		return drawImage.mock.calls.map((args) => args.slice(1, 5));
	};
	expect(paint(6.5)[2]).toEqual(read[12]!.slice(0, 4));
	expect(paint(59.5)).toHaveLength(2);
	expect(paint(161.5)).toHaveLength(2);
	expect(paint(206.5)[2]).toEqual(receipt[12]!.slice(0, 4));
	expect(paint(204.1, true)[2]).toEqual(receipt[12]!.slice(0, 4));
	expect(paint(59.5)).toHaveLength(2);
});

it('shades the stalled casing without exposing rear cables or moving the crank and tray', () => {
	const atlas = {} as HTMLImageElement;
	const draw = () => vi.fn<(image: CanvasImageSource, ...rect: number[]) => void>();
	const direct = draw(),
		parts = draw(),
		faded = draw();
	const canvas = { width: 0, height: 0 };
	const buffer = {
		canvas,
		drawImage: parts,
		globalAlpha: 1,
		globalCompositeOperation: 'source-over',
		clearRect: vi.fn(),
		fillRect: vi.fn(() => {
			expect(buffer.globalCompositeOperation).toBe('source-atop');
			expect(buffer.globalAlpha).toBe(0.6);
		}),
	};
	const createElement = vi.fn(() => Object.assign(canvas, { getContext: () => buffer }));
	vi.stubGlobal('document', { createElement });
	try {
		for (let tier = 1; tier <= racks.length; tier++) {
			for (let frame = -1; frame < work.length; frame++) {
				const progress = frame < 0 ? undefined : frame / work.length;
				for (const drawImage of [direct, faded]) {
					const alpha = drawImage === direct ? 1 : 0.4;
					const target = {
						drawImage,
						globalAlpha: alpha,
					} as unknown as CanvasRenderingContext2D;
					faded.mockImplementation(() => expect(target.globalAlpha).toBe(1));
					processor(target, atlas, 150, 180, tier, 0, progress, true, false, { op: 'read' });
					expect(target.globalAlpha).toBe(alpha);
				}
				expect(faded).toHaveBeenCalledOnce();
				const [image, dx, dy] = faded.mock.calls[0];
				expect(image).toBe(canvas);
				expect(buffer.clearRect).toHaveBeenCalledWith(0, 0, canvas.width, canvas.height);
				expect(buffer.fillRect).toHaveBeenCalledOnce();
				expect(buffer.globalCompositeOperation).toBe('source-over');
				expect(buffer.globalAlpha).toBe(1);
				const positions = parts.mock.calls.map(([image, sx, sy, w, h, x, y]) => {
					expect(x >= 0 && y >= 0 && x + w <= canvas.width && y + h <= canvas.height).toBe(true);
					return [image, sx, sy, w, h, dx + x, dy + y, w, h];
				});
				expect(positions).toEqual(direct.mock.calls);
				for (const fn of [direct, parts, faded, buffer.clearRect, buffer.fillRect]) fn.mockClear();
			}
		}
		expect(createElement).toHaveBeenCalledOnce();
	} finally {
		vi.unstubAllGlobals();
	}
});
