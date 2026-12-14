import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { artStudio, bayer } from './studio.mjs';
import { raster } from './raster.mjs';
import { out } from './release-catalog.mjs';

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const sheet = new PNG({ width: 512, height: 384 });
	for (let row = 0; row < 4; row++)
		for (let col = 0; col < 8; col++) {
			const { data } = await page.evaluate(async (a) => (await import('/exhaust.js')).exhaust(...a), [row, col]);
			const img = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'exhaust ' + row + ' ' + col);
			if (row !== 3)
				for (let y = 0; y < 96; y++)
					for (let x = 0; x < 64; x++) {
						const p = (y * 64 + x) * 4;
						const density = [16, 16, 16, 16, 15, 12, 8, 4][col];
						if (bayer[(y % 4) * 4 + (x % 4)] >= density) img.data.fill(0, p, p + 4);
						else if (img.data[p + 3]) img.data[p + 3] = [190, 220, 235][row];
					}
			PNG.bitblt(img, sheet, 0, 0, 64, 96, col * 64, row * 96);
		}
	writeFileSync(out + 'overload.png', PNG.sync.write(sheet));
} finally {
	await browser.close();
}

// Extract the fixed floor parts. Gameplay can load these without decoding the entire study.
const atlas = PNG.sync.read(readFileSync(out + '../lunar/atlas.png'));
const { names, size } = JSON.parse(readFileSync('../../../app/src/lib/factory/lunar-atlas.json'));
const parts = ['pad', 'rabbitRail', 'tile', 'tileE', 'tileS', 'tileES'];
const strip = new PNG({ width: parts.length * size, height: size });
for (const [i, name] of parts.entries())
	PNG.bitblt(atlas, strip, 0, names.indexOf(name) * size, size, size, i * size, 0);
writeFileSync(out + 'foundation.png', PNG.sync.write(strip));

// Preserve the smooth lifts and free falls of the reference renders. Keep
// the moving head common to every height and crop only transparent borders.
const film = new PNG({ width: 6 * 136, height: 10 * 132 });
function transfer(cell, name, phase) {
	const row = names.indexOf(name);
	if (row === -1) throw new Error(name);
	PNG.bitblt(atlas, film, phase * size + 12, row * size + 10, 136, 132, (cell % 6) * 136, Math.floor(cell / 6) * 132);
}
for (const [row, name] of ['nodeLoop', 'nodeLoopReturn', 'celery', 'celeryReturn'].entries())
	for (let i = 0; i < 12; i++) transfer(row * 12 + i, name, i + 1);
for (let i = 0; i < 4; i++) transfer(48 + i, 'nodejs' + (i ? i + 1 : ''), 0);
const drawers = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(drawers);
	for (let tier = 2; tier <= 4; tier++) {
		const { data } = await page.evaluate(async (tier) => (await import('/release.js')).drawers(tier), tier);
		const img = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'press support');
		const cell = 52 + tier - 1;
		PNG.bitblt(img, film, 0, 0, 136, 132, (cell % 6) * 136, Math.floor(cell / 6) * 132);
	}
} finally {
	await drawers.close();
}
writeFileSync(out + 'lifts.png', PNG.sync.write(film));

// Broker strokes are chosen independently from the modular conveyor.
// Store the common chassis once per action, with the same origin as the pad.
const broker = new PNG({ width: 6 * size, height: 6 * size });
for (const [action, name] of ['rabbitIn', 'rabbitOut', 'rabbitmq'].entries()) {
	const row = names.indexOf(name);
	for (let i = 0; i < 12; i++) {
		PNG.bitblt(atlas, broker, (i + 1) * size, row * size, size, size, (i % 6) * size,
			(2 * action + Math.floor(i / 6)) * size);
	}
}
writeFileSync(out + 'sorter.png', PNG.sync.write(broker));
