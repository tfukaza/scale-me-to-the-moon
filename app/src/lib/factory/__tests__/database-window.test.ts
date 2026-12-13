import { describe, expect, it } from 'vitest';
import { DatabaseWindow } from '../database-window';

describe('DatabaseWindow', () => {
	it('reports asked and answered rates, busy cores and query speed', () => {
		const window = new DatabaseWindow();
		for (let i = 0; i < 100; i++) window.ask(10);
		for (let i = 0; i < 60; i++) window.serve(10, 50, 0.5);
		// 60 queries × 50 ms on 4 cores = 3000 of 4000 core-ms.
		expect(window.read(10, 4, 1)).toEqual({ asked: 100, answered: 60, coresBusy: 75, speed: 50 });
	});

	it('forgets seconds outside the span and stays bounded', () => {
		const window = new DatabaseWindow();
		window.ask(1);
		for (let second = 2; second < 40; second++) window.ask(second);
		expect(window.read(39, 1, 3).asked).toBe(1);
		expect(window.read(39, 1, 3).speed).toBe(100);
	});
});
