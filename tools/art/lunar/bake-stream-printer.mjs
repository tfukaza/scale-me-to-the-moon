import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { YardSheet } from './yard-sheet.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/stream-printer.png';
const json = '../../../app/src/lib/pallet/works/stream-printer.json';
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
try {
	const page = await artStudio(browser);
	const sheet = new YardSheet();
	const images = [];
	async function bake(step, settling) {
		const frame = await stableFrame(page, async params =>
			(await import('/stream-printer.js')).streamPrinter(...params), [step, settling], 'Teleprinter ' + step + '/' + settling);
		assert(!images.some(i => i.equals(frame.data)), 'Hidden paper stroke');
		images.push(frame.data);
		return sheet.add(frame);
	}
	const idle = await bake(0, null);
	const paper = [], done = [];
	for (let step = 1; step <= 16; step++) paper.push(await bake(step, null));
	for (let step = 0; step <= 16; step++) done.push(await bake(16, step / 16));
	const atlas = sheet.pack(256);
	const data = JSON.stringify({done, idle, paper}) + '\n';
	if (process.argv.includes('--verify')) {
		assert(PNG.sync.read(readFileSync(image)).data.equals(atlas.data));
		assert.equal(readFileSync(json, 'utf8'), data);
	} else {
		writeFileSync(image, PNG.sync.write(atlas));
		writeFileSync(json, data);
	}
} finally { await browser.close(); }
