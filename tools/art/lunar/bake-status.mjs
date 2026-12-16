import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/status.json';
const path = '../../../app/static/machines/pallet-status.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	frames.intake = await page.evaluate(async () => {
		const { mounts, ejector } = await import('/pallet-intake.js');
		return { slots: mounts(), ejector: ejector() };
	});
	for (const [part, count] of Object.entries({ bed: 1, lip: 1, gate: 6, drop: 18, pallet: 3 })) {
		const row = [];
		for (let i = 0; i < count; i++) {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-intake.js')).intakeFrame(...args),
				[part, i],
			);
			const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, part + ' ' + i);
			if (part === 'pallet' || part === 'drop') outlineCargo(cell);
			row.push(atlas.add(cell));
		}
		frames.intake[part] = row;
	}
	for (const site of ['store', 'client']) {
		const render = async (...args) => {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-status.js')).statusFrame(...args),
				[site, ...args],
			);
			const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, site + ' ' + args);
			// Only the filed sheets are loose. The hinged state leaves belong to the rack.
			if (typeof args[1] === 'number') outlineCargo(cell);
			return atlas.add(cell);
		};
		const body = await render();
		const leaves = [];
		for (const slot of [0, 1]) {
			const states = {};
			for (const state of ['Queued', 'Running', 'Completed', '404', '503']) {
				states[state] = [];
				for (let i = 0; i <= 4; i++) states[state].push(await render(slot, state, i));
			}
			leaves.push(states);
		}
		const slips = [];
		if (site === 'store')
			for (const slot of [0, 1]) {
				const stack = [];
				for (let count = 1; count <= 3; count++) stack.push(await render(slot, count));
				slips.push(stack);
			}
		frames[site] = { body, leaves, slips };
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(192);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
