import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { outlineCargo, outlineRadius } from './cargo-outline.mjs';

const blank = () => new PNG({ width: 12, height: 12 });
const offset = (x, y) => (y * 12 + x) * 4;
const ceramic = [255, 244, 218, 255];
const alpha = (image, x, y) => image.data[offset(x, y) + 3];

test('contact ink darkens toward the base and fades without touching paint or growing recursively', () => {
	const frame = blank();
	const p = offset(6, 5);
	frame.data.set(ceramic, p);
	outlineCargo(frame);
	assert.deepEqual([...frame.data.subarray(p, p + 4)], ceramic);
	assert.ok(alpha(frame, 6, 6) > alpha(frame, 6, 4));
	assert.ok(alpha(frame, 6, 4) > alpha(frame, 5, 4));
	assert.ok(alpha(frame, 5, 4) > alpha(frame, 6, 3));
	assert.ok(alpha(frame, 6, 3) > 0);
	for (let y = 0; y < frame.height; y++)
		for (let x = 0; x < frame.width; x++)
			if (Math.max(Math.abs(x - 6), Math.abs(y - 5)) > outlineRadius)
				assert.equal(alpha(frame, x, y), 0);
});

test('the rim follows a rising load without outlining the shaft or moving its ground plane', () => {
	for (let y = 8; y >= 3; y--) {
		const frame = blank();
		const load = blank();
		for (let h = y; h <= 9; h++) frame.data.set(ceramic, offset(5, h));
		load.data.set(ceramic, offset(5, y));
		outlineCargo(frame, load);
		assert.equal(alpha(frame, 5, 10), 0);
		assert.equal(alpha(frame, 5, 9), 255);
		assert.equal(alpha(frame, 4, y), 186);
		if (y <= 6) assert.equal(alpha(frame, 4, 9), 0);
		assert.ok(frame.data[offset(5, y + 1)] < ceramic[0]);
	}
});

test('an asset too near the camera edge fails its bake', () => {
	const frame = blank();
	frame.data.set(ceramic, offset(1, 4));
	assert.throws(() => outlineCargo(frame), /clipped/);
});
