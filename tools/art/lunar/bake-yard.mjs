import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { families, out } from './release-catalog.mjs';
import { bakeRadio, verifyRadio } from './bake-radio.mjs';
import { bakePads } from './bake-pads.mjs';
import assert from 'node:assert/strict';
import { padFilm, padSteps, mastY, portFaces, portY, yardWidth, yardHeight, yardX, yardY } from '../../../app/src/lib/factory/yard-atlas.ts';
const sizes = [24, 36, 48, 72];
const columns = (row) => row === 8 ? 6 : row === 0 ? 42 : row < 4 ? 18 : 1;
if (process.argv.includes('--verify')) {
	const yard = PNG.sync.read(readFileSync(out + 'yard.png'));
	const pads = PNG.sync.read(readFileSync(out + padFilm.split('/').pop()));
	assert.deepEqual([yard.width, yard.height], [yardWidth, yardHeight]);
	assert.deepEqual([pads.width, pads.height], [640, 320]);
	function occupied(image, x, y, w, h) {
		for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++)
			if (image.data[(j * image.width + i) * 4 + 3]) return;
		assert.fail('Missing sprite at ' + x + ',' + y);
	}
	for (let i = 0; i < padSteps; i++) occupied(pads, (i % 4) * 160, Math.floor(i / 4) * 160, 160, 160);
	for (let i = 0; i < portFaces.length; i++) occupied(yard, i * 48, portY, 48, 40);
	for (let row = 0; row < 4; row++) for (const size of sizes) for (let i = 0; i < columns(row); i++)
		occupied(yard, yardX(row, size, i), yardY(row, i), size, size);
	console.log('Verified foundation assembly, curb sockets and native pod poses.');
	verifyRadio();
	process.exit(0);
}
const browser = await chromium.launch({ channel: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	if (!process.argv.includes('--reuse-radio')) await bakeRadio(page);
	const atlas = new PNG({ width: yardWidth, height: yardHeight });
	await bakePads(page, atlas);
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
		for (let index = 0; index < columns(row); index++) {
			const data = await page.evaluate(
				async (args) => {
					if (args.art === 'nodejs' && args.index >= 18) {
						const { nodeRack, nodeLoop } = await import('/guestbook.js');
						return (await import('/models.js')).releaseFrame((m) => {
							nodeRack(m, 1);
							nodeLoop(m, 1 + args.index - 18);
						}, 144, 144, 72, 102, 6).data;
					}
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
			for (const size of row === 8 ? [64] : row < 4 ? sizes : [72]) {
				const img = raster(src, src.width / size, art);
				PNG.bitblt(img, atlas, 0, 0, size, size, row === 8 ? index * 64 : yardX(row, size, index), row === 8 ? mastY : yardY(row, index));
			}
		}
	}
	writeFileSync(out + 'yard.png', PNG.sync.write(atlas));
} finally {
	await browser.close();
}
