import { expect, it, vi } from 'vitest';
import { assemble } from '../assembler';
import { engine, frames, stops } from '../assembler.json';
import { engines } from '../model-art';
import { frames as parts } from '../parts.json';

it('brings both inputs onto the anvil before the ram closes on the engine', () => {
	const press = {} as HTMLImageElement;
	const stock = {} as HTMLImageElement;
	const output = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen = { drawImage } as unknown as CanvasRenderingContext2D;
	const draw = (phase: number, model = 0) => {
		drawImage.mockClear();
		assemble(pen, press, output, 100, 100, model, phase, stock, 'engine');
		const [machine, ...items] = drawImage.mock.calls;
		expect(machine[0]).toBe(press);
		expect(machine.slice(1, 5)).toEqual(frames[engine[phase]].slice(0, 4));
		return items;
	};
	const tank = parts[4][1];
	const nozzle = parts[2][1];
	const gaps = engine.slice(0, 3).map((pose) => stops[pose][0]);
	expect(gaps[0]).toBeGreaterThan(gaps[1]);
	expect(gaps[1]).toBeGreaterThan(0);
	expect(gaps[2]).toBe(0);
	for (const [phase, gap] of gaps.entries()) {
		const items = draw(phase);
		for (const item of items) expect(item[0]).toBe(stock);
		expect(items.map((call) => call.slice(1, 5))).toEqual([
			tank.slice(0, 4),
			nozzle.slice(0, 4),
		]);
		// Subtract each sprite's crop offset to compare its physical mount.
		expect(items[0][5] - tank[4]).toBe(100 - gap);
		expect(items[1][5] - nozzle[4]).toBe(100 + gap);
		const lift = items[1][6] - nozzle[5] - (items[0][6] - tank[5]);
		expect(lift).toBe(stops[engine[phase]][1]);
		if (!gap) expect(lift).toBeGreaterThan(0);
	}
	expect(stops[engine[3]][2]).toBeLessThan(stops[engine[2]][2]);
	for (const [model, sprite] of engines.entries()) {
		const [part] = draw(3, model);
		expect(part[0]).toBe(output);
		expect(part.slice(1, 5)).toEqual(sprite.slice(0, 4));
		expect(part[5] - sprite[4]).toBe(100);
		expect(draw(4, model)).toEqual([part]);
	}
});
