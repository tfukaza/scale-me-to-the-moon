import { expect, it, vi } from 'vitest';
import type { ModelTray } from '../../../game/packet-mark';
import { assemble } from '../assembler';
import { cones, engines, modelCase, modelDeck, recipeModel, rockets } from '../model-art';
import { cone, height, outlineRadius, rockets as shapes } from '../models.json';
import { engine, rocket, poses, stored } from '../assembler.json';
import { sockets } from '../returns.json';

it('uses the same painted nose from the infeed through each assembled pose', () => {
	const press = {} as HTMLImageElement;
	const models = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage'> = { drawImage };
	const fitted = (model: number, phase: number) => {
		drawImage.mockClear();
		assemble(pen as CanvasRenderingContext2D, press, models, 0, 0, model, phase);
		return drawImage.mock.calls.filter(([sheet]) => sheet === models).map((call) => call.slice(1, 5));
	};
	expect(shapes).toHaveLength(3);
	expect(cones).toHaveLength(2);
	expect(rockets).toHaveLength(6);
	for (const [tint, loose] of cones.entries()) {
		const painted = ([x, y, ...rest]: number[]) => [x, y + tint * height, ...rest];
		expect(loose).toEqual(painted(cone));
		for (const [engine, poses] of shapes.entries()) {
			const id = 3 * tint + engine;
			expect(rockets[id]).toEqual(poses.map(painted));
			expect(fitted(id, 0.2)).toEqual([loose.slice(0, 4), engines[engine].slice(0, 4)]);
			expect(fitted(id, 0.75)).toEqual([rockets[id][5].slice(0, 4)]);
		}
	}
});

it('raises only the newly delivered spare or finished rocket and leaves earlier wells seated', () => {
	const base = {} as HTMLImageElement;
	const models = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen = { drawImage } as unknown as CanvasRenderingContext2D;
	for (const render of [modelCase, modelDeck]) {
		const draw = (tray: ModelTray, phase: number) => {
			drawImage.mockClear();
			render(pen, base, models, 0, 0, tray, false, phase);
			return drawImage.mock.calls.filter(([image]) => image === models).map(([, ...rect]) => rect);
		};
		const tray: ModelTray = {
			rows: [0, 1, 2, 3, 4, 5].map((id) => ({ id, left: 0, right: id % 3 })),
			left: [],
			right: [],
			linkedLeft: false,
			linkedRight: false,
			models: [1, 2, -1],
			inspected: [1],
			description: '',
		};
		for (const engineOnly of [true, false]) {
			const cargo = {
				...tray,
				engineOnly,
				recipe: { engines: [], changes: [], engineWrites: 0, productWrites: 0, affected: 0, reads: 1 },
			};
			const [earlier, current] = draw(cargo, 5);
			const completed = (id: number) => engineOnly ? engines[id] : rockets[id][5];
			expect(earlier.slice(0, 4)).toEqual(completed(1).slice(0, 4));
			expect(current.slice(0, 4)).toEqual(completed(2).slice(0, 4));
			let visible = 0;
			for (let pose = 0; pose <= 5; pose++) {
				const items = draw(cargo, pose);
				expect(items).toHaveLength(2);
				expect(items[0]).toEqual(earlier);
				const incoming = items[1];
				expect(incoming.slice(0, 3)).toEqual(current.slice(0, 3));
				expect(incoming[3]).toBeGreaterThan(visible);
				if (!pose) expect(incoming[3] - 2 * outlineRadius).toBe(6);
				expect(incoming[4]).toBe(current[4]);
				expect(incoming[5] + incoming[7]).toBe(current[5] + current[7]);
				expect(incoming.slice(6)).toEqual(incoming.slice(2, 4));
				visible = incoming[3];
			}
		}
		// A conventional blueprint still plays the original whole-batch assembly.
		expect(draw(tray, 1).map((pose) => pose.slice(0, 4))).toEqual([1, 2].map((id) => rockets[id][1].slice(0, 4)));
		const spares = [1, 2];
		const parked = draw({ ...tray, engineOnly: true }, 5);
		const loaded = draw({ ...tray, models: [3, 1, 4, 5, 2, 0], spares }, 5);
		if (render === modelCase) {
			expect(loaded).toHaveLength(6);
		} else {
			expect(loaded).toHaveLength(8);
			expect([loaded[4], loaded[6]]).toEqual(parked);
			for (const [i, slot] of [5, 8].entries()) {
				const [dx, dy] = sockets[slot];
				const [, , , , u, v] = engines[spares[i]];
				expect(parked[i].slice(4, 6)).toEqual([dx + u, dy - 137 - 16 + v]);
			}
		}
	}
});

it('shows the selected rocket in the controls, retaining its nose for a spare order', () => {
	const preview: ModelTray = {
		rows: [],
		left: [],
		right: [],
		linkedLeft: false,
		linkedRight: false,
		models: [3, -1],
		inspected: [0],
		description: '',
	};
	expect(recipeModel(preview)).toBe(3);
	expect(recipeModel(preview, { ...preview, inspected: [1] })).toBe(3);
	const received = { ...preview, models: [0, 2], inspected: [1] };
	expect(recipeModel(preview, received)).toBe(2);
	expect(recipeModel(preview, { ...received, engineOnly: true })).toBe(5);
});

it('unloads the preflight rocket through its original socket without adding it to the two-spare inspection', () => {
	const base = {} as HTMLImageElement;
	const models = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen = { drawImage } as unknown as CanvasRenderingContext2D;
	const first: ModelTray = {
		rows: [{ id: 0, left: 0, right: 0 }],
		left: [], right: [], linkedLeft: false, linkedRight: false, models: [0], inspected: [0], description: '',
		engineOnly: true,
		recipe: { engines: [], changes: [], engineWrites: 0, productWrites: 0, affected: 0, reads: 1, withdrawal: 0 },
	};
	function draw(tray: ModelTray, pose: number, paint: typeof modelCase = modelDeck) {
		drawImage.mockClear();
		paint(pen, base, models, 0, 0, tray, false, pose);
		return drawImage.mock.calls.filter(([image]) => image === models).map(([, ...rect]) => rect);
	}
	const [preflight] = draw({ ...first, recipe: undefined, engineOnly: false }, 5);
	const atArrival = draw(first, 0);
	expect(atArrival[0]).toEqual(preflight);
	expect(draw(first, 0, modelCase)).toHaveLength(1);
	for (let pose = 1; pose < 5; pose++) {
		const [rocket, engine] = draw(first, pose);
		expect(rocket[3]).toBeLessThan(draw(first, pose - 1)[0][3]);
		expect(rocket[4]).toBe(preflight[4]);
		expect(rocket[5] + rocket[7]).toBe(preflight[5] + preflight[7]);
		expect(engine[3]).toBeGreaterThan(atArrival[1][3]);
	}
	expect(draw(first, 5)).toHaveLength(1);
	expect(draw(first, 0)).toEqual(atArrival);
});

it('touches opaque metal at every seated flange and nose, excluding the translucent edge', () => {
	const lift = engine.find((step) => step.joined && !step.sink)!;
	for (const part of engines) expect(poses[lift.pose].ram).toBe(-part[5] - outlineRadius);
	for (const path of [stored, rocket]) {
		for (const [frame, sprite] of shapes[0].entries()) {
			const seat = path.find((step) => step.joined && step.frame === frame)!;
			expect(poses[seat.pose].ram).toBe(-sprite[5] - outlineRadius);
		}
	}
});
