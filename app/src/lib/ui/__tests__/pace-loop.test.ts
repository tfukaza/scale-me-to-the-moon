import { afterEach, expect, it, vi } from 'vitest';
import { startPaceLoop } from '../pace-loop';

afterEach(() => vi.unstubAllGlobals());

function display() {
	let next: FrameRequestCallback | undefined;
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
		next = cb;
		return 1;
	});
	vi.stubGlobal('cancelAnimationFrame', () => { next = undefined; });
	return (at: number) => next?.(at);
}

it.each([60, 120, 144])('plays one second of work at 1× on a %i Hz display', (hz) => {
	const draw = display();
	const present = vi.fn();
	const changed = vi.fn();
	const advance = vi.fn((target: number) => target);
	const loop = startPaceLoop({
		active: () => true, pace: () => 1 / 64, speed: () => 1,
		busy: () => true, traffic: () => undefined, present, changed, advance,
	});
	draw(0);
	for (let i = 1; i <= hz; i++) draw((i * 1000) / hz);
	loop.stop();
	draw(1200);
	expect(present).toHaveBeenCalledTimes(31);
	expect(advance).toHaveBeenCalledTimes(31);
	expect(changed).toHaveBeenCalledTimes(10);
	expect(loop.clock.playhead).toBeCloseTo(1000 / 64);
});

it('keeps edits visible while paused and honors speed, stalls and the model horizon', () => {
	const draw = display();
	let running = false, speed = 1;
	const present = vi.fn();
	const loop = startPaceLoop({
		active: () => running, pace: () => 1, speed: () => speed,
		busy: () => true, traffic: () => undefined, present,
		advance: (target) => Math.min(350, target),
	});
	draw(0);
	draw(16);
	draw(5000);
	expect(present).toHaveBeenCalledTimes(2);
	expect(loop.clock.playhead).toBe(0);
	running = true;
	draw(5033);
	expect(loop.clock.playhead).toBeCloseTo(1000 / 30);
	speed = 2;
	draw(5067);
	expect(loop.clock.playhead).toBeCloseTo(100);
	draw(6067);
	expect(loop.clock.playhead).toBeCloseTo(300);
	draw(6100);
	expect(loop.clock.playhead).toBe(350);
	loop.stop();
});
