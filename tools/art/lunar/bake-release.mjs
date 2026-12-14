import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { artStudio } from './studio.mjs';

import { raster } from './raster.mjs';
import { base, services, stacks, aliases, families, pitch, key, out, prefix } from './release-catalog.mjs';
const cache = 'node_modules/.cache/foundry/';
for (const dir of [cache, out + 'motion', out + 'stack/motion', out + 'pods']) mkdirSync(dir, { recursive: true });

// Reduce the high-resolution source directly to the menu's native 24 px cell.
function badge(src) {
	let l = src.width,
		r = 0,
		t = src.height,
		b = 0;
	for (let y = 0; y < src.height; y++)
		for (let x = 0; x < src.width; x++)
			if (src.data[(y * src.width + x) * 4 + 3]) {
				l = Math.min(l, x);
				r = Math.max(r, x);
				t = Math.min(t, y);
				b = Math.max(b, y);
			}
	const step = Math.ceil(Math.max(r - l + 1, b - t + 1) / 22);
	const cell = new PNG({ width: step * 24, height: step * 24 });
	PNG.bitblt(src, cell, l, t, r - l + 1, b - t + 1, Math.floor((step * 24 - r + l) / 2), step * 23 - 1 - b + t);
	return raster(cell, step, 'badge');
}
function pack() {
	const anchors = Object.assign({}, ...Object.keys(families).map((f) => JSON.parse(readFileSync(cache + f + '.json'))));
	writeFileSync(
		'../../../app/src/lib/factory/machine-vents.json',
		JSON.stringify(anchors, null, '\t').replace(
			/\[\s+([\s,\d-]+)\]/g,
			(_, v) => '[' + v.trim().replace(/,\s+/g, ', ') + ']'
		) + '\n'
	);
	for (const [rows, cols, file] of [
		[base, 4, 'control-atlas'],
		[services, 1, 'service-atlas'],
		[stacks, 4, 'stack/badges'],
	]) {
		const sheet = new PNG({ width: 24 * cols, height: 24 * rows.length });
		for (const [row, id] of rows.entries()) {
			const art = aliases[id] ?? id;
			for (let tier = 1; tier <= (pitch(art) ? cols : 1); tier++) {
				const name = key(art, tier);
				const src = PNG.sync.read(readFileSync(cache + name + '.png'));
				PNG.bitblt(src, sheet, 0, 0, 24, 24, (tier - 1) * 24, row * 24);
			}
		}
		writeFileSync(out + file + '.png', PNG.sync.write(sheet));
	}
}

const sample = process.argv[2] === '--sample';
const family = process.argv[3];
const keys = process.argv.slice(4);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function render(family, art, index, tier = 1, pitch = 0, width = 136, height = 132, ox = 68, oy = 100) {
		const scale = sample ? 4 : 6;
		const { data, vent } = await page.evaluate(async (args) => (await import('/release.js')).release(args), {
			family,
			art,
			index,
			tier,
			pitch,
			width,
			height,
			ox,
			oy,
			scale,
		});
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		return { img: raster(src, scale, art + ' ' + index), vent, src };
	}
	if (sample) {
		const sheet = new PNG({ width: 136 * 4, height: 132 * keys.length });
		for (const [row, art] of keys.entries()) {
			for (const [col, i] of [0, 3, 9, 16].entries()) {
				const { img } = await render(family, art, i);
				PNG.bitblt(img, sheet, 0, 0, 136, 132, col * 136, row * 132);
			}
		}
		writeFileSync('/tmp/' + family + '.png', PNG.sync.write(sheet));
	} else {
		const subset = process.argv.slice(2);
		for (const [family, arts] of Object.entries(families)) {
			const anchors = {};
			if (subset.length && !subset.includes(family)) continue;
			for (const art of arts) {
				console.log('Baking', art);
				const step = pitch(art);
				for (let tier = 1; tier <= (step ? 4 : 1); tier++) {
					const rise = step * (tier - 1),
						h = 132 + rise;
					const sheet = new PNG({ width: 136 * 6, height: h * 3 });
					const name = key(art, tier);
					const vents = (anchors[name] = []);
					for (let i = 0; i < 18; i++) {
						const { img, vent, src } = await render(family, art, i, tier, step, 136, h, 68, 100 + rise);
						PNG.bitblt(img, sheet, 0, 0, 136, h, (i % 6) * 136, Math.floor(i / 6) * h);
						vents.push(...vent);
						if (!i && !art.endsWith('-read')) {
							writeFileSync(out + prefix(art) + name + '.png', PNG.sync.write(img));
							writeFileSync(cache + name + '.png', PNG.sync.write(badge(src)));
						}
					}
					writeFileSync(out + prefix(art) + 'motion/' + name + '.png', PNG.sync.write(sheet));
				}
			}
			writeFileSync(cache + family + '.json', JSON.stringify(anchors));
			if (family === 'workshop')
				for (const type of ['web', 'render'])
					for (const stage of ['starting', 'ready', 'failed', 'draining']) {
						for (let frame = 0; frame < (stage === 'starting' ? 6 : 1); frame++) {
							const art = 'pod-' + type + '-' + stage;
							const { img } = await render(family, art, frame, 1, 0, 64, 64, 32, 41);
							writeFileSync(
								out + 'pods/' + type + '-' + stage + (frame ? '-' + frame : '') + '.png',
								PNG.sync.write(img)
							);
						}
					}
		}
		if (!subset.length || subset.includes('pack')) pack();
	}
} finally {
	await browser.close();
}
