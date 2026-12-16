import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { extras } from '../catalog';
import { localStack } from '../local-machine';
import { film } from '../parts.json';
import { Playback } from '../playback';
import { WorkerTrace } from '../worker-trace';
import { EncoderTrace } from '../encoder';
import type { Mark } from '../types';
import { celeryFloor, celeryPose, celeryProgress, registerCelery, taskFloor } from '../task-machine';
import { placedAt, WorkshopCamera } from '../workshop-camera';
import mounts from '../celery.json';
import { machines } from '../local-machine.json';
import bench from '../task-machine.json';

const crop = (f: number[]) => f.slice(0, 4);
function canvas() {
	const drawImage = vi.fn<(source: CanvasImageSource, ...coords: number[]) => void>();
	const clip = vi.fn();
	const restore = vi.fn();
	const pen = {
		drawImage, clip, restore, save: vi.fn(), rect: vi.fn(), beginPath: vi.fn(),
	} as unknown as CanvasRenderingContext2D;
	return { drawImage, clip, restore, pen };
}

function sample(id: string, pins: number[], pad: number, machine: 'blender' | 'ffmpeg') {
	const play = new Playback(campaign.find((s) => s.key === 'kits/' + id + '/1')!, pins);
	const station = play.stations[pad];
	const { drawImage, pen } = canvas();
	const sheet = {} as HTMLImageElement;
	return (at: number, reduced = false) => {
		play.seek(at);
		drawImage.mockClear();
		taskFloor(pen, sheet, sheet, 0, 0, machine, play.receipt.fitted![pad].tier!, station.worker, reduced, -1,
			station.encoder, play.pace.screenAt(at), play.pace);
		return drawImage.mock.calls.map((call) => call.slice(1, 5));
	};
}

it('exposes a completed print on the idle outlet only until another slot takes the bed', () => {
	const shift = [...extras.values()].find(s => s.key === 'kits/render-farm/2/extra')!;
	const { drawImage, pen } = canvas();
	const sheet = {} as HTMLImageElement, parts = {} as HTMLImageElement;
	const print = (slots: number) => {
		const play = new Playback(shift, [0, 0, slots, 1, 0]);
		const s = play.stations[2];
		return (at: number) => {
			play.seek(at);
			drawImage.mockClear();
			taskFloor(pen, sheet, sheet, 0, 0, 'blender', slots, s.worker, true, -1, undefined,
				play.pace.screenAt(at), play.pace, s.worker?.active, s.last?.product === 'rendered' ? parts : undefined);
			return drawImage.mock.calls.find(([source]) => source === parts)?.slice(1);
		};
	};
	const one = print(1);
	expect(one(517)).toBeUndefined();
	const frame = one(518);
	const [u, v, w, h, dx, dy] = film[0];
	expect(frame).toEqual([u, v, w, h - 5, 24 + dx, -38 + dy + 5, w, h - 5]);
	expect(one(522)).toBeUndefined();
	expect(one(2030)).toEqual(frame); // complete, even though late
	expect(one(517)).toBeUndefined();
	const two = print(2);
	expect(two(518)).toBeUndefined(); // the second worker already owns the bed
	expect(two(1272)).toEqual(frame);
});

it('clears the local output at the next pickup and on rewind without filling a lookup', () => {
	const shift = [...extras.values()].find(s => s.key === 'kits/render-farm/1/extra')!;
	const play = new Playback(shift, [1, 0, 0, 0, 0]);
	const { drawImage, pen } = canvas();
	const sheet = {} as HTMLImageElement, parts = {} as HTMLImageElement;
	const camera = new WorkshopCamera({ w: 960, h: 680 });
	const draw = localStack(pen, sheet, sheet, camera, camera.feet({ x: 100, y: 132 }), play.stations[0], false, parts);
	const print = (at: number) => {
		play.seek(at);
		drawImage.mockClear();
		draw('blender', true, -1);
		return drawImage.mock.calls.find(([source]) => source === parts)?.slice(1);
	};
	const [u, v, w, h, dx, dy] = film[0];
	expect(print(509)).toBeUndefined();
	expect(print(510)).toEqual([u, v, w, h, 160 + dx, 109 + dy, w, h]);
	expect(print(560)).toBeUndefined();
	expect(print(580)).toBeUndefined();
	expect(print(510)).toBeDefined();
	expect(print(509)).toBeUndefined();
});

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
	expect(early).toContainEqual(crop(machines.ffmpeg[1]));
	expect(early.at(-1)).toEqual(crop(bench.film[0]));
	expect(draw(1750).at(-1)).toEqual(crop(bench.film[1]));
	expect(draw(500)).toEqual(early);
});

it.each(['ffmpeg', 'blender'] as const)('moves the same shared box through %s and admits an overlapping slot from its own inlet', (machine) => {
	const jobs: Mark[] = [
		{ key: 1, pad: 1, from: 0, workerSlot: 0, at: 0, until: 100, op: 'work', text: 'first' },
		{ key: 2, pad: 1, from: 0, workerSlot: 1, at: 50, until: 200, op: 'work', text: 'second' },
	];
	const pace = { screenAt: (t: number) => t * 10, simulatedAt: (t: number) => t / 10 };
	const worker = machine === 'blender' ? new WorkerTrace(1, jobs, pace) : undefined;
	const encoder = machine === 'ffmpeg' ? new EncoderTrace({ slots: 2, archive: false }, 1, jobs, 250) : undefined;
	const { drawImage, pen, clip, restore } = canvas();
	const sheet = {} as HTMLImageElement;
	const frame = (at: number, reduced = false) => {
		encoder?.seek(at);
		worker?.seek(at);
		drawImage.mockClear();
		taskFloor(pen, sheet, sheet, 0, 0, machine, 2, worker, reduced, -1, encoder, pace.screenAt(at), pace);
		const calls = drawImage.mock.calls;
		const load = calls.findIndex(([, , sy, w]) => sy === 224 && w === 44);
		if (load === -1) return;
		expect(load).toBe(1);
		expect(calls[load + 2].slice(1, 5)).toEqual(crop(bench.rim[0]));
		const [, tape, , , , x, y] = calls[load];
		return [tape, x + 22, y + 28];
	};
	expect(frame(0)).toBeUndefined();
	expect(frame(8)).toEqual([44, -24, -23]);
	expect(frame(17)).toEqual([44, -24, -38]);
	expect(frame(50)).toEqual([44, 0, -24]);
	expect(frame(83)).toEqual([44, 24, -38]);
	expect(frame(92)).toEqual([44, 24, -23]);
	expect(clip).toHaveBeenCalledTimes(2);
	expect(restore).toHaveBeenCalledTimes(2);
	expect(frame(100)).toBeUndefined();
	expect(encoder?.visibleSince ?? worker?.visibleSince).toBe(100);
	if (worker) expect(worker.progress[1]).toBeCloseTo(1 / 3);
	expect(frame(117)).toEqual([88, -24, -38]);
	expect(frame(117, true)).toEqual([88, 0, -24]);
	expect(frame(200)).toBeUndefined();
	expect(frame(83)).toEqual([44, 24, -38]);
	expect(frame(117)).toEqual([88, -24, -38]);
});

it('uses the observed stock identity without restarting the tool for delivery or a receipt', () => {
	const { drawImage, pen } = canvas();
	const sheet = {} as HTMLImageElement;
	const work: Mark = { key: 1, stockKey: 2, pad: 2, op: 'work', at: 0, text: 'sampled service' };
	const sample = (mark: Mark, slots = 1) => {
		drawImage.mockClear();
		taskFloor(pen, sheet, sheet, 0, 0, 'blender', slots, undefined, false, 0.5,
			undefined, undefined, undefined, mark);
		return drawImage.mock.calls.find(([, , sy]) => sy === 224)?.[1];
	};
	expect(sample(work)).toBe(88);
	expect(sample(work, 0)).toBeUndefined();
	expect(sample({ ...work, op: 'reply' })).toBeUndefined();
	expect(sample({ ...work, completesService: true })).toBeUndefined();
});

it('keeps the same carton under the Celery jaw and behind the outlet on both delivery classes', () => {
	const { pen, drawImage } = canvas();
	const sheet = {} as HTMLImageElement;
	const camera = new WorkshopCamera({ w: 960, h: 680 });
	const press = registerCelery(camera, camera.feet({ x: 100, y: 132 }));
	const job: Mark = { key: 1, stockKey: 2, version: 2, at: 0, pad: 2, op: 'work', text: 'stamp' };
	for (const urgent of [false, true]) {
		for (let step = 1; step < 24; step++) {
			drawImage.mockClear();
			celeryFloor(pen, sheet, press, { ...job, urgent }, step / 24, false);
			const [back, load, front] = drawImage.mock.calls;
			expect(back[0]).toBe(sheet);
			expect(load.slice(1, 5)).toEqual([220, 224, 44, 36]);
			const [x, y, u, v] = mounts[step];
			expect(load.slice(5)).toEqual([100 + x - 22, 100 + y - 28, 44, 36]);
			expect(front).toEqual([sheet, u, v, 44, 36, ...load.slice(5)]);
		}
	}
	drawImage.mockClear();
	celeryFloor(pen, sheet, press, undefined, 0, true);
	expect(drawImage).toHaveBeenCalledTimes(1);
});

it('keeps the Celery housing, carton and mask together after a negative move and rewind', () => {
	const { pen, drawImage } = canvas();
	const sheet = {} as HTMLImageElement;
	const job: Mark = { key: 3, at: 0, pad: 2, op: 'work', text: 'stamp' };
	const camera = new WorkshopCamera({ w: 981, h: 511 }, 1 / 1.25);
	const base = camera.feet({ x: 480, y: 266 });
	const press = registerCelery(camera, placedAt(base, { x: -3, y: -1 }));
	expect(press.pivot).toEqual({ x: 444, y: 227 });
	expect(press.poses).toHaveLength(24);
	const frame = (step: number, reduced = false) => {
		drawImage.mockClear();
		celeryFloor(pen, sheet, press, job, step / 24, reduced);
		return drawImage.mock.calls.map(call => call.slice(1));
	};
	const raised = frame(6);
	expect(raised[0].slice(4)).toEqual([364, 117, 160, 160]);
	expect(raised[1].slice(4)).toEqual([380, 172, 44, 36]);
	expect(raised[2].slice(4)).toEqual(raised[1].slice(4));
	expect(frame(23)[1].slice(4)).toEqual([436, 222, 44, 36]);
	expect(frame(6)).toEqual(raised);
	expect(frame(23, true)).toEqual(frame(12));
	expect(frame(0)).toHaveLength(1);
});

it('picks the visible press stroke after overlapping slots hand off the same key', () => {
	const first: Mark = { at: 10, until: 30, key: 1, pad: 1, op: 'work', workerSlot: 0, text: 'first' };
	const second = { ...first, at: 20, until: 70, workerSlot: 1, text: 'second' };
	const pace = { screenAt: (t: number) => t * 10, simulatedAt: (t: number) => t / 10 };
	const worker = new WorkerTrace(1, [first, second], pace);
	const camera = new WorkshopCamera({ w: 960, h: 680 });
	const press = registerCelery(camera, camera.feet({ x: 100, y: 132 }));
	const pick = (now: number, reduced = false) => {
		worker.seek(now);
		return celeryPose(press, worker.active, celeryProgress({ worker }, now, pace), reduced);
	};
	expect(pick(25)).toBe(press.poses[18]);
	expect(pick(30)).toBe(press.poses[0]);
	expect(worker.ratio).toBeCloseTo(0.2);
	expect(pick(40)).toBe(press.poses[6]);
	expect(pick(40, true)).toBe(press.poses[12]);
	expect(pick(70, true)).toBe(press.poses[0]);
	expect(pick(25)).toBe(press.poses[18]);
});
