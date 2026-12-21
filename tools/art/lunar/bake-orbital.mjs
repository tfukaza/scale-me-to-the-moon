// Run "node bake-orbital.mjs" from this directory. Each ship turns once about its bearing in a loop of native
// poses, one for each frame of the sky's 30 fps clock, laid out twelve to a row. OrbitalTraffic.svelte steps by
// exactly one cell a frame, and names the same pose counts.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

// The cell width is divisible by 5 and 7 to keep fractional-DPR offsets exact.
const width = 140, height = 84, columns = 12;
/** Each ship and the poses in one turn: its turn in seconds times 30. */
const ships = { 'probe-voyager': 108, 'probe-survey': 90, 'probe-relay': 96, 'orbital-shuttle': 60 };

function check(sheet, name, poses) {
	if (sheet.width !== width * columns || sheet.height !== height * Math.ceil(poses / columns))
		throw new Error(name + ' sheet has wrong dimensions');
	const frames = [];
	for (let p = 0; p < poses; p++) {
		const frame = new PNG({ width, height });
		PNG.bitblt(sheet, frame, width * (p % columns), height * Math.floor(p / columns), width, height, 0, 0);
		let opaque = 0;
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			const alpha = frame.data[(y * width + x) * 4 + 3];
			if (!alpha) continue;
			if (alpha !== 255 || !x || !y || x === width - 1 || y === height - 1)
				throw new Error(name + ' clipped or blurred in pose ' + p);
			opaque++;
		}
		if (opaque < 600) throw new Error(name + ' missing geometry in pose ' + p);
		frames.push(frame.data.toString('base64'));
	}
	// A turning ship shows a new picture on most frames. Count the frames on which it changes.
	let changes = 0;
	for (let p = 0; p < poses; p++) if (frames[p] !== frames[(p + 1) % poses]) changes++;
	if (changes < poses * 3 / 4) throw new Error(name + ' holds its pose on ' + (poses - changes) + ' of ' + poses + ' frames');
	return changes;
}

const verify = process.argv.includes('--verify');
const browser = verify ? null : await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = browser && await artStudio(browser);
	for (const [name, poses] of Object.entries(ships)) {
		const path = '../../../app/static/' + name + '.png';
		if (page) {
			const sheet = new PNG({ width: width * columns, height: height * Math.ceil(poses / columns) });
			for (let p = 0; p < poses; p++) {
				const png = await page.evaluate(async args => (await import('/orbital.js')).render(...args),
					[name.split('-')[1], p, poses, width, height]);
				const pose = raster(PNG.sync.read(Buffer.from(png, 'base64')), 8, name + ' ' + p);
				PNG.bitblt(pose, sheet, 0, 0, width, height, (p % columns) * width, Math.floor(p / columns) * height);
			}
			check(sheet, name, poses);
			writeFileSync(path, PNG.sync.write(sheet));
		}
		const changes = check(PNG.sync.read(readFileSync(path)), name, poses);
		console.log(name + ' · ' + poses + ' orbital poses verified, ' + changes + ' changes a turn');
	}
} finally {
	await browser?.close();
}
