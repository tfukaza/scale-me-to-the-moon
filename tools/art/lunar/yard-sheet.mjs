import { PNG } from 'pngjs';
import assert from 'node:assert/strict';

// Each cell remembers its original location relative to the camera origin.
// Trim transparent margins and pack the tallest cells first.
export class YardSheet {
	cells = [];
	add(src) {
		let left = src.width,
			top = src.height,
			right = 0,
			bottom = 0;
		for (let y = 0; y < src.height; y++)
			for (let x = 0; x < src.width; x++)
				if (src.data[(y * src.width + x) * 4 + 3]) {
					left = Math.min(left, x);
					top = Math.min(top, y);
					right = Math.max(right, x);
					bottom = Math.max(bottom, y);
				}
		assert(left <= right && top <= bottom, 'Empty layer');
		const rect = [0, 0, right - left + 1, bottom - top + 1, left - 80, top - 122];
		this.cells.push({ src, rect, left, top });
		return rect;
	}
	pack(width) {
		this.cells.sort((a, b) => b.rect[3] - a.rect[3]);
		let x = 0,
			y = 0,
			height = 0;
		for (const { rect } of this.cells) {
			if (x + rect[2] > width) {
				x = 0;
				y = height;
			}
			rect[0] = x;
			rect[1] = y;
			height = Math.max(height, y + rect[3]);
			x += rect[2];
		}
		const sheet = new PNG({ width, height });
		for (const { src, rect, left, top } of this.cells)
			PNG.bitblt(src, sheet, left, top, rect[2], rect[3], rect[0], rect[1]);
		return sheet;
	}
}
