import { describe, expect, it, vi } from 'vitest';
import { prepareCargo } from '../cargo';
import { cargoIndex, cargoSources, shelves } from '../cargo-index';
import { names } from '../works/parts.json';

function sampleRun() {
	const img = {} as HTMLImageElement;
	prepareCargo(img);
	const drawImage = vi.fn<(img: CanvasImageSource, ...rect: number[]) => void>();
	const fillRect = vi.fn();
	const pen = { drawImage, fillRect } as unknown as CanvasRenderingContext2D;
	return (family: string, index: number, pose = 0) => {
		const sample = cargoIndex.find(g => g.name === family)!.samples[index];
		drawImage.mockClear();
		fillRect.mockClear();
		sample.paint(pen, img, 24, 58, pose);
		return { layers: drawImage.mock.calls, tabs: fillRect.mock.calls };
	};
}

describe('cargo register', () => {
	it('marks a finished print without swapping the original carton, tape or mount', () => {
		const draw = sampleRun();
		for (let key = 0; key < 3; key++) {
			const before = draw('Encoded media', key * 2).layers.slice();
			const after = draw('Encoded media', key * 2 + 1).layers;
			expect(before).toHaveLength(1);
			expect(after).toHaveLength(2);
			expect(after[0]).toEqual(before[0]);
			expect(after[1].slice(1, 3)).toEqual([176, 332]);
			expect(after[1].slice(3)).toEqual(before[0].slice(3));
		}
	});

	it('keeps each native pose within the inspection window at its foot mount', () => {
		const draw = sampleRun();
		expect(new Set(cargoIndex.map(g => g.shelf))).toEqual(new Set(shelves));
		expect(new Set(cargoIndex.map(g => g.source))).toEqual(new Set(Object.keys(cargoSources)));
		expect(cargoIndex.find(g => g.name === 'Loose parts')!.samples.map(s => s.name)).toEqual(names);
		for (const group of cargoIndex) {
			for (const [i, sample] of group.samples.entries()) {
				expect(sample.name).toBeTruthy();
				expect(sample.poses).toBeGreaterThan(0);
				for (let pose = 0; pose < sample.poses; pose++) {
					const label = group.name + ' / ' + sample.name + ' / ' + pose;
					const { layers } = draw(group.name, i, pose);
					expect(layers.length, label).toBeGreaterThan(0);
					for (const [, u, v, w, h, x, y, dw, dh] of layers) {
						expect([u, v, w, h, x, y].every(Number.isInteger), label).toBe(true);
						expect([dw, dh], label).toEqual([w, h]);
						expect(Math.min(x, y, 48 - x - w, 70 - y - h), label).toBeGreaterThanOrEqual(0);
					}
				}
			}
		}
	});

	it('keeps the revised carton on the RabbitMQ rail through all service classes', () => {
		const draw = sampleRun();
		const { layers } = draw('Record cartons', 4);
		expect(layers).not.toEqual(draw('Record cartons', 1).layers);
		expect(layers).not.toEqual(draw('Record cartons', 3).layers);
		for (const [i, tabs] of [0, 2, 3].entries()) {
			const rail = draw('RabbitMQ rail', i);
			expect(rail.layers).toEqual(layers);
			expect(rail.tabs).toHaveLength(tabs);
		}
	});

	it('seats the same load on a read hit and an incoming write, with distinct pallet lamps', () => {
		const draw = sampleRun();
		const hit = draw('Pallets', 1).layers;
		const write = draw('Pallets', 3).layers;
		expect(hit).toHaveLength(2);
		expect(write[1]).toEqual(hit[1]);
		expect(write[0]).not.toEqual(hit[0]);
		expect(draw('Pallets', 0).layers).toEqual([hit[0]]);
		expect(draw('Pallets', 4).layers).toEqual([write[0]]);
	});
});
