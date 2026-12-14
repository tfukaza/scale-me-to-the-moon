import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { writeFileSync } from 'node:fs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { families, out } from './release-catalog.mjs';
import { bakeRadio, verifyRadio } from './bake-radio.mjs';
if (process.argv.includes('--verify')) {
	verifyRadio();
	process.exit(0);
}
const browser = await chromium.launch({ channel: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	await bakeRadio(page);
	const atlas = new PNG({ width: 720, height: 640 });
	for (const [row, art] of [
		'nodejs',
		'ffmpeg',
		'postgresql',
		'otel',
		'kube-service',
		'rabbitmq',
		'client',
		'node-cloud',
		'radio',
	].entries()) {
		const family = Object.keys(families).find((k) => families[k].includes(art));
		for (const [col, index] of (row === 8 ? [0, 1, 2, 3, 4, 5] : row < 4 ? [0, 7, 9, 16] : [0]).entries()) {
			const data = await page.evaluate(
				async (args) => {
					if (args.art === 'radio') {
						const { radioTower } = await import('/orbital.js');
						return (await import('/models.js')).releaseFrame(
							(m, c, f, scene) => radioTower(scene, args.index),
							64,
							64,
							32,
							48,
							6,
						).data;
					}
					return (await (await import('/release.js')).release(args)).data;
				},
				{ art, family, index, width: 144, height: 144, ox: 72, oy: 102, scale: 6, tier: 1, pitch: 0 },
			);
			const src = PNG.sync.read(Buffer.from(data, 'base64'));
			for (const [i, size] of (row === 8 ? [64] : row < 4 ? [24, 36, 48, 72] : [72]).entries()) {
				const img = raster(src, src.width / size, art);
				PNG.bitblt(img, atlas, 0, 0, size, size, row === 8 ? col * 64 : col * 180 + [0, 24, 60, 108][i], row * 72);
			}
		}
	}
	writeFileSync(out + 'yard.png', PNG.sync.write(atlas));
} finally {
	await browser.close();
}
