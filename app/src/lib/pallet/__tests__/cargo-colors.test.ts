import { expect, it } from 'vitest';
import { finishCargo } from '../cargo-colors';
import { cargoColumn } from '../cargo';

it('tints only lit tape and the selected die, preserving metal and empty pixels', () => {
	const body = new Uint8ClampedArray([80, 80, 80, 255, 90, 90, 90, 255, 33, 46, 51, 255, 0, 0, 0, 0]);
	const mask = new Uint8ClampedArray([128, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 255]);
	const dies = new Uint8ClampedArray([0, 0, 0, 0, 0, 255, 0, 255, 0, 0, 0, 0, 0, 255, 0, 255]);
	const colors = new Set<number>();
	for (const key of [0, 1, 2]) {
		const frame = body.slice();
		finishCargo(frame, mask, dies, key, false, false);
		colors.add(frame[0]);
		expect([...frame.slice(4, 7)]).toEqual(key === 1 ? [255, 154, 146] : [22, 36, 46]);
		expect(frame.slice(8)).toEqual(body.slice(8));
		expect(frame[3]).toBe(255);
	}
	expect(colors.size).toBe(3);
});

it('keeps the same punched mark on a read pallet, a loaded pallet and a new edition', () => {
	for (const key of [0, 1, 2, 3, 4, 100]) {
		expect(cargoColumn(key, true, 2)).toBe(cargoColumn(key, false) + 6);
		expect(cargoColumn(key, true, 1)).toBe(cargoColumn(key, false) + 3);
		const tray = new Uint8ClampedArray([1, 2, 3, 255, 40, 55, 66, 255]);
		const lamp = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]);
		const dies = new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 255]);
		const loaded = tray.slice();
		finishCargo(loaded, lamp, dies, key % 3, true, true);
		finishCargo(tray, lamp, dies, key % 3, true, false);
		expect(loaded.slice(4)).toEqual(tray.slice(4));
		expect([...loaded.slice(0, 4)]).toEqual([225, 112, 105, 255]);
	}
});
