import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/pallet-log.png';
const sheet = new PNG({ width: 96 * 6, height: 64 * 5 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = [];
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 30; i++) {
		const frame = await stableFrame(
			page,
			(args) => import('/pallet-log.js').then((m) => m.logFrame(...args)),
			[i],
			'Log receipt ' + i,
		);
		assert.ok(!frames.some((f) => f.equals(frame.data)), 'Duplicate log frame ' + i);
		frames.push(frame.data);
		PNG.bitblt(frame, sheet, 0, 0, 96, 64, (i % 6) * 96, Math.floor(i / 6) * 64);
	}
} finally {
	await browser.close();
}

// All positions use the same origin as the release reel (68, 100).
// The paper must meet the rack and stay behind its front roller.
const reel = PNG.sync.read(readFileSync('../../../app/static/machines/stack/kafka.png'));
let bolted = 0;
for (let i = 0; i < 96 * 64; i++) {
	const j = (Math.floor(i / 96) + 68) * reel.width + (i % 96) + 20;
	if (frames[0][4 * i + 3] && reel.data[4 * j + 3]) bolted++;
}
assert.ok(bolted > 200, 'Detached file');
for (const receipt of frames.slice(2, 18)) {
	let lip = 0;
	for (let i = 3; i < receipt.length; i += 4) if (receipt[i] && frames[1][i]) lip++;
	assert.ok(lip > 10, 'Unseated paper');
}
// Catch cells move the camera origin 28 rows down to include the
// highest throw. The spring base must touch the original reel at rest.
for (const catchPose of frames.slice(22)) {
	let bolted = 0;
	for (let i = 0; i < 96 * 64; i++) {
		const j = (Math.floor(i / 96) + 40) * reel.width + (i % 96) + 20;
		if (catchPose[4 * i + 3] && reel.data[4 * j + 3]) bolted++;
	}
	assert.ok(bolted > 34, 'Detached reader catch');
}
if (process.argv.includes('--verify')) assert.ok(PNG.sync.read(readFileSync(file)).data.equals(sheet.data));
else writeFileSync(file, PNG.sync.write(sheet));
