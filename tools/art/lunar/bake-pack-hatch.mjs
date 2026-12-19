import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { raster } from './raster.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pack-hatch.png';
const cell = 56, left = 24, top = 12;
const sheet = new PNG({ width: cell * 4, height: cell * 6 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

function maskFrame(casting, reference, mask = false) {
	const frame = new PNG({ width: casting.width, height: casting.height });
	for (let i = 0; i < frame.data.length; i += 4) {
		const value = casting.data.readUInt32LE(i);
		const other = reference.data.readUInt32LE(i);
		if (mask ? !reference.data[i + 3] : value === other) continue;
		assert(casting.data[i + 3], 'The Pack hatch must replace an opaque part of the die');
		const x = i / 4 % frame.width, y = Math.floor(i / 4 / frame.width);
		assert(x > left && x < left + cell - 1 && y > top && y < top + cell - 1, 'Clipped Pack hatch');
		frame.data.writeUInt32LE(value, i);
	}
	return frame;
}

try {
	const page = await artStudio(browser);
	for (let dir = 0; dir < 4; dir++) {
		const draw = async (drive, pose, ports = 0) => {
			const encoded = await page.evaluate(async (args) =>
				(await import('/module-grid.js')).moduleFrame(...args), ['pack', dir, ports, drive, pose]);
			return raster(PNG.sync.read(Buffer.from(encoded, 'base64')), 4, `Pack ${dir} ${drive} ${pose}`);
		};
		const stock = await draw('', -1);
		const filing = [];
		for (let pose = 0; pose < 4; pose++) filing.push(await draw('file', pose));
		assert(filing.every((frame, i) => filing.slice(0, i).every(other => !other.data.equals(frame.data))),
			'Each Pack door pose must be distinct');
		const sill = maskFrame(filing[3], await draw('file-sill', 3), true);
		const witness = maskFrame(await draw('witness', -1), stock);
		const openWitness = maskFrame(await draw('file-witness', 3), filing[3]);
		assert(witness.data.equals(openWitness.data), `Pack ${dir}: open die covers the refusal markers`);
		// Leave any background pixels blended into a fitted inlet on the
		// belt layer. Keep only the marker that all castings can share.
		for (let ports = 1; ports < 16; ports++) {
			if (ports & (1 << dir)) continue;
			for (const [base, drive, pose] of [['', 'witness', -1], ['file', 'file-witness', 3]]) {
				const fitted = maskFrame(await draw(drive, pose, ports), await draw(base, pose, ports));
				for (let i = 0; i < witness.data.length; i += 4) {
					if (witness.data.readUInt32LE(i) !== fitted.data.readUInt32LE(i)) witness.data.writeUInt32LE(0, i);
				}
			}
		}
		let red = 0;
		for (let i = 0; i < witness.data.length; i += 4) {
			const [r, g, b, a] = witness.data.subarray(i, i + 4);
			if (a && r >= 170 && r - g >= 60 && r - b >= 60) red++;
		}
		assert(red >= 3, `Pack ${dir}: refusal markers are hidden`);
		const frames = [...filing.map(frame => maskFrame(frame, stock)), sill, witness];
		for (const [pose, frame] of frames.entries()) {
			assert(frame.data.some((value, i) => i % 4 === 3 && value), 'Empty Pack hatch frame');
			PNG.bitblt(frame, sheet, left, top, cell, cell, dir * cell, pose * cell);
		}
	}
} finally {
	await browser.close();
}

if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(path));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert(saved.data.equals(sheet.data), 'Pack hatch poses changed');
} else writeFileSync(path, PNG.sync.write(sheet));
