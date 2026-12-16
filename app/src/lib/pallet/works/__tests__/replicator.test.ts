import { expect, it, vi } from 'vitest';
import { experiments } from '../catalog';
import { frames } from '../parts.json';
import { Playback } from '../playback';
import { replicate } from '../replicator';

it.each([0, 1])('only clamps part %i while its clone is active, including rewind', (part) => {
	const play = new Playback(experiments[1], [0, 0, 1 << part, 0]);
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage'> = { drawImage };
	const chassis = {} as HTMLImageElement;
	const stock = {} as HTMLImageElement;
	const clamps = (ms: number) => {
		play.seek(ms);
		drawImage.mockClear();
		replicate(pen as CanvasRenderingContext2D, chassis, stock, 0, 0, play.stations[1].work?.mark, 2);
		expect(drawImage.mock.calls[0][0]).toBe(chassis);
		return drawImage.mock.calls.filter(([sheet]) => sheet === stock).map((call) => call.slice(1, 5));
	};
	expect(clamps(0)).toEqual([]);
	expect(clamps(818)).toEqual([]);
	expect(clamps(836)).toEqual([frames[part][5].slice(0, 4), frames[part][2].slice(0, 4)]);
	expect(clamps(1100)).toEqual([]);
	expect(clamps(818)).toEqual([]);
});
