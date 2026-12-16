import { expect, it, vi } from 'vitest';
import { crates, usesRim } from '../../../factory/lunar-transit';
import { box, prepareCargo } from '../../cargo';
import { queueCarton } from '../../queue-carton';
import { BrokerTrace } from '../broker-trace';
import { relayLab } from '../eclipse-relay';
import { Playback } from '../playback';

it('keeps the original carton through retry eligibility, pickup, and rewind', () => {
	const trace = new BrokerTrace(1, [
		{ pad: 1, at: 0, key: 42, deliveryId: 37, stockKey: 8, version: 2,
			op: 'wait', urgent: true, retryAt: 1000, text: '' },
		{ pad: 2, from: 1, departed: 1200, at: 1204, key: 42, deliveryId: 37, op: 'work', text: '' },
	]);
	const [line] = trace.lines;
	expect(usesRim(line)).toBe(false);
	prepareCargo({} as HTMLImageElement);
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const clip = vi.fn(), fillRect = vi.fn();
	const c = { drawImage, clip, fillRect, save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn() };
	const pen = c as unknown as CanvasRenderingContext2D;
	box(pen, 0, 0, 8, 2);
	const [image, sx, sy] = drawImage.mock.calls[0];
	for (const t of [999, 1000, 1200, 1470, 999]) {
		drawImage.mockClear();
		fillRect.mockClear();
		clip.mockClear();
		trace.seek(t);
		crates(pen, queueCarton, line, 0, 0, t, false);
		expect(drawImage).toHaveBeenCalledExactlyOnceWith(
			image, sx, sy, 44, 36, expect.any(Number), expect.any(Number), 44, 36,
		);
		expect(clip).toHaveBeenCalledTimes(t === 1470 ? 1 : 0);
		expect(fillRect).toHaveBeenCalledTimes(t < 1000 ? 3 : 2);
	}
});

it('opens seven FIFO gates in place, including the borrowed encoder, while the eighth case waits', () => {
	const shift = relayLab[0];
	const play = new Playback(shift, shift.card.start);
	const queue = play.stations[0].line;
	expect(queue.policy.discipline).toBe('fifo');
	expect(usesRim(queue)).toBe(true);
	function positions(t: number) {
		play.seek(t);
		const slots = new Map<number, number>();
		crates(slots, (out, _, x, _y, _phase, _sink, job) => out.set(job.stockKey, x),
			queue, 0, 0, t, false, play.pace);
		return slots;
	}
	const full = positions(103);
	expect(full.size).toBe(8);
	expect(positions(106)).toEqual(full);
	expect(queue.departureCount).toBe(7);
	expect(positions(108.5)).toEqual(new Map([[14, full.get(14)]]));
	const destinations = [2, 3, 4, 5, 6, 7, 13];
	for (const [i, pad] of destinations.entries()) {
		const unit = play.stations[pad].worker!.active!;
		expect(unit.from).toBe(0);
		expect(unit.stockKey ?? unit.key).toBe(queue.departures[i].stockKey);
	}
	expect(positions(103)).toEqual(full);
});
