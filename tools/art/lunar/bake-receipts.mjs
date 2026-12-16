import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { raster } from './raster.mjs';
import { outlineCargo, outlineRadius } from './cargo-outline.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/receipts.json';
const path = '../../../app/static/machines/pallet-receipts.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	frames.slots = await page.evaluate(async () => (await import('/pallet-receipts.js')).positions());
	frames.paperPadding = outlineRadius;
	for (const [part, count] of Object.entries({ paper: 4, press: 21, lip: 1, catch: 2, jaws: 7 })) {
		const row = (frames[part] = []);
		for (let i = 0; i < count; i++) {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-receipts.js')).receiptFrame(...args),
				[part, i],
			);
			const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, part + ' ' + i);
			if (part === 'paper') outlineCargo(cell);
			row.push(atlas.add(cell));
		}
	}
	// Every face has the same base and clears the adjacent drawer slots.
	const visible = [];
	frames.jobs = {};
	for (const label of ['ID', 'Queued', 'Running', 'Completed', 'Failed', 'Empty']) {
		const cell = await stableFrame(
			page,
			(args) => import('/pallet-job-slip.js').then((module) => module.jobFrame(...args)),
			[label],
			'Job receipt ' + label,
		);
		if (label !== 'Empty') {
			const paper = await stableFrame(
				page,
				([state, reverse]) => import('/pallet-job-slip.js').then((m) => m.jobFrame(state, reverse, true)),
				[label],
				'Job paper ' + label,
			);
			outlineCargo(cell, paper);
		}
		assert.ok(!visible.some((data) => cell.data.equals(data)), 'Indistinct job receipt ' + label);
		visible.push(cell.data);
		const rect = atlas.add(cell);
		assert.ok(rect[2] <= 32 && rect[3] <= 40, 'Job receipt clipped in drawer');
		frames.jobs[label] = rect;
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
