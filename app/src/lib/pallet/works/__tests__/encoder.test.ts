import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { builds } from './course-fixture';
import { encoderFloor } from '../encoder-floor';
import frames from '../encoder.json';
import { openCase } from '../case';
import { jobs } from '../../receipts.json';

function replay(key: string, starter = false) {
	const shift = campaign.find((s) => s.key === 'kits/' + key)!;
	return new Playback(shift, starter ? shift.card.start : builds[key]);
}

const draw = () => {
	const drawImage = vi.fn<(source: CanvasImageSource, ...coords: number[]) => void>();
	const pen = { drawImage, fillRect: vi.fn() } as unknown as CanvasRenderingContext2D;
	return { pen, frames: () => drawImage.mock.calls.map((args) => args.slice(1, 5)) };
};
const sheet = {} as HTMLImageElement;
function view(run: Playback, now: number, reduced = false, pad = 4) {
	run.seek(now);
	const ctx = draw();
	encoderFloor(
		ctx.pen,
		sheet,
		80,
		125,
		run.stations[pad].encoder!,
		run.pace.screenAt(now),
		run.pace,
		reduced,
	);
	return ctx.frames();
}
const crop = (frame: number[]) => frame.slice(0, 4);

it('runs one legible sweep between measured pickup and release, then closes the storage drawer before showing the output', () => {
	const run = replay('video-site/2'),
		trace = run.stations[4].encoder!;
	const work = run.receipt.marks.find((m) => m.pad === 4 && m.from === 3 && m.op === 'work')!;
	const write = run.receipt.marks.find((m) => m.waitingFor === 'write')!;
	const { pace } = run;
	expect(work.key).toBe(265);
	const begin = pace.screenAt(work.at),
		span = pace.screenAt(work.until!) - begin;
	expect(span).toBeGreaterThan(800);
	expect(pace.screenAt(write.until!) - pace.screenAt(write.at)).toBeGreaterThanOrEqual(800);
	expect(view(run, work.at - 0.01)).toContainEqual(crop(frames.transport[0]));
	for (let i = 0; i < 12; i++) {
		const now = pace.simulatedAt(begin + (span * (i + 0.5)) / 12);
		const pose = view(run, now);
		expect(trace.active).toBe(work);
		expect(pose).toContainEqual(crop(frames.shoe[i]));
		expect(pose).toContainEqual([44, 224, 44, 36]);
		expect(pose).toContainEqual(crop(frames.transport[i + 1]));
		expect(pose).toContainEqual(crop(frames.out[0]));
		expect(view(run, now, true)).toContainEqual(crop(frames.shoe[5]));
	}
	const pending = view(run, write.at);
	expect(trace.saving).toBe(write);
	// The second upload is still in FFmpeg when the first reaches the drawer.
	expect(trace.active).toMatchObject({ deliveryId: 56, key: 540 });
	expect(trace.lights).toBe(2);
	expect(trace.stored).toBeUndefined();
	expect(pending).toContainEqual(crop(frames.drawer[7]));
	expect(view(run, write.until!)).toContainEqual(crop(frames.out[1]));
	expect(view(run, write.until!)).toContainEqual([44, 224, 44, 36]);
	expect(trace.stored?.key).toBe(work.key);
	expect(run.liftReply?.key).not.toBe(work.key);
	expect(view(run, write.at)).toEqual(pending);
	expect(trace.stored).toBeUndefined();
});

it('keeps a bare archive and the idle projector distinct and a receipt separate from its stored parts', () => {
	const run = replay('video-site/2', true);
	const read = run.receipt.marks.find((m) => m.op === 'read' && m.pad === 4)!;
	const bare = view(run, read.at);
	expect(bare).toContainEqual(crop(frames.body[0]));
	expect(bare).toContainEqual(crop(frames.drawer[0]));
	expect(run.stations[4].encoder?.lights).toBe(0);
	const queued = replay('video-site/2');
	const result = queued.receipt.marks.find((m) => m.stage === 'Stored' && m.input)!;
	const ctx = draw();
	openCase(ctx.pen, sheet, sheet, sheet, sheet, 160, 52, result, [], undefined, 5, false, 0, true);
	expect(ctx.frames()).toContainEqual(crop(jobs.Queued));
});

it('preserves simultaneous processing and a pending master when the end-of-run bill arrives', () => {
	const run = replay('video-site/6', true);
	const frame = view(run, run.receipt.duration),
		trace = run.stations[4].encoder!;
	expect(trace.lights).toBe(15);
	expect(run.stations[3].line.depth).toBe(4);
	expect(trace.saving?.key).toBe(982);
	expect(trace.stored?.key).not.toBe(982);
	expect(trace.active?.until).toBeGreaterThan(run.receipt.duration);
	expect(frame).toContainEqual(crop(frames.drawer[4]));
	run.seek(0);
	expect(trace.lights).toBe(0);
	expect(trace.active).toBeUndefined();
	expect(view(run, run.receipt.duration)).toEqual(frame);
	const clear = replay('video-site/6');
	expect(view(clear, clear.receipt.duration)).toContainEqual(crop(frames.transport[0]));
	expect(clear.stations[4].encoder?.lights).toBe(0);
	expect(clear.stations[3].line.depth).toBe(0);
	clear.seek(0);
	clear.seek(clear.receipt.duration);
	expect(clear.stations[3].line.depth).toBe(0);
});

it('keeps finished copies on the two independent encoders for the whole hop to private storage', () => {
	const run = replay('premiere/2');
	for (const pad of [2, 3]) {
		const trace = run.stations[pad].encoder!;
		expect(trace.fitting.archive).toBe(false);
		expect(view(run, 3999, false, pad)).toContainEqual(crop(frames.body[1]));
		expect(trace.active).toBeDefined();
		expect(view(run, 4000, false, pad)).toContainEqual(crop(frames.out[1]));
		expect(trace.stored?.stage).toBe('Encoded');
		expect(run.receipt.marks.find((m) => m.from === pad && m.at === 4004)?.stage).toBe('Stored');
	}
});
