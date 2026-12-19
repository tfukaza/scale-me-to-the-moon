import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';
process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/shipyard.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const sheet = new PNG({ width: 56 * 8, height: 64 * 7 });
	const pinTops = [-1, -1, -1, -1];
	for (let i = 0; i < 56; i++) {
		if (i === 36) continue;
		const pose = await stableFrame(
			page,
			async (args) => (await import('/shipyard.js')).tray(...args),
			[i],
			'Tray ' + i,
		);
		if (i >= 40) {
			// Each physical load must show the pin receding at native resolution.
			const load = i % 4;
			const first = pose.data.findIndex((value, j) => j % 4 === 3 && value);
			const top = Math.floor(first / (4 * pose.width));
			assert(top > pinTops[load], 'Stalled refusal pin at ' + i);
			pinTops[load] = top;
		}
		PNG.bitblt(pose, sheet, 0, 0, 56, 64, (i % 8) * 56, Math.floor(i / 8) * 64);
	}
	const panel = new PNG({ width: 4 * 112, height: 88 });
	for (let i = 0; i < 4; i++) {
		const image = await stableFrame(page,
			async args => (await import('/fabric.js')).panel(...args), [i], 'Fabric ' + i);
		PNG.bitblt(image, panel, 0, 0, 112, 88, i * 112, 0);
	}
	const hosts = new PNG({ width: 224, height: 108 });
	for (let i = 0; i < 2; i++) {
		const image = await stableFrame(page,
			async args => (await import('/fabric.js')).cabinet(...args), [i], 'Cabinet ' + i);
		PNG.bitblt(image, hosts, 0, 0, 112, 108, i * 112, 0);
	}
	for (const [name, image] of [[file, sheet], ['../../../app/static/machines/server-cabinet.png', hosts], ['../../../app/static/machines/fabric.png', panel]]) {
		if (process.argv.includes('--verify')) assert(PNG.sync.read(readFileSync(name)).data.equals(image.data));
		else writeFileSync(name, PNG.sync.write(image));
	}
} finally {
	await browser.close();
}
