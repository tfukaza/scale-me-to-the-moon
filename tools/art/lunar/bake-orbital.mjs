// Run "node bake-orbital.mjs" from this directory. Each strip has sixteen
// cyclic native poses. OrbitalTraffic.svelte steps by exactly one cell.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

// The strip width is divisible by 5 and 7 to keep fractional-DPR offsets exact.
const width = 140, height = 84, poses = 16;
const ships = ['probe-voyager', 'probe-survey', 'probe-relay', 'orbital-shuttle'];

function check(strip, name) {
	if (strip.width !== width * poses || strip.height !== height) throw new Error(name + ' strip has wrong dimensions');
	const frames = new Set();
	for (let p = 0; p < poses; p++) {
		const frame = new PNG({ width, height });
		PNG.bitblt(strip, frame, width * p, 0, width, height, 0, 0);
		let opaque = 0;
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			const alpha = frame.data[(y * width + x) * 4 + 3];
			if (!alpha) continue;
			if (alpha !== 255 || !x || !y || x === width - 1 || y === height - 1)
				throw new Error(name + ' clipped or blurred in pose ' + p);
			opaque++;
		}
		if (opaque < 600) throw new Error(name + ' missing geometry in pose ' + p);
		frames.add(frame.data.toString('base64'));
	}
	if (frames.size < poses / 2) throw new Error(name + ' missing motion');
}

const verify = process.argv.includes('--verify');
const browser = verify ? null : await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = browser && await artStudio(browser);
	for (const name of ships) {
		const path = '../../../app/static/' + name + '.png';
		if (page) {
			const strip = new PNG({ width: width * poses, height });
			for (let p = 0; p < poses; p++) {
				const png = await page.evaluate(async args => (await import('/orbital.js')).render(...args),
					[name.split('-')[1], p, poses, width, height]);
				const pose = raster(PNG.sync.read(Buffer.from(png, 'base64')), 8, name + ' ' + p);
				PNG.bitblt(pose, strip, 0, 0, width, height, p * width, 0);
			}
			check(strip, name);
			writeFileSync(path, PNG.sync.write(strip));
		}
		check(PNG.sync.read(readFileSync(path)), name);
		console.log(name + ' · ' + poses + ' orbital poses verified');
	}
} finally {
	await browser?.close();
}
