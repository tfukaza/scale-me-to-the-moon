import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { taskFloor } from '../task-machine';
import { machines } from '../local-machine.json';
import bench from '../task-machine.json';

const crop = (f: number[]) => f.slice(0, 4);
function sample(id: string, pins: number[], pad: number, machine: 'blender' | 'ffmpeg') {
	const play = new Playback(campaign.find((s) => s.key === 'kits/' + id + '/1')!, pins);
	const station = play.stations[pad];
	const drawImage = vi.fn<(source: CanvasImageSource, ...coords: number[]) => void>();
	const pen = { drawImage } as unknown as CanvasRenderingContext2D;
	const sheet = {} as HTMLImageElement;
	return (at: number, reduced = false) => {
		play.seek(at);
		drawImage.mockClear();
		taskFloor(pen, sheet, sheet, 0, 0, machine, play.receipt.fitted![pad].tier!, station.worker, reduced, -1,
			station.encoder, play.pace.screenAt(at), play.pace);
		return drawImage.mock.calls.map((call) => call.slice(1, 5));
	};
}

it('holds three finals while a preview cassette enters and exits the fourth gate', () => {
	const draw = sample('render-farm', [2, 1, 1, 2], 3, 'blender');
	const busy = draw(2200);
	expect(busy[0]).toEqual(crop(bench.body[0]));
	expect(busy.filter((image) => bench.final.some((f) => f[0] === image[0] && f[1] === image[1]))).toHaveLength(3);
	expect(bench.quick.map(crop)).toContainEqual(busy.at(-1));
	expect(draw(2500).at(-1)).toEqual(crop(bench.ready[0]));
	expect(draw(2200)).toEqual(busy);
	expect(draw(2200, true).at(-1)).toEqual(crop(bench.quick[6]));
});

it('opens the film bin only after a local encode and uses the host tool at its native pitch', () => {
	const draw = sample('premiere', [1, 1, 1, 0, 0], 3, 'ffmpeg');
	const early = draw(500);
	expect(early[1]).toEqual(crop(machines.ffmpeg[1]));
	expect(early.at(-1)).toEqual(crop(bench.film[0]));
	expect(draw(1750).at(-1)).toEqual(crop(bench.film[1]));
	expect(draw(500)).toEqual(early);
});
