import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/stamp-reader.png';
const width = 88, height = 72;
const sheet = new PNG({ width: 10 * width, height: 2 * height + 3 * 32 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const feeds = [];
try {
	const page = await artStudio(browser);
	for (let row = 0; row < 9; row++) {
		const frames = [];
		for (let col = 0; col < 10; col++) {
			const frame = await stableFrame(page,
				async args => (await import('/stamp-reader.js')).stampFrame(...args),
				[col, row], 'Tape reader ' + col + '/' + row);
			assert(!frames.some(f => f.data.equals(frame.data)), 'Indistinguishable feed positions');
			frames.push(frame);
			if (!row) {
				feeds.push(frame);
				PNG.bitblt(frame, sheet, 0, 0, width, height, col * width, 0);
			}
		}
		if (row) splitPress(row, frames);
	}
} finally {
	await browser.close();
}

// The jaw casts a changing shadow over the perforated ribbon. Bake only
// those contact pixels whose final colour depends on BOTH moving parts.
function splitPress(row, frames) {
	const press = new PNG({ width, height });
	const seam = { x: 42, y: 21, w: 24, h: 32 };
	for (let p = 0; p < press.data.length; p += 4) {
		const color = frames[0].data.readUInt32BE(p);
		if (color !== feeds[0].data.readUInt32BE(p) && frames.every(f => f.data.readUInt32BE(p) === color))
			press.data.writeUInt32BE(color, p);
	}
	PNG.bitblt(press, sheet, 0, 0, width, height, row * width, height);
	for (const [col, frame] of frames.entries()) {
		const sx = col * width + ((row - 1) % 3) * seam.w;
		const sy = height * 2 + Math.floor((row - 1) / 3) * seam.h;
		const composed = Buffer.from(feeds[col].data);
		for (let p = 0; p < composed.length; p += 4) {
			const x = p / 4 % width - seam.x, y = Math.floor(p / 4 / width) - seam.y;
			if (press.data[p + 3]) composed.writeUInt32BE(press.data.readUInt32BE(p), p);
			if (x < 0 || x >= seam.w || y < 0 || y >= seam.h) continue;
			const offset = ((sy + y) * sheet.width + sx + x) * 4;
			const value = frame.data.readUInt32BE(p);
			if (value !== composed.readUInt32BE(p)) sheet.data.writeUInt32BE(value, offset);
			if (sheet.data[offset + 3]) composed.writeUInt32BE(sheet.data.readUInt32BE(offset), p);
		}
		assert(composed.equals(frame.data), 'Stamp reader seam mismatch ' + col + '/' + row);
	}
}

if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(path));
	assert(saved.width === sheet.width && saved.height === sheet.height && saved.data.equals(sheet.data),
		'Stamp reader sheet needs rebuilding');
} else {
	writeFileSync(path, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
}
