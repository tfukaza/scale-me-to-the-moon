import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const sprite = '../../../app/static/machines/pallet-dns.png';
const register = '../../../app/src/lib/pallet/works/dns.json';
const steps = 10;
const settings = [[-1, false], [0, false], [1, false], [0, true]];
const rows = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [bearing, blocked] of settings) {
		const frames = [];
		for (let i = 0; i <= steps + 1; i++) {
			const frame = await stableFrame(page,
				async args => (await import('/dns.js')).dnsPose(...args),
				[i, steps, bearing, blocked], `DNS ${bearing}/${i}${blocked ? ' blocked' : ''}`);
			assert(frame.data[(frame.width * 122 + 70) * 4 + 3], 'Empty receiver seat');
			if (i >= 2) assert(!frames.at(-1).data.equals(frame.data), 'Stuck tuner');
			frames.push(frame);
		}
		rows.push(frames);
	}
} finally {
	await browser.close();
}

assert(!rows[1][0].data.equals(rows[3][0].data), 'Missing fault lamp');
assert(!rows[0].at(-1).data.equals(rows[2].at(-1).data), 'Selector contacts must be distinct');
const { width, height } = rows[0][0];
const sheet = new PNG({ width: width * rows[0].length, height: height * rows.length });
const poses = rows.map((frames, row) => frames.map((frame, i) => {
	PNG.bitblt(frame, sheet, 0, 0, width, height, i * width, row * height);
	return [i * width, row * height, width, height, -70, -122];
}));
const json = JSON.stringify({ steps, poses }) + '\n';
if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(sprite));
	assert(saved.width === sheet.width && saved.height === sheet.height && saved.data.equals(sheet.data),
		'DNS receiver needs rebuilding');
	assert.equal(readFileSync(register, 'utf8'), json);
} else {
	writeFileSync(sprite, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
	writeFileSync(register, json);
}
