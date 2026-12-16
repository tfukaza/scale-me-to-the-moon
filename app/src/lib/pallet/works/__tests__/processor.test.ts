import { expect, it, vi } from 'vitest';
import { processor } from '../processor';
import { racks, work } from '../processor.json';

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
					processor(target, atlas, 150, 180, tier, 0, progress, true, false, true);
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
