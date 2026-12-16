import { expect, it } from 'vitest';
import { eclipseRelay as card, relayLab } from '../eclipse-relay';

const [shift] = relayLab;

it('places the wait at pickup when a write with no contention would already be late', () => {
	const starter = shift.measure(card.start);
	const clip = starter.marks[starter.checks[0].focus!];
	expect(clip.diagnosis?.pad).toBe(card.pools[0].queue);
	expect(clip.text).toContain('Clip #14 · RabbitMQ A (208 ms wait) → FFmpeg A');
	expect(clip.text).toContain('→ S3 A · 328 ms · 56 ms late');
});

it('shows both the local and borrowed clip delayed by the same upload lane', () => {
	const pins = [...card.start];
	const [a, b, c, d, e, f, , h] = card.pools;
	for (const worker of [c.workers[5], c.workers[6], f.workers[5], h.workers[4]]) {
		pins[worker.localPin] = pins[worker.outPin] = 1;
	}
	for (const pool of [b, c, f]) pins[pool.lanePin] = 1;
	// B3 already helps A in the starter. Four E workers can accept F's second cut.
	for (const worker of [
		a.workers[0], a.workers[2], b.workers[0], ...c.workers.slice(0, 2),
		...d.workers.slice(0, 2), ...e.workers.slice(0, 4),
	]) pins[worker.helpPin] = 1;

	const slow = shift.measure(pins);
	expect(slow.checks.map((check) => check.value)).toEqual([95, 95, 320]);
	const first = slow.marks[slow.checks[0].focus!];
	const second = slow.marks[slow.checks[1].focus!];
	expect(first.text).toBe('Clip #60 · RabbitMQ E → FFmpeg E4 → S3 E (60 ms wait) · 284 ms · 12 ms late');
	expect(second.text).toBe('Clip #168 · RabbitMQ F → FFmpeg E4 → S3 E (60 ms wait) · 284 ms · 12 ms late');
	for (const clip of [first, second]) {
		expect(clip.diagnosis?.pad).toBe(e.store);
		expect(slow.fitted?.[e.store].activity).toContainEqual(expect.objectContaining({
			deliveryId: clip.deliveryId, from: e.workers[3].pad, queue: expect.objectContaining({ processor: 60 }),
		}));
	}
	const fixed = shift.measure(pins.with(e.lanePin, 1));
	expect(fixed.checks.map((check) => check.value)).toEqual([96, 96, 324]);
	expect(fixed.marks.some((mark) => mark.diagnosis)).toBe(false);
});
