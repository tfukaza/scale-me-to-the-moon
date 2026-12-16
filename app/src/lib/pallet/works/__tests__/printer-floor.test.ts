import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { printerFloor } from '../printer-floor';
import frames from '../printer.json';

function view(pins: number[]) {
	const shift = campaign.find((s) => s.key === 'kits/render-farm/1')!;
	const run = new Playback(shift, pins);
	const drawImage = vi.fn<(source: CanvasImageSource, ...coords: number[]) => void>();
	const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
	return (at: number, reduced = false) => {
		run.seek(at);
		drawImage.mockClear();
		printerFloor(
			ctx,
			{} as HTMLImageElement,
			80,
			138,
			run.receipt.fitted![3].tier!,
			run.stations[3].worker,
			reduced,
		);
		return drawImage.mock.calls.map((row) => row.slice(1, 5));
	};
}
const rect = (frame: number[]) => frame.slice(0, 4);

it('exposes only the purchased wells and parks completely between previews', () => {
	const draw = view([1, 0, 0, 0]);
	const idle = [rect(frames.body[0]), rect(frames.lens[0])];
	for (let i = 0; i < 4; i++) idle.push(rect(frames.well[Number(!i)]), rect(frames.lip[0]));
	expect(draw(0)).toEqual(idle);
	expect(draw(2000)).toContainEqual(rect(frames.preview[0]));
	expect(draw(2030, true)).toContainEqual(rect(frames.preview[5]));
	expect(draw(2499)).toContainEqual(rect(frames.preview[11]));
	expect(draw(2500)).toEqual(idle);
	expect(draw(2499)).toContainEqual(rect(frames.preview[11]));
});

it('keeps the lip in front of each active pack when three long jobs and one preview overlap', () => {
	const draw = view([2, 1, 1, 2]);
	const loaded = draw(2010, true);
	for (let i = 0; i < 4; i++)
		expect(loaded.slice(2 + 3 * i, 5 + 3 * i)).toEqual([
			rect(frames.well[1]),
			rect((i < 3 ? frames.final : frames.preview)[5]),
			rect(frames.lip[1]),
		]);
	expect(draw(2500, true)).toEqual([...loaded.slice(0, -2), rect(frames.lip[0])]);
	expect(draw(2010, true)).toEqual(loaded);
});
