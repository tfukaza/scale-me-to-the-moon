import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-pods.png';
const manifest = '../../../app/src/lib/pallet/works/pod-rack.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
const winds = [];
try {
	const page = await artStudio(browser);
	for (const [type, count] of [['base', 2], ['riser', 2], ['empty', 1], ['boot', 11], ['bootSupport', 1], ['head', 9], ['support', 9],
		['web', 9], ['upgrade', 9], ['video', 1], ['bandFeed', 12], ['bandFar', 11], ['bandNear', 11], ['bandPilot', 1], ['sidecar', 9], ['agent', 9], ['agentBoot', 11], ['fault', 1], ['clamp', 3],
		['shuttle', 2], ['ram', 1], ['assemblyBed', 2], ['crosshead', 9], ['pilot', 1], ['saddle', 5],
		['counterfoil', 2], ['reader', 3], ['impeller', 13], ['readLamp', 1], ['readBridge', 9],
		['filmPrinter', 14], ['filmGate', 18], ['filmPilot', 1], ['die', 9], ['dieBoot', 1]]) {
		const poses = frames[type] = [];
		for (let i = 0; i < count; i++) {
			const img = await stableFrame(page,
				async (args) => (await import('/pod-rack.js')).rack(...args),
				[type, i], 'host ' + type + ' ' + i);
			if (type === 'filmPrinter' && i > 0) winds.push(img);
			else poses.push(atlas.add(img));
		}
	}
} finally {
	await browser.close();
}
// Bake the two reels on their real casting for z-order and shadows.
// Store the invariant metal only once, with one patch per exposure.
const plate = new PNG({ width: winds[0].width, height: winds[0].height });
for (let i = 0; i < plate.data.length; i += 4) {
	const pixel = winds[0].data.readUInt32BE(i);
	if (!(pixel & 255) || !winds.every(f => f.data.readUInt32BE(i) === pixel)) continue;
	plate.data.writeUInt32BE(pixel, i);
	for (const f of winds) f.data.writeUInt32BE(0, i);
}
frames.filmPrinter.push(atlas.add(plate));
frames.spools = winds.map(frame => atlas.add(frame));
const image = atlas.pack(192);
if (process.argv.includes('--verify')) {
	assert(PNG.sync.read(readFileSync(path)).data.equals(image.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(image));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
