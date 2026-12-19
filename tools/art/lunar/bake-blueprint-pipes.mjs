import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { outlineCargo } from './cargo-outline.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/src/routes/preview/blueprint-library/pipes.png';
const colors = [0xa343ff, 0x25cb62, 0xff6b14];
const size = 32, scale = 8;
const sheet = new PNG({ width: colors.length * size, height: size });
const verify = process.argv.includes('--verify');

async function render({ color, bands, size, scale, reverse }) {
	const T = await import('three');
	const { releaseFrame } = await import('/models.js');
	const { finish } = await import('/clockwork.js');
	const { dark, iron, pewter, nickel, tau } = await import('/mechanics.js');
	return releaseFrame(({ part }, count, _, scene) => {
		const start = count();
		// Axial sections run along the foundry's +Z axis, facing the light.
		function sleeve(radius, z, length, paint, open = false) {
			const tube = new T.CylinderGeometry(radius, radius, length, 48, 1, open);
			part(tube, 0, z, 0, paint).rotation.x = Math.PI / 2;
		}
		// Flush paint stripes keep the three variants' silhouettes identical.
		const enamel = finish(color);
		const tape = new T.MeshStandardMaterial({ color: 0xfffdf8, emissive: 0xbcbba8 });
		let cursor = -8.5;
		function stripe(to, paint) {
			sleeve(5.9, (cursor + to) / 2, to - cursor, paint, true);
			cursor = to;
		}
		for (let i = 0; i < bands; i++) {
			const z = (i - (bands - 1) / 2) * 4 - 1;
			stripe(z - 1.175, enamel);
			stripe(z - 0.85, dark);
			stripe(z + 0.85, tape);
			stripe(z + 1.175, dark);
		}
		stripe(8.5, enamel);
		for (const end of [-1, 1]) {
			sleeve(6.2, end * 8.2, 0.85, iron);
			const flange = new T.Shape().absarc(0, 0, 7.6, 0, tau, false);
			flange.holes.push(new T.Path().absarc(0, 0, 4.45, 0, tau, true));
			const lip = new T.ExtrudeGeometry(flange, {
				depth: 1.8, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 2,
			});
			part(lip, 0, end * 9.75 - 0.9, 0, finish(nickel));
		}
		// A recessed bore, bright inner seat and six hex bolt heads.
		sleeve(4.45, 8.72, 0.22, dark);
		part(new T.TorusGeometry(4.56, 0.36, 8, 40), 0, 10.9, 0, pewter);
		for (let i = 0; i < 6; i++) {
			const a = tau * i / 6;
			const bolt = new T.CylinderGeometry(0.85, 0.85, 0.65, 6);
			part(bolt, 6.16 * Math.cos(a), 11.27, 6.16 * Math.sin(a), iron).rotation.x = Math.PI / 2;
		}
		if (reverse) for (let i = start; i < count(); i++) scene.children[i].renderOrder = -i;
	}, size, size, size / 2, size / 2, scale).data;
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [i, color] of colors.entries()) {
		const data = await page.evaluate(render, { color, bands: i + 1, size, scale, reverse: verify });
		const raw = PNG.sync.read(Buffer.from(data, 'base64'));
		const tile = outlineCargo(raster(raw, scale, 'Blueprint pipe ' + i));
		if (i) for (let p = 3; p < tile.data.length; p += 4) {
			const row = Math.floor(p / (4 * size));
			assert.equal(tile.data[p], sheet.data[row * sheet.width * 4 + p % (4 * size)], 'Silhouette drift');
		}
		PNG.bitblt(tile, sheet, 0, 0, size, size, i * size, 0);
	}
} finally {
	await browser.close();
}
if (verify) {
	const saved = PNG.sync.read(readFileSync(file));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert.ok(saved.data.equals(sheet.data), 'Pipe atlas changed');
} else {
	writeFileSync(file, PNG.sync.write(sheet));
}
