import { expect, it, vi } from 'vitest';
import { assemble } from '../assembler';
import { engine, rocket, stored, frames, poses } from '../assembler.json';
import { engines } from '../model-art';
import { frames as parts } from '../parts.json';

it('keeps the ingredients on their carriers and exchanges them under the ram', () => {
	const press = {} as HTMLImageElement;
	const stock = {} as HTMLImageElement;
	const output = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen = { drawImage } as unknown as CanvasRenderingContext2D;
	const draw = (index: number, model = 0, hold = true) => {
		drawImage.mockClear();
		const progress = (index + 0.5) / engine.length;
		assemble(pen, press, output, 100, 100, model, progress, stock, 'engine', hold);
		const [machine, ...items] = drawImage.mock.calls;
		expect(machine[0]).toBe(press);
		expect(machine.slice(1, 5)).toEqual(frames[engine[index].pose].slice(0, 4));
		return items;
	};
	const tank = parts[4][1];
	const nozzle = parts[2][1];
	const align = engine.findIndex((s) => !s.gap);
	const change = engine.findIndex((s) => s.joined);
	expect(change).toBeGreaterThan(align);
	for (let i = 0; i <= align; i++) {
		const step = engine[i];
		const pose = poses[step.pose];
		const items = draw(i);
		expect(items).toHaveLength(2);
		for (const item of items) expect(item[0]).toBe(stock);
		expect(items[0].slice(1, 4)).toEqual(tank.slice(0, 3));
		expect(items[1].slice(1, 4)).toEqual(nozzle.slice(0, 3));
		expect(items[0][5] - tank[4]).toBe(100 - pose.left);
		expect(items[1][5] - nozzle[4]).toBe(100 + pose.right);
		if (step.upper === pose.rise && step.lower === 0) {
			expect(items[1][6] - nozzle[5] - (items[0][6] - tank[5])).toBe(pose.rise);
		}
	}
	expect(poses[engine[align].pose].right).toBe(0);
	expect(poses[engine[change].pose].ram).toBe(1);
	expect(draw(change - 1)[0][0]).toBe(stock);
	for (const [model, sprite] of engines.entries()) {
		const [emerging] = draw(change, model);
		expect(emerging[0]).toBe(output);
		expect(emerging[4]).toBeLessThan(sprite[3]);
		const end = engine.length - 1;
		const [ready] = draw(end, model);
		expect(ready.slice(1, 5)).toEqual(sprite.slice(0, 4));
		expect(ready[5] - sprite[4]).toBe(100);
		const [spare] = draw(end, model, false);
		expect(spare[4]).toBeLessThan(sprite[3]);
		expect(spare[6] + spare[8]).toBe(ready[6] + ready[8]);
	}
});

it('moves each carriage continuously and leaves the anvil fixed between strokes', () => {
	expect(engine.at(-1)?.pose).toBe(rocket[0].pose);
	expect(rocket.every(({ pose }) => poses[pose].right === 0)).toBe(true);
	for (const path of [engine, rocket, stored]) {
		expect(new Set(path.map((s) => s.pose)).size).toBeGreaterThanOrEqual(24);
		for (let i = 1; i < path.length; i++) {
			const prev = poses[path[i - 1].pose];
			const next = poses[path[i].pose];
			for (const key of ['left', 'right', 'ram', 'rise'] as const)
				expect(Math.abs(prev[key] - next[key])).toBeLessThanOrEqual(6);
		}
	}
});
