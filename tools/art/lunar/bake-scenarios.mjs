// Bake each subject and host once per native size. The menu pairs them on the starfield.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { raster } from './raster.mjs';
import { artStudio } from './studio.mjs';
import { families } from './release-catalog.mjs';

const out = '../../../app/static/lunar/';
const cells = JSON.parse(readFileSync('../../../app/src/lib/factory/scenario-cells.json'));
const sizes = [[90, 105, 'scenarios-large.png'], [48, 56, 'scenarios.png'], [36, 42, 'scenarios-small.png']];
const columns = 8, rows = 5;

function verify() {
	for (const [width, height, name] of sizes) {
		const atlas = PNG.sync.read(readFileSync(out + name));
		if (atlas.width !== width * columns || atlas.height !== height * rows)
			throw new Error(name + ' invalid dimensions');
		const unique = new Set();
		for (const [id, [x, y]] of Object.entries(cells)) {
			const cell = new PNG({ width, height });
			PNG.bitblt(atlas, cell, x * width, y * height, width, height, 0, 0);
			let count = 0;
			for (let i = 3; i < cell.data.length; i += 4) {
				if (cell.data[i] === 255) count++;
				else if (cell.data[i] !== 0) throw new Error(id + ' blurred exhibit');
			}
			if (count < width * height * .1) throw new Error(id + ' missing exhibit');
			unique.add(cell.data.toString('base64'));
		}
		if (unique.size !== Object.keys(cells).length) throw new Error(name + ' duplicated cells');
		console.log(name + ' · ' + unique.size + ' exhibits verified');
	}
}

if (!process.argv.includes('--verify')) {
	const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
	try {
		const page = await artStudio(browser);
		const sheets = sizes.map(([width, height]) => new PNG({ width: width * columns, height: height * rows }));
		for (const [id, [x, y]] of Object.entries(cells)) {
			const family = Object.keys(families).find(f => families[f].includes(id));
			const image = await page.evaluate(async args => (await import('/scenarios.js')).exhibit(...args), [id, family]);
			const source = PNG.sync.read(Buffer.from(image, 'base64'));
			for (const [i, [width, height]] of sizes.entries()) {
				const small = raster(source, source.width / width, id);
				PNG.bitblt(small, sheets[i], 0, 0, width, height, x * width, y * height);
			}
		}
		for (const [i, [, , name]] of sizes.entries()) writeFileSync(out + name, PNG.sync.write(sheets[i]));
	} finally {
		await browser.close();
	}
}
verify();
