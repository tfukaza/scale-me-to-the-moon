// Only the bench and job cassettes are new. The heads use pallet-local.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-task.png';
const manifest = '../../../app/src/lib/pallet/works/task-machine.json';
const atlas = new YardSheet();
const frames = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [kind, count] of Object.entries({
		body: 1, rim: 1, collar: 5, lamp: 2, film: 3, empty: 1, ready: 1, quick: 13, final: 13,
		reelBody: 1, reelRim: 1, reader: 9, spool: 13, stack: 13, filmLift: 2,
		modelBase: 1, modelTier: 1, modelCap: 1,
		shutterL: 1, shutterR: 1, platenL: 5, platenR: 5,
		wellL: 1, wellR: 1, wellLipL: 1, wellLipR: 1,
		gripFarL: 7, gripNearL: 7, gripFarR: 7, gripNearR: 7,
		projectorL: 19, projectorR: 19, dialL: 22, dialR: 22, tagL: 1, tagR: 1, plinth: 1, timer: 1, needle: 37, trip: 1,
		orderReader: 9, chart: 11,
	})) {
		const cells = frames[kind] = [];
		for (let k = 0; k < count; k++) {
			const image = await stableFrame(page, (args) => import('/pallet-task.js').then((m) => m.taskFrame(...args)),
				[kind, k], 'Task ' + kind + '/' + k);
			const cell = atlas.add(image);
			if (kind === 'plinth' || kind === 'chart' || kind === 'body' || kind === 'reelBody' || kind === 'modelBase')
				assert.deepEqual([cell[2], cell[4], cell[3] + cell[5]], [96, -48, 28], '2×2 bench');
			cells.push(cell);
		}
	}
	frames.model = await page.evaluate(async () => (await import('/pallet-task.js')).modelMounts());
	assert.deepEqual(frames.model.contacts[0], [[-24, -15], [24, -15]]);
	frames.filmContacts = await page.evaluate(async () => (await import('/pallet-task.js')).filmLiftContacts());
	assert.deepEqual(frames.filmContacts, [[-24, -22], [24, -22]]);
} finally {
	await browser.close();
}
const sheet = atlas.pack(192);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
