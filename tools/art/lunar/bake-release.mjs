import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { artStudio } from './studio.mjs';

import { raster } from './raster.mjs';
import { families, unsheeted, pitch, key, out, prefix } from './release-catalog.mjs';
for (const dir of [out + 'motion', out + 'stack/motion']) mkdirSync(dir, { recursive: true });

/** Poses in a work or overload loop: `machineLoop` in the app's `floor/animation/clip.ts`. */
const loop = 16;
const sample = process.argv[2] === '--sample';
const family = process.argv[3];
const keys = process.argv.slice(4);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function render(family, art, index, tier = 1, pitch = 0, width = 136, height = 132, ox = 68, oy = 100, frames = 6) {
		const scale = sample ? 4 : 6;
		const { data } = await page.evaluate(async (args) => (await import('/release.js')).release(args), {
			family,
			art,
			index,
			frames,
			tier,
			pitch,
			width,
			height,
			ox,
			oy,
			scale,
		});
		return { img: raster(PNG.sync.read(Buffer.from(data, 'base64')), scale, art + ' ' + index) };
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
			if (subset.length && !subset.includes(family)) continue;
			for (const art of arts) {
				if (unsheeted.has(art)) continue;
				console.log('Baking', art);
				const step = pitch(art);
				for (let tier = 1; tier <= (step ? 4 : 1); tier++) {
					const rise = step * (tier - 1),
						h = 132 + rise;
					// A row for each state: the machine at rest, then its work loop and its overload loop, a pose to a frame.
					const sheet = new PNG({ width: 136 * loop, height: h * 3 });
					const name = key(art, tier);
					for (let i = 0; i < 3 * loop; i++) {
						if (i && i < loop) continue;
						const { img } = await render(family, art, i, tier, step, 136, h, 68, 100 + rise, loop);
						PNG.bitblt(img, sheet, 0, 0, 136, h, (i % loop) * 136, Math.floor(i / loop) * h);
					}
					writeFileSync(out + prefix(art) + 'motion/' + name + '.png', PNG.sync.write(sheet));
				}
			}
		}
	}
} finally {
	await browser.close();
}
